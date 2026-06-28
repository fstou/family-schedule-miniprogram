from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


SIZE = 81
SCALE = 4
CANVAS = SIZE * SCALE

INACTIVE = "#A89E92"
ACTIVE = "#FF7A5C"
ACTIVE_DEEP = "#E85A3C"
ACTIVE_SOFT = "#FFF5F0"
TEXT = "#6B635A"


def s(value):
    return int(round(value * SCALE))


def rgba(hex_color, alpha=255):
    hex_color = hex_color.lstrip("#")
    return tuple(int(hex_color[i:i + 2], 16) for i in (0, 2, 4)) + (alpha,)


def new_icon():
    return Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))


def save_icon(image, path):
    image = image.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    image.save(path)


def draw_calendar(active=False):
    color = ACTIVE if active else INACTIVE
    deep = ACTIVE_DEEP if active else INACTIVE
    image = new_icon()
    draw = ImageDraw.Draw(image)

    if active:
        draw.rounded_rectangle(
            [s(14), s(14), s(67), s(70)],
            radius=s(14),
            fill=rgba(ACTIVE_SOFT, 235),
        )

    # Calendar card
    draw.rounded_rectangle(
        [s(17), s(18), s(64), s(66)],
        radius=s(8),
        outline=rgba(color),
        width=s(4),
    )
    draw.line([s(18), s(31), s(63), s(31)], fill=rgba(color), width=s(4))

    # Binding rings
    for x in (29, 52):
        draw.line([s(x), s(12), s(x), s(23)], fill=rgba(deep), width=s(4))
        draw.rounded_rectangle([s(x - 5), s(18), s(x + 5), s(24)], radius=s(3), fill=rgba(ACTIVE_SOFT if active else "#FFFFFF", 0))

    # Event rows: a dot and a short line, readable at tab size.
    rows = [(42, 28), (52, 44)]
    for y, x2 in rows:
        dot_color = deep if active else color
        draw.ellipse([s(26), s(y - 3), s(32), s(y + 3)], fill=rgba(dot_color))
        draw.rounded_rectangle([s(37), s(y - 2), s(x2 + 16), s(y + 2)], radius=s(2), fill=rgba(color))

    return image


def draw_heart(draw, cx, cy, color):
    # Tiny heart built from two circles and a lower diamond.
    draw.ellipse([s(cx - 6), s(cy - 5), s(cx), s(cy + 1)], fill=rgba(color))
    draw.ellipse([s(cx), s(cy - 5), s(cx + 6), s(cy + 1)], fill=rgba(color))
    draw.polygon(
        [(s(cx - 6), s(cy - 1)), (s(cx + 6), s(cy - 1)), (s(cx), s(cy + 8))],
        fill=rgba(color),
    )


def draw_family(active=False):
    color = ACTIVE if active else INACTIVE
    deep = ACTIVE_DEEP if active else INACTIVE
    image = new_icon()
    draw = ImageDraw.Draw(image)

    if active:
        draw.rounded_rectangle(
            [s(15), s(22), s(66), s(68)],
            radius=s(16),
            fill=rgba(ACTIVE_SOFT, 235),
        )

    # Roof with soft rounded stroke.
    draw.line(
        [s(15), s(39), s(40.5), s(17), s(66), s(39)],
        fill=rgba(color),
        width=s(5),
        joint="curve",
    )

    # House body
    draw.rounded_rectangle(
        [s(22), s(36), s(59), s(67)],
        radius=s(7),
        outline=rgba(color),
        width=s(4),
    )

    # Door and family window/heart.
    draw.rounded_rectangle(
        [s(33), s(49), s(42), s(67)],
        radius=s(4),
        outline=rgba(color),
        width=s(3),
    )
    draw.rounded_rectangle(
        [s(47), s(45), s(55), s(54)],
        radius=s(3),
        outline=rgba(color),
        width=s(3),
    )
    draw_heart(draw, 41, 38, deep)

    return image


def draw_profile(active=False):
    color = ACTIVE if active else INACTIVE
    deep = ACTIVE_DEEP if active else INACTIVE
    image = new_icon()
    draw = ImageDraw.Draw(image)

    if active:
        draw.ellipse([s(13), s(11), s(68), s(68)], fill=rgba(ACTIVE_SOFT, 235))

    # Outer personal center ring.
    draw.ellipse([s(15), s(13), s(66), s(68)], outline=rgba(color), width=s(4))

    # Head
    draw.ellipse([s(30), s(22), s(51), s(43)], outline=rgba(deep), width=s(4))

    # Shoulders
    draw.arc([s(23), s(40), s(58), s(73)], start=205, end=335, fill=rgba(color), width=s(5))
    draw.line([s(27), s(58), s(54), s(58)], fill=rgba(color), width=s(5))

    # Small personal badge; subtle enough not to be mistaken for an action.
    draw.ellipse([s(56), s(22), s(62), s(28)], fill=rgba(deep if active else color))

    return image


def build_preview(images_dir):
    names = [
        ("Schedule", "tab-schedule.png", "tab-schedule-active.png"),
        ("Family", "tab-family.png", "tab-family-active.png"),
        ("Profile", "tab-profile.png", "tab-profile-active.png"),
    ]
    preview = Image.new("RGBA", (620, 210), "#FAF6F0")
    draw = ImageDraw.Draw(preview)
    try:
        font = ImageFont.truetype("/System/Library/Fonts/PingFang.ttc", 22)
        small = ImageFont.truetype("/System/Library/Fonts/PingFang.ttc", 16)
    except Exception:
        font = ImageFont.load_default()
        small = ImageFont.load_default()

    x = 32
    for label, normal, active in names:
        draw.text((x, 18), label, fill=TEXT, font=font)
        normal_img = Image.open(images_dir / normal)
        active_img = Image.open(images_dir / active)
        preview.alpha_composite(normal_img.resize((64, 64), Image.Resampling.LANCZOS), (x, 62))
        preview.alpha_composite(active_img.resize((64, 64), Image.Resampling.LANCZOS), (x + 92, 62))
        draw.text((x, 142), "Normal", fill=INACTIVE, font=small)
        draw.text((x + 92, 142), "Active", fill=ACTIVE, font=small)
        x += 195

    preview.save(images_dir / "tab-icons-preview.png")


def main():
    root = Path(__file__).resolve().parent
    images_dir = root / "images"
    images_dir.mkdir(exist_ok=True)

    icons = {
        "tab-schedule.png": draw_calendar(False),
        "tab-schedule-active.png": draw_calendar(True),
        "tab-family.png": draw_family(False),
        "tab-family-active.png": draw_family(True),
        "tab-profile.png": draw_profile(False),
        "tab-profile-active.png": draw_profile(True),
    }
    for filename, image in icons.items():
        save_icon(image, images_dir / filename)
        print(f"created {images_dir / filename}")

    build_preview(images_dir)
    print(f"created {images_dir / 'tab-icons-preview.png'}")


if __name__ == "__main__":
    main()
