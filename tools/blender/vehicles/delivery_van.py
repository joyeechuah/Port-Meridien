"""Original Coastal Commercial Delivery Van generator ('van' traffic archetype).

Footprint matched to TPROF.sedan traffic collision envelope & wheel layout (js/cars.js):
  w = 1.90 m (half-w 0.95), wb = 1.42 m (axles z = +-1.42), tr = 0.86 m,
  rear = -2.38 m, front = +2.34 m, roof = 2.02 m, wr = 0.34 m.
"""

import math
import bpy
from vehicle_kit import (
    MeshBuilder,
    build_shared_materials,
    build_adaptive_zs,
    wheel_arch_height,
    fender_flare_amount,
    surface_z_for_fascia,
    clamp,
    lerp,
    smoothstep,
    SLOT_PAINT,
    SLOT_TRIM_BLK,
    SLOT_CHROME,
    SLOT_GRILLE,
    SLOT_LAMP_DARK,
    SLOT_DRL,
    SLOT_AMBER,
    SLOT_TAIL,
    SLOT_REVERSE,
    SLOT_LIVERY_BLU,
    SLOT_RUBBER,
    SLOT_INT_DARK,
)

WB = 1.42
WR = 0.34
TR = 0.86
Z_REAR = -2.36
Z_FRONT = 2.32
ARCH_PAD = 0.058


def _body_bounds(z):
    """Commercial van profile: full-height cargo box (-2.36..+1.06), raked cab windscreen (+1.06..+1.72), short nose (+1.72..+2.32)."""
    if z > 1.98:
        t = smoothstep(1.98, Z_FRONT, z)
        bot = 0.28 + 0.10 * (t ** 1.7)
        top = 1.12 - 0.14 * (t ** 1.6)
        hw = 0.915 - 0.14 * (t ** 1.85)
    elif z > 1.56:
        t = (z - 1.56) / (1.98 - 1.56)
        bot = 0.27 + 0.01 * t
        top = 1.24 - 0.12 * (t ** 1.1)
        hw = 0.935 - 0.02 * t
    elif z > 0.96:
        # Cab greenhouse zone — lower body stays at beltline y=1.24 while glass/roof complete the cab!
        bot = 0.27
        top = 1.24
        hw = 0.935
    elif z > -2.14:
        # Full-height sculpted commercial cargo body!
        bot = 0.27
        top = 1.98 + 0.02 * math.sin(smoothstep(-2.14, 0.96, z) * math.pi)
        hw = 0.935
    else:
        t = smoothstep(-2.14, Z_REAR, z)
        bot = 0.27 + 0.09 * (t ** 1.6)
        top = 1.98 - 0.06 * (t ** 1.8)
        hw = 0.935 - 0.08 * (t ** 1.9)

    hw += fender_flare_amount(z, WB, WR, flare_front=0.014, flare_rear=0.016, arch_pad=ARCH_PAD)
    hw = min(0.955, hw)
    return bot, top, hw


def _van_body_section(z):
    bot, top, hw = _body_bounds(z)
    arch = wheel_arch_height(z, WB, WR, arch_pad=ARCH_PAD)
    top_s = max(top, arch + 0.12) if arch > 0.0 else top
    sill_y = max(bot, min(top_s - 0.10, arch)) if arch > 0.0 else bot
    floor_x = min(hw * 0.74, TR - 0.34) if arch > 0.0 else hw * 0.74

    # Slight subtle inward tumblehome on upper cargo walls above beltline
    is_cargo = z <= 0.96
    upper_tuck = 0.065 if is_cargo else 0.020
    h = max(0.08, top_s - sill_y)
    return [
        (0.0, bot),
        (floor_x, bot + 0.010),
        (hw * 0.92, sill_y + 0.020),
        (hw * 0.99, sill_y + h * 0.14),
        (hw * 1.00, sill_y + h * 0.44),
        (hw * 0.99 - upper_tuck * 0.35, sill_y + h * 0.72),
        (hw * 0.96 - upper_tuck * 0.85, top_s - 0.065 if is_cargo else top_s - 0.018),
        (hw * 0.88 - upper_tuck, top_s - 0.006),
        (hw * 0.48, top_s + 0.022),
        (0.0, top_s + 0.032),
    ]


