#!/usr/bin/env python3
"""
Asset preparation pipeline for Empire Wars.
- Resizes 1024x1024 raw assets from Google Drive to crisp web-ready 192x192 sprites.
- Normalizes the 2.5D front-angled perspective modular wall & gate pieces so every piece
  remains 100% upright (never rotating front-facing stone masonry 90° or 180° upside-down!)
  with pixel-aligned horizontal arms (y = 376..677) and vertical walkways (x = 419..604).
- Gently blends the outer grass rim of land terrain .jpg tiles so adjacent tiles join seamlessly.
"""
from PIL import Image, ImageDraw
import os
import sys
import glob

RAW_DIR = "/home/antigravity/empire-wars/assets/raw"
OUT_DIR = "/home/antigravity/empire-wars/assets/sprites"
SIZE = 192


def save_optimized_png(im_rgba: Image.Image, out_path: str):
    """Quantize RGBA sprite to 256-color palette with alpha for fast mobile & web loading."""
    resized = im_rgba.convert("RGBA").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    quant = resized.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
    quant.save(out_path, optimize=True)


def make_seamless_land(im_rgb: Image.Image, target_size: int = SIZE) -> Image.Image:
    """Resize land tile and softly blend outer grass rim toward uniform meadow green so tiles join seamlessly."""
    im = im_rgb.convert("RGB").resize((target_size, target_size), Image.Resampling.LANCZOS)
    px = im.load()
    bg_r, bg_g, bg_b = 148, 204, 62
    margin = max(6, int(target_size * 8 / 256))
    for y in range(target_size):
        dy = min(y, target_size - 1 - y)
        for x in range(target_size):
            dx = min(x, target_size - 1 - x)
            d = min(dx, dy)
            if d < margin:
                t = (1.0 - d / margin) * 0.38
                r, g, b = px[x, y]
                px[x, y] = (
                    int(r * (1 - t) + bg_r * t),
                    int(g * (1 - t) + bg_g * t),
                    int(b * (1 - t) + bg_b * t),
                )
    return im


def alpha_blend_vertical(top_img: Image.Image, bot_img: Image.Image, y_start: int, y_end: int) -> Image.Image:
    """Crossfades top_img into bot_img vertically between y_start and y_end."""
    out = top_img.copy()
    tp = out.load()
    bp = bot_img.load()
    span = max(1, y_end - y_start)
    for y in range(y_start, 1024):
        t = 1.0 if y >= y_end else (y - y_start) / span
        for x in range(1024):
            r1, g1, b1, a1 = tp[x, y]
            r2, g2, b2, a2 = bp[x, y]
            tp[x, y] = (
                int(r1 * (1 - t) + r2 * t),
                int(g1 * (1 - t) + g2 * t),
                int(b1 * (1 - t) + b2 * t),
                int(a1 * (1 - t) + a2 * t),
            )
    return out


