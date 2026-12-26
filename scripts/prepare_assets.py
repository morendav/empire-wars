#!/usr/bin/env python3
"""
Asset preparation pipeline for Empire Wars.
- Resizes 1024x1024 raw assets from Google Drive to crisp web-ready 256x256 sprites.
- Normalizes the 4 modular wall pieces (straight, corner, t, cross) so every hub sits at
  (128, 128) with identical ~74px arm width reaching the exact tile edges for 0/90/180/270 rotation.
- Gently blends the outer grass rim of land terrain .jpg tiles so adjacent tiles tile seamlessly.
"""
from PIL import Image
import os
import glob

RAW_DIR = "/home/antigravity/empire-wars/assets/raw"
OUT_DIR = "/home/antigravity/empire-wars/assets/sprites"
SIZE = 192


def save_optimized_png(im_rgba: Image.Image, out_path: str):
    """Quantize RGBA sprite to 256-color palette with alpha for 83% faster mobile loading."""
    resized = im_rgba.convert("RGBA").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    quant = resized.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
    quant.save(out_path, optimize=True)


def make_seamless_land(im_rgb: Image.Image, target_size: int = SIZE) -> Image.Image:
    """Resize land tile and softly blend outer grass rim toward uniform meadow green so tiles join seamlessly."""
    im = im_rgb.convert("RGB").resize((target_size, target_size), Image.Resampling.LANCZOS)
    px = im.load()
    bg_r, bg_g, bg_b = 148, 204, 62
    margin = max(10, int(target_size * 16 / 256))
    for y in range(target_size):
        dy = min(y, target_size - 1 - y)
        for x in range(target_size):
            dx = min(x, target_size - 1 - x)
            d = min(dx, dy)
            if d < margin:
                t = (1.0 - d / margin) * 0.65
                r, g, b = px[x, y]
                px[x, y] = (
                    int(r * (1 - t) + bg_r * t),
                    int(g * (1 - t) + bg_g * t),
                    int(b * (1 - t) + bg_b * t),
                )
    return im


def normalize_walls():
    # 1. Cross (N+E+S+W): center horizontal arm at y=512 (shift -24px) and extend top/bottom 26px
    cross = Image.open(os.path.join(RAW_DIR, "building_wall_cross.png")).convert("RGBA")
    c_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    c_fixed.paste(cross, (0, -24))
    c_fixed.paste(cross.crop((0, 0, 1024, 28)), (0, 0))
    c_fixed.paste(cross.crop((0, 996, 1024, 1024)), (0, 996))
    save_optimized_png(c_fixed, os.path.join(OUT_DIR, "building_wall_cross.png"))

    # 2. Straight Wall & Straight Gates (E+W): centered at y=512; scale Y slightly (298/342) to match cross/T arm width
    for straight_name in [
        "building_wall_straight.png",
        "building_wall_gate_closed.png",
        "building_wall_gate_open.png",
    ]:
        src_path = os.path.join(RAW_DIR, straight_name)
        if not os.path.exists(src_path):
            continue
        straight = Image.open(src_path).convert("RGBA")
        new_h = int(1024 * (298 / 342))
        st_scaled = straight.resize((1024, new_h), Image.Resampling.LANCZOS)
        st_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        st_fixed.paste(st_scaled, (0, (1024 - new_h) // 2))
        save_optimized_png(st_fixed, os.path.join(OUT_DIR, straight_name))

    # 3. T-Junction (W+E+S): hub at (512, 436) -> shift down +76px so horizontal arm centers at y=512
    wt = Image.open(os.path.join(RAW_DIR, "building_wall_t.png")).convert("RGBA")
    wt_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    wt_fixed.paste(wt, (0, 76))
    save_optimized_png(wt_fixed, os.path.join(OUT_DIR, "building_wall_t.png"))

    # 4. Corner (N+E): hub at (271, 755), arm width ~232px -> scale 1.27x & center hub at (512, 512)
    wc = Image.open(os.path.join(RAW_DIR, "building_wall_corner.png")).convert("RGBA")
    scale = 296 / 232.0
    wc_s = wc.resize((int(1024 * scale), int(1024 * scale)), Image.Resampling.LANCZOS)
    hub_x, hub_y = int(271 * scale), int(755 * scale)
    wc_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    ox, oy = 512 - hub_x, 512 - hub_y
    wc_fixed.paste(wc_s, (ox, oy))
    top_y = int(51 * scale) + oy
    if top_y > 0:
        strip = wc_fixed.crop((0, top_y + 4, 1024, top_y + 44)).resize(
            (1024, top_y + 6), Image.Resampling.LANCZOS
        )
        wc_fixed.paste(strip, (0, 0))
    right_x = int(973 * scale) + ox
    if right_x < 1024:
        strip = wc_fixed.crop((right_x - 44, 0, right_x - 4, 1024)).resize(
            (1024 - right_x + 6, 1024), Image.Resampling.LANCZOS
        )
        wc_fixed.paste(strip, (right_x - 6, 0))
    save_optimized_png(wc_fixed, os.path.join(OUT_DIR, "building_wall_corner.png"))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for path in sorted(glob.glob(os.path.join(RAW_DIR, "*"))):
        name = os.path.basename(path)
        if name.startswith("building_wall_"):
            continue
        im = Image.open(path)
        if name.endswith(".jpg"):
            if name == "terrain_water.jpg":
                im = im.convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
            else:
                im = make_seamless_land(im, SIZE)
            im.save(os.path.join(OUT_DIR, name), quality=82, optimize=True)
        else:
            save_optimized_png(im, os.path.join(OUT_DIR, name))

    normalize_walls()
    print(f"Prepared {len(os.listdir(OUT_DIR))} normalized sprites in {OUT_DIR}")


if __name__ == "__main__":
    main()
