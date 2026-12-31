#!/usr/bin/env python3
"""
Captures high-resolution UI screenshots of Daycare Tracker with realistic sample data
and composes ready-to-upload screenshots for:
  - Apple App Store (6.7" / 6.9" Portrait: 1290x2796, opaque RGB PNG)
  - Google Play Store (Phone Portrait: 1080x1920, opaque RGB PNG)
  - Raw full-screen UI captures (assets/screenshots/raw/)
"""
import functools
import http.server
import json
import os
import socketserver
import threading
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST_DIR = os.path.join(ROOT, "dist")
SHOTS_DIR = os.path.join(ROOT, "assets", "screenshots")
RAW_DIR = os.path.join(SHOTS_DIR, "raw")
IOS_DIR = os.path.join(SHOTS_DIR, "app-store-1290x2796")
ANDROID_DIR = os.path.join(SHOTS_DIR, "google-play-1080x1920")

for d in (RAW_DIR, IOS_DIR, ANDROID_DIR):
    os.makedirs(d, exist_ok=True)

# Realistic sample parent data for December 2026 (plus November 2026 for Prev Month & YTD)
SAMPLE_STATE = {
    "days": {
        # November 2026 sample days (gives realistic Prev Month & YTD totals)
        "2026-11-02": {"status": 2, "note": ""},
        "2026-11-03": {"status": 2, "note": ""},
        "2026-11-04": {"status": 1, "note": "Half day — dentist"},
        "2026-11-05": {"status": 2, "note": ""},
        "2026-11-06": {"status": 2, "note": ""},
        "2026-11-09": {"status": 2, "note": ""},
        "2026-11-10": {"status": 2, "note": ""},
        "2026-11-12": {"status": 1, "note": "Early pickup 3:00pm"},
        "2026-11-13": {"status": 2, "note": ""},
        "2026-11-16": {"status": 2, "note": ""},
        "2026-11-17": {"status": 2, "note": ""},
        "2026-11-18": {"status": 2, "note": ""},
        "2026-11-19": {"status": 1, "note": ""},
        "2026-11-20": {"status": 2, "note": ""},
        "2026-11-23": {"status": 2, "note": ""},
        "2026-11-24": {"status": 1, "note": "Short day before holiday"},
        "2026-11-30": {"status": 2, "note": ""},
        # December 2026 sample days
        "2026-12-01": {"status": 2, "note": ""},
        "2026-12-02": {"status": 1, "note": "Early pickup 3:30pm"},
        "2026-12-03": {"status": 2, "note": ""},
        "2026-12-04": {"status": 2, "note": ""},
        "2026-12-07": {"status": 2, "note": ""},
        "2026-12-08": {"status": 1, "note": "Doctor checkup morning"},
        "2026-12-09": {"status": 2, "note": ""},
        "2026-12-10": {"status": 2, "note": ""},
        "2026-12-11": {"status": 2, "note": "Paid biweekly invoice"},
        "2026-12-14": {"status": 2, "note": ""},
        "2026-12-15": {"status": 2, "note": ""},
        "2026-12-16": {"status": 1, "note": "Winter party — half day"},
        "2026-12-17": {"status": 2, "note": ""},
        "2026-12-18": {"status": 2, "note": ""},
        "2026-12-21": {"status": 2, "note": ""},
        "2026-12-22": {"status": 1, "note": "Early pickup"},
        "2026-12-23": {"status": 1, "note": "Holiday Eve half day"},
        "2026-12-28": {"status": 2, "note": ""},
        "2026-12-29": {"status": 2, "note": ""},
        "2026-12-30": {"status": 1, "note": "Half day"},
    },
    "payments": [
        {
            "id": "pay_demo_4",
            "date": "2026-12-23",
            "days": 8,
            "amount": 725,
            "memo": "Venmo — Dec Period 2",
        },
        {
            "id": "pay_demo_3",
            "date": "2026-12-11",
            "days": 10,
            "amount": 950,
            "memo": "Zelle — Dec Period 1",
        },
        {
            "id": "pay_demo_2",
            "date": "2026-11-24",
            "days": 7,
            "amount": 650,
            "memo": "Venmo — Nov Period 2",
        },
        {
            "id": "pay_demo_1",
            "date": "2026-11-13",
            "days": 9,
            "amount": 850,
            "memo": "Check #1042 — Nov Period 1",
        },
    ],
    "anchorDate": "2026-12-14",
    "periodLength": 14,
    "darkMode": True,
    "stateConfig": {
        "1": {"price": 75, "color": "#f472b6"},
        "2": {"price": 100, "color": "#34d399"},
    },
}

