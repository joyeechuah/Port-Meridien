"""Original Coastal Performance SUV generator (Port Meridien 'suv' class).

Footprint matched to PROF.suv (js/cars.js):
  w = 2.04 m (half-w 1.02), wb = 1.48 m (axles z = +-1.48), tr = 0.92 m,
  rear = -2.48 m, front = +2.44 m, ws = [1.15, 1.18], roof = 1.76 m, wr = 0.43 m.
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
    SLOT_RUBBER,
)

WB = 1.48
WR = 0.43
TR = 0.92
Z_REAR = -2.46
Z_FRONT = 2.42
ARCH_PAD = 0.058


def _body_bounds(z):
    """Return (bot, top, hw) along z for a commanding modern luxury SUV."""
    if z > 1.98:
        t = smoothstep(1.98, Z_FRONT, z)
        bot = 0.34 + 0.14 * (t ** 1.7)
        top = 1.10 - 0.095 * (t ** 1.65)
        hw = 0.99 - 0.16 * (t ** 1.85)
    elif z > 1.08:
        t = (z - 1.08) / (1.98 - 1.08)
        bot = 0.33 + 0.01 * t
        top = 1.18 - 0.08 * (t ** 1.1)
        hw = 1.005 - 0.015 * t
    elif z > -1.96:
        t = smoothstep(1.08, -1.96, z)
        bot = 0.33
        top = 1.18 + 0.04 * t
        hw = 1.005
    else:
        t = smoothstep(-1.96, Z_REAR, z)
        bot = 0.33 + 0.16 * (t ** 1.6)
        top = 1.22 - 0.045 * t
        hw = 1.005 - 0.14 * (t ** 1.85)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.020, flare_rear=0.024, arch_pad=ARCH_PAD)
    hw = min(1.03, hw)
    return bot, top, hw


def _suv_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.115) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.10, arch)) if arch > 0.0 else bot

    mid_flank = (1.0 - smoothstep(WB - WR - 0.12, WB - WR + 0.10, z)) * smoothstep(-WB + WR - 0.10, -WB + WR + 0.12, z)
    # A concave door above the sill gives the wheel shoulders more volume.
    sweep = smoothstep(0.91, -0.99, z)
    rock_in = (0.036 + 0.018 * sweep) * mid_flank
    dome = 0.022 * smoothstep(1.12, 1.62, z) * (1.0 - smoothstep(2.00, 2.34, z))

    floor_x = min(hw * 0.74, TR - 0.36) if arch > 0.0 else hw * 0.74
    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (floor_x, bot + 0.010),
        (hw * 0.92 - rock_in, sill_y + 0.020),
        (hw * 0.986, sill_y + h * 0.13),
        (hw * 0.997 - rock_in, sill_y + h * (0.23 + 0.13 * sweep)),
        (hw - rock_in * 0.38, sill_y + h * 0.58),
        (hw, sill_y + h * 0.80),
        (hw * 0.988, sill_y + h * 0.86),
        (hw * 0.94, top_s - 0.018),
        (hw * 0.84, top_s + 0.005),
        (hw * 0.45, (top_s + top) * 0.5 + 0.018 + dome * 0.7),
        (0.0, top + 0.028 + dome),
    ]


def _suv_body_ao(gx, gy, gz):
    base = clamp(0.68 + 0.32 * smoothstep(0.32, 1.24, gy), 0.68, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.075 and abs(gx) > 0.70:
        base *= 0.84
    if abs(gx) > 0.80 and gy > 0.45:
        if abs(gz - 0.82) < 0.028 or abs(gz + 0.16) < 0.028 or abs(gz + 1.18) < 0.028:
            base *= 0.92
    return clamp(base, 0.58, 1.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("LuxurySUV")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Sculpted tall SUV lower body
    body_zs = build_adaptive_zs(Z_REAR, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-1.18, -0.16, 0.82, 1.18))
    body.add_symmetric_loft(body_zs, _suv_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_suv_body_ao,
                            round_ends=True, bonnet=(1.18, 2.24))

    # 2. Upright commanding SUV 2-box greenhouse (long roof + D-pillar + roof spoiler)
    def belt_y(z):
        _, top, _ = _body_bounds(z)
        return top - 0.012

    def belt_hw(z):
        _, _, hw = _body_bounds(z)
        return hw * 0.902

    def roof_y(z):
        t = smoothstep(-2.02, 0.44, z)
        return 1.723 + 0.026 * math.sin(t * math.pi) + 0.017 * t

    def roof_hw(z):
        t = smoothstep(-2.02, 0.44, z)
        return 0.763 + 0.017 * math.sin(t * math.pi)

    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-2.38, z_roof_rear=-1.99, z_roof_front=0.44, z_front_base=1.28,
        belt_y_fn=belt_y, belt_hw_fn=belt_hw, roof_y_fn=roof_y, roof_hw_fn=roof_hw,
        b_pillar_z=-0.16, c_pillar_w_top=0.14, c_pillar_w_bot=0.19, a_pillar_w=0.058,
        painted_a_pillar=False, painted_c_pillar=False, chrome_dlo=False,
        roof_slot=SLOT_TRIM_BLK, roof_hex=0x283443,
    )

    # Integrated rear roof wing spoiler & satin-black C-pillar divider + brushed aluminum roof rails
    trim.add_box(0.0, 1.727, -2.085, 1.515, 0.045, 0.26, SLOT_TRIM_BLK, 0x14171C, rot_x=0.10, ao=0.90)
    for s in (-1.0, 1.0):
        # C-pillar glass divider between rear door and cargo quarter window
        trim.add_tapered_box(
            (s * 0.902, 1.20, -1.075),
            (s * 0.78, 1.735, -1.225),
            0.036, 0.068, 0.032, 0.062, SLOT_TRIM_BLK, 0x121519, ao=0.86,
        )
        # Brushed aluminum longitudinal roof rails
        rail_pts = [(s * 0.70, roof_y(z) + 0.030, z) for z in (0.36, -0.40, -1.15, -1.90)]
        trim.add_curved_ribbon(rail_pts, 0.028, 0.028, SLOT_CHROME, 0xCDD4DC, ao=0.94)
        for rz in (0.28, -0.78, -1.82):
            trim.add_box(s * 0.70, roof_y(rz) + 0.011, rz, 0.030, 0.030, 0.075, SLOT_TRIM_BLK, 0x171A1F, ao=0.84)
        # Side mirrors, 4 recessed-look door handles, rugged lower rocker cladding
        trim.add_mirror_pod(s, x_root=0.90, y_root=1.255, z_root=0.84, reach=0.145, cap_w=0.176, cap_h=0.111, cap_l=0.185, body_builder=body)
        for hz in (0.035, -0.745):
            trim.add_side_panel(s, [hz - 0.075, hz, hz + 0.075], lambda z: 1.02, lambda z: 1.055, _suv_body_section, 0.012, 0.016, SLOT_TRIM_BLK, 0x272D34, ao=0.94)
        trim.add_side_panel(s, [-0.94, -0.45, 0.0, 0.45, 0.94], lambda z: 0.31, lambda z: 0.43, _suv_body_section, 0.016, 0.030, SLOT_RUBBER, 0x181B20, ao=0.78)
        trim.add_side_panel(s, [-0.92, 0.0, 0.92], lambda z: 0.425, lambda z: 0.450, _suv_body_section, 0.018, 0.018, SLOT_CHROME, 0xCFD6DE, ao=0.92)

    # 3. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.93, inner_x=0.54, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_suv_body_section, WB, WR, (-0.93, -0.16, 0.84), 0.46, 1.14, cladding=True)
    trim.add_rear_apron(Z_REAR, 0.80, 0.39, 0.59, bright=True)

    # 4. Commanding upright SUV front fascia: shallow intake, body-colour bumper and brushed skid plate
    z_nose = lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.012)
    g_xs = [lerp(-0.50, 0.50, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_xs, lambda x: 0.677 + 0.155 * x*x, lambda x: 0.929 - 0.08 * x*x, z_nose, 0.07, SLOT_CHROME, 0xD4DCE4, forward_sign=1.0, ao=0.96)
    g_in = [lerp(-0.477, 0.477, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_in, lambda x: 0.694 + 0.155 * x*x, lambda x: 0.910 - 0.08 * x*x, lambda x: z_nose(x) + 0.008, 0.06, SLOT_GRILLE, 0x14171C, forward_sign=1.0, ao=0.76)
    for gy in (0.766, 0.838):
        trim.add_fascia_band(g_in, lambda x, y=gy: y - 0.013, lambda x, y=gy: y + 0.013, lambda x: z_nose(x) + 0.014, 0.02, SLOT_CHROME, 0xBCC4CE, forward_sign=1.0, ao=0.92)
    # Rugged lower front bumper cladding & brushed aluminum skid plate
    sk_xs = [lerp(-0.66, 0.66, i / 10.0) for i in range(11)]
    trim.add_fascia_band(sk_xs, lambda x: 0.405, lambda x: 0.540 + 0.13 * x*x, lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.010), 0.06, SLOT_RUBBER, 0x15181C, forward_sign=1.0, ao=0.78)
    sk_in = [lerp(-0.44, 0.44, i / 6.0) for i in range(7)]
    trim.add_fascia_band(sk_in, lambda x: 0.405, lambda x: 0.465, lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.016), 0.04, SLOT_CHROME, 0xB8C0CA, forward_sign=1.0, ao=0.92)

    # 5. Tall modern split LED SUV headlamps (upper DRL eyebrow + dual matrix projectors + amber marker)
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.52, 0.89, i / 6.0) for i in range(7)])
        z_hl = lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.014)
        y_hl_lo = lambda x: lerp(0.76, 0.80, clamp((abs(x) - 0.52) / 0.37, 0.0, 1.0))
        y_hl_hi = lambda x: lerp(0.91, 0.95, clamp((abs(x) - 0.52) / 0.37, 0.0, 1.0))
        trim.add_fascia_band(h_xs, y_hl_lo, y_hl_hi, z_hl, 0.11, SLOT_LAMP_DARK, 0x141A22, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.53, 0.86, i / 6.0) for i in range(7)])
        trim.add_fascia_band(drl_xs, lambda x: y_hl_hi(x) - 0.032, lambda x: y_hl_hi(x) - 0.008, lambda x: z_hl(x) + 0.008, 0.028, SLOT_DRL, 0xFFF4DF, forward_sign=1.0, ao=1.0)
        for px in (0.61, 0.74):
            pxs = sorted([s * (px - 0.044), s * (px + 0.044)])
            trim.add_fascia_band(pxs, lambda x: y_hl_lo(x) + 0.020, lambda x: y_hl_hi(x) - 0.044, lambda x: z_hl(x) + 0.007, 0.025, SLOT_DRL, 0xEDF4FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.84, s * 0.885])
        trim.add_fascia_band(axs, lambda x: y_hl_lo(x) + 0.014, lambda x: y_hl_hi(x) - 0.018, lambda x: z_hl(x) + 0.007, 0.025, SLOT_AMBER, 0xFF9A18, forward_sign=1.0, ao=1.0)

    trim.add_box(0, 1.701, -2.204, 0.57, 0.029, 0.018, SLOT_TAIL, 0xDF1C14)
    trim.add_box(0, 0.875, -2.465, 0.96, 0.021, 0.022, SLOT_CHROME, 0xBCC7CF)

    # 6. Rear SUV tailgate: full-width sculpted ruby LED lightbar + rugged diffuser skid plate
    z_tail = lambda x: surface_z_for_fascia(_body_bounds, x, -1.96, Z_REAR, out_pad=0.014)
    t_xs = [lerp(-0.88, 0.88, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_xs, lambda x: 0.96, lambda x: 1.11, z_tail, 0.09, SLOT_LAMP_DARK, 0x101318, forward_sign=-1.0, ao=0.84)
    t_bar = [lerp(-0.86, 0.86, i / 14.0) for i in range(15)]
    trim.add_fascia_band(t_bar, lambda x: 1.045, lambda x: 1.088, lambda x: z_tail(x) - 0.008, 0.03, SLOT_TAIL, 0xE61E14, forward_sign=-1.0, ao=1.0)
    for s in (-1.0, 1.0):
        lo_t = sorted([s * lerp(0.54, 0.84, i / 4.0) for i in range(5)])
        trim.add_fascia_band(lo_t, lambda x: 0.985, lambda x: 1.020, lambda x: z_tail(x) - 0.008, 0.025, SLOT_TAIL, 0xD2160E, forward_sign=-1.0, ao=1.0)
        rv_t = sorted([s * 0.36, s * 0.50])
        trim.add_fascia_band(rv_t, lambda x: 0.988, lambda x: 1.016, lambda x: z_tail(x) - 0.008, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    trim.add_curved_splitter(_body_bounds, -2.42, -2.06, 0.34, 0.49, 0.88, SLOT_RUBBER, 0x16191E, ao=0.80)
    rsk_xs = [lerp(-0.52, 0.52, i / 6.0) for i in range(7)]
    trim.add_fascia_band(rsk_xs, lambda x: 0.42, lambda x: 0.48, lambda x: surface_z_for_fascia(_body_bounds, x, -1.96, -2.42, out_pad=0.012), 0.03, SLOT_CHROME, 0xB8C0CA, forward_sign=-1.0, ao=0.92)

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    meta = {
        "archetype": "suv",
        "game_shape": "suv",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "front_plate": [0.0, 0.49, 2.452],
            "rear_plate": [0.0, 0.74, -2.478],
            "headlights": [[0.70, 0.85, 2.38], [-0.70, 0.85, 2.38]],
            "taillights": [[0.68, 1.05, -2.478], [-0.68, 1.05, -2.478]],
        },
    }
    return objs, meta
