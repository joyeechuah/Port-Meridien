"""Original Port Meridien Police Interceptor Cruiser generator ('police' archetype).

Footprint matched to PROF.sedan / TPROF.sedan / initCops() (js/cars.js, js/people.js):
  w = 1.82 m (half-w 0.91), wb = 1.42 m (axles z = +-1.42), tr = 0.86 m,
  rear = -2.38 m, front = +2.36 m, roof = 1.40 m, wr = 0.34 m.
"""

import math
import bpy
from vehicle_kit import (
    MeshBuilder,
    build_shared_materials,
    build_watertight_greenhouse,
    build_adaptive_zs,
    wheel_arch_height,
    fender_flare_amount,
    sample_section_xy,
    clamp,
    to_bl,
    lerp,
    smoothstep,
    SLOT_PAINT,
    SLOT_TRIM_BLK,
    SLOT_CARBON,
    SLOT_CHROME,
    SLOT_GRILLE,
    SLOT_LAMP_DARK,
    SLOT_DRL,
    SLOT_AMBER,
    SLOT_TAIL,
    SLOT_REVERSE,
    SLOT_LIVERY_BLU,
    SLOT_COP_RED,
    SLOT_COP_BLUE,
    SLOT_RUBBER,
    SLOT_INT_DARK,
)

WB = 1.42
WR = 0.34
TR = 0.86
Z_REAR = -2.36
Z_FRONT = 2.34
ARCH_PAD = 0.056


def _body_bounds(z):
    if z > 1.88:
        t = smoothstep(1.88, Z_FRONT, z)
        bot = 0.24 + 0.11 * (t ** 1.8)
        top = 0.84 - 0.11 * (t ** 1.65)
        hw = 0.89 - 0.16 * (t ** 1.9)
    elif z > 0.62:
        t = (z - 0.62) / (1.88 - 0.62)
        bot = 0.23 + 0.01 * t
        top = 0.94 - 0.10 * (t ** 1.1)
        hw = 0.91 - 0.02 * t
    elif z > -1.55:
        t = smoothstep(0.62, -1.55, z)
        bot = 0.23
        top = 0.94 + 0.04 * t
        hw = 0.91
    else:
        t = smoothstep(-1.55, Z_REAR, z)
        bot = 0.23 + 0.14 * (t ** 1.6)
        top = 0.98 - 0.048 * (t ** 1.3)
        hw = 0.91 - 0.13 * (t ** 1.85)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.018, flare_rear=0.022, arch_pad=ARCH_PAD)
    hw = min(0.94, hw)
    return bot, top, hw


def _cop_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.090) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.080, arch)) if arch > 0.0 else bot
    floor_x = min(hw * 0.74, TR - 0.34) if arch > 0.0 else hw * 0.74

    mid_flank = (1.0 - smoothstep(WB - WR - 0.12, WB - WR + 0.10, z)) * smoothstep(-WB + WR - 0.10, -WB + WR + 0.12, z)
    rock_in = 0.018 * mid_flank if arch <= 0.0 else 0.0
    dome = 0.018 * smoothstep(0.75, 1.35, z) * (1.0 - smoothstep(1.85, 2.25, z))

    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (floor_x, bot + 0.008),
        (hw * 0.92 - rock_in, sill_y + 0.018),
        (hw * 0.98 - rock_in * 0.7, sill_y + h * 0.16),
        (hw * 1.00, sill_y + h * 0.48),
        (hw * 0.985, sill_y + h * 0.80),
        (hw * 0.92, top_s - 0.016),
        (hw * 0.81, top_s + 0.004),
        (hw * 0.44, (top_s + top) * 0.5 + 0.016 + dome * 0.7),
        (0.0, top + 0.024 + dome),
    ]


