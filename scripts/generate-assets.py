#!/usr/bin/env python3
"""
Generates high-resolution, anti-aliased App Icons and Splash Screens for:
- Apple App Store & iOS Xcode project (AppIcon-512@2x.png opaque RGB + Splash.imageset)
- Google Play Store (512x512 hi-res icon) & Android adaptive/legacy mipmaps + splash drawables
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(ROOT, "assets")
os.makedirs(ASSETS_DIR, exist_ok=True)

EMERALD = (16, 185, 129, 255)       # #10b981
EMERALD_DARK = (5, 150, 105, 255)   # #059669
EMERALD_LIGHT = (52, 211, 153, 255) # #34d399
PINK = (244, 114, 182, 255)         # #f472b6
SLATE_LIGHT = (226, 232, 240, 255)  # #e2e8f0
SLATE_DARK = (15, 23, 42, 255)      # #0f172a
WHITE = (255, 255, 255, 255)


def render_calendar_emblem(size: int, with_background: bool = True, inset_ratio: float = 0.0) -> Image.Image:
    """Render the Daycare Tracker calendar icon with 4x supersampling for crisp edges."""
    scale = 4
    s = size * scale
    bg = EMERALD if with_background else (0, 0, 0, 0)
    img = Image.new("RGBA", (s, s), bg)
    draw = ImageDraw.Draw(img)

    # Compute coordinate transform into an inner 180x180 virtual canvas
    pad = s * inset_ratio
    inner = s - 2 * pad
    u = inner / 180.0

    def tx(x):
        return pad + x * u

    def ty(y):
        return pad + y * u

    # Subtle drop shadow behind calendar card
    shadow_offset = 4 * u
    draw.rounded_rectangle(
        [tx(28), ty(36) + shadow_offset, tx(152), ty(150) + shadow_offset],
        radius=22 * u,
        fill=(4, 120, 87, 90),
    )

    # White calendar card body
    draw.rounded_rectangle(
        [tx(28), ty(36), tx(152), ty(150)],
        radius=22 * u,
        fill=WHITE,
    )

    # Dark emerald calendar header bar (rounded top corners, clean bottom edge)
    draw.rounded_rectangle(
        [tx(28), ty(36), tx(152), ty(68)],
        radius=16 * u,
        fill=EMERALD_DARK,
    )
    draw.rectangle(
        [tx(28), ty(54), tx(152), ty(68)],
        fill=EMERALD_DARK,
    )

    # Calendar binder rings at top
    for cx in (58, 122):
        draw.rounded_rectangle(
            [tx(cx - 5), ty(25), tx(cx + 5), ty(48)],
            radius=5 * u,
            fill=WHITE,
        )
        draw.rounded_rectangle(
            [tx(cx - 3), ty(27), tx(cx + 3), ty(46)],
            radius=3 * u,
            fill=SLATE_LIGHT,
        )

    # 2x2 Day dots (pink $75, emerald $100, emerald $100, off $0)
    dots = [
        (62, 96, PINK),
        (118, 96, EMERALD_LIGHT),
        (62, 128, EMERALD_LIGHT),
        (118, 128, SLATE_LIGHT),
    ]
    r = 12 * u
    for cx, cy, color in dots:
        draw.ellipse([tx(cx) - r, ty(cy) - r, tx(cx) + r, ty(cy) + r], fill=color)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def render_round_icon(base_square: Image.Image) -> Image.Image:
    size = base_square.size[0]
    mask = Image.new("L", (size * 4, size * 4), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(base_square, (0, 0), mask)
    return out


def render_splash(width: int, height: int, emblem_1024: Image.Image) -> Image.Image:
    img = Image.new("RGB", (width, height), SLATE_DARK[:3])
    icon_size = max(128, int(min(width, height) * 0.28))

    # Rounded icon badge centered on dark slate background
    badge = emblem_1024.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (icon_size * 4, icon_size * 4), 0)
    d = ImageDraw.Draw(mask)
    radius = int(icon_size * 4 * 0.22)
    d.rounded_rectangle([0, 0, icon_size * 4 - 1, icon_size * 4 - 1], radius=radius, fill=255)
    mask = mask.resize((icon_size, icon_size), Image.Resampling.LANCZOS)

    x = (width - icon_size) // 2
    y = (height - icon_size) // 2
    img.paste(badge.convert("RGB"), (x, y), mask)
    return img


def main():
    print("Rendering master 1024x1024 app icon...")
    master_rgba = render_calendar_emblem(1024, with_background=True, inset_ratio=0.0)
    master_rgb = master_rgba.convert("RGB")
    master_rgb.save(os.path.join(ASSETS_DIR, "icon-1024.png"), "PNG")

    # Google Play Console 512x512 hi-res store icon
    master_rgb.resize((512, 512), Image.Resampling.LANCZOS).save(
        os.path.join(ASSETS_DIR, "play-store-icon-512.png"), "PNG"
    )

    # Adaptive icon foreground (padded inside safe zone 66% of 108dp canvas)
    fg_1024 = render_calendar_emblem(1024, with_background=False, inset_ratio=0.18)
    fg_1024.save(os.path.join(ASSETS_DIR, "icon-foreground.png"), "PNG")

    # 1. iOS AppIcon (universal 1024x1024 opaque RGB — Apple rejects alpha channels)
    ios_icon_path = os.path.join(
        ROOT, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset", "AppIcon-512@2x.png"
    )
    if os.path.exists(os.path.dirname(ios_icon_path)):
        master_rgb.save(ios_icon_path, "PNG")
        print(f"Wrote iOS AppIcon -> {ios_icon_path}")

    # 2. iOS Splash.imageset (2732x2732)
    ios_splash_dir = os.path.join(ROOT, "ios", "App", "App", "Assets.xcassets", "Splash.imageset")
    if os.path.exists(ios_splash_dir):
        splash_2732 = render_splash(2732, 2732, master_rgba)
        splash_2732.save(os.path.join(ASSETS_DIR, "splash-2732.png"), "PNG")
        for fname in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
            splash_2732.save(os.path.join(ios_splash_dir, fname), "PNG")
        print(f"Wrote iOS Splash images -> {ios_splash_dir}")

    # 3. Android Mipmap Icons
    android_res = os.path.join(ROOT, "android", "app", "src", "main", "res")
    mipmap_specs = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }
    for folder, (legacy_px, fg_px) in mipmap_specs.items():
        d = os.path.join(android_res, folder)
        if not os.path.exists(d):
            continue
        sq = master_rgba.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
        rd = render_round_icon(sq)
        fg = fg_1024.resize((fg_px, fg_px), Image.Resampling.LANCZOS)
        sq.save(os.path.join(d, "ic_launcher.png"), "PNG")
        rd.save(os.path.join(d, "ic_launcher_round.png"), "PNG")
        fg.save(os.path.join(d, "ic_launcher_foreground.png"), "PNG")
    print("Wrote Android mipmap icons (mdpi..xxxhdpi)")

    # 4. Android Splash Screens
    splash_specs = {
        "drawable": (480, 800),
        "drawable-port-mdpi": (320, 480),
        "drawable-port-hdpi": (480, 800),
        "drawable-port-xhdpi": (720, 1280),
        "drawable-port-xxhdpi": (960, 1600),
        "drawable-port-xxxhdpi": (1280, 1920),
        "drawable-land-mdpi": (480, 320),
        "drawable-land-hdpi": (800, 480),
        "drawable-land-xhdpi": (1280, 720),
        "drawable-land-xxhdpi": (1600, 960),
        "drawable-land-xxxhdpi": (1920, 1280),
    }
    for folder, (w, h) in splash_specs.items():
        d = os.path.join(android_res, folder)
        if not os.path.exists(d):
            continue
        render_splash(w, h, master_rgba).save(os.path.join(d, "splash.png"), "PNG")
    print("Wrote Android splash drawables (portrait & landscape)")

    # 5. Google Play Feature Graphic (1024x500)
    from PIL import ImageFont
    fw, fh = 1024, 500
    fg_img = Image.new("RGB", (fw, fh), (15, 23, 42))
    fg_draw = ImageDraw.Draw(fg_img)
    for y in range(fh):
        t = y / fh
        fg_draw.line([(0, y), (fw, y)], fill=(int(15 - 13 * t), int(23 - 17 * t), int(42 - 19 * t)))
    glow = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([30, 50, 430, 450], fill=(16, 185, 129, 32))
    gd.ellipse([75, 95, 385, 405], fill=(16, 185, 129, 45))
    fg_img = Image.alpha_composite(fg_img.convert("RGBA"), glow).convert("RGB")
    fg_draw = ImageDraw.Draw(fg_img)

    badge_size = 240
    badge = master_rgba.resize((badge_size, badge_size), Image.Resampling.LANCZOS)
    bmask = Image.new("L", (badge_size * 4, badge_size * 4), 0)
    ImageDraw.Draw(bmask).rounded_rectangle([0, 0, badge_size * 4 - 1, badge_size * 4 - 1], radius=badge_size, fill=255)
    bmask = bmask.resize((badge_size, badge_size), Image.Resampling.LANCZOS)
    fg_img.paste(badge.convert("RGB"), (110, 130), bmask)

    font_bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    font_reg = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    f_title = ImageFont.truetype(font_bold, 54) if os.path.exists(font_bold) else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_reg, 25) if os.path.exists(font_reg) else ImageFont.load_default()
    f_chip = ImageFont.truetype(font_bold, 18) if os.path.exists(font_bold) else ImageFont.load_default()

    fg_draw.text((400, 148), "Daycare Tracker", fill=(248, 250, 252), font=f_title)
    fg_draw.text((400, 224), "Attendance, Pay Periods & Invoices", fill=(148, 163, 184), font=f_sub)

    cx, cy = 400, 294
    for label, bg, fg in [
        ("100% Offline", (16, 185, 129), (2, 44, 34)),
        ("CSV Tax Export", (56, 189, 248), (12, 74, 110)),
        ("No Subscriptions", (244, 114, 182), (80, 7, 36)),
    ]:
        bbox = fg_draw.textbbox((0, 0), label, font=f_chip)
        pw = (bbox[2] - bbox[0]) + 24
        fg_draw.rounded_rectangle([cx, cy, cx + pw, cy + 40], radius=12, fill=bg)
        fg_draw.text((cx + 12, cy + 9), label, fill=fg, font=f_chip)
        cx += pw + 10
    fg_img.save(os.path.join(ASSETS_DIR, "play-store-feature-graphic-1024x500.png"), "PNG")
    print("Wrote Play Store feature graphic (1024x500)")


if __name__ == "__main__":
    main()