def _van_body_ao(gx, gy, gz):
    base = clamp(0.68 + 0.32 * smoothstep(0.25, 1.65, gy), 0.68, 1.0)
    arch = wheel_arch_height(gz, WB, WR, arch_pad=ARCH_PAD)
    if arch > 0.0 and gy < arch + 0.065 and abs(gx) > 0.66:
        base *= 0.85
    # Cargo panel seam & cab door shut lines
    if abs(gx) > 0.75 and gy > 0.40:
        if abs(gz - 0.94) < 0.03 or abs(gz + 0.15) < 0.03 or abs(gz + 1.25) < 0.03:
            base *= 0.91
    return clamp(base, 0.58, 1.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_body, mat_trim, mat_glass = build_shared_materials("DeliveryVan")

    body = MeshBuilder("Body")
    trim = MeshBuilder("Trim")
    glass = MeshBuilder("Glass")

    # 1. Sculpted commercial cargo van body (split cleanly at cab bulkhead z=0.96 so cab roof & windscreen stay sharp!)
    cargo_zs = build_adaptive_zs(Z_REAR, 0.96, WB, WR, arch_pad=ARCH_PAD, extra_zs=(-1.25, -0.15, 0.50, 0.92, 0.96))
    # Remove any stations > 0.96 from cargo loft
    cargo_zs = [z for z in cargo_zs if z <= 0.96]
    if cargo_zs[-1] < 0.96:
        cargo_zs.append(0.96)
    body.add_symmetric_loft(cargo_zs, _van_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_van_body_ao)

    # Lower cab & short nose loft from z=0.92 -> Z_FRONT
    cab_zs = [z for z in build_adaptive_zs(0.92, Z_FRONT, WB, WR, arch_pad=ARCH_PAD, extra_zs=(1.05, 1.56, 1.98)) if z >= 0.92]
    if cab_zs[0] > 0.92:
        cab_zs.insert(0, 0.92)
    body.add_symmetric_loft(cab_zs, _van_body_section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_van_body_ao)

    # 2. Forward cab roof extension (z = 0.90 -> 1.32) smoothly merging into the cargo roof
    cab_roof_zs = [0.88, 1.02, 1.18, 1.32]

    def cab_roof_sec(z):
        t = smoothstep(0.90, 1.32, z)
        hw = lerp(0.84, 0.77, t)
        yt = lerp(1.995, 1.935, t ** 1.4)
        return [
            (0.0, yt - 0.045),
            (hw * 0.94, yt - 0.048),
            (hw, yt - 0.014),
            (hw * 0.65, yt + 0.015),
            (0.0, yt + 0.028),
        ]

    body.add_symmetric_loft(cab_roof_zs, cab_roof_sec, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=lambda x, y, z: 0.97)

    # 3. Forward cab wrap-around Glass (windscreen + front cab door windows) + painted A-pillars
    glass_zs = [0.92, 1.10, 1.32, 1.52, 1.72, 1.84]

    def cab_glass_sec(z):
        yb = 1.22
        hwb = 0.89 - 0.06 * smoothstep(1.32, 1.84, z)
        if z > 1.32:
            t = smoothstep(1.32, 1.84, z)
            yt = lerp(1.92, 1.25, t)
            hwt = lerp(0.76, hwb * 0.92, t)
        else:
            yt = lerp(1.96, 1.92, smoothstep(0.92, 1.32, z))
            hwt = lerp(0.81, 0.76, smoothstep(0.92, 1.32, z))
        return [
            (0.0, yb),
            (hwb, yb),
            (lerp(hwb, hwt, 0.50) + 0.012, lerp(yb, yt, 0.52)),
            (hwt, yt),
            (0.0, yt + 0.012),
        ]

    trim.add_cabin_lining(glass_zs, cab_glass_sec)
    glass.add_symmetric_loft(glass_zs, cab_glass_sec, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True)

    # Flush A-pillars, large commercial twin-arm mirrors, sliding cargo door track, lower rubber cladding
    for s in (-1.0, 1.0):
        # Painted A-pillar sweeping along windscreen edge
        body.add_tapered_box(
            (s * 0.84, 1.24, 1.80),
            (s * 0.76, 1.92, 1.32),
            0.056, 0.052, 0.050, 0.048, SLOT_PAINT, 0xFFFFFF, ao=0.95, smooth=True,
        )
        # Commercial wide vertical side mirror on twin stalks
        trim.add_tapered_box((s * 0.89, 1.32, 1.52), (s * 1.04, 1.38, 1.50), 0.026, 0.026, 0.024, 0.024, SLOT_TRIM_BLK, 0x16191E, ao=0.86)
        trim.add_tapered_box((s * 0.89, 1.22, 1.52), (s * 1.04, 1.24, 1.50), 0.026, 0.026, 0.024, 0.024, SLOT_TRIM_BLK, 0x16191E, ao=0.86)
        trim.add_box(s * 1.04, 1.32, 1.49, 0.075, 0.22, 0.11, SLOT_TRIM_BLK, 0x15181D, ao=0.88)
        # Rugged matte-black lower side body molding between axles
        trim.add_side_panel(s, [-0.94, -0.45, 0.0, 0.45, 0.94], lambda z: 0.30, lambda z: 0.52, _van_body_section, 0.016, 0.026, SLOT_RUBBER, 0x181B20, ao=0.80)
        # Commercial cab & sliding cargo door handles
        trim.add_side_panel(s, [1.04, 1.12, 1.20], lambda z: 1.02, lambda z: 1.06, _van_body_section, 0.016, 0.016, SLOT_TRIM_BLK, 0x15181C, ao=0.86)
        # Sliding cargo door recessed track rail along right/left cargo flank
        trim.add_side_panel(s, [-1.96, -1.10, -0.18], lambda z: 1.14, lambda z: 1.18, _van_body_section, 0.012, 0.016, SLOT_TRIM_BLK, 0x14171C, ao=0.82)
        # Subtle coastal utility stripe along cargo body
        trim.add_side_panel(s, [-2.18, -1.15, 0.0, 0.88], lambda z: 0.92, lambda z: 0.98, _van_body_section, 0.010, 0.014, SLOT_LIVERY_BLU, 0x357C9F, ao=0.92)

    # Pressed cargo panels, rail stops and rear door hardware.
    for s in (-1, 1):
        for y in (1.30, 1.73):
            trim.add_side_panel(s, [-1.94, -1.66, -1.43, -1.22, -0.93, 0.1, 0.74], lambda z: y, lambda z: y + 0.015,
                                _van_body_section, 0.017, 0.012, SLOT_RUBBER, 0xA2A9B1)
        for y in (0.68, 1.65):
            trim.add_box(s * 0.62, y, -2.37, 0.105, 0.056, 0.041, SLOT_TRIM_BLK, 0x384248)
        trim.add_box(s * 0.36, 1.54, -2.363, 0.62, 0.48, 0.012, SLOT_TRIM_BLK, 0x243948)
        trim.add_box(s * 0.73, 1.08, -2.364, 0.10, 0.65, 0.028, SLOT_LAMP_DARK, 0x272D32)
        trim.add_box(s * 0.73, 1.17, -2.381, 0.049, 0.39, 0.012, SLOT_TAIL, 0xDE2620)

    # Roof amber clearance marker lamps above windscreen
    for mx in (-0.42, 0.0, 0.42):
        trim.add_box(mx, 1.955, 1.32, 0.085, 0.028, 0.035, SLOT_AMBER, 0xFF9C1A, ao=1.0)

    # 4. Wheel well liners
    trim.add_wheel_wells(WB, WR, track_x=0.86, inner_x=0.48, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(_van_body_section, WB, WR, (-0.84, 0.82), 0.53, 1.81, cladding=True)
    trim.add_rear_apron(Z_REAR, 0.76, 0.32, 0.392)

    # 5. Commercial front fascia: rugged dark grille, matte bumper, headlamps
    z_nose = lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.012)
    g_xs = [lerp(-0.48, 0.48, i / 8.0) for i in range(9)]
    trim.add_fascia_band(g_xs, lambda x: 0.62, lambda x: 0.96, z_nose, 0.06, SLOT_TRIM_BLK, 0x15181C, forward_sign=1.0, ao=0.82)
    for gy in (0.68, 0.75, 0.82, 0.89):
        trim.add_fascia_band(g_xs, lambda x, y=gy: y - 0.010, lambda x, y=gy: y + 0.010, lambda x: z_nose(x) + 0.010, 0.02, SLOT_GRILLE, 0x2A3038, forward_sign=1.0, ao=0.88)
    # Rugged matte-black full-width front bumper
    b_xs = [lerp(-0.78, 0.78, i / 10.0) for i in range(11)]
    # Recess the middle of the bumper behind the fixed front plate.
    def bumper(x):
        nose = surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.016)
        return nose - 0.022 * (1 - smoothstep(0.30, 0.55, abs(x)))

    trim.add_fascia_band(b_xs, lambda x: 0.34, lambda x: 0.56, bumper, 0.08, SLOT_RUBBER, 0x16191E, ao=0.80)
    trim.add_box(0.0, 1.03, 2.28, 0.080, 0.028, 0.022, SLOT_CHROME, 0xD8DFE6, rot_x=0.25, ao=0.96)

    # Tall commercial rectangular LED headlamps
    for s in (-1.0, 1.0):
        h_xs = sorted([s * lerp(0.50, 0.82, i / 5.0) for i in range(6)])
        z_hl = lambda x: surface_z_for_fascia(_body_bounds, x, 1.98, Z_FRONT, out_pad=0.014)
        trim.add_fascia_band(h_xs, lambda x: 0.72, lambda x: 0.96, z_hl, 0.10, SLOT_LAMP_DARK, 0x141A22, forward_sign=1.0, ao=0.88)
        drl_xs = sorted([s * lerp(0.52, 0.79, i / 4.0) for i in range(5)])
        trim.add_fascia_band(drl_xs, lambda x: 0.74, lambda x: 0.78, lambda x: z_hl(x) + 0.008, 0.024, SLOT_DRL, 0xFFF4E0, forward_sign=1.0, ao=1.0)
        trim.add_fascia_band(drl_xs, lambda x: 0.82, lambda x: 0.92, lambda x: z_hl(x) + 0.007, 0.024, SLOT_DRL, 0xEEF5FF, forward_sign=1.0, ao=1.0)
        axs = sorted([s * 0.78, s * 0.82])
        trim.add_fascia_band(axs, lambda x: 0.74, lambda x: 0.94, lambda x: z_hl(x) + 0.007, 0.024, SLOT_AMBER, 0xFF9A18, forward_sign=1.0, ao=1.0)

    # 6. Rear twin cargo doors (vertical seam, vertical stacked ruby taillights, high 3rd brake light, rear step bumper)
    z_tail = lambda x: surface_z_for_fascia(_body_bounds, x, -2.05, Z_REAR, out_pad=0.012)
    # Center twin cargo door seam + handle
    trim.add_box(0.0, 1.25, Z_REAR - 0.012, 0.018, 1.32, 0.022, SLOT_TRIM_BLK, 0x14171C, ao=0.82)
    trim.add_box(0.09, 1.08, Z_REAR - 0.018, 0.045, 0.14, 0.028, SLOT_TRIM_BLK, 0x16191E, ao=0.86)
    # High-mount 3rd brake light at top of rear doors
    trim.add_box(0.0, 1.91, Z_REAR + 0.015, 0.28, 0.042, 0.036, SLOT_TAIL, 0xE61E14, ao=1.0)
    # Vertical stacked commercial rear taillights
    for s in (-1.0, 1.0):
        t_xs = sorted([s * lerp(0.72, 0.86, i / 3.0) for i in range(4)])
        trim.add_fascia_band(t_xs, lambda x: 0.78, lambda x: 1.42, z_tail, 0.08, SLOT_LAMP_DARK, 0x14161B, forward_sign=-1.0, ao=0.84)
        trim.add_fascia_band(t_xs, lambda x: 0.96, lambda x: 1.38, lambda x: z_tail(x) - 0.008, 0.024, SLOT_TAIL, 0xE21C14, forward_sign=-1.0, ao=1.0)
        trim.add_fascia_band(t_xs, lambda x: 0.82, lambda x: 0.93, lambda x: z_tail(x) - 0.008, 0.022, SLOT_REVERSE, 0xE2EEFA, forward_sign=-1.0, ao=0.96)
    # Rugged rear step bumper
    rb_xs = [lerp(-0.84, 0.84, i / 10.0) for i in range(11)]
    trim.add_fascia_band(rb_xs, lambda x: 0.31, lambda x: 0.394, lambda x: surface_z_for_fascia(_body_bounds, x, -2.05, Z_REAR, out_pad=0.035), 0.12, SLOT_RUBBER, 0x16191E, forward_sign=-1.0, ao=0.80)

    objs = [
        body.to_object(mat_body),
        trim.to_object(mat_trim),
        glass.to_object(mat_glass),
    ]
    meta = {
        "archetype": "delivery-van",
        "game_shape": "van",
        "wheelbase_half": WB,
        "wheel_radius": WR,
        "track_half": TR,
        "anchors": {
            "rear_step": [0.0, 0.40, -2.40],
        },
    }
    return objs, meta
