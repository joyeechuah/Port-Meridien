"""Original Mediterranean Mid-Engine Supercar generator (Port Meridien 'super' class).

Footprint matched to PROF.super (js/cars.js):
  w = 2.04 m (half-w 1.02), wb = 1.42 m (axles z = +-1.42), tr = 0.93 m,
  rear = -2.38 m, front = +2.30 m, ws = [0.62, 0.95], roof = 1.28 m, wr = 0.36 m.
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
)

WB = 1.42
WR = 0.36
TR = 0.93
Z_REAR = -2.36
Z_FRONT = 2.28
ARCH_PAD = 0.056


def _body_bounds(z):
    """Return (bot, top, hw) along z for a razor-low mid-engine wedge supercar."""
    if z > 1.72:
        t = smoothstep(1.72, Z_FRONT, z)
        bot = 0.21 + 0.11 * (t ** 1.8)
        top = 0.77 - 0.158 * (t ** 1.6)
        hw = 0.985 - 0.24 * (t ** 1.85)
    elif z > 0.62:
        t = (z - 0.62) / (1.72 - 0.62)
        bot = 0.20 + 0.01 * t
        top = 0.94 - 0.17 * (t ** 1.1)
        hw = 0.995 - 0.01 * t
    elif z > -0.75:
        bot = 0.20
        haunch = smoothstep(0.05, -0.75, z)
        top = 0.94 + 0.075 * haunch
        # Sculpted waist tuck before dramatic mid-engine rear haunches
        waist = -0.034 * math.exp(-((z - 0.10) / 0.45) ** 2)
        hw = 0.995 + waist + 0.032 * haunch
    else:
        t = smoothstep(-0.75, Z_REAR, z)
        bot = 0.20 + 0.18 * (t ** 1.65)
        # High over the axle, dipping behind the engine, with a ducktail at the end (behind the game's lip wing, z -2.16)
        top = 1.015 - 0.055 * (t ** 1.2) + 0.030 * math.exp(-((z + 1.30) / 0.30) ** 2) + 0.034 * math.exp(-((z + 2.33) / 0.08) ** 2)
        hw = 1.025 - 0.16 * (t ** 1.9)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.020, flare_rear=0.030, arch_pad=ARCH_PAD)
    hw = min(1.04, hw)
    return bot, top, hw


def _super_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    # The wings rise over the wheels and sink again before the screen and the nose. Raised only as far as the round of
    # the wheel opening, each was a lump on the bonnet.
    # (At the front only from 0.2 m behind the axle: the windscreen stands on the bonnet there.)
    def over(wz, ahead, behind):
        fade = smoothstep(0.0 if behind < 0.3 else 0.10, behind, wz - z) if z < wz else smoothstep(0.10, ahead, z - wz)
        return (WR + WR + ARCH_PAD + 0.090 - _body_bounds(wz)[1]) * (1.0 - fade)

    crest = max(over(WB, 0.92, 0.20), over(-WB, 0.80, 0.80))
    top_s = max(top + max(0.0, crest), arch + 0.070 if arch > 0.0 else 0.0)
    sill_y = max(bot, min(top_s - 0.080, arch)) if arch > 0.0 else bot

    # Dramatic deep mid-body side air-channel scallop between axles
    mid_flank = (1.0 - smoothstep(WB - WR - 0.16, WB - WR + 0.08, z)) * smoothstep(-WB + WR - 0.14, -WB + WR + 0.16, z)
    rock_in = 0.050 * mid_flank if arch <= 0.0 else 0.0
    # Slight sunken front bonnet aero channel (twin fender crests)
    hood_dip = -0.022 * smoothstep(0.95, 1.55, z) * (1.0 - smoothstep(1.70, 2.22, z))

    floor_x = min(hw * 0.72, TR - 0.36) if arch > 0.0 else hw * 0.72
    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (floor_x, bot + 0.008),
        (hw * 0.89 - rock_in, sill_y + 0.018),
        (hw * 0.997 - rock_in * 0.15, sill_y + h * 0.12),
        (hw * 0.986 - rock_in, sill_y + h * (0.25 + 0.15 * smoothstep(0.9, -0.81, z))),
        (hw * 0.996 - rock_in * 0.72, sill_y + h * 0.58),
        (hw * 0.98, sill_y + h * 0.76),
        (hw * 0.91, top_s - 0.022 - hood_dip * 0.45),
        (hw * 0.77, top_s + 0.010 - hood_dip),
        (hw * 0.42, (top_s + top) * 0.5 + 0.008 + hood_dip * 0.6),
        (0.0, top + 0.012 + hood_dip),
    ]


def _super_body_ao(gx, gy, gz):
    base = clamp(0.65 + 0.35 * smoothstep(0.18, 0.98, gy), 0.65, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.06 and abs(gx) > 0.70:
        base *= 0.85
    # Deep shadow in mid-engine side intake cove
    if abs(gx) > 0.82 and -0.82 < gz < -0.25 and 0.34 < gy < 0.84:
        base *= 0.84
    return clamp(base, 0.54, 1.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("Supercar")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Sculpted wedge lower body
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-2.17, -0.82, -0.30, 0.25, 0.68, 1.19, 1.28))
    body.add_symmetric_loft(body_zs, _super_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_super_body_ao,
                            round_ends=True, underside=True, bonnet=(1.23, 2.13))

    trim.wrap_onto(body)

    # 2. Low cabin set well forward (1.23 m roof), leaving a long rear deck
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.014

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        return hw * 0.829

    def roof_y(z):
        t = (z - 0.015) / 0.455
        return 1.212 - 0.034 * t**2

    def roof_hw(z):
        t = (z - 0.015) / 0.455
        return 0.572 - 0.036 * t**2

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.28, z_roof_rear=-0.44, z_roof_front=0.47, z_front_base=1.24,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=None, c_pillar_w_top=0.08, c_pillar_w_bot=0.12, a_pillar_w=0.048,
        painted_a_pillar=False, painted_c_pillar=True, chrome_dlo=False,
        roof_slot=SLOT_CARBON, roof_hex=0x26333D,
    )

    # Solid rear quarter, roof to shoulder. It wraps the pillar, hides the tail of the belt strip and stands on the deck.
    def deck_y(x, z):
        return trim.hull.ray_cast(to_bl(x, 2.0, z), to_bl(0, -1, 0))[0].z

    def glass_x(z, y):
        v = clamp((y - belt_y(z)) / (roof_y(z) - belt_y(z)), 0.0, 1.0)
        return lerp(belt_hw(z), roof_hw(z), v) - 0.011 + 0.056 * v * (1.0 - v)

    quarter = []
    for u in (0.0, 0.25, 0.5, 0.75, 1.0):
        z, y = lerp(-0.44, -1.28, u), lerp(roof_y(-0.44) - 0.006, belt_y(-1.28), u)
        back, lead = z - lerp(0.030, 0.062, u), z + lerp(0.14, 0.40, u)
        spread = 0.030 * u**2
        rib, glass_out = lerp(roof_hw(-0.44) + 0.018, belt_hw(-1.28) + 0.010, u) + spread, glass_x(lead, y) + spread
        row = ((rib - spread - 0.038, back), (rib, back), (glass_out + 0.020, lead), (glass_out - spread - 0.010, lead + 0.016))
        quarter.append([(x, y if u < 1 else deck_y(x, q) - 0.010, q) for x, q in row])
    for s in (-1.0, 1.0):
        for k in range(3):  # rear edge, side and front return, apart so that each edge stays crisp
            face = [[(s * x, y, z) for x, y, z in row[k:k + 2]] for row in quarter]
            body.add_open_loft(face if s > 0 else face[::-1], SLOT_PAINT, 0xFFFFFF, ao=0.96)

    # The belt strip runs down to the shoulder at its tail
    for s in (-1.0, 1.0):
        x = s * (belt_hw(-1.14) + 0.012)
        trim.add_curved_ribbon([(x, belt_y(-1.14) + 0.057, -1.14), (x, deck_y(x, -1.30) - 0.004, -1.30)], 0.022, 0.021, SLOT_TRIM_BLK, 0x16191E, ao=0.94)

    # Dark engine cover: carries the rear window's taper on down the deck, with three slats
    cover_zs = [-1.31] + [z for z in body_zs if -2.04 < z < -1.33][::-1] + [-2.06]
    cover = [[(x, deck_y(x, z) + 0.006, z) for x in (k * lerp(0.68, 0.50, (z + 1.31) / -0.75) for k in (-1.0, -0.5, 0.0, 0.5, 1.0))] for z in cover_zs]
    trim._faced_loft(cover, (0, 1, 0), SLOT_CARBON, 0x16191F, 0.90)
    for lz in (-1.50, -1.69, -1.88):
        w = 2.0 * lerp(0.68, 0.50, (lz + 1.31) / -0.75) - 0.14
        trim.add_box(0.0, deck_y(0.0, lz) + 0.012, lz, w, 0.020, 0.060, SLOT_CARBON, 0x3A434D, rot_x=0.20, ao=0.92)

    # Slatted carbon louvres across the rear window
    for lz in (-0.66, -0.82, -0.98, -1.14):
        t = (lz + 0.44) / (-1.28 + 0.44)
        ly = lerp(roof_y(-0.44), belt_y(lz) - 0.002, t) + 0.014
        lw = lerp(0.84, 0.72, t)
        trim.add_box(0.0, ly, lz, lw, 0.018, 0.065, SLOT_CARBON, 0x16191F, rot_x=0.28, ao=0.86)

    # 3. Sculpted mirrors, dramatic mid-engine side air intakes & carbon side blades
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.84, y_root=0.975, z_root=0.64, reach=0.118, cap_w=0.161, cap_h=0.084, cap_l=0.175, body_builder=body)
        # Side intake: a swept opening behind the door, with a lit lower lip and slats across it
        def low(z):
            return lerp(0.655, 0.475, smoothstep(-0.44, -0.90, z))

        def high(z):
            return lerp(0.700, 0.800, smoothstep(-0.44, -0.84, z))

        zs = [-0.91, -0.80, -0.68, -0.56, -0.44]
        trim.add_side_band(s, zs, low, high, 0.006, SLOT_GRILLE, 0x0E1115, ao=0.72)
        for k in (0.30, 0.62):
            trim.add_side_band(s, zs[:-1], lambda z: lerp(low(z), high(z), k) - 0.007, lambda z: lerp(low(z), high(z), k) + 0.007, 0.013, SLOT_CARBON, 0x414B56, ao=0.95)
        trim.add_side_band(s, zs, lambda z: low(z) - 0.022, lambda z: low(z) + 0.004, 0.018, SLOT_CARBON, 0x667887, ao=0.96)
        # Aggressive carbon side sill aero blade
        trim.add_side_panel(s, [-0.90, -0.42, 0.0, 0.45, 0.90], lambda z: 0.19, lambda z: 0.260 + 0.11 * smoothstep(0.18, -0.90, z), _super_body_section, 0.022, 0.045, SLOT_CARBON, 0x16191E, ao=0.78)

    # 4. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.93, inner_x=0.54, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_super_body_section, WB, WR, (-0.33, 0.62), 0.26, 0.87)

    # 5. Front splitter and deep rear diffuser, following the car's outline round to the wheels
    ARCH = WB + WR + ARCH_PAD
    trim.add_bumper(1, ARCH, 0.38, [(0.290, 0.003), (0.268, 0.014), (0.222, 0.012), (0.204, 0.040), (0.186, 0.034)], SLOT_CARBON, 0x15181D)
    trim.add_bumper(-1, ARCH, 0.46, [(0.440, 0.003), (0.415, 0.014), (0.300, 0.010), (0.200, -0.040)], SLOT_CARBON, 0x1B2026,
                    strips=[(-59, -47, 0.376, 0.402, SLOT_TAIL, 0xB51512), (47, 59, 0.376, 0.402, SLOT_TAIL, 0xB51512)])
    for fx in (-0.54, -0.36, -0.18, 0.18, 0.36, 0.54):
        fz = trim.on_hull(fx, 0.46, -1, 0.0)[2]
        trim.add_box(fx, 0.262, fz + 0.040, 0.020, 0.13, 0.10, SLOT_CARBON, 0x282D36, ao=0.88)

    # 6. Aggressive wide twin-duct supercar front nose (low shark mouth, zero upright grille)
    pad_nose = 0.004
    m_xs = [lerp(-0.74, 0.74, i / 12.0) for i in range(13)]
    trim.add_fascia_band(m_xs, lambda x: 0.275, lambda x: 0.445 - 0.04 * (abs(x) / 0.74) ** 2, pad_nose, 0.07, SLOT_GRILLE, 0x101318, forward_sign=1.0, ao=0.74)
    # Centre fin ends 5.5 mm behind the game's plate at Z = 2.302.
    trim.add_box(0.0, 0.36, 2.259, 0.045, 0.16, 0.075, SLOT_CARBON, 0x20252E, ao=0.86)

    # 7. Swept headlamps
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.42, 0.86, i / 6.0) for i in range(7)])
        pad_hl = 0.004
        y_hl_lo = lambda x: lerp(0.473, 0.595, clamp((abs(x) - 0.42) / 0.44, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.542, 0.715, clamp((abs(x) - 0.42) / 0.44, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, y_hl_hi, pad_hl, 0.11, SLOT_LAMP_DARK, 0x121820, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.44, 0.84, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_lo(x) + 0.008, lambda x: y_hl_lo(x) + 0.028, pad_hl + 0.003, 0, SLOT_DRL, 0xFFF4DF, forward_sign=1.0, ao=1.0)
        for px in (0.56, 0.70):
            pxs = sorted([s * (px - 0.040), s * (px + 0.040)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.032, lambda x: y_hl_hi(x) - 0.008, pad_hl + 0.003, 0, SLOT_DRL, 0xEDF4FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.81, s * 0.855])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.010, lambda x: y_hl_hi(x) - 0.010, pad_hl + 0.005, 0, SLOT_AMBER, 0xFF9C1A, forward_sign=1.0, ao=1.0)

    # 8. Aggressive wide vented rear tail fascia + full-width razor ruby LED bar + twin lower hex-blades
    pad_tail = 0.004
    t_xs = [lerp(-0.81, 0.81, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_xs, lambda x: 0.64, lambda x: 0.89, pad_tail, 0.09, SLOT_GRILLE, 0x101318, forward_sign=-1.0, ao=0.78)
    t_bar = [lerp(-0.78, 0.78, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_bar, lambda x: 0.80 + 0.058 * abs(x), lambda x: 0.834 + 0.058 * abs(x), pad_tail + 0.003, 0, SLOT_TAIL, 0xE81E14, forward_sign=-1.0, ao=1.0)
    for s in (-1.0, 1.0):
        lo_t = sorted([s * lerp(0.52, 0.84, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_t, lambda x: 0.750, lambda x: 0.785, pad_tail + 0.003, 0, SLOT_TAIL, 0xD6160E, forward_sign=-1.0, ao=1.0)
        rv_t = sorted([s * 0.34, s * 0.46])
        trim.add_fascia_band(rv_t, lambda x: 0.752, lambda x: 0.780, pad_tail + 0.003, 0, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    trim.add_box(0.0, 0.935, -2.352, 0.090, 0.022, 0.020, SLOT_CHROME, 0xE4EAF0, ao=0.96)

    meta = {
        "archetype": "supercar",
        "game_shape": "super",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "front_plate": trim.plate(0.31, 1),
            "rear_plate": trim.plate(0.54, -1),
            "headlights": trim.glow(0.64, 0.58, 1),
            "taillights": trim.glow(0.66, 0.84, -1),
        },
    }

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    return objs, meta
