"""Original Riviera Luxury Sedan generator (Port Meridien 'sedan' class).

Footprint matched to PROF.sedan / TPROF.sedan (js/cars.js):
  w = 1.82 m (half-w 0.91), wb = 1.42 m (axles z = +-1.42), tr = 0.86 m,
  rear = -2.38 m, front = +2.36 m, ws = [0.60, 0.93], roof = 1.40 m, wr = 0.34 m.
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
WR = 0.34
TR = 0.86
Z_REAR = -2.36
Z_FRONT = 2.34
ARCH_PAD = 0.056


def _body_bounds(z):
    """Return (bot, top, hw) along z for a four-door fastback."""
    if z > 1.88:
        t = smoothstep(1.88, Z_FRONT, z)
        bot = 0.24 + 0.11 * (t ** 1.8)
        top = 0.83 - 0.11 * (t ** 1.65)
        hw = 0.885 - 0.16 * (t ** 1.9)
    elif z > 0.62:
        t = (z - 0.62) / (1.88 - 0.62)
        bot = 0.23 + 0.01 * t
        top = 0.94 - 0.11 * (t ** 1.1)
        hw = 0.905 - 0.02 * t
    elif z > -1.55:
        t = smoothstep(0.62, -1.55, z)
        bot = 0.23
        top = 0.94 + 0.074 * t
        hw = 0.905
    else:
        t = smoothstep(-1.55, Z_REAR, z)
        bot = 0.23 + 0.14 * (t ** 1.6)
        top = 1.014 - 0.067 * (t ** 1.3)
        hw = 0.905 - 0.15 * (t ** 1.85)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.016, flare_rear=0.020, arch_pad=ARCH_PAD)
    hw = min(0.935, hw)
    return bot, top, hw


def _sedan_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.090) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.080, arch)) if arch > 0.0 else bot

    mid_flank = (1.0 - smoothstep(WB - WR - 0.12, WB - WR + 0.10, z)) * smoothstep(-WB + WR - 0.10, -WB + WR + 0.12, z)
    # Let the lower crease climb towards the rear axle and disappear into the flares.
    sweep = smoothstep(0.92, -0.96, z)
    rock_in = (0.012 + 0.035 * sweep) * mid_flank
    dome = 0.016 * smoothstep(0.75, 1.35, z) * (1.0 - smoothstep(1.85, 2.25, z))

    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (hw * 0.74, bot + 0.008),
        (hw * 0.92 - rock_in, sill_y + 0.018),
        (hw * 0.988 - rock_in * 0.4, sill_y + h * (0.13 + 0.12 * sweep)),
        (hw * 0.99 - rock_in, sill_y + h * (0.19 + 0.12 * sweep)),
        (hw * 0.995 - rock_in * 0.45, sill_y + h * 0.48),
        (hw * 1.002, sill_y + h * (0.65 + 0.10 * sweep)),
        (hw * 0.985, sill_y + h * 0.84),
        (hw * 0.92, top_s - 0.016),
        (hw * 0.81, top_s + 0.004),
        (hw * 0.44, (top_s + top) * 0.5 + 0.016 + dome * 0.7),
        (0.0, top + 0.024 + dome),
    ]


def _sedan_body_ao(gx, gy, gz):
    base = clamp(0.70 + 0.30 * smoothstep(0.22, 1.02, gy), 0.70, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.055 and abs(gx) > 0.64:
        base *= 0.87
    if abs(gx) > 0.72 and gy > 0.34:
        if abs(gz - 0.50) < 0.026 or abs(gz + 0.36) < 0.026 or abs(gz + 1.24) < 0.026:
            base *= 0.92
    return clamp(base, 0.60, 1.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("LuxurySedan")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Tapered lower body with a raised rear shoulder
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-1.24, -0.36, 0.50, 0.84))
    body.add_symmetric_loft(body_zs, _sedan_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_sedan_body_ao,
                            round_ends=True, bonnet=(0.75, 2.17))

    # 2. Arched roof with a long backlight and a short boot
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.012

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        return hw * 0.855

    def roof_y(z):
        # A shallow crown blends into the steeper windscreen and rear glass.
        t = (z + 0.55) / 0.82
        return 1.403 - 0.100 * t**2 - 0.018 * t**4

    def roof_hw(z):
        t = (z + 0.55) / 0.82
        return 0.641 - 0.030 * t**2

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-2.075, z_roof_rear=-1.37, z_roof_front=0.27, z_front_base=0.98,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=-0.36, c_pillar_w_top=0.12, c_pillar_w_bot=0.27, a_pillar_w=0.056,
        painted_a_pillar=True, painted_c_pillar=True, chrome_dlo=True,
    )

    # 3. Side mirrors, chrome rocker moldings & 4 flush executive door handles
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.79, y_root=1.005, z_root=0.54, reach=0.167, cap_w=0.156, cap_h=0.090, cap_l=0.165, body_builder=body)
        for hz in (-0.20, -0.83):
            trim.add_side_panel(s, [hz - 0.07, hz, hz + 0.07], lambda z: 0.793 - z * 0.044, lambda z: 0.826 - z * 0.044, _sedan_body_section, 0.014, 0.015, SLOT_CHROME, 0xD4DCE4, ao=0.94)
        trim.add_side_panel(s, [-0.94, -0.45, 0.0, 0.45, 0.94], lambda z: 0.266 + 0.026 * (1 - z), lambda z: 0.289 + 0.026 * (1 - z), _sedan_body_section, 0.012, 0.022, SLOT_CHROME, 0xCFD6DE, ao=0.92)

    # 4. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.85, inner_x=0.48, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_sedan_body_section, WB, WR, (-0.99, -0.36, 0.58), 0.30, 0.90)
    trim.add_rear_apron(Z_REAR, 0.75, 0.30, 0.45, bright=True)

    # 5. Contoured executive front fascia: tapered upper intake and lower air dam
    z_nose = lambda x: surface_z_for_fascia(_body_bounds, x, 1.88, Z_FRONT, out_pad=0.012)
    g_xs = [lerp(-0.43, 0.43, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_xs, lambda x: 0.414 + 0.49 * x*x, lambda x: 0.630 + 0.12 * x*x, z_nose, 0.06, SLOT_CHROME, 0xD8DFE8, forward_sign=1.0, ao=0.96)
    g_in = [lerp(-0.41, 0.41, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_in, lambda x: 0.429 + 0.49 * x*x, lambda x: 0.614 + 0.12 * x*x, lambda x: z_nose(x) + 0.008, 0.05, SLOT_GRILLE, 0x14171C, forward_sign=1.0, ao=0.76)
    for gy in (0.485, 0.555):
        trim.add_fascia_band(g_in, lambda x, y=gy: y - 0.009 + 0.29 * x*x, lambda x, y=gy: y + 0.009 + 0.29 * x*x, lambda x: z_nose(x) + 0.014, 0.02, SLOT_CHROME, 0xC6CED8, forward_sign=1.0, ao=0.94)
    lo_xs = [lerp(-0.62, 0.62, i / 10.0) for i in range(11)]
    trim.add_fascia_band(lo_xs, lambda x: 0.335, lambda x: 0.389 + 0.194 * x*x, lambda x: surface_z_for_fascia(_body_bounds, x, 1.88, Z_FRONT, out_pad=0.006), 0.055, SLOT_GRILLE, 0x121519, forward_sign=1.0, ao=0.78)
    trim.add_fascia_band(lo_xs, lambda x: 0.328, lambda x: 0.346, lambda x: surface_z_for_fascia(_body_bounds, x, 1.88, Z_FRONT, out_pad=0.010), 0.03, SLOT_CHROME, 0xD4DCE4, forward_sign=1.0, ao=0.94)

    # 6. Flush executive swept LED headlamps with L-shaped DRL signatures (wrapping cleanly around front fenders!)
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.45, 0.79, i / 6.0) for i in range(7)])
        z_hl = lambda x: surface_z_for_fascia(_body_bounds, x, 1.88, Z_FRONT, out_pad=0.012)
        y_hl_lo = lambda x: lerp(0.560, 0.605, clamp((abs(x) - 0.45) / 0.34, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.655, 0.705, clamp((abs(x) - 0.45) / 0.34, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, y_hl_hi, z_hl, 0.11, SLOT_LAMP_DARK, 0x151B24, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.46, 0.79, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_lo(x) + 0.008, lambda x: y_hl_lo(x) + 0.030, lambda x: z_hl(x) + 0.008, 0.028, SLOT_DRL, 0xFFF4E0, forward_sign=1.0, ao=1.0)
        for px in (0.54, 0.66):
            pxs = sorted([s * (px - 0.040), s * (px + 0.040)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.038, lambda x: y_hl_hi(x) - 0.014, lambda x: z_hl(x) + 0.007, 0.024, SLOT_DRL, 0xEEF5FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.77, s * 0.81])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.010, lambda x: y_hl_hi(x) - 0.015, lambda x: z_hl(x) + 0.007, 0.024, SLOT_AMBER, 0xFF9A18, forward_sign=1.0, ao=1.0)

    # 7. Flush executive rear deck: chrome garnish + split wrap-around ruby LED taillights + curved rear valance
    z_tail = lambda x: surface_z_for_fascia(_body_bounds, x, -1.85, Z_REAR, out_pad=0.014)
    ch_xs = [lerp(-0.62, 0.62, i / 8.0) for i in range(9)]
    trim.add_fascia_band(ch_xs, lambda x: 0.856 + 0.046 * x*x, lambda x: 0.874 + 0.046 * x*x, z_tail, 0.03, SLOT_CHROME, 0xD8DFE6, forward_sign=-1.0, ao=0.96)
    for s in (-1.0, 1.0):
        t_xs = sorted([s * lerp(0.38, 0.82, i / 6.0) for i in range(7)])
        trim.add_fascia_band(t_xs, lambda x: 0.715 + 0.051 * x*x, lambda x: 0.846 + 0.045 * x*x, z_tail, 0.10, SLOT_LAMP_DARK, 0x14161B, forward_sign=-1.0, ao=0.85)
        trim.add_fascia_band(t_xs, lambda x: 0.800 + 0.045 * x*x, lambda x: 0.833 + 0.045 * x*x, lambda x: z_tail(x) - 0.008, 0.028, SLOT_TAIL, 0xDF1C14, forward_sign=-1.0, ao=1.0)
        lo_t = sorted([s * lerp(0.52, 0.80, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_t, lambda x: 0.739 + 0.051 * x*x, lambda x: 0.767 + 0.051 * x*x, lambda x: z_tail(x) - 0.008, 0.025, SLOT_TAIL, 0xC8140E, forward_sign=-1.0, ao=1.0)
        rv_t = sorted([s * 0.40, s * 0.50])
        trim.add_fascia_band(rv_t, lambda x: 0.748, lambda x: 0.772, lambda x: z_tail(x) - 0.008, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    trim.add_curved_splitter(_body_bounds, -2.33, -2.00, 0.235, 0.345, 0.85, SLOT_CARBON, 0x16191E, ao=0.80)
    trim.add_fascia_band(ch_xs, lambda x: 0.345, lambda x: 0.365, lambda x: z_tail(x) - 0.004, 0.03, SLOT_CHROME, 0xCFD6DE, forward_sign=-1.0, ao=0.92)

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    meta = {
        "archetype": "luxury-sedan",
        "game_shape": "sedan",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "front_plate": [0.0, 0.33, 2.362],
            "rear_plate": [0.0, 0.62, -2.378],
            "headlights": [[0.60, 0.65, 2.28], [-0.60, 0.65, 2.28]],
            "taillights": [[0.58, 0.81, -2.375], [-0.58, 0.81, -2.375]],
        },
    }
    return objs, meta