SCREENS = [
    {
        "slug": "01-calendar-dark",
        "headline": "Tap-to-Track\nDaycare Attendance",
        "sub": "Color-coded daily rates & auto pay-period totals",
        "accent": (16, 185, 129),
    },
    {
        "slug": "02-invoices-dark",
        "headline": "Every Payment\nOrganized & Searchable",
        "sub": "Track days paid, amounts & payment methods",
        "accent": (56, 189, 248),
    },
    {
        "slug": "03-payment-modal",
        "headline": "Touch & Hold\nto Log Payments",
        "sub": "Auto-fills days & totals from your pay period",
        "accent": (99, 102, 241),
    },
    {
        "slug": "04-backup-export",
        "headline": "1-Tap CSV Export\nfor FSA & Taxes",
        "sub": "100% offline with full JSON backup & restore",
        "accent": (244, 114, 182),
    },
    {
        "slug": "05-calendar-light",
        "headline": "Clean Light &\nDark Modes",
        "sub": "Custom rates, colors, notes & flexible cycles",
        "accent": (16, 185, 129),
    },
]


def start_static_server(directory: str):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def capture_raw_screens(base_url: str):
    # Viewport 430x850 @ 3x -> 1290x2550 ultra-sharp Retina capture
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 430, "height": 850},
            device_scale_factor=3,
            color_scheme="dark",
        )
        page = context.new_page()

        # Pre-seed realistic localStorage state before app loads
        page.add_init_script(
            f"window.localStorage.setItem('daycare_tracker_v1', {json.dumps(json.dumps(SAMPLE_STATE))});"
        )
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_timeout(400)

        # 1. Calendar (Dark Mode)
        page.screenshot(path=os.path.join(RAW_DIR, "01-calendar-dark.png"))
        print("Captured 01-calendar-dark.png")

        # 2. Invoices Tab (Dark Mode)
        page.click("#tabInvoicesBtn")
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(RAW_DIR, "02-invoices-dark.png"))
        print("Captured 02-invoices-dark.png")

        # 3. Payment Modal (over Calendar)
        page.click("#tabCalendarBtn")
        page.wait_for_timeout(200)
        page.click("#tabInvoicesBtn")
        page.wait_for_timeout(150)
        page.click("#newInvoiceBtn")
        page.wait_for_timeout(250)
        page.fill("#paymentMemoInput", "Venmo — Dec Biweekly")
        page.wait_for_timeout(150)
        page.screenshot(path=os.path.join(RAW_DIR, "03-payment-modal.png"))
        print("Captured 03-payment-modal.png")
        page.click("#closePaymentModalBtn")
        page.wait_for_timeout(150)

        # 4. Backup & Export Modal
        page.click("#tabCalendarBtn")
        page.wait_for_timeout(150)
        page.click("#openBackupModalBtn")
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(RAW_DIR, "04-backup-export.png"))
        print("Captured 04-backup-export.png")
        page.click("#closeBackupModalBtn")
        page.wait_for_timeout(150)

        # 5. Calendar (Light Mode)
        page.click("#themeToggleBtn")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(RAW_DIR, "05-calendar-light.png"))
        print("Captured 05-calendar-light.png")

        browser.close()