def normalize_walls():
    """
    Canonical 1024x1024 2.5D Wall Seam Coordinates (anchored to building_wall_cross.png):
    - Horizontal arm Y-span (at x=0 & x=1023): merlon top y=376, crenel y=399, stone base y=677 (height 301px)
    - Vertical walkway X-span (at y=0 & y=1023): outer merlons x=419..604 (width 185px, center 511.5)
    - Central square tower X-span: x=374..648 (width 274px, center 511)
    """
    # 1. Cross (N+E+S+W, mask 15): extend top 70px cleanly from North walkway (y=136..206) so y=0 has zero gap
    cross_raw = Image.open(os.path.join(RAW_DIR, "building_wall_cross.png")).convert("RGBA")
    c_fixed = cross_raw.copy()
    north_ext = cross_raw.crop((350, 132, 675, 222))  # 90px tall clean walkway slice
    c_fixed.paste((0, 0, 0, 0), (350, 0, 675, 72))
    c_fixed.paste(north_ext.crop((0, 0, 325, 72)), (350, 0))
    # Soft 18px blend at y=60..78
    cp = c_fixed.load()
    rp = cross_raw.load()
    for y in range(56, 76):
        t = (y - 56) / 20.0
        for x in range(360, 665):
            r1, g1, b1, a1 = cp[x, y]
            r2, g2, b2, a2 = rp[x, y]
            cp[x, y] = (
                int(r1 * (1 - t) + r2 * t),
                int(g1 * (1 - t) + g2 * t),
                int(b1 * (1 - t) + b2 * t),
                int(a1 * (1 - t) + a2 * t),
            )
    save_optimized_png(c_fixed, os.path.join(OUT_DIR, "building_wall_cross.png"))

    # 2. Straight Horizontal Wall (E+W, masks 0, 2, 8, 10): raw y=298..746 (448px) -> y=376..677 (301px)
    straight_raw = Image.open(os.path.join(RAW_DIR, "building_wall_straight.png")).convert("RGBA")
    sy_st = 301.0 / 448.0
    st_scaled = straight_raw.resize((1024, round(1024 * sy_st)), Image.Resampling.LANCZOS)
    st_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    st_fixed.paste(st_scaled, (0, round(376 - 298 * sy_st)))
    save_optimized_png(st_fixed, os.path.join(OUT_DIR, "building_wall_straight.png"))

    # 3. Horizontal Gates (E+W): raw side walls y=367..703 (336px) -> y=376..677 (301px)
    gate_norm = {}
    for g_name in ["building_wall_gate_closed.png", "building_wall_gate_open.png"]:
        g_raw = Image.open(os.path.join(RAW_DIR, g_name)).convert("RGBA")
        sy_g = 301.0 / 336.0
        g_scaled = g_raw.resize((1024, round(1024 * sy_g)), Image.Resampling.LANCZOS)
        g_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        g_fixed.paste(g_scaled, (0, round(376 - 367 * sy_g)))
        gate_norm[g_name] = g_fixed
        save_optimized_png(g_fixed, os.path.join(OUT_DIR, g_name))

    # 4. Vertical Walls:
    #    - building_wall_vertical.png: has 2.5D south masonry cliff face (used when NO wall/gate directly South)
    #    - building_wall_vertical_cont.png: continuous crenelated walkway y=0..1024 (used when continuing South)
    vert_raw = Image.open(os.path.join(RAW_DIR, "building_wall_vertical.png")).convert("RGBA")
    sx_v = 185.0 / 283.0
    vw = round(1024 * sx_v)
    v_scaled = vert_raw.resize((vw, 1024), Image.Resampling.LANCZOS)
    v_cap = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    v_ox = round(511.5 - 511.5 * sx_v)
    v_cap.paste(v_scaled, (v_ox, 0))
    # Extend top y=0..105 using clean walkway slice from y=150..265 so northern connection has zero gap
    v_top_slice = v_cap.crop((380, 150, 645, 265))
    v_cap.paste((0, 0, 0, 0), (380, 0, 645, 105))
    v_cap.paste(v_top_slice.crop((0, 0, 265, 105)), (380, 0))
    vp = v_cap.load()
    v_orig = v_cap.copy().load()
    for y in range(88, 112):
        t = (y - 88) / 24.0
        for x in range(380, 645):
            r1, g1, b1, a1 = v_top_slice.getpixel((x - 380, min(114, y)))
            r2, g2, b2, a2 = v_orig[x, y]
            if y < 105:
                r2, g2, b2, a2 = v_cap.getpixel((x, y + 150))
            vp[x, y] = (
                int(r1 * (1 - t) + r2 * t),
                int(g1 * (1 - t) + g2 * t),
                int(b1 * (1 - t) + b2 * t),
                int(a1 * (1 - t) + a2 * t),
            )
    save_optimized_png(v_cap, os.path.join(OUT_DIR, "building_wall_vertical.png"))

    # Continuous vertical walkway: tile clean walkway band y=140..700 (560px) across y=0..1024
    walk_band = v_cap.crop((380, 140, 645, 700))  # 265 x 560
    v_cont = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    v_cont.paste(walk_band, (380, 0))
    v_cont.paste(walk_band.crop((0, 40, 265, 560)), (380, 520))
    # Crossfade y=520..556 between upper walk_band tail (y=520..556) and lower walk_band head
    vcp = v_cont.load()
    for y in range(520, 556):
        t = (y - 520) / 36.0
        for x in range(380, 645):
            r1, g1, b1, a1 = walk_band.getpixel((x - 380, y))
            r2, g2, b2, a2 = walk_band.getpixel((x - 380, 40 + (y - 520)))
            vcp[x, y] = (
                int(r1 * (1 - t) + r2 * t),
                int(g1 * (1 - t) + g2 * t),
                int(b1 * (1 - t) + b2 * t),
                int(a1 * (1 - t) + a2 * t),
            )
    save_optimized_png(v_cont, os.path.join(OUT_DIR, "building_wall_vertical_cont.png"))

    # 5. Corner SE (S+E, mask 6; mirrored horizontally in renderer for S+W, mask 12):
    #    Raw South arm x=383..556 (173px, center 469.5) -> x=419..604 (185px, center 511.5)
    #    Raw East arm y=371..683 (312px) -> y=376..677 (301px)
    wc_raw = Image.open(os.path.join(RAW_DIR, "building_wall_corner.png")).convert("RGBA")
    sx_c = 185.0 / 173.0
    sy_c = 301.0 / 312.0
    wc_s = wc_raw.resize((round(1024 * sx_c), round(1024 * sy_c)), Image.Resampling.LANCZOS)
    wc_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    ox_c = round(511.5 - 469.5 * sx_c)
    oy_c = round(376 - 371 * sy_c)
    wc_fixed.paste(wc_s, (ox_c, oy_c))
    # Smoothly blend bottom South walkway (y >= 880) into c_fixed's South walkway so y=1024 seam is identical
    wc_fixed = alpha_blend_vertical(wc_fixed, c_fixed, 860, 930)
    save_optimized_png(wc_fixed, os.path.join(OUT_DIR, "building_wall_corner.png"))

    # 6. T-Junction South (W+E+S, mask 14):
    #    Raw horizontal arm y=229..513 (284px) -> y=376..677 (301px), tower x=375..648
    wt_raw = Image.open(os.path.join(RAW_DIR, "building_wall_t.png")).convert("RGBA")
    sy_t = 301.0 / 284.0
    wt_s = wt_raw.resize((1024, round(1024 * sy_t)), Image.Resampling.LANCZOS)
    wt_fixed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    wt_fixed.paste(wt_s, (0, round(376 - 229 * sy_t)))
    # Blend South walkway (y >= 720) into c_fixed's continuous South walkway so no mid-wall cliff appears
    wt_fixed = alpha_blend_vertical(wt_fixed, c_fixed, 715, 765)
    save_optimized_png(wt_fixed, os.path.join(OUT_DIR, "building_wall_t.png"))

    # 7. T-Junction North (W+E+N, mask 11) — 100% upright 2.5D!
    #    Uses c_fixed's North walkway + central crenelated tower + West/East arms,
    #    and closes the southern tower front face cleanly with upright stone masonry (no South walkway!).
    wt_north = c_fixed.copy()
    wnp = wt_north.load()
    stp = st_fixed.load()
    # Erase everything below y=684 (South walkway)
    for y in range(685, 1024):
        for x in range(1024):
            wnp[x, y] = (0, 0, 0, 0)
    # Replace the South walkway opening on the front of the central tower (x=376..647, y=528..685)
    # with upright front stone courses from st_fixed, keeping the tower's slight protruding plinth!
    for y in range(520, 685):
        blend_t = min(1.0, max(0.0, (y - 520) / 18.0))
        src_y = min(676, max(490, y - 8))
        for x in range(374, 649):
            # Preserve left/right outer tower pilaster edges (x=374..404 and x=618..648) above y=678
            edge_dist = min(x - 374, 648 - x)
            sr, sg, sb, sa = stp[x, src_y]
            if sa < 128:
                sr, sg, sb, sa = stp[200, min(675, src_y)]
            # Subtle warm shadow & tower pilaster framing so the tower reads as a protruding 3D bastion
            shade = 0.94 if edge_dist > 26 else (0.82 if edge_dist < 7 else 1.03)
            if y >= 679:
                # Crisp dark stone base outline at bottom of tower plinth (y=679..684)
                tr, tg, tb, ta = int(sr * 0.48), int(sg * 0.48), int(sb * 0.48), 255
            elif y >= 666:
                tr, tg, tb, ta = int(sr * 0.84), int(sg * 0.84), int(sb * 0.84), 255
            else:
                tr = min(255, int(sr * shade))
                tg = min(255, int(sg * shade))
                tb = min(255, int(sb * shade))
                ta = 255
            r0, g0, b0, a0 = wnp[x, y]
            if edge_dist < 24 and y < 677 and a0 > 200:
                # Keep authentic tower pilaster stone pixels from cross!
                continue
            wnp[x, y] = (
                int(r0 * (1 - blend_t) + tr * blend_t),
                int(g0 * (1 - blend_t) + tg * blend_t),
                int(b0 * (1 - blend_t) + tb * blend_t),
                int(a0 * (1 - blend_t) + ta * blend_t),
            )
    save_optimized_png(wt_north, os.path.join(OUT_DIR, "building_wall_t_north.png"))

    # 8. Helper: remove West arm (x < 374) cleanly using wc_fixed's free-standing left tower edge!
    #    On wc_fixed, the tower's free-standing left edge sits around x ≈ 356; shifting that strip +18px aligns it to x=374!
    def strip_west_arm(src_im: Image.Image) -> Image.Image:
        out = src_im.copy()
        op = out.load()
        wcp = wc_fixed.load()
        for y in range(290, 715):
            for x in range(0, 396):
                if x < 370:
                    op[x, y] = (0, 0, 0, 0)
                else:
                    # Blend clean vertical left tower border from wc_fixed (shifted +18px) into tower interior at x=374..395
                    wx = max(0, min(1023, x - 18))
                    wr, wg, wb, wa = wcp[wx, y]
                    sr, sg, sb, sa = op[x, y]
                    if x < 380:
                        op[x, y] = (wr, wg, wb, wa) if wa > 32 else (0, 0, 0, 0)
                    else:
                        t = (x - 380) / 16.0
                        if wa > 32:
                            op[x, y] = (
                                int(wr * (1 - t) + sr * t),
                                int(wg * (1 - t) + sg * t),
                                int(wb * (1 - t) + sb * t),
                                int(wa * (1 - t) + sa * t),
                            )
        return out

    # Corner NE (N+E, mask 3; mirrored horizontally in renderer for N+W, mask 9)
    wc_ne = strip_west_arm(wt_north)
    save_optimized_png(wc_ne, os.path.join(OUT_DIR, "building_wall_corner_ne.png"))

    # T-Junction East (N+S+E, mask 7; mirrored horizontally in renderer for N+S+W, mask 13)
    wt_east = strip_west_arm(c_fixed)
    save_optimized_png(wt_east, os.path.join(OUT_DIR, "building_wall_t_east.png"))

    # 9. Upright 2.5D Vertical Gates (building_wall_gate_v_closed.png & building_wall_gate_v_open.png):
    #    Two upright 2.5D crenelated gatehouse towers straddling an East-West passage along a North-South walkway!
    gc_im = gate_norm["building_wall_gate_closed.png"]
    # Crop left upright gatehouse tower from normalized gate_closed: x=242..388 (146px), y=322..704 (382px)
    turret_raw = gc_im.crop((242, 322, 388, 704))
    turret = turret_raw.resize((216, 236), Image.Resampling.LANCZOS)  # spans x=404..620

    # Build Open Vertical Gate first:
    gv_open = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    # North walkway y=0..235 -> North gatehouse tower y=185..421 (upright front face at y=421 overlooking passage!)
    gv_open.paste(v_cont.crop((380, 0, 645, 235)), (380, 0))
    gv_open.paste(turret, (404, 185), turret)

    # South gatehouse tower y=596..832 with South walkway emerging smoothly from its center (preserving tower pilasters!)
    south_turret_overlay = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    south_turret_overlay.paste(v_cont.crop((380, 740, 645, 1024)), (380, 740))
    south_turret_overlay.paste(turret, (404, 596), turret)
    # Smoothly emerge the walkway center (x=422..601) from y=735..835 so walkway joins seamlessly
    stp_ov = south_turret_overlay.load()
    vcp_src = v_cont.load()
    for y in range(730, 836):
        t = min(1.0, max(0.0, (y - 730) / 52.0))
        for x in range(420, 604):
            r1, g1, b1, a1 = stp_ov[x, y]
            r2, g2, b2, a2 = vcp_src[x, y]
            stp_ov[x, y] = (
                int(r1 * (1 - t) + r2 * t),
                int(g1 * (1 - t) + g2 * t),
                int(b1 * (1 - t) + b2 * t),
                int(a1 * (1 - t) + a2 * t),
            )
    gv_open = Image.alpha_composite(gv_open, south_turret_overlay)

    # Subtle stone threshold curbing & swung-open timber door leaves tucked at y=418..444 and y=576..602
    draw_open = ImageDraw.Draw(gv_open)
    # Left & right low stone threshold sills across passage (y=418..600)
    draw_open.rectangle([438, 418, 452, 600], fill=(138, 132, 120, 175), outline=(72, 68, 62, 210))
    draw_open.rectangle([571, 418, 585, 600], fill=(138, 132, 120, 175), outline=(72, 68, 62, 210))
    # Tucked open oak door panels at North & South jambs
    draw_open.rectangle([460, 416, 563, 436], fill=(116, 77, 45, 245), outline=(54, 35, 20, 255), width=3)
    draw_open.rectangle([460, 582, 563, 602], fill=(116, 77, 45, 245), outline=(54, 35, 20, 255), width=3)
    save_optimized_png(gv_open, os.path.join(OUT_DIR, "building_wall_gate_v_open.png"))

    # Build Closed Vertical Gate: heavy oak double timber barrier + iron straps spanning y=412..604 between the towers!
    gv_closed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    gv_closed.paste(v_cont.crop((380, 0, 645, 255)), (380, 0))
    gv_closed.paste(turret, (404, 185), turret)

    # Sample authentic oak wood strip from gc_im's closed double doors (x=456..568, y=490..660)
    door_sample = gc_im.crop((456, 488, 568, 665)).resize((126, 198), Image.Resampling.LANCZOS)
    gv_closed.paste(door_sample, (449, 410), door_sample)
    draw_closed = ImageDraw.Draw(gv_closed)
    # Crisp dark timber outline, horizontal iron bands, and center double-leaf seam at y=509
    draw_closed.rectangle([449, 412, 574, 604], outline=(48, 32, 18, 255), width=4)
    draw_closed.line([451, 508, 572, 508], fill=(42, 28, 16, 255), width=5)
    for strap_y in [448, 486, 530, 568]:
        draw_closed.rectangle([452, strap_y, 571, strap_y + 8], fill=(68, 68, 72, 235), outline=(36, 36, 40, 255))

    # Composite South gatehouse tower IN FRONT of the bottom of the closed door (true 2.5D depth occlusion!)
    gv_closed = Image.alpha_composite(gv_closed, south_turret_overlay)
    save_optimized_png(gv_closed, os.path.join(OUT_DIR, "building_wall_gate_v_closed.png"))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    walls_only = "--walls-only" in sys.argv
    if not walls_only:
        for path in sorted(glob.glob(os.path.join(RAW_DIR, "*"))):
            name = os.path.basename(path)
            if name.startswith("building_wall_") or name.startswith("old_"):
                continue
            im = Image.open(path)
            if name.endswith(".jpg"):
                if name.startswith("terrain_water"):
                    im = im.convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
                else:
                    im = make_seamless_land(im, SIZE)
                im.save(os.path.join(OUT_DIR, name), quality=92, subsampling=0, optimize=True)
            else:
                save_optimized_png(im, os.path.join(OUT_DIR, name))

    normalize_walls()
    print(f"Prepared {len(os.listdir(OUT_DIR))} normalized sprites in {OUT_DIR}")


if __name__ == "__main__":
    main()
