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
    surface_z_for_fascia,
    clamp,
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
        waist = -0.059 * math.exp(-((z - 0.10) / 0.45) ** 2)
        hw = 0.995 + waist + 0.032 * haunch
    else:
        t = smoothstep(-0.75, Z_REAR, z)
        bot = 0.20 + 0.18 * (t ** 1.65)
        top = 1.015 - 0.055 * (t ** 1.2)
        hw = 1.025 - 0.16 * (t ** 1.9)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.020, flare_rear=0.030, arch_pad=ARCH_PAD)
    hw = min(1.04, hw)
    return bot, top, hw


def _super_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.090) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.080, arch)) if arch > 0.0 else bot

    # Dramatic deep mid-body side air-channel scallop between axles
    mid_flank = (1.0 - smoothstep(WB - WR - 0.16, WB - WR + 0.08, z)) * smoothstep(-WB + WR - 0.14, -WB + WR + 0.16, z)
    rock_in = 0.092 * mid_flank if arch <= 0.0 else 0.0
    # Slight sunken front bonnet aero channel (twin fender crests)
    hood_dip = -0.043 * smoothstep(1.22, 1.59, z) * (1.0 - smoothstep(1.85, 2.22, z))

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
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-0.82, -0.30, 0.25, 0.68, 1.19, 1.28))
    body.add_symmetric_loft(body_zs, _super_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_super_body_ao,
                            round_ends=True, bonnet=(1.23, 2.13))

    # 2. Teardrop cab-forward supercar greenhouse (low 1.27 m roof + flying buttress rear deck!)
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.014

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        return hw * 0.829

    def roof_y(z):
        t = (z + 0.166) / 0.591
        return 1.275 - 0.058 * t**2

    def roof_hw(z):
        t = (z + 0.166) / 0.591
        return 0.595 - 0.042 * t**2

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.70, z_roof_rear=-0.757, z_roof_front=0.425, z_front_base=1.24,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=None, c_pillar_w_top=0.21, c_pillar_w_bot=0.38, a_pillar_w=0.048,
        painted_a_pillar=False, painted_c_pillar=True, chrome_dlo=False,
        roof_slot=SLOT_CARBON, roof_hex=0x26333D,
    )

    # Mid-engine slatted carbon rear engine-bay louvres framed between the C-pillar buttresses
    for lz in (-1.06, -1.24, -1.42, -1.60):
        t = (lz + 0.757) / (-1.70 + 0.757)
        ly = lerp(roof_y(-0.757), belt_y(lz) - 0.002, t) + 0.014
        lw = lerp(0.84, 0.72, t)
        trim.add_box(0.0, ly, lz, lw, 0.018, 0.065, SLOT_CARBON, 0x16191F, rot_x=0.28, ao=0.86)

    # 3. Sculpted mirrors, dramatic mid-engine side air intakes & carbon side blades
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.84, y_root=0.975, z_root=0.64, reach=0.177, cap_w=0.161, cap_h=0.084, cap_l=0.175, body_builder=body)
        # Keep the lower edge of the scoop clear of the door seam.
        trim.add_side_panel(s, [-0.93, -0.84, -0.65, -0.47, -0.39],
                            lambda z: 0.398 + 1.08 * (z + 0.876)**2,
                            lambda z: 0.849 - 0.281 * (z + 0.875)**2,
                            _super_body_section, 0.043, 0.030, SLOT_GRILLE, 0x101318, ao=0.72)
        trim.add_side_panel(s, [-0.93, -0.84, -0.65, -0.47, -0.39],
                            lambda z: 0.388 + 1.08 * (z + 0.876)**2,
                            lambda z: 0.424 + 1.08 * (z + 0.876)**2,
                            _super_body_section, 0.059, 0.032, SLOT_CARBON, 0x667887, ao=0.96)
        # Aggressive carbon side sill aero blade
        trim.add_side_panel(s, [-0.90, -0.42, 0.0, 0.45, 0.90], lambda z: 0.19, lambda z: 0.260 + 0.11 * smoothstep(0.18, -0.90, z), _super_body_section, 0.022, 0.045, SLOT_CARBON, 0x16191E, ao=0.78)

    # 4. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.93, inner_x=0.54, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_super_body_section, WB, WR, (-0.33, 0.62), 0.26, 0.87)
    trim.add_rear_apron(Z_REAR, 0.76, 0.27, 0.43)

    # 5. Razor carbon front chin splitter & deep race rear diffuser with 6 vertical aero strakes
    trim.add_curved_splitter(_body_bounds, 1.88, 2.28, 0.185, 0.352, 0.94, SLOT_CARBON, 0x15181D, ao=0.80)
    trim.add_curved_splitter(_body_bounds, -2.35, -1.94, 0.20, 0.39, 0.90, SLOT_CARBON, 0x14171C, ao=0.74)
    for fx in (-0.54, -0.36, -0.18, 0.18, 0.36, 0.54):
        fz = surface_z_for_fascia(_body_bounds, fx, -1.85, -2.33, out_pad=0.010)
        trim.add_box(fx, 0.285, fz + 0.05, 0.022, 0.15, 0.10, SLOT_CARBON, 0x282D36, ao=0.88)

    # 6. Aggressive wide twin-duct supercar front nose (low shark mouth, zero upright grille)
    z_nose = lambda x: surface_z_for_fascia(_body_bounds, x, 1.72, Z_FRONT, out_pad=0.010)
    m_xs = [lerp(-0.74, 0.74, i / 12.0) for i in range(13)]
    trim.add_fascia_band(m_xs, lambda x: 0.275, lambda x: 0.445 - 0.04 * (abs(x) / 0.74) ** 2, z_nose, 0.07, SLOT_GRILLE, 0x101318, forward_sign=1.0, ao=0.74)
    # Centre fin ends 5.5 mm behind the game's plate at Z = 2.302.
    trim.add_box(0.0, 0.36, 2.259, 0.045, 0.16, 0.075, SLOT_CARBON, 0x20252E, ao=0.86)

    # 7. Swept headlamps
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.42, 0.86, i / 6.0) for i in range(7)])
        z_hl = lambda x: surface_z_for_fascia(_body_bounds, x, 1.72, Z_FRONT, out_pad=0.012)
        y_hl_lo = lambda x: lerp(0.473, 0.595, clamp((abs(x) - 0.42) / 0.44, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.542, 0.715, clamp((abs(x) - 0.42) / 0.44, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, y_hl_hi, z_hl, 0.11, SLOT_LAMP_DARK, 0x121820, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.44, 0.84, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_lo(x) + 0.008, lambda x: y_hl_lo(x) + 0.028, lambda x: z_hl(x) + 0.008, 0.028, SLOT_DRL, 0xFFF4DF, forward_sign=1.0, ao=1.0)
        for px in (0.56, 0.70):
            pxs = sorted([s * (px - 0.040), s * (px + 0.040)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.032, lambda x: y_hl_hi(x) - 0.008, lambda x: z_hl(x) + 0.007, 0.024, SLOT_DRL, 0xEDF4FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.81, s * 0.855])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.010, lambda x: y_hl_hi(x) - 0.010, lambda x: z_hl(x) + 0.007, 0.024, SLOT_AMBER, 0xFF9C1A, forward_sign=1.0, ao=1.0)

    # 8. Aggressive wide vented rear tail fascia + full-width razor ruby LED bar + twin lower hex-blades
    z_tail = lambda x: surface_z_for_fascia(_body_bounds, x, -1.80, Z_REAR, out_pad=0.014)
    t_xs = [lerp(-0.81, 0.81, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_xs, lambda x: 0.64, lambda x: 0.89, z_tail, 0.09, SLOT_GRILLE, 0x101318, forward_sign=-1.0, ao=0.78)
    t_bar = [lerp(-0.78, 0.78, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_bar, lambda x: 0.80 + 0.058 * abs(x), lambda x: 0.834 + 0.058 * abs(x), lambda x: z_tail(x) - 0.009, 0.03, SLOT_TAIL, 0xE81E14, forward_sign=-1.0, ao=1.0)
    for s in (-1.0, 1.0):
        lo_t = sorted([s * lerp(0.52, 0.84, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_t, lambda x: 0.750, lambda x: 0.785, lambda x: z_tail(x) - 0.009, 0.025, SLOT_TAIL, 0xD6160E, forward_sign=-1.0, ao=1.0)
        rv_t = sorted([s * 0.34, s * 0.46])
        trim.add_fascia_band(rv_t, lambda x: 0.752, lambda x: 0.780, lambda x: z_tail(x) - 0.009, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    trim.add_box(0.0, 0.935, -2.352, 0.090, 0.022, 0.020, SLOT_CHROME, 0xE4EAF0, ao=0.96)

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    meta = {
        "archetype": "supercar",
        "game_shape": "super",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "front_plate": [0.0, 0.31, 2.302],
            "rear_plate": [0.0, 0.54, -2.375],
            "headlights": [[0.64, 0.58, 2.18], [-0.64, 0.58, 2.18]],
            "taillights": [[0.66, 0.84, -2.375], [-0.66, 0.84, -2.375]],
        },
    }
    return objs, meta
