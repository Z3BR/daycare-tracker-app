import './styles.css';
import {
  isNative,
  loadPersistedData,
  savePersistedData,
  hapticTap,
  hapticHold,
  hapticSuccess,
  hapticWarning,
  syncNativeStatusBar,
  hideNativeSplash,
  registerNativeBackButton,
  exportTextFile
} from './native.js';

document.addEventListener('DOMContentLoaded', async () => {
  const STORAGE_KEY = 'daycare_tracker_v1';
  const SUPPORT_URL = 'https://ko-fi.com/zzninety7';
  const DEFAULT_PERIOD_LENGTH = 14;
  const MIN_PERIOD_LENGTH = 1;
  const MAX_PERIOD_LENGTH = 31;
  const LONG_PRESS_MS = 480;

  const DEFAULT_STATE_CONFIG = {
    1: { price: 75, color: '#f472b6' },
    2: { price: 100, color: '#34d399' }
  };

  const SWATCH_PALETTE_1 = ['#f472b6', '#fb7185', '#f59e0b', '#38bdf8', '#a78bfa', '#fb923c', '#2dd4bf'];
  const SWATCH_PALETTE_2 = ['#34d399', '#10b981', '#22c55e', '#3b82f6', '#6366f1', '#ec4899', '#eab308'];

  // Main State (100% backwards-compatible with daycare_tracker_v1)
  let appState = {
    days: {}, // { "YYYY-MM-DD": { status: 0 | 1 | 2, note: string } }
    payments: [], // [{ id: string, date: "YYYY-MM-DD", days: number, amount: number, memo: string }]
    anchorDate: null,
    periodLength: DEFAULT_PERIOD_LENGTH,
    darkMode: true,
    stateConfig: {
      1: { ...DEFAULT_STATE_CONFIG[1] },
      2: { ...DEFAULT_STATE_CONFIG[2] }
    }
  };

  let today = new Date();
  today.setHours(0, 0, 0, 0);

  let viewYear = today.getFullYear();
  let viewMonth = today.getMonth();
  let activePeriodStart = null;
  let activeTab = 'calendar'; // 'calendar' | 'invoices'
  let editingNoteDateKey = null;
  let editingPaymentId = null;

  // Fallback light-dismiss for browsers without native <dialog closedby="any"> (e.g., iOS Safari/WKWebView)
  if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) {
          dialog.close();
        }
      });
    }
  }

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // Color & Currency Helpers
  function hexToRgb(hex) {
    const clean = (hex || '#000000').replace('#', '');
    const full = clean.length === 3
      ? clean.split('').map(c => c + c).join('')
      : clean.padEnd(6, '0');
    const num = parseInt(full, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  function getContrastingTextColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return yiq >= 165 ? '#0f172a' : '#ffffff';
  }

  function formatCurrency(amount) {
    const num = Number(amount) || 0;
    return Number.isInteger(num)
      ? `$${num.toLocaleString()}`
      : `$${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // Date Helpers
  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function fromDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  function formatReadableDate(key) {
    if (!key) return '';
    const d = fromDateKey(key);
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
  }

  function diffDays(dateA, dateB) {
    const utcA = Date.UTC(dateA.getFullYear(), dateA.getMonth(), dateA.getDate());
    const utcB = Date.UTC(dateB.getFullYear(), dateB.getMonth(), dateB.getDate());
    return Math.round((utcB - utcA) / (1000 * 60 * 60 * 24));
  }

  function getMondayOfWeek(date) {
    const day = date.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    return addDays(date, diff);
  }

  function clampPeriodLength(val) {
    const num = parseInt(val, 10);
    if (isNaN(num)) return DEFAULT_PERIOD_LENGTH;
    return Math.min(MAX_PERIOD_LENGTH, Math.max(MIN_PERIOD_LENGTH, num));
  }

  function getPeriodStartForDate(targetDate, anchorDate, periodLength = appState.periodLength) {
    const len = clampPeriodLength(periodLength);
    const delta = diffDays(anchorDate, targetDate);
    const periodIndex = Math.floor(delta / len);
    return addDays(anchorDate, periodIndex * len);
  }

  function applyParsedState(parsed) {
    if (!parsed || typeof parsed !== 'object') return false;
    appState.days = parsed.days && typeof parsed.days === 'object' ? parsed.days : {};
    appState.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
    appState.anchorDate = typeof parsed.anchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.anchorDate)
      ? parsed.anchorDate
      : null;
    appState.periodLength = clampPeriodLength(parsed.periodLength ?? DEFAULT_PERIOD_LENGTH);
    if (typeof parsed.darkMode === 'boolean') {
      appState.darkMode = parsed.darkMode;
    }
    if (parsed.stateConfig) {
      if (parsed.stateConfig[1]) {
        appState.stateConfig[1] = {
          price: Number(parsed.stateConfig[1].price) >= 0 ? Number(parsed.stateConfig[1].price) : DEFAULT_STATE_CONFIG[1].price,
          color: parsed.stateConfig[1].color || DEFAULT_STATE_CONFIG[1].color
        };
      }
      if (parsed.stateConfig[2]) {
        appState.stateConfig[2] = {
          price: Number(parsed.stateConfig[2].price) >= 0 ? Number(parsed.stateConfig[2].price) : DEFAULT_STATE_CONFIG[2].price,
          color: parsed.stateConfig[2].color || DEFAULT_STATE_CONFIG[2].color
        };
      }
    }
    return true;
  }

  // Persistence
  async function loadState() {
    try {
      const raw = await loadPersistedData(STORAGE_KEY);
      if (raw) {
        applyParsedState(JSON.parse(raw));
      }
    } catch (_) {}

    if (!appState.anchorDate) {
      appState.anchorDate = toDateKey(getMondayOfWeek(today));
      saveState();
    }

    applyTheme();
    activePeriodStart = getPeriodStartForDate(today, fromDateKey(appState.anchorDate), appState.periodLength);
  }

  function saveState() {
    savePersistedData(STORAGE_KEY, JSON.stringify(appState));
  }

  // Theme Management
  function applyTheme() {
    const htmlEl = document.documentElement;
    const sunIcon = document.getElementById('sunIcon');
    const moonIcon = document.getElementById('moonIcon');
    const themeColorMeta = document.getElementById('themeColorMeta');

    if (appState.darkMode) {
      htmlEl.classList.add('dark');
      sunIcon.classList.remove('hidden');
      moonIcon.classList.add('hidden');
      themeColorMeta.setAttribute('content', '#0f172a');
    } else {
      htmlEl.classList.remove('dark');
      sunIcon.classList.add('hidden');
      moonIcon.classList.remove('hidden');
      themeColorMeta.setAttribute('content', '#ffffff');
    }
    syncNativeStatusBar(appState.darkMode);
  }

  function toggleTheme() {
    hapticTap();
    appState.darkMode = !appState.darkMode;
    saveState();
    applyTheme();
    renderAll();
  }

  // View Tab Switcher
  function switchTab(tabName) {
    if (activeTab !== tabName) hapticTap();
    activeTab = tabName;
    const calView = document.getElementById('calendarView');
    const invView = document.getElementById('invoicesView');
    const calBtn = document.getElementById('tabCalendarBtn');
    const invBtn = document.getElementById('tabInvoicesBtn');

    if (tabName === 'invoices') {
      calView.classList.add('hidden');
      invView.classList.remove('hidden');
      calBtn.classList.remove('active');
      calBtn.setAttribute('aria-selected', 'false');
      invBtn.classList.add('active');
      invBtn.setAttribute('aria-selected', 'true');
      renderInvoicesView();
    } else {
      invView.classList.add('hidden');
      calView.classList.remove('hidden');
      invBtn.classList.remove('active');
      invBtn.setAttribute('aria-selected', 'false');
      calBtn.classList.add('active');
      calBtn.setAttribute('aria-selected', 'true');
      renderCalendar();
    }
  }

  // Day Data Helpers
  function getDayData(dateKey) {
    return appState.days[dateKey] || { status: 0, note: '' };
  }

  function getDayValue(status) {
    if (status === 1) return appState.stateConfig[1].price;
    if (status === 2) return appState.stateConfig[2].price;
    return 0;
  }

  function cycleDayStatus(dateKey) {
    hapticTap();
    const current = getDayData(dateKey);
    const nextStatus = (current.status + 1) % 3;

    if (nextStatus === 0 && (!current.note || current.note.trim() === '')) {
      delete appState.days[dateKey];
    } else {
      appState.days[dateKey] = {
        status: nextStatus,
        note: current.note || ''
      };
    }

    saveState();
    renderAll();
  }

  // Active Period Calculations
  function getActivePeriodStats() {
    const len = clampPeriodLength(appState.periodLength);
    let state1Count = 0;
    let state2Count = 0;

    for (let i = 0; i < len; i++) {
      const key = toDateKey(addDays(activePeriodStart, i));
      const data = getDayData(key);
      if (data.status === 1) state1Count++;
      else if (data.status === 2) state2Count++;
    }

    const rate1 = appState.stateConfig[1].price;
    const rate2 = appState.stateConfig[2].price;
    return {
      len,
      state1Count,
      state2Count,
      totalDays: state1Count + state2Count,
      totalDollars: (state1Count * rate1) + (state2Count * rate2)
    };
  }

  // Payment Totals Calculations
  function getPaymentStats() {
    const currYearStr = String(today.getFullYear());
    let allTimePaid = 0;
    let ytdPaid = 0;
    let totalDaysPaid = 0;

    appState.payments.forEach(p => {
      const amt = Number(p.amount) || 0;
      const d = Number(p.days) || 0;
      allTimePaid += amt;
      totalDaysPaid += d;
      if (p.date && p.date.startsWith(currYearStr)) {
        ytdPaid += amt;
      }
    });

    return {
      allTimePaid,
      ytdPaid,
      totalDaysPaid,
      count: appState.payments.length
    };
  }

  // Rendering: Top Sticky Banner
  function formatPeriodRange(startDate, periodLength) {
    const endDate = addDays(startDate, periodLength - 1);
    const startMonth = startDate.toLocaleDateString('en-US', { month: 'short' });
    const endMonth = endDate.toLocaleDateString('en-US', { month: 'short' });
    const startDay = startDate.getDate();
    const endDay = endDate.getDate();

    if (periodLength === 1) return `${startMonth} ${startDay} (1d)`;
    if (startDate.getFullYear() !== endDate.getFullYear()) {
      return `${startMonth} ${startDay}, ${startDate.getFullYear()} – ${endMonth} ${endDay}, ${endDate.getFullYear()} (${periodLength}d)`;
    }
    if (startMonth === endMonth) return `${startMonth} ${startDay} – ${endDay} (${periodLength}d)`;
    return `${startMonth} ${startDay} – ${endMonth} ${endDay} (${periodLength}d)`;
  }

  function renderTopSummary() {
    const stats = getActivePeriodStats();
    const dayUnit = stats.len === 1 ? 'Day' : 'Days';

    document.getElementById('periodTitleLabel').textContent = `${stats.len}-${dayUnit} Pay Period`;
    document.getElementById('periodTotalSubLabel').textContent = `${stats.len}d Accrued`;
    document.getElementById('legendPeriodLabel').textContent = `${stats.len}d period outlined`;
    document.getElementById('periodRangeLabel').textContent = formatPeriodRange(activePeriodStart, stats.len);

    const rate1 = appState.stateConfig[1].price;
    const rate2 = appState.stateConfig[2].price;
    const color1 = appState.stateConfig[1].color;
    const color2 = appState.stateConfig[2].color;

    document.getElementById('periodTotalDollars').textContent = formatCurrency(stats.totalDollars);
    document.getElementById('periodTotalDays').textContent = `${stats.totalDays}d`;

    const pill1 = document.getElementById('periodState1Pill');
    pill1.style.backgroundColor = color1;
    pill1.style.color = getContrastingTextColor(color1);
    pill1.textContent = `${formatCurrency(rate1)}: ${stats.state1Count}`;

    const pill2 = document.getElementById('periodState2Pill');
    pill2.style.backgroundColor = color2;
    pill2.style.color = getContrastingTextColor(color2);
    pill2.textContent = `${formatCurrency(rate2)}: ${stats.state2Count}`;

    // Paid Totals in Header & Tab Badge
    const payStats = getPaymentStats();
    document.getElementById('headerTotalPaid').textContent = formatCurrency(payStats.allTimePaid);
    document.getElementById('headerPaidDays').textContent = `${payStats.totalDaysPaid}d paid`;
    document.getElementById('headerYtdPaid').textContent = `YTD ${formatCurrency(payStats.ytdPaid)}`;
    document.getElementById('invoiceCountBadge').textContent = payStats.count;
  }

  // Rendering: Viewed Month Breakdown & Legend
  function renderViewedMonthAndLegend() {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    let state1Count = 0;
    let state2Count = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const key = toDateKey(new Date(viewYear, viewMonth, day));
      const data = getDayData(key);
      if (data.status === 1) state1Count++;
      else if (data.status === 2) state2Count++;
    }

    const rate1 = appState.stateConfig[1].price;
    const rate2 = appState.stateConfig[2].price;
    const color1 = appState.stateConfig[1].color;
    const color2 = appState.stateConfig[2].color;
    const totalDollars = (state1Count * rate1) + (state2Count * rate2);

    const shortMonth = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', { month: 'short' });
    document.getElementById('viewedMonthTitle').textContent = `${shortMonth} ${viewYear}:`;
    document.getElementById('viewedMonthDot1').style.backgroundColor = color1;
    document.getElementById('viewedMonthDot2').style.backgroundColor = color2;
    document.getElementById('viewedMonthState1Count').textContent = state1Count;
    document.getElementById('viewedMonthState2Count').textContent = state2Count;
    document.getElementById('viewedMonthRate1Label').textContent = formatCurrency(rate1);
    document.getElementById('viewedMonthRate2Label').textContent = formatCurrency(rate2);
    document.getElementById('viewedMonthTotalDollars').textContent = formatCurrency(totalDollars);

    document.getElementById('legendState1Swatch').style.backgroundColor = color1;
    document.getElementById('legendState1Price').textContent = formatCurrency(rate1);
    document.getElementById('legendState2Swatch').style.backgroundColor = color2;
    document.getElementById('legendState2Price').textContent = formatCurrency(rate2);
  }

  // Rendering: Bottom Running Totals Footer
  function calculateMonthTotal(year, monthIndex) {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    let total = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const key = toDateKey(new Date(year, monthIndex, d));
      total += getDayValue(getDayData(key).status);
    }
    return total;
  }

  function calculateYtdTotal(currentDate) {
    const year = currentDate.getFullYear();
    const startOfYear = new Date(year, 0, 1, 0, 0, 0, 0);
    let total = 0;
    let cursor = startOfYear;

    while (cursor.getTime() <= currentDate.getTime()) {
      const key = toDateKey(cursor);
      total += getDayValue(getDayData(key).status);
      cursor = addDays(cursor, 1);
    }
    return total;
  }

  function renderBottomTotals() {
    const currYear = today.getFullYear();
    const currMonth = today.getMonth();

    const prevMonthDate = new Date(currYear, currMonth - 1, 1);
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();

    const currMonthName = today.toLocaleDateString('en-US', { month: 'short' });
    const prevMonthName = prevMonthDate.toLocaleDateString('en-US', { month: 'short' });

    document.getElementById('footerPrevMonthLabel').textContent = `${prevMonthName} (Prev)`;
    document.getElementById('footerPrevMonthTotal').textContent = formatCurrency(calculateMonthTotal(prevYear, prevMonth));

    document.getElementById('footerCurrMonthLabel').textContent = `${currMonthName} (Current)`;
    document.getElementById('footerCurrMonthTotal').textContent = formatCurrency(calculateMonthTotal(currYear, currMonth));

    document.getElementById('footerYtdLabel').textContent = `${currYear} YTD`;
    document.getElementById('footerYtdTotal').textContent = formatCurrency(calculateYtdTotal(today));
  }

  // Rendering: Monthly Calendar Grid with Touch & Hold Support
  function renderCalendar() {
    const monthName = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    });
    document.getElementById('monthYearLabel').textContent = monthName;

    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';

    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const len = clampPeriodLength(appState.periodLength);
    const periodStartMs = activePeriodStart.getTime();
    const periodEndMs = addDays(activePeriodStart, len - 1).getTime();
    const todayKey = toDateKey(today);

    const paymentsByDate = {};
    appState.payments.forEach(p => {
      if (p.date) {
        if (!paymentsByDate[p.date]) paymentsByDate[p.date] = [];
        paymentsByDate[p.date].push(p);
      }
    });

    for (let i = 0; i < firstDayOfMonth; i++) {
      const blank = document.createElement('div');
      blank.className = 'day-blank';
      grid.appendChild(blank);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(viewYear, viewMonth, day, 0, 0, 0, 0);
      const dateKey = toDateKey(cellDate);
      const data = getDayData(dateKey);
      const hasNote = Boolean(data.note && data.note.trim().length > 0);
      const dayPayments = paymentsByDate[dateKey] || [];
      const hasPayment = dayPayments.length > 0;
      const isToday = dateKey === todayKey;
      const isInActivePeriod = cellDate.getTime() >= periodStartMs && cellDate.getTime() <= periodEndMs;

      const cell = document.createElement('div');
      cell.className = `day-cell${isInActivePeriod ? ' active-period' : ''}`;

      let rateText = '$0';
      if (data.status === 0) {
        cell.style.backgroundColor = 'var(--day-off-bg)';
        cell.style.color = 'var(--day-off-text)';
      } else {
        const cfg = appState.stateConfig[data.status];
        rateText = formatCurrency(cfg.price);
        cell.style.backgroundColor = cfg.color;
        cell.style.color = getContrastingTextColor(cfg.color);
      }

      cell.setAttribute('role', 'button');
      cell.setAttribute('tabindex', '0');
      cell.setAttribute('aria-label', `${monthName} ${day}, ${rateText}. Tap to change color, touch and hold to log payment.`);

      // Touch-and-Hold (~480ms) vs Quick Tap Logic
      let holdTimer = null;
      let longPressTriggered = false;
      let startX = 0;
      let startY = 0;

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        cell.classList.remove('holding');
      };

      const startHold = (x, y) => {
        longPressTriggered = false;
        startX = x;
        startY = y;
        cell.classList.add('holding');
        holdTimer = setTimeout(() => {
          holdTimer = null;
          longPressTriggered = true;
          cell.classList.remove('holding');
          hapticHold();
          if (dayPayments.length === 1) {
            openPaymentModalForEdit(dayPayments[0].id);
          } else {
            openPaymentModalForDate(dateKey);
          }
        }, LONG_PRESS_MS);
      };

      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      cell.addEventListener('touchstart', (e) => {
        if (e.target.closest('.note-btn')) return;
        const t = e.touches[0];
        startHold(t.clientX, t.clientY);
      }, { passive: true });

      cell.addEventListener('touchmove', (e) => {
        if (!holdTimer) return;
        const t = e.touches[0];
        if (Math.abs(t.clientX - startX) > 12 || Math.abs(t.clientY - startY) > 12) {
          cancelHold();
        }
      }, { passive: true });

      cell.addEventListener('touchend', (e) => {
        if (e.target.closest('.note-btn')) return;
        cancelHold();
        if (longPressTriggered) {
          e.preventDefault();
          longPressTriggered = false;
        }
      });

      cell.addEventListener('touchcancel', cancelHold);

      cell.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('.note-btn')) return;
        startHold(e.clientX, e.clientY);
      });

      cell.addEventListener('mousemove', (e) => {
        if (!holdTimer) return;
        if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
          cancelHold();
        }
      });

      cell.addEventListener('mouseup', cancelHold);
      cell.addEventListener('mouseleave', cancelHold);

      cell.addEventListener('click', (e) => {
        if (e.target.closest('.note-btn')) return;
        if (longPressTriggered) {
          longPressTriggered = false;
          return;
        }
        cycleDayStatus(dateKey);
      });

      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cycleDayStatus(dateKey);
        }
      });

      // Top Row: Day number + Corner Note Button
      const topRow = document.createElement('div');
      topRow.className = 'day-top';

      const dayNum = document.createElement('span');
      dayNum.className = `day-num${isToday ? (data.status === 0 ? ' is-today-off' : ' is-today-on') : ''}`;
      dayNum.textContent = day;

      const noteBtn = document.createElement('button');
      noteBtn.type = 'button';
      noteBtn.className = `note-btn${hasNote ? ' has-note' : ''}`;
      noteBtn.setAttribute('aria-label', hasNote ? 'View or edit note' : 'Add note');
      noteBtn.title = hasNote ? 'View/Edit Note' : 'Add Note';
      noteBtn.innerHTML = `
        <svg width="13" height="13" fill="currentColor" viewBox="0 0 20 20" style="pointer-events:none">
          <path d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"></path>
        </svg>
        ${hasNote ? '<span class="note-dot"></span>' : ''}
      `;

      noteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cancelHold();
        hapticTap();
        openNoteModal(dateKey);
      });

      topRow.appendChild(dayNum);
      topRow.appendChild(noteBtn);

      // Bottom Row: Dollar rate + Paid indicator badge
      const bottomRow = document.createElement('div');
      bottomRow.className = 'day-bottom';
      if (data.status === 0) {
        bottomRow.style.color = 'var(--text-muted)';
        bottomRow.style.fontWeight = '600';
      }
      bottomRow.innerHTML = `<span>${rateText}</span>${hasPayment ? '<span class="paid-badge" title="Payment logged">PAID</span>' : ''}`;

      cell.appendChild(topRow);
      cell.appendChild(bottomRow);
      grid.appendChild(cell);
    }
  }

  // Rendering: Invoices / Payment Records Tab
  function renderInvoicesView() {
    const payStats = getPaymentStats();
    document.getElementById('invAllTimePaid').textContent = formatCurrency(payStats.allTimePaid);
    document.getElementById('invTotalDaysPaid').textContent = payStats.totalDaysPaid;
    document.getElementById('invRecordCount').textContent = payStats.count;

    const searchQuery = (document.getElementById('invoiceSearchInput').value || '').trim().toLowerCase();
    const exactDate = document.getElementById('invoiceDateFilter').value || '';
    const clearBtn = document.getElementById('clearSearchBtn');
    clearBtn.classList.toggle('hidden', searchQuery.length === 0 && exactDate.length === 0);

    const sorted = [...appState.payments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const filtered = sorted.filter(item => {
      if (exactDate && item.date !== exactDate) return false;
      if (!searchQuery) return true;
      const readable = formatReadableDate(item.date).toLowerCase();
      const rawDate = (item.date || '').toLowerCase();
      const memo = (item.memo || '').toLowerCase();
      const amtStr = String(item.amount || '');
      return readable.includes(searchQuery) || rawDate.includes(searchQuery) || memo.includes(searchQuery) || amtStr.includes(searchQuery);
    });

    const container = document.getElementById('invoiceListContainer');
    container.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = appState.payments.length === 0
        ? '<strong>No payments logged yet.</strong><br/>Touch &amp; hold any day on the Calendar or tap <strong>+ Log Payment</strong> above to record your first payment.'
        : 'No payment records match your search filter.';
      container.appendChild(empty);
      return;
    }

    filtered.forEach(item => {
      const row = document.createElement('div');
      row.className = 'invoice-row';
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.setAttribute('aria-label', `Edit payment on ${formatReadableDate(item.date)} for ${formatCurrency(item.amount)}`);

      const daysVal = Number(item.days) || 0;
      const daysLabel = `${daysVal} ${daysVal === 1 ? 'day' : 'days'}`;
      const memoHtml = item.memo ? `<span>• ${escapeHtml(item.memo)}</span>` : '';

      row.innerHTML = `
        <div class="invoice-left">
          <div class="invoice-date">${formatReadableDate(item.date)}</div>
          <div class="invoice-meta">
            <span class="days-pill">${daysLabel}</span>
            <span style="font-size:11px;">(${item.date})</span>
            ${memoHtml}
          </div>
        </div>
        <div class="invoice-right">
          <span class="invoice-amount">${formatCurrency(item.amount)}</span>
          <span style="color:var(--text-muted);font-size:14px;">✎</span>
        </div>
      `;

      row.addEventListener('click', () => {
        hapticTap();
        openPaymentModalForEdit(item.id);
      });

      container.appendChild(row);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeCsvCell(val) {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function renderAll() {
    renderTopSummary();
    renderViewedMonthAndLegend();
    renderBottomTotals();
    if (activeTab === 'invoices') {
      renderInvoicesView();
    } else {
      renderCalendar();
    }
  }

  // Native <dialog> helpers
  function showModal(dialog) {
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  function hideModal(dialog) {
    if (dialog && dialog.open) {
      dialog.close();
    }
  }

  // =====================================================================
  // MODAL 1: Log / Edit Payment Modal
  // =====================================================================
  const paymentModal = document.getElementById('paymentModal');
  const paymentDateInput = document.getElementById('paymentDateInput');
  const paymentDaysInput = document.getElementById('paymentDaysInput');
  const paymentAmountInput = document.getElementById('paymentAmountInput');
  const paymentMemoInput = document.getElementById('paymentMemoInput');
  const deletePaymentBtn = document.getElementById('deletePaymentBtn');

  function openPaymentModalForDate(dateKey) {
    editingPaymentId = null;
    document.getElementById('paymentModalKicker').textContent = 'New Payment Record';
    document.getElementById('paymentModalTitle').textContent = 'Log Payment';

    const periodStats = getActivePeriodStats();
    paymentDateInput.value = dateKey || toDateKey(today);
    paymentDaysInput.value = periodStats.totalDays > 0 ? periodStats.totalDays : '';
    paymentAmountInput.value = periodStats.totalDollars > 0 ? periodStats.totalDollars : '';
    paymentMemoInput.value = '';
    deletePaymentBtn.classList.add('hidden');

    showModal(paymentModal);
  }

  function openPaymentModalForEdit(paymentId) {
    const record = appState.payments.find(p => p.id === paymentId);
    if (!record) return;

    editingPaymentId = record.id;
    document.getElementById('paymentModalKicker').textContent = 'Edit Invoice Record';
    document.getElementById('paymentModalTitle').textContent = 'Edit Payment';

    paymentDateInput.value = record.date || toDateKey(today);
    paymentDaysInput.value = record.days ?? 0;
    paymentAmountInput.value = record.amount ?? 0;
    paymentMemoInput.value = record.memo || '';
    deletePaymentBtn.classList.remove('hidden');

    showModal(paymentModal);
  }

  function closePaymentModal() {
    hideModal(paymentModal);
    editingPaymentId = null;
  }

  function savePaymentRecord() {
    const dateVal = paymentDateInput.value || toDateKey(today);
    const daysVal = Math.max(0, parseFloat(paymentDaysInput.value) || 0);
    const amountVal = Math.max(0, parseFloat(paymentAmountInput.value) || 0);
    const memoVal = (paymentMemoInput.value || '').trim();

    if (editingPaymentId) {
      const idx = appState.payments.findIndex(p => p.id === editingPaymentId);
      if (idx !== -1) {
        appState.payments[idx] = {
          ...appState.payments[idx],
          date: dateVal,
          days: daysVal,
          amount: amountVal,
          memo: memoVal
        };
      }
      showToast('Payment updated');
    } else {
      appState.payments.push({
        id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: dateVal,
        days: daysVal,
        amount: amountVal,
        memo: memoVal
      });
      showToast('Payment logged');
    }

    hapticSuccess();
    saveState();
    closePaymentModal();
    renderAll();
  }

  function deletePaymentRecord() {
    if (!editingPaymentId) return;
    hapticWarning();
    appState.payments = appState.payments.filter(p => p.id !== editingPaymentId);
    saveState();
    closePaymentModal();
    renderAll();
    showToast('Payment deleted');
  }

  // =====================================================================
  // MODAL 2: Rates & Colors Settings
  // =====================================================================
  const ratesModal = document.getElementById('ratesModal');
  const rate1Input = document.getElementById('rate1Input');
  const color1Picker = document.getElementById('color1Picker');
  const rate2Input = document.getElementById('rate2Input');
  const color2Picker = document.getElementById('color2Picker');
  const previewBadge1 = document.getElementById('previewBadge1');
  const previewBadge2 = document.getElementById('previewBadge2');

  function updateRatesPreview() {
    const p1 = Math.max(0, parseFloat(rate1Input.value) || 0);
    const c1 = color1Picker.value;
    previewBadge1.textContent = formatCurrency(p1);
    previewBadge1.style.backgroundColor = c1;
    previewBadge1.style.color = getContrastingTextColor(c1);

    const p2 = Math.max(0, parseFloat(rate2Input.value) || 0);
    const c2 = color2Picker.value;
    previewBadge2.textContent = formatCurrency(p2);
    previewBadge2.style.backgroundColor = c2;
    previewBadge2.style.color = getContrastingTextColor(c2);

    document.querySelectorAll('#swatches1Container button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.color.toLowerCase() === c1.toLowerCase());
    });
    document.querySelectorAll('#swatches2Container button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.color.toLowerCase() === c2.toLowerCase());
    });
  }

  function buildSwatchButtons(containerId, palette, targetPicker) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    palette.forEach(hex => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.color = hex;
      btn.className = 'swatch-circle';
      btn.style.backgroundColor = hex;
      btn.setAttribute('aria-label', `Select color ${hex}`);
      btn.addEventListener('click', () => {
        hapticTap();
        targetPicker.value = hex;
        updateRatesPreview();
      });
      container.appendChild(btn);
    });
  }

  function openRatesModal() {
    hapticTap();
    rate1Input.value = appState.stateConfig[1].price;
    color1Picker.value = appState.stateConfig[1].color;
    rate2Input.value = appState.stateConfig[2].price;
    color2Picker.value = appState.stateConfig[2].color;
    updateRatesPreview();
    showModal(ratesModal);
  }

  function saveRates() {
    appState.stateConfig[1] = {
      price: Math.max(0, parseFloat(rate1Input.value) || 0),
      color: color1Picker.value || DEFAULT_STATE_CONFIG[1].color
    };
    appState.stateConfig[2] = {
      price: Math.max(0, parseFloat(rate2Input.value) || 0),
      color: color2Picker.value || DEFAULT_STATE_CONFIG[2].color
    };
    hapticSuccess();
    saveState();
    hideModal(ratesModal);
    renderAll();
    showToast('Rates & colors saved');
  }

  // =====================================================================
  // MODAL 3: Day Note Editor
  // =====================================================================
  const noteModal = document.getElementById('noteModal');
  const noteTextarea = document.getElementById('noteTextarea');

  function openNoteModal(dateKey) {
    editingNoteDateKey = dateKey;
    document.getElementById('noteModalDateTitle').textContent = formatReadableDate(dateKey);
    noteTextarea.value = getDayData(dateKey).note || '';
    showModal(noteModal);
  }

  function saveNote() {
    if (!editingNoteDateKey) return;
    const text = noteTextarea.value.trim();
    const existing = getDayData(editingNoteDateKey);

    if (text === '' && existing.status === 0) {
      delete appState.days[editingNoteDateKey];
    } else {
      appState.days[editingNoteDateKey] = {
        status: existing.status,
        note: text
      };
    }

    hapticSuccess();
    saveState();
    hideModal(noteModal);
    editingNoteDateKey = null;
    renderAll();
  }

  function clearNote() {
    if (!editingNoteDateKey) return;
    const existing = getDayData(editingNoteDateKey);

    if (existing.status === 0) {
      delete appState.days[editingNoteDateKey];
    } else {
      appState.days[editingNoteDateKey] = {
        status: existing.status,
        note: ''
      };
    }

    hapticWarning();
    saveState();
    hideModal(noteModal);
    editingNoteDateKey = null;
    renderAll();
  }

  // =====================================================================
  // MODAL 4: Pay Period Cycle Settings
  // =====================================================================
  const cycleModal = document.getElementById('cycleModal');
  const anchorDateInput = document.getElementById('anchorDateInput');
  const periodLengthInput = document.getElementById('periodLengthInput');

  function highlightActivePeriodPreset(val) {
    const num = parseInt(val, 10);
    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.days, 10) === num);
    });
  }

  function openCycleModal() {
    hapticTap();
    anchorDateInput.value = appState.anchorDate;
    periodLengthInput.value = appState.periodLength;
    highlightActivePeriodPreset(appState.periodLength);
    showModal(cycleModal);
  }

  function saveCycleSettings() {
    if (anchorDateInput.value) {
      appState.anchorDate = anchorDateInput.value;
    }
    appState.periodLength = clampPeriodLength(periodLengthInput.value);
    hapticSuccess();
    saveState();

    const anchorObj = fromDateKey(appState.anchorDate);
    const referenceDate = (viewYear === today.getFullYear() && viewMonth === today.getMonth())
      ? today
      : new Date(viewYear, viewMonth, 1);
    activePeriodStart = getPeriodStartForDate(referenceDate, anchorObj, appState.periodLength);
    hideModal(cycleModal);
    renderAll();
    showToast('Cycle updated');
  }

  // =====================================================================
  // MODAL 5: Backup, Restore & CSV Export
  // =====================================================================
  const backupModal = document.getElementById('backupModal');
  const restoreFileInput = document.getElementById('restoreFileInput');

  async function handleExportInvoicesCsv() {
    const sorted = [...appState.payments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const rows = [
      ['Date', 'Days Covered', 'Amount ($)', 'Memo']
    ];
    sorted.forEach(p => {
      rows.push([
        p.date || '',
        Number(p.days) || 0,
        (Number(p.amount) || 0).toFixed(2),
        p.memo || ''
      ]);
    });
    const csv = rows.map(r => r.map(escapeCsvCell).join(',')).join('\n');
    const stamp = toDateKey(today);
    try {
      await exportTextFile({
        filename: `daycare-invoices-${stamp}.csv`,
        content: csv,
        mimeType: 'text/csv;charset=utf-8',
        title: 'Daycare Payment Invoices',
        dialogTitle: 'Export Payment Invoices CSV'
      });
      hapticSuccess();
      showToast('Invoices CSV exported');
    } catch (_) {
      showToast('Export canceled');
    }
  }

  async function handleExportAttendanceCsv() {
    const keys = Object.keys(appState.days).sort();
    const rows = [
      ['Date', 'Tier', 'Rate ($)', 'Note']
    ];
    keys.forEach(key => {
      const entry = appState.days[key];
      if (!entry) return;
      const tier = entry.status === 1 ? 'Tier 1' : entry.status === 2 ? 'Tier 2' : 'Off';
      const rate = getDayValue(entry.status);
      if (entry.status > 0 || (entry.note && entry.note.trim())) {
        rows.push([key, tier, Number(rate).toFixed(2), entry.note || '']);
      }
    });
    const csv = rows.map(r => r.map(escapeCsvCell).join(',')).join('\n');
    const stamp = toDateKey(today);
    try {
      await exportTextFile({
        filename: `daycare-attendance-${stamp}.csv`,
        content: csv,
        mimeType: 'text/csv;charset=utf-8',
        title: 'Daycare Attendance Log',
        dialogTitle: 'Export Attendance CSV'
      });
      hapticSuccess();
      showToast('Attendance CSV exported');
    } catch (_) {
      showToast('Export canceled');
    }
  }

  async function handleExportBackupJson() {
    const payload = {
      app: 'Daycare Tracker',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: appState
    };
    const stamp = toDateKey(today);
    try {
      await exportTextFile({
        filename: `daycare-tracker-backup-${stamp}.json`,
        content: JSON.stringify(payload, null, 2),
        mimeType: 'application/json;charset=utf-8',
        title: 'Daycare Tracker Backup',
        dialogTitle: 'Save or Share Backup'
      });
      hapticSuccess();
      showToast('Backup file ready');
    } catch (_) {
      showToast('Backup canceled');
    }
  }

  function handleRestoreFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawObj = JSON.parse(String(reader.result || ''));
        const candidate = rawObj && rawObj.data && typeof rawObj.data === 'object' ? rawObj.data : rawObj;
        if (!candidate || typeof candidate !== 'object' || (!candidate.days && !candidate.payments)) {
          hapticWarning();
          showToast('Invalid backup file');
          return;
        }
        applyParsedState(candidate);
        if (!appState.anchorDate) {
          appState.anchorDate = toDateKey(getMondayOfWeek(today));
        }
        saveState();
        applyTheme();
        activePeriodStart = getPeriodStartForDate(today, fromDateKey(appState.anchorDate), appState.periodLength);
        hideModal(backupModal);
        renderAll();
        hapticSuccess();
        showToast('Backup restored');
      } catch (_) {
        hapticWarning();
        showToast('Could not read backup');
      }
    };
    reader.readAsText(file);
  }

  // =====================================================================
  // Event Listeners
  // =====================================================================
  document.getElementById('tabCalendarBtn').addEventListener('click', () => switchTab('calendar'));
  document.getElementById('tabInvoicesBtn').addEventListener('click', () => switchTab('invoices'));

  // Pay Period Navigation
  document.getElementById('prevPeriodBtn').addEventListener('click', () => {
    hapticTap();
    activePeriodStart = addDays(activePeriodStart, -clampPeriodLength(appState.periodLength));
    viewYear = activePeriodStart.getFullYear();
    viewMonth = activePeriodStart.getMonth();
    renderAll();
  });

  document.getElementById('nextPeriodBtn').addEventListener('click', () => {
    hapticTap();
    activePeriodStart = addDays(activePeriodStart, clampPeriodLength(appState.periodLength));
    viewYear = activePeriodStart.getFullYear();
    viewMonth = activePeriodStart.getMonth();
    renderAll();
  });

  // Month Navigation
  document.getElementById('prevMonthBtn').addEventListener('click', () => {
    hapticTap();
    viewMonth--;
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderAll();
  });

  document.getElementById('nextMonthBtn').addEventListener('click', () => {
    hapticTap();
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    renderAll();
  });

  document.getElementById('todayBtn').addEventListener('click', () => {
    hapticTap();
    today = new Date();
    today.setHours(0, 0, 0, 0);
    viewYear = today.getFullYear();
    viewMonth = today.getMonth();
    activePeriodStart = getPeriodStartForDate(today, fromDateKey(appState.anchorDate), appState.periodLength);
    renderAll();
  });

  // Theme Toggle
  document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);

  // Invoices Tab Controls
  document.getElementById('newInvoiceBtn').addEventListener('click', () => {
    hapticTap();
    openPaymentModalForDate(toDateKey(today));
  });
  document.getElementById('invoiceSearchInput').addEventListener('input', renderInvoicesView);
  document.getElementById('invoiceDateFilter').addEventListener('change', renderInvoicesView);
  document.getElementById('clearSearchBtn').addEventListener('click', () => {
    document.getElementById('invoiceSearchInput').value = '';
    document.getElementById('invoiceDateFilter').value = '';
    renderInvoicesView();
  });

  // Payment Modal Controls
  document.getElementById('closePaymentModalBtn').addEventListener('click', closePaymentModal);
  document.getElementById('cancelPaymentBtn').addEventListener('click', closePaymentModal);
  document.getElementById('savePaymentBtn').addEventListener('click', savePaymentRecord);
  document.getElementById('deletePaymentBtn').addEventListener('click', deletePaymentRecord);
  paymentModal.addEventListener('close', () => { editingPaymentId = null; });

  // Rates Modal Controls
  document.getElementById('openRatesModalBtn').addEventListener('click', openRatesModal);
  document.getElementById('legendEditRatesBtn').addEventListener('click', openRatesModal);
  document.getElementById('closeRatesModalBtn').addEventListener('click', () => hideModal(ratesModal));
  document.getElementById('cancelRatesBtn').addEventListener('click', () => hideModal(ratesModal));
  document.getElementById('saveRatesBtn').addEventListener('click', saveRates);
  document.getElementById('resetRatesBtn').addEventListener('click', () => {
    hapticTap();
    rate1Input.value = DEFAULT_STATE_CONFIG[1].price;
    color1Picker.value = DEFAULT_STATE_CONFIG[1].color;
    rate2Input.value = DEFAULT_STATE_CONFIG[2].price;
    color2Picker.value = DEFAULT_STATE_CONFIG[2].color;
    updateRatesPreview();
  });
  rate1Input.addEventListener('input', updateRatesPreview);
  color1Picker.addEventListener('input', updateRatesPreview);
  rate2Input.addEventListener('input', updateRatesPreview);
  color2Picker.addEventListener('input', updateRatesPreview);

  // Note Modal Controls
  document.getElementById('closeNoteModalBtn').addEventListener('click', () => hideModal(noteModal));
  document.getElementById('cancelNoteBtn').addEventListener('click', () => hideModal(noteModal));
  document.getElementById('saveNoteBtn').addEventListener('click', saveNote);
  document.getElementById('clearNoteBtn').addEventListener('click', clearNote);
  noteModal.addEventListener('close', () => { editingNoteDateKey = null; });

  // Cycle Modal Controls
  document.getElementById('openCycleModalBtn').addEventListener('click', openCycleModal);
  document.getElementById('closeCycleModalBtn').addEventListener('click', () => hideModal(cycleModal));
  document.getElementById('cancelCycleBtn').addEventListener('click', () => hideModal(cycleModal));
  document.getElementById('saveCycleBtn').addEventListener('click', saveCycleSettings);
  document.getElementById('decreasePeriodLenBtn').addEventListener('click', () => {
    hapticTap();
    const nextVal = clampPeriodLength((parseInt(periodLengthInput.value, 10) || DEFAULT_PERIOD_LENGTH) - 1);
    periodLengthInput.value = nextVal;
    highlightActivePeriodPreset(nextVal);
  });
  document.getElementById('increasePeriodLenBtn').addEventListener('click', () => {
    hapticTap();
    const nextVal = clampPeriodLength((parseInt(periodLengthInput.value, 10) || DEFAULT_PERIOD_LENGTH) + 1);
    periodLengthInput.value = nextVal;
    highlightActivePeriodPreset(nextVal);
  });
  periodLengthInput.addEventListener('input', () => highlightActivePeriodPreset(periodLengthInput.value));
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hapticTap();
      const days = clampPeriodLength(btn.dataset.days);
      periodLengthInput.value = days;
      highlightActivePeriodPreset(days);
    });
  });

  // Backup & Export Modal Controls
  document.getElementById('openBackupModalBtn').addEventListener('click', () => {
    hapticTap();
    showModal(backupModal);
  });
  document.getElementById('closeBackupModalBtn').addEventListener('click', () => hideModal(backupModal));
  document.getElementById('doneBackupBtn').addEventListener('click', () => hideModal(backupModal));
  document.getElementById('exportInvoicesCsvBtn').addEventListener('click', handleExportInvoicesCsv);
  document.getElementById('exportAttendanceCsvBtn').addEventListener('click', handleExportAttendanceCsv);
  document.getElementById('exportBackupJsonBtn').addEventListener('click', handleExportBackupJson);
  document.getElementById('restoreBackupBtn').addEventListener('click', () => {
    restoreFileInput.value = '';
    restoreFileInput.click();
  });
  restoreFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleRestoreFile(file);
  });

  // =====================================================================
  // PWA Service Worker & Web Install / Android APK Controls
  // =====================================================================
  const installModal = document.getElementById('installModal');
  const installBanner = document.getElementById('installBanner');
  const openInstallFromBackupBtn = document.getElementById('openInstallFromBackupBtn');
  const triggerPwaInstallBtn = document.getElementById('triggerPwaInstallBtn');
  const INSTALL_DISMISSED_KEY = 'daycare_install_banner_dismissed';

  const isStandalonePwa =
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (typeof window !== 'undefined' && window.navigator && window.navigator.standalone === true);

  let deferredInstallPrompt = null;

  function initPwaWebFeatures() {
    if (isNative) return;

    // Register offline Service Worker on web
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    if (isStandalonePwa) return;

    // Show backup modal link & banner (unless user previously dismissed banner)
    if (openInstallFromBackupBtn) {
      openInstallFromBackupBtn.classList.remove('hidden');
    }

    let bannerDismissed = false;
    try {
      bannerDismissed = window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
    } catch (_) {}

    if (installBanner && !bannerDismissed) {
      installBanner.classList.remove('hidden');
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (triggerPwaInstallBtn) {
        triggerPwaInstallBtn.classList.remove('hidden');
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBanner) installBanner.classList.add('hidden');
      if (triggerPwaInstallBtn) triggerPwaInstallBtn.classList.add('hidden');
      if (openInstallFromBackupBtn) openInstallFromBackupBtn.classList.add('hidden');
      hideModal(installModal);
      showToast('App installed on device');
    });
  }

  document.getElementById('openInstallBannerBtn')?.addEventListener('click', () => {
    showModal(installModal);
  });

  document.getElementById('dismissInstallBannerBtn')?.addEventListener('click', () => {
    if (installBanner) installBanner.classList.add('hidden');
    try {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    } catch (_) {}
  });

  openInstallFromBackupBtn?.addEventListener('click', () => {
    hideModal(backupModal);
    showModal(installModal);
  });

  document.getElementById('closeInstallModalBtn')?.addEventListener('click', () => hideModal(installModal));
  document.getElementById('doneInstallBtn')?.addEventListener('click', () => hideModal(installModal));

  triggerPwaInstallBtn?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    triggerPwaInstallBtn.classList.add('hidden');
    if (choice && choice.outcome === 'accepted') {
      hideModal(installModal);
    }
  });

  // Native Android Hardware Back Button Handling
  registerNativeBackButton(() => {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) {
      openDialog.close();
      return true;
    }
    if (activeTab === 'invoices') {
      switchTab('calendar');
      return true;
    }
    return false;
  });

  // Sync all Support / Tip links to central SUPPORT_URL
  document.querySelectorAll('[data-support-link]').forEach(link => {
    link.setAttribute('href', SUPPORT_URL);
    link.addEventListener('click', () => hapticTap());
  });

  // Init
  buildSwatchButtons('swatches1Container', SWATCH_PALETTE_1, color1Picker);
  buildSwatchButtons('swatches2Container', SWATCH_PALETTE_2, color2Picker);
  await loadState();
  renderAll();
  initPwaWebFeatures();
  await hideNativeSplash();
});