def compose_store_frame(
    raw_path: str,
    out_path: str,
    target_w: int,
    target_h: int,
    headline: str,
    subtitle: str,
    accent_rgb: tuple,
):
    img = Image.new("RGB", (target_w, target_h), (9, 14, 28))
    draw = ImageDraw.Draw(img)

    # Vertical deep-slate gradient
    for y in range(target_h):
        t = y / target_h
        r = int(15 + (2 - 15) * t)
        g = int(23 + (6 - 23) * t)
        b = int(42 + (23 - 42) * t)
        draw.line([(0, y), (target_w, y)], fill=(r, g, b))

    # Soft radial accent glow near top center
    glow = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx = target_w // 2
    for radius, alpha in ((int(target_w * 0.62), 20), (int(target_w * 0.42), 28)):
        gd.ellipse(
            [cx - radius, int(target_h * 0.04) - radius // 2, cx + radius, int(target_h * 0.04) + radius],
            fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], alpha),
        )
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Typography scaled proportionally to target width
    scale = target_w / 1290.0
    font_bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    font_reg = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    f_head = ImageFont.truetype(font_bold, int(74 * scale)) if os.path.exists(font_bold) else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_reg, int(38 * scale)) if os.path.exists(font_reg) else ImageFont.load_default()

    # Draw centered multi-line headline
    top_y = int(target_h * 0.055)
    lines = headline.split("\n")
    curr_y = top_y
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=f_head)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        draw.text(((target_w - tw) // 2, curr_y), line, fill=(248, 250, 252), font=f_head)
        curr_y += int(th + 22 * scale)

    # Draw centered subtitle
    curr_y += int(14 * scale)
    sb = draw.textbbox((0, 0), subtitle, font=f_sub)
    sw = sb[2] - sb[0]
    sh = sb[3] - sb[1]
    draw.text(((target_w - sw) // 2, curr_y), subtitle, fill=(148, 163, 184), font=f_sub)

    # Compute phone mockup bounds filling bottom area cleanly
    phone_top = curr_y + sh + int(58 * scale)
    bottom_pad = int(target_h * 0.032)
    avail_h = target_h - phone_top - bottom_pad
    avail_w = int(target_w * 0.84)

    raw_img = Image.open(raw_path).convert("RGB")
    rw, rh = raw_img.size
    ratio = min(avail_w / rw, avail_h / rh)
    screen_w = int(rw * ratio)
    screen_h = int(rh * ratio)
    screen = raw_img.resize((screen_w, screen_h), Image.Resampling.LANCZOS)

    bezel = int(18 * scale)
    outer_w = screen_w + bezel * 2
    outer_h = screen_h + bezel * 2
    ox = (target_w - outer_w) // 2
    oy = phone_top + max(0, (avail_h - outer_h) // 2)

    # Drop shadow behind device frame
    shadow_layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    sd.rounded_rectangle(
        [ox - int(8 * scale), oy + int(18 * scale), ox + outer_w + int(8 * scale), oy + outer_h + int(28 * scale)],
        radius=int(64 * scale),
        fill=(0, 0, 0, 115),
    )
    img = Image.alpha_composite(img.convert("RGBA"), shadow_layer).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Sleek device bezel + subtle metallic rim
    draw.rounded_rectangle(
        [ox, oy, ox + outer_w, oy + outer_h],
        radius=int(58 * scale),
        fill=(30, 41, 59),
        outline=(71, 85, 105),
        width=max(2, int(3 * scale)),
    )

    # Rounded mask for inner app screen
    sx = ox + bezel
    sy = oy + bezel
    mask = Image.new("L", (screen_w * 2, screen_h * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, screen_w * 2 - 1, screen_h * 2 - 1],
        radius=int(44 * scale) * 2,
        fill=255,
    )
    mask = mask.resize((screen_w, screen_h), Image.Resampling.LANCZOS)
    img.paste(screen, (sx, sy), mask)

    img.save(out_path, "PNG")


def main():
    httpd, port = start_static_server(DIST_DIR)
    try:
        base_url = f"http://127.0.0.1:{port}/index.html"
        capture_raw_screens(base_url)
    finally:
        httpd.shutdown()

    for spec in SCREENS:
        raw_path = os.path.join(RAW_DIR, f"{spec['slug']}.png")
        ios_out = os.path.join(IOS_DIR, f"{spec['slug']}.png")
        android_out = os.path.join(ANDROID_DIR, f"{spec['slug']}.png")
        compose_store_frame(raw_path, ios_out, 1290, 2796, spec["headline"], spec["sub"], spec["accent"])
        compose_store_frame(raw_path, android_out, 1080, 1920, spec["headline"], spec["sub"], spec["accent"])
        print(f"Composed store frames -> {spec['slug']}.png (1290x2796 & 1080x1920)")


if __name__ == "__main__":
    main()
