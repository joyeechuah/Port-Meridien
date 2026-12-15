"""Original Mediterranean GT Sports Coupé generator (Port Meridien 'gt' class).

Footprint matched to PROF.gt (js/cars.js):
  w = 1.98 m (half-w 0.99), wb = 1.44 m (axles z = +-1.44), tr = 0.92 m,
  rear = -2.34 m, front = +2.30 m, ws = [0.42, 0.98], roof = 1.35 m, wr = 0.36 m.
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

WB = 1.44
WR = 0.36
TR = 0.92
Z_REAR = -2.32
Z_FRONT = 2.28
ARCH_PAD = 0.056


def _body_bounds(z):
    """Return (bot, top, hw) along z for the GT coupé lower body."""
    if z > 1.82:
        t = smoothstep(1.82, Z_FRONT, z)
        bot = 0.23 + 0.13 * (t ** 1.8)
        top = 0.78 - 0.105 * (t ** 1.7)
        hw = 0.955 - 0.21 * (t ** 1.9)
    elif z > 0.42:
        t = (z - 0.42) / (1.82 - 0.42)
        bot = 0.22 + 0.01 * t
        top = 0.97 - 0.19 * (t ** 1.15)
        hw = 0.970 - 0.015 * t
    elif z > -1.05:
        bot = 0.22
        haunch = smoothstep(-0.20, -1.05, z)
        top = 0.97 + 0.05 * haunch
        hw = 0.970 + 0.022 * haunch
    else:
        t = smoothstep(-1.05, Z_REAR, z)
        bot = 0.22 + 0.15 * (t ** 1.7)
        duck = 0.040 * math.exp(-((z + 2.16) / 0.16) ** 2)
        top = 1.02 - 0.050 * t + duck
        hw = 0.992 - 0.16 * (t ** 1.85)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.020, flare_rear=0.034, arch_pad=ARCH_PAD)
    hw = min(1.015, hw)
    return bot, top, hw


def _gt_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.095) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.085, arch)) if arch > 0.0 else bot

    mid_flank = (1.0 - smoothstep(WB - WR - 0.14, WB - WR + 0.10, z)) * smoothstep(-WB + WR - 0.10, -WB + WR + 0.14, z)
    rock_in = 0.041 * mid_flank if arch <= 0.0 else 0.0
    dome = -0.018 * smoothstep(0.55, 1.15, z) * (1.0 - smoothstep(1.70, 2.18, z))
    fender_rise = 0.072 * smoothstep(0.60, 1.44, z) * (1.0 - smoothstep(1.75, 2.16, z))

    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (hw * 0.72, bot + 0.008),
        (hw * 0.90 - rock_in, sill_y + 0.018),
        (hw * 0.97 - rock_in * 0.8, sill_y + h * 0.16),
        (hw * 0.99 - rock_in * 0.45, sill_y + h * 0.29),
        (hw * 1.00, sill_y + h * 0.55),
        (hw * 0.98, sill_y + h * 0.78),
        (hw * 0.91, top_s - 0.025 + fender_rise * 0.56),
        (hw * 0.777, top_s + fender_rise),
        (hw * 0.42, (top_s + top) * 0.5 + 0.014 + dome * 0.7),
        (0.0, top + 0.022 + dome),
    ]


def _gt_body_ao(gx, gy, gz):
    base = clamp(0.68 + 0.32 * smoothstep(0.20, 1.02, gy), 0.68, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.06 and abs(gx) > 0.68:
        base *= 0.86
    if abs(gx) > 0.78 and gy > 0.35:
        if abs(gz - 0.36) < 0.028 or abs(gz + 0.92) < 0.028:
            base *= 0.92
    return clamp(base, 0.58, 1.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("SportsCoupe")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Sculpted lower body shell
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-0.92, -0.35, 0.36, 0.78))
    body.add_symmetric_loft(body_zs, _gt_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_gt_body_ao,
                            round_ends=True, bonnet=(0.74, 2.13))

    # 2. Mathematically watertight greenhouse (Glass + Roof + flush A/C pillars + B-pillar + trim)
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.015

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        return hw * 0.815

    def roof_y(z):
        # The steep front header rolls into a longer, gentler rear slope.
        t = (z + 0.53) / 0.69
        return 1.350 - 0.105 * t**2 + 0.021 * t**3

    def roof_hw(z):
        t = (z + 0.53) / 0.69
        return 0.636 - 0.058 * t**2

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.97, z_roof_rear=-1.22, z_roof_front=0.16, z_front_base=0.86,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=-0.64, c_pillar_w_top=0.17, c_pillar_w_bot=0.27, a_pillar_w=0.052,
        painted_a_pillar=True, painted_c_pillar=True, chrome_dlo=False,
    )

    # 3. Side mirrors, flush door handles, and body-hugging fender vents
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.84, y_root=1.015, z_root=0.38, reach=0.172, cap_w=0.161, cap_h=0.091, cap_l=0.175, body_builder=body)
        trim.add_side_panel(s, [-0.52, -0.44, -0.36], lambda z: 0.785, lambda z: 0.815, _gt_body_section, 0.014, 0.016, SLOT_TRIM_BLK, 0x16191E, ao=0.86)
        trim.add_side_panel(s, [0.64, 0.78, 0.90], lambda z: 0.63 - 0.18 * (z - 0.64), lambda z: 0.65 + 0.22 * (z - 0.64), _gt_body_section, 0.012, 0.020, SLOT_GRILLE, 0x16191F, ao=0.78)
        trim.add_side_panel(s, [0.665, 0.855], lambda z: 0.637, lambda z: 0.650, _gt_body_section, 0.018, 0.012, SLOT_CHROME, 0xCFD6DE, ao=0.95)
        # Side skirt tucked cleanly under rocker between axles
        trim.add_side_panel(s, [-0.94, -0.45, 0.0, 0.45, 0.94], lambda z: 0.205, lambda z: 0.265, _gt_body_section, 0.016, 0.045, SLOT_CARBON, 0x171A1F, ao=0.78)

    # 4. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.91, inner_x=0.52, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_gt_body_section, WB, WR, (-0.79, 0.62), 0.28, 0.91)
    trim.add_rear_apron(Z_REAR, 0.72, 0.285, 0.421)

    # 5. Body-conforming curved front splitter & rear diffuser
    trim.add_curved_splitter(_body_bounds, 1.94, 2.275, 0.205, 0.352, 0.90, SLOT_CARBON, 0x16191E, ao=0.80)
    trim.add_curved_splitter(_body_bounds, -2.295, -1.96, 0.225, 0.355, 0.85, SLOT_CARBON, 0x15181C, ao=0.76)
    for fx in (-0.34, -0.11, 0.11, 0.34):
        fz = surface_z_for_fascia(_body_bounds, fx, -1.90, -2.29, out_pad=0.008)
        trim.add_box(fx, 0.290, fz + 0.05, 0.022, 0.115, 0.09, SLOT_CARBON, 0x282D35, ao=0.88)

    # 6. Contoured front grille
    z_nose = lambda x: surface_z_for_fascia(_body_bounds, x, 1.82, Z_FRONT, out_pad=0.010)
    g_xs = [lerp(-0.46, 0.46, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_xs, lambda x: 0.33 + 0.02 * (abs(x) / 0.46) ** 2, lambda x: 0.51 - 0.015 * (abs(x) / 0.46) ** 2, z_nose, 0.06, SLOT_CHROME, 0xCFD6DE, forward_sign=1.0, ao=0.94)
    g_in = [lerp(-0.42, 0.42, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_in, lambda x: 0.35 + 0.018 * (abs(x) / 0.42) ** 2, lambda x: 0.49 - 0.012 * (abs(x) / 0.42) ** 2, lambda x: z_nose(x) + 0.008, 0.05, SLOT_GRILLE, 0x12151A, forward_sign=1.0, ao=0.76)
    for gy in (0.403, 0.45):
        trim.add_fascia_band(g_in, lambda x, y=gy: y - 0.008, lambda x, y=gy: y + 0.008, lambda x: z_nose(x) + 0.014, 0.02, SLOT_CHROME, 0xB8C0CA, forward_sign=1.0, ao=0.92)
    for s in (-1.0, 1.0):
        c_xs = sorted([s * lerp(0.52, 0.72, i / 4.0) for i in range(5)])
        trim.add_fascia_band(c_xs, lambda x: 0.331, lambda x: 0.465 - 1.8 * (x*x - 0.38)**2, lambda x: surface_z_for_fascia(_body_bounds, x, 1.82, Z_FRONT, out_pad=0.010), 0.06, SLOT_GRILLE, 0x121519, forward_sign=1.0, ao=0.78)

    # 7. Flush body-conforming multi-element swept LED headlamps wrapping cleanly around the front fenders
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.46, 0.84, i / 6.0) for i in range(7)])
        z_hl = lambda x: surface_z_for_fascia(_body_bounds, x, 1.82, Z_FRONT, out_pad=0.012)
        y_hl_lo = lambda x: lerp(0.547, 0.626, clamp((abs(x) - 0.46) / 0.38, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.644, 0.698, clamp((abs(x) - 0.46) / 0.38, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, lambda x: y_hl_hi(x) + 0.043 * (1 - ((abs(x) - 0.65) / 0.19)**2), z_hl, 0.11, SLOT_LAMP_DARK, 0x141A22, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.48, 0.81, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_lo(x) + 0.008, lambda x: y_hl_lo(x) + 0.028, lambda x: z_hl(x) + 0.008, 0.03, SLOT_DRL, 0xFFF4DF, forward_sign=1.0, ao=1.0)
        for px in (0.56, 0.68):
            pxs = sorted([s * (px - 0.038), s * (px + 0.038)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.034, lambda x: y_hl_hi(x) - 0.010, lambda x: z_hl(x) + 0.007, 0.025, SLOT_DRL, 0xEDF4FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.79, s * 0.835])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.010, lambda x: y_hl_hi(x) - 0.012, lambda x: z_hl(x) + 0.007, 0.025, SLOT_AMBER, 0xFF9C1A, forward_sign=1.0, ao=1.0)

    # 8. Flush wrap-around full-width ruby LED taillight fascia spanning the entire tail
    t_xs = [lerp(-0.84, 0.84, i / 14.0) for i in range(15)]
    z_tail = lambda x: surface_z_for_fascia(_body_bounds, x, -1.80, Z_REAR, out_pad=0.014)
    trim.add_fascia_band(t_xs, lambda x: 0.780, lambda x: 0.905, z_tail, 0.09, SLOT_LAMP_DARK, 0x101318, forward_sign=-1.0, ao=0.84)
    t_bar = [lerp(-0.776, 0.776, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_bar, lambda x: 0.854, lambda x: 0.888, lambda x: z_tail(x) - 0.008, 0.03, SLOT_TAIL, 0xE61E14, forward_sign=-1.0, ao=1.0)
    for s in (-1.0, 1.0):
        lo_xs = sorted([s * lerp(0.50, 0.765, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_xs, lambda x: 0.802, lambda x: 0.832, lambda x: z_tail(x) - 0.008, 0.025, SLOT_TAIL, 0xD4160E, forward_sign=-1.0, ao=1.0)
        rv_xs = sorted([s * 0.34, s * 0.46])
        trim.add_fascia_band(rv_xs, lambda x: 0.804, lambda x: 0.828, lambda x: z_tail(x) - 0.008, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    trim.add_box(0.0, 0.945, -2.318, 0.085, 0.024, 0.020, SLOT_CHROME, 0xE4EAF0, ao=0.96)

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    meta = {
        "archetype": "sports-coupe",
        "game_shape": "gt",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "front_plate": [0.0, 0.32, 2.302],
            "rear_plate": [0.0, 0.56, -2.332],
            "headlights": [[0.62, 0.65, 2.18], [-0.62, 0.65, 2.18]],
            "taillights": [[0.60, 0.86, -2.332], [-0.60, 0.86, -2.332]],
        },
    }
    return objs, meta