def _cop_body_ao(gx, gy, gz):
    base = clamp(0.70 + 0.30 * smoothstep(0.22, 1.02, gy), 0.70, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.055 and abs(gx) > 0.64:
        base *= 0.86
    if abs(gx) > 0.72 and gy > 0.34:
        if abs(gz - 0.50) < 0.026 or abs(gz + 0.36) < 0.026 or abs(gz + 1.24) < 0.026:
            base *= 0.92
    return clamp(base, 0.60, 1.0)


def _patrol_markings(trim, side):
    """Follow the door skin with a harbour sweep and a small compass rose."""
    navy, teal = 0x14305A, 0x2A9DA0

    def point(z, y):
        x = sample_section_xy(_cop_body_section, z, y) + 0.010
        return side * x, y, z

    def panel(start, end, low, high, colour):
        rows = [[point(z, low), point(z, high)] for z in (start, end)]
        trim.add_open_loft(rows if side > 0 else rows[::-1], SLOT_LIVERY_BLU, colour, smooth=False)

    # One continuous loft per colour. Lift the tail clear of the rear arch.
    stripe, accent = [], []
    for i in range(25):
        z = lerp(-1.89, 0.98, i / 24)
        rise = smoothstep(-0.22, -1.35, z)
        low = 0.318 + 0.039 * smoothstep(0.94, -0.35, z) + 0.428 * rise
        high = low + 0.106 - 0.046 * rise - 0.051 * smoothstep(0.58, 0.98, z)
        stripe.append([point(z, low), point(z, high)])
        accent.append([point(z, high + 0.009), point(z, high + 0.032)])
    for rows, colour in ((stripe, navy), (accent, teal)):
        trim.add_open_loft(rows if side > 0 else rows[::-1], SLOT_PAINT, colour)

    # Alternate the long cardinal points and shorter diagonal points.
    rose = []
    for i in range(17):
        a = i * math.pi / 8
        radius = 0.032 if i % 2 else (0.065 if i % 4 else 0.091)
        rose.append([point(-0.67 + r * math.sin(a), 0.718 + r * math.cos(a))
                     for r in (0.014, radius)])
    trim.add_open_loft(rose if side > 0 else rose[::-1], SLOT_PAINT, navy, smooth=False)

    # Each stroke is one quad. Reverse the reading direction on the far door.
    left, right = (0, 1, 0, 7), (4, 5, 0, 7)
    top, mid, base = (1, 5, 6, 7), (1, 5, 3, 4), (1, 5, 0, 1)
    letters = [(left, top, mid, (4, 5, 4, 6)),
               (left, right, (1, 4, 6, 7), (1, 4, 0, 1)),
               (left, base), ((2, 3, 0, 7),),
               (left, top, base), (left, top, mid, base)]
    # Centre the lettering on the front door between the two seams at -0.36 and 0.58.
    # Advance by each glyph's ink width so the narrow I has the same spacing.
    spans = [(min(r[0] for r in glyph), max(r[1] for r in glyph)) for glyph in letters]
    gap = 1.5
    width = sum(b - a for a, b in spans) + (len(letters) - 1) * gap
    cursor = -width / 2
    for strokes, (a, b) in zip(letters, spans):
        for x0, x1, y0, y1 in strokes:
            zs = [0.11 - side * 0.024 * (cursor + x - a) for x in (x0, x1)]
            panel(min(zs), max(zs), 0.535 + 0.026 * y0, 0.535 + 0.026 * y1, navy)
        cursor += b - a + gap


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("PoliceCruiser")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Sculpted interceptor sedan body
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-1.24, -0.36, 0.50, 0.84))
    body.add_symmetric_loft(body_zs, _cop_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_cop_body_ao,
                            round_ends=True, bonnet=(0.75, 2.17))

    trim.wrap_onto(body)

    # 2. Upright patrol cabin: a long level roof and solid rear pillars (satin-black window surrounds)
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.012

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        # Drawn in towards the tail, so that the rear pillars stand on the shoulder
        return hw * 0.86 - 0.046 * smoothstep(-1.46, -1.68, z)

    def roof_y(z):
        t = (z + 0.56) / 0.88
        return 1.380 - 0.014 * t**2 - 0.012 * t**4

    def roof_hw(z):
        t = (z + 0.56) / 0.88
        return 0.672 - 0.026 * t**2

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.86, z_roof_rear=-1.44, z_roof_front=0.32, z_front_base=0.86,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=-0.36, c_pillar_w_top=0.08, c_pillar_w_bot=0.11, a_pillar_w=0.050,
        painted_a_pillar=True, painted_c_pillar=True, chrome_dlo=False,
    )

    # Solid rear quarter, roof to shoulder. It wraps the pillar, hides the tail of the belt strip and stands on the deck.
    def deck_y(x, z):
        return trim.hull.ray_cast(to_bl(x, 2.0, z), to_bl(0, -1, 0))[0].z

    def glass_x(z, y):
        v = clamp((y - belt_y(z)) / (roof_y(z) - belt_y(z)), 0.0, 1.0)
        return lerp(belt_hw(z), roof_hw(z), v) - 0.011 + 0.056 * v * (1.0 - v)

    quarter = []
    for u in (0.0, 0.25, 0.5, 0.75, 1.0):
        z, y = lerp(-1.44, -1.86, u), lerp(roof_y(-1.44) - 0.006, belt_y(-1.86), u)
        back, lead = z - lerp(0.030, 0.062, u), z + lerp(0.14, 0.26, u)
        spread = 0.046 * u**2
        rib, glass_out = lerp(roof_hw(-1.44) + 0.018, belt_hw(-1.86) + 0.018, u) + spread, glass_x(lead, y) + spread
        row = ((rib - spread - 0.038, back), (rib, back), (glass_out + 0.024, lead), (glass_out - spread - 0.010, lead + 0.016))
        quarter.append([(x, y if u < 1 else deck_y(x, q) - 0.010, q) for x, q in row])
    for s in (-1.0, 1.0):
        for k in range(3):  # rear edge, side and front return, apart so that each edge stays crisp
            face = [[(s * x, y, z) for x, y, z in row[k:k + 2]] for row in quarter]
            body.add_open_loft(face if s > 0 else face[::-1], SLOT_PAINT, 0xFFFFFF, ao=0.96)

    # 3. Harbour sweep and compass, black interceptor mirrors, 4 matte-black handles, searchlight pod
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.79, y_root=1.005, z_root=0.46, reach=0.167, cap_w=0.156, cap_h=0.090, cap_l=0.165,
                            body_builder=trim, u_slot=SLOT_TRIM_BLK, color_hex=0x16191E)
        _patrol_markings(trim, s)
        for hz in (-0.20, -0.84):
            trim.add_side_panel(s, [hz - 0.07, hz, hz + 0.07], lambda z: 0.80, lambda z: 0.828, _cop_body_section, 0.014, 0.015, SLOT_TRIM_BLK, 0x16191E, ao=0.86)
        # Matte-black rocker trim
        trim.add_side_panel(s, [-0.94, 0.0, 0.94], lambda z: 0.245, lambda z: 0.285, _cop_body_section, 0.012, 0.022, SLOT_RUBBER, 0x16191E, ao=0.80)
    # Driver-side A-pillar patrol spotlight
    trim.add_box(0.76, 1.04, 0.58, 0.095, 0.095, 0.085, SLOT_TRIM_BLK, 0x14171C, ao=0.86)
    trim.add_box(0.76, 1.04, 0.625, 0.072, 0.072, 0.016, SLOT_DRL, 0xFFF4E0, ao=1.0)

    # 4. Roof light bar, as wide as the roof and clear of it on two feet (sockets align with initCops flashing red/blue beacons!)
    trim.add_box(0.0, 1.435, -0.30, 1.30, 0.055, 0.24, SLOT_TRIM_BLK, 0x181B20, ao=0.88)
    for sx in (-0.50, 0.50):
        trim.add_box(sx, 1.40, -0.30, 0.08, 0.060, 0.16, SLOT_TRIM_BLK, 0x14171C, ao=0.82)
    # Aluminium channel below the two animated lenses.
    for z in (-0.426, -0.174):
        trim.add_box(0.0, 1.452, z, 1.095, 0.017, 0.014, SLOT_CHROME, 0xC8D0D9)
    # Center white takedown bar + end caps outboard of the lenses
    trim.add_box(0.0, 1.475, -0.30, 0.14, 0.048, 0.22, SLOT_CHROME, 0xDCE2E8, ao=0.95)
    for s in (-1.0, 1.0):
        trim.add_tapered_box((s * 0.572, 1.436, -0.30), (s * 0.572, 1.521, -0.30), 0.165, 0.25, 0.145, 0.20, SLOT_TRIM_BLK, 0x181B20, ao=0.90)
    # Subtle rear-deck twin strobes inside backlight
    trim.add_box(-0.24, 1.02, -1.56, 0.18, 0.032, 0.04, SLOT_COP_RED, 0xE82020, ao=1.0)
    trim.add_box(0.24, 1.02, -1.56, 0.18, 0.032, 0.04, SLOT_COP_BLUE, 0x1E6EFF, ao=1.0)
    # Roof twin comms antennas
    trim.add_box(0.0, 1.488, -0.96, 0.016, 0.20, 0.016, SLOT_TRIM_BLK, 0x14171C, rot_x=-0.18, ao=0.85)

    # 5. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.85, inner_x=0.48, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_cop_body_section, WB, WR, (-0.99, -0.36, 0.58), 0.30, 0.90)

    # 6. Dark interceptor front grille + heavy-duty push-bar / bullbar
    pad_nose = 0.012
    g_xs = [lerp(-0.42, 0.42, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_xs, lambda x: 0.42, lambda x: 0.67, pad_nose, 0.06, SLOT_TRIM_BLK, 0x14171C, forward_sign=1.0, ao=0.82)
    g_in = [lerp(-0.38, 0.38, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_in, lambda x: 0.445, lambda x: 0.645, pad_nose + 0.008, 0.04, SLOT_GRILLE, 0x1A1E24, forward_sign=1.0, ao=0.78)
    # Heavy-duty interceptor push-bar (twin vertical uprights + 2 horizontal bumper tubes)
    for sx in (-0.34, 0.34):
        trim.add_box(sx, 0.50, 2.385, 0.055, 0.36, 0.11, SLOT_RUBBER, 0x121519, ao=0.82)
    for by in (0.40, 0.62):
        trim.add_box(0.0, by, 2.415, 0.72, 0.045, 0.050, SLOT_TRIM_BLK, 0x1A1E24, ao=0.86)
    # Recessed red/blue grille flashers on push-bar
    trim.add_box(-0.18, 0.62, 2.435, 0.12, 0.032, 0.022, SLOT_COP_RED, 0xFF2424, ao=1.0)
    trim.add_box(0.18, 0.62, 2.435, 0.12, 0.032, 0.022, SLOT_COP_BLUE, 0x2074FF, ao=1.0)

    # Black lower bumpers, round to the wheel arches
    ARCH = WB + WR + ARCH_PAD
    trim.add_bumper(1, ARCH, 0.43, [(0.405, 0.003), (0.378, 0.013), (0.292, 0.011), (0.262, -0.012)], SLOT_RUBBER, 0x1A1D22)
    trim.add_bumper(-1, ARCH, 0.48, [(0.455, 0.003), (0.430, 0.013), (0.300, 0.011), (0.240, -0.020)], SLOT_RUBBER, 0x1A1D22,
                    strips=[(-59, -47, 0.386, 0.412, SLOT_TAIL, 0xB51512), (47, 59, 0.386, 0.412, SLOT_TAIL, 0xB51512)])

    # 7. Flush interceptor headlamps
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.45, 0.79, i / 6.0) for i in range(7)])
        pad_hl = 0.012
        y_hl_lo = lambda x: lerp(0.560, 0.605, clamp((abs(x) - 0.45) / 0.34, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.655, 0.705, clamp((abs(x) - 0.45) / 0.34, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, y_hl_hi, pad_hl, 0.11, SLOT_LAMP_DARK, 0x141A22, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.46, 0.77, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_lo(x) + 0.008, lambda x: y_hl_lo(x) + 0.028, pad_hl + 0.008, 0.028, SLOT_DRL, 0xFFF4E0, forward_sign=1.0, ao=1.0)
        for px in (0.54, 0.66):
            pxs = sorted([s * (px - 0.038), s * (px + 0.038)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.034, lambda x: y_hl_hi(x) - 0.012, pad_hl + 0.007, 0.024, SLOT_DRL, 0xEEF5FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.75, s * 0.79])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.010, lambda x: y_hl_hi(x) - 0.014, pad_hl + 0.007, 0.024, SLOT_AMBER, 0xFF9A18, forward_sign=1.0, ao=1.0)

    trim.add_box(0, 0.798, -2.371, 0.78, 0.122, 0.019, SLOT_LIVERY_BLU, 0x14305A)

    # 8. Rear cruiser fascia + ruby LED taillights + matte-black valance
    pad_tail = 0.014
    for s in (-1.0, 1.0):
        t_xs = sorted([s * lerp(0.38, 0.82, i / 6.0) for i in range(7)])
        trim.add_fascia_band(t_xs, lambda x: 0.735, lambda x: 0.850, pad_tail, 0.10, SLOT_LAMP_DARK, 0x14161B, forward_sign=-1.0, ao=0.85)
        trim.add_fascia_band(t_xs, lambda x: 0.805, lambda x: 0.838, pad_tail + 0.008, 0.028, SLOT_TAIL, 0xDF1C14, forward_sign=-1.0, ao=1.0)
        lo_t = sorted([s * lerp(0.52, 0.80, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_t, lambda x: 0.750, lambda x: 0.778, pad_tail + 0.008, 0.025, SLOT_TAIL, 0xC8140E, forward_sign=-1.0, ao=1.0)
        rv_t = sorted([s * 0.40, s * 0.50])
        trim.add_fascia_band(rv_t, lambda x: 0.752, lambda x: 0.776, pad_tail + 0.008, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)

    meta = {
        "archetype": "police-cruiser",
        "game_shape": "police",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "lightbar_red": [-0.28, 1.48, -0.30],
            "lightbar_blue": [0.28, 1.48, -0.30],
        },
    }

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    return objs, meta
