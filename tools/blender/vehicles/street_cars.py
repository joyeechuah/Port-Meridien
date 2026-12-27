"""Original hatchback, muscle coupe and open roadster (Port Meridien 'hatch', 'muscle' and 'roadster' classes).

Each matches its outline in PROF (js/cars.js), so the game's wheels, plates, wings and exhausts fit it.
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
    lerp,
    smoothstep,
    to_bl,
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
    SLOT_INT_DARK,
)

ARCH_PAD = 0.056
REFLECTORS = lambda lo, hi: [(a, b, lo, hi, SLOT_TAIL, 0xB51512) for a, b in ((-59, -47), (47, 59))]


def _spread(a, b, n):
    return [lerp(a, b, i / n) for i in range(n + 1)]


def _both(a, b, n):
    """Columns of a lamp on each side, ascending."""
    return [sorted(s * x for x in _spread(a, b, n)) for s in (-1.0, 1.0)]


def _shell(bounds, wb, wr, flares, dome=0.0, rise=0.0, widest=1.015, cockpit=None):
    """The body's cross-section from its floor, deck and half-width along z."""
    def full(z):
        bot, top, hw = bounds(z)
        return bot, top, min(widest, hw + fender_flare_amount(z, wb, wr, flare_front=flares[0], flare_rear=flares[1], arch_pad=ARCH_PAD))

    def section(z):
        bot, top, hw = full(z)
        arch = wheel_arch_height(z, wb, wr, arch_pad=ARCH_PAD)
        deck = max(top, arch + 0.09) if arch > 0.0 else top
        sill = max(bot, min(deck - 0.085, arch)) if arch > 0.0 else bot
        waist = (1.0 - smoothstep(wb - wr - 0.14, wb - wr + 0.10, z)) * smoothstep(-wb + wr - 0.10, -wb + wr + 0.14, z)
        tuck = 0.036 * waist if arch <= 0.0 else 0.0
        front = smoothstep(0.62, wb, z) * (1.0 - smoothstep(wb + 0.28, wb + 0.66, z))
        h = max(0.08, deck - sill)
        points = [
            (0.0, bot),
            (hw * 0.72, bot + 0.008),
            (hw * 0.90 - tuck, sill + 0.018),
            (hw * 0.97 - tuck * 0.8, sill + h * 0.16),
            (hw * 0.99 - tuck * 0.45, sill + h * 0.29),
            (hw, sill + h * 0.55),
            (hw * 0.985, sill + h * 0.78),
            (hw * 0.925, deck - 0.025 + rise * front * 0.56),
            (hw * 0.80, deck + rise * front),
            (hw * 0.42, (deck + top) * 0.5 + 0.014 - dome * front * 0.7),
            (0.0, top + 0.022 - dome * front),
        ]
        if cockpit and cockpit[0] < z < cockpit[1]:
            points[8:] = [(hw * 0.835, deck - 0.004), (hw * 0.80, cockpit[2]), (0.0, cockpit[2] - 0.01)]
        return points

    return full, section


def _shade(gx, gy, gz):
    return clamp(0.68 + 0.32 * smoothstep(0.20, 1.02, gy), 0.58, 1.0)


def _start(name, section, z_rear, z_front, wb, wr, extra, bonnet):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = build_shared_materials(name)
    body, trim, glass = MeshBuilder("Body"), MeshBuilder("Trim"), MeshBuilder("Glass")
    zs = build_adaptive_zs(z_rear, z_front, wb, wr, arch_pad=ARCH_PAD, extra_zs=extra)
    body.add_symmetric_loft(zs, section, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True, ao_fn=_shade, round_ends=True, bonnet=bonnet)
    trim.wrap_onto(body)
    return mats, body, trim, glass


def _finish(mats, body, trim, glass, archetype, shape, wb, wr, tr, plates, lamps):
    """The three objects, and where the game puts the plates and the glow of the lamps."""
    meta = {
        "archetype": archetype,
        "game_shape": shape,
        "wheelbase_half": wb,
        "wheel_radius": wr,
        "track_half": tr,
        "anchors": {
            "front_plate": trim.plate(plates[0], 1),
            "rear_plate": trim.plate(plates[1], -1),
            "headlights": trim.glow(*lamps[0], 1),
            "taillights": trim.glow(*lamps[1], -1),
        },
    }
    return [m.to_object(mat) for m, mat in zip((body, trim, glass), mats)], meta


def _handles(trim, section, zs, y, slot=SLOT_TRIM_BLK, colour=0x16191E):
    for s in (-1.0, 1.0):
        for z in zs:
            trim.add_side_band(s, [z - 0.07, z, z + 0.07], lambda q: y, lambda q: y + 0.030, 0.013, slot, colour, ao=0.88)


def build_hatch():
    wb, wr, tr, rear, front = 1.28, 0.34, 0.84, -2.00, 1.98

    def bounds(z):
        if z > 1.52:
            t = smoothstep(1.52, front, z)
            return 0.23 + 0.11 * t ** 1.8, 0.885 - 0.073 * t ** 2.4, 0.880 - 0.150 * t ** 2.0
        if z > 0.80:
            t = (z - 0.80) / 0.72
            return 0.22 + 0.01 * t, 0.965 - 0.080 * t ** 1.2, 0.890 - 0.010 * t
        if z > -1.10:
            k = smoothstep(0.30, -1.10, z)
            return 0.22, 0.965 + 0.040 * k, 0.890 + 0.010 * k
        t = smoothstep(-1.10, rear, z)
        return 0.22 + 0.10 * t ** 1.7, 1.005 - 0.015 * t, 0.900 - 0.095 * t ** 2.4

    def roof(z):
        # highest over the front seats, falling to the tailgate
        return 1.432 - (0.078 if z > -0.40 else 0.035) * (z + 0.40) ** 2

    def roof_hw(z):
        return 0.668 - 0.026 * ((z + 0.68) / 0.88) ** 2

    def belt(z):
        return full(z)[1] - 0.014

    def belt_hw(z):
        return full(z)[2] * 0.868

    full, section = _shell(bounds, wb, wr, (0.016, 0.022), rise=0.032, widest=0.920)
    mats, body, trim, glass = _start("Hatchback", section, rear, front, wb, wr, (-0.80, -0.30, 0.36, 0.80), (0.86, 1.84))
    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.90, z_roof_rear=-1.56, z_roof_front=0.20, z_front_base=0.94,
        belt_y_fn=belt, belt_hw_fn=belt_hw,
        roof_y_fn=roof, roof_hw_fn=roof_hw,
        b_pillar_z=-0.34, c_pillar_w_top=0.08, c_pillar_w_bot=0.11, a_pillar_w=0.054,
    )

    # A solid quarter closes the side glass ahead of the rear pillar. It stands upright past the end of the
    # window strip, then leans in with the glass. Rows: height up the glass, lean from belt to roof, how far out
    rows = ((0.0, 0.0, 0.036), (0.19, 0.0, 0.029), (0.56, 0.50, 0.026), (1.0, 1.0, 0.018))
    for s in (-1.0, 1.0):
        def column(t, sink=0.0):
            points = []
            for v, lean, out in rows:
                z = lerp(lerp(-1.42, -1.30, v), lerp(-1.875, -1.555, v), t)
                points.append((s * (lerp(belt_hw(z), roof_hw(z), lean) + out - sink), lerp(belt(z) - (0.0 if v else 0.045), roof(z) - 0.014, v), z))
            return points

        body._faced_loft([column(t) for t in (0.0, 0.5, 1.0)], (s, 0, 0), SLOT_PAINT, 0xFFFFFF, 0.96)
        for t, way in ((0.0, 1), (1.0, -1)):
            body._faced_loft([column(t), column(t, 0.060)], (0, 0, way), SLOT_PAINT, 0xFFFFFF, 0.80, smooth=False)
        # The rear pillar stops short of the deck: carry its foot down into the body
        body.add_tapered_box((s * (belt_hw(-1.855) - 0.022), belt(-1.855) + 0.060, -1.855), (s * (belt_hw(-1.940) - 0.012), belt(-1.940) - 0.040, -1.940),
                             0.040, 0.084, 0.044, 0.084, SLOT_PAINT, 0xFFFFFF, ao=0.96)

    def visor(z):
        t = (z + 1.52) / -0.24
        w, y, d = lerp(0.655, 0.585, t * t), lerp(1.406, 1.384, t), lerp(0.045, 0.016, t)
        return [(0.0, y - d), (w * 0.95, y - d), (w, y - d * 0.5), (w * 0.93, y), (0.0, y + 0.012)]

    body.add_symmetric_loft([-1.76, -1.70, -1.62, -1.52], visor, SLOT_PAINT, 0xFFFFFF, ao_fn=lambda x, y, z: 0.96)
    trim.add_box(0, 1.360, -1.735, 0.30, 0.018, 0.020, SLOT_TAIL, 0xDF1C14)
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.775, y_root=1.010, z_root=0.52, reach=0.160, cap_w=0.150, cap_h=0.094, cap_l=0.160, body_builder=body)
        trim.add_side_band(s, _spread(-0.86, 0.86, 4), lambda z: 0.262, lambda z: 0.300, 0.012, SLOT_RUBBER, 0x1A1D22, ao=0.82)
    _handles(trim, section, (0.02, -0.70), 0.800)
    trim.add_wheel_wells(wb, wr, track_x=0.85, inner_x=0.46, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(section, wb, wr, (-0.80, -0.08, 0.68), 0.29, 0.915)
    arch = wb + wr + ARCH_PAD
    trim.add_bumper(1, arch, 0.42, [(0.350, 0.003), (0.325, 0.014), (0.255, 0.012), (0.228, -0.010)], SLOT_RUBBER, 0x1A1D22)
    trim.add_bumper(-1, arch, 0.50, [(0.415, 0.003), (0.390, 0.014), (0.300, 0.012), (0.240, -0.020)], SLOT_RUBBER, 0x1A1D22,
                    strips=REFLECTORS(0.330, 0.356))

    # The bonnet's edge: back along both wings and round the nose
    half = [(0.0, 1.905), (0.16, 1.903), (0.32, 1.895), (0.43, 1.882), (0.53, 1.860), (0.585, 1.800), (0.603, 1.730), (0.611, 1.700),
            (0.618, 1.660), (0.625, 1.589), (0.630, 1.540), (0.637, 1.470), (0.650, 1.280), (0.660, 1.090), (0.664, 0.985)]
    path = [(-x, z) for x, z in half[:0:-1]] + half
    edge = []
    for i, (x, z) in enumerate(path):
        (x0, z0), (x1, z1) = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        size = math.hypot(x1 - x0, z1 - z0)
        nx, nz = (z1 - z0) / size * 0.007, (x0 - x1) / size * 0.007
        edge.append([(x + d * nx, trim.hull.ray_cast(to_bl(x + d * nx, 2.0, z + d * nz), to_bl(0, -1, 0))[0].z + 0.005, z + d * nz)
                     for d in (-1, 1)])
    trim._faced_loft(edge, (0, 1, 0), SLOT_TRIM_BLK, 0x20262C, 1.0)

    # A wide lower mouth, a slim dark bar between the lamps
    trim.add_fascia_band(_spread(-0.50, 0.50, 8), lambda x: 0.352, lambda x: 0.520 - 0.10 * x * x, 0.010, 0.06, SLOT_GRILLE, 0x12151A, ao=0.78)
    trim.add_fascia_band(_spread(-0.47, 0.47, 6), lambda x: 0.430, lambda x: 0.444, 0.016, 0.02, SLOT_CARBON, 0x4A535D, ao=0.95)
    trim.add_fascia_band(_spread(-0.44, 0.44, 8), lambda x: 0.640, lambda x: 0.684, 0.010, 0.05, SLOT_LAMP_DARK, 0x14181E, ao=0.82)

    def low(x):
        return 0.578 + 0.030 * clamp((abs(x) - 0.42) / 0.40, 0, 1)

    def high(x):
        return 0.728 + 0.034 * clamp((abs(x) - 0.42) / 0.40, 0, 1)

    for k, s in enumerate((-1.0, 1.0)):
        # One main lens under an L of daytime light, the indicator low on the corner
        trim.add_fascia_band(_both(0.42, 0.82, 5)[k], low, high, 0.012, 0.10, SLOT_LAMP_DARK, 0x141A22, ao=0.88)
        trim.add_fascia_band(_both(0.435, 0.805, 5)[k], lambda x: high(x) - 0.030, lambda x: high(x) - 0.010, 0.020, 0.03, SLOT_DRL, 0xFFF4DF)
        trim.add_fascia_band(sorted([s * 0.435, s * 0.462]), lambda x: low(x) + 0.012, lambda x: high(x) - 0.034, 0.020, 0.03, SLOT_DRL, 0xFFF4DF)
        trim.add_fascia_band(sorted([s * 0.510, s * 0.655]), lambda x: low(x) + 0.024, lambda x: high(x) - 0.050, 0.019, 0.025, SLOT_DRL, 0xEDF4FF)
        trim.add_fascia_band(_both(0.690, 0.800, 2)[k], lambda x: low(x) + 0.012, lambda x: low(x) + 0.034, 0.019, 0.025, SLOT_AMBER, 0xFF9C1A)
        # Tall rear lamps: a red hook over the top and down the corner
        trim.add_fascia_band(_both(0.520, 0.830, 6)[k], lambda x: 0.690, lambda x: 0.905, 0.014, 0.09, SLOT_LAMP_DARK, 0x14161B, -1.0, ao=0.85)
        trim.add_fascia_band(_both(0.535, 0.815, 4)[k], lambda x: 0.862, lambda x: 0.892, 0.022, 0.03, SLOT_TAIL, 0xE61E14, -1.0)
        trim.add_fascia_band(_both(0.755, 0.812, 2)[k], lambda x: 0.704, lambda x: 0.856, 0.020, 0.03, SLOT_TAIL, 0xD4160E, -1.0)
        trim.add_fascia_band(sorted([s * 0.535, s * 0.630]), lambda x: 0.706, lambda x: 0.746, 0.021, 0.025, SLOT_REVERSE, 0xE2EEFA, -1.0, ao=0.96)
        trim.add_fascia_band(sorted([s * 0.645, s * 0.735]), lambda x: 0.706, lambda x: 0.746, 0.021, 0.025, SLOT_AMBER, 0xE8861A, -1.0, ao=0.96)
        # The tailgate's opening line, with its handle over the plate
        trim.add_fascia_band(sorted([s * 0.496, s * 0.508]), lambda x: 0.478, lambda x: 0.930, 0.004, 0.01, SLOT_TRIM_BLK, 0x20262C, -1.0)
    trim.add_fascia_band(_spread(-0.496, 0.496, 4), lambda x: 0.470, lambda x: 0.482, 0.004, 0.01, SLOT_TRIM_BLK, 0x20262C, -1.0)
    trim.add_fascia_band(_spread(-0.27, 0.27, 2), lambda x: 0.682, lambda x: 0.708, 0.014, 0.03, SLOT_TRIM_BLK, 0x16191E, -1.0)
    return _finish(mats, body, trim, glass, "hatchback", "hatch", wb, wr, tr,
                   (0.31, 0.61), ((0.60, 0.66), (0.68, 0.80)))


def build_muscle():
    wb, wr, tr, rear, front = 1.50, 0.37, 0.92, -2.44, 2.40

    def bounds(z):
        if z > 1.96:
            t = smoothstep(1.96, front, z)
            return 0.25 + 0.11 * t ** 1.8, 0.945 - 0.040 * t ** 2.4, 0.965 - 0.105 * t ** 2.6
        if z > 0.52:
            t = (z - 0.52) / 1.44
            return 0.24 + 0.01 * t, 0.985 - 0.040 * t, 0.972 - 0.007 * t
        if z > -1.00:
            k = smoothstep(-0.20, -1.00, z)
            return 0.24, 0.985 + 0.045 * k, 0.972 + 0.022 * k
        t = smoothstep(-1.00, rear, z)
        lip = 0.050 * math.exp(-((z + 2.36) / 0.12) ** 2)
        return 0.24 + 0.14 * t ** 1.7, 1.030 - 0.020 * t + lip, 0.994 - 0.125 * t ** 2.2

    # A short cabin well back between a long level bonnet and a flat boot
    def roof(z):
        return 1.332 - 0.018 * ((z + 0.56) / 0.50) ** 2

    def roof_hw(z):
        return 0.684 - 0.022 * ((z + 0.56) / 0.50) ** 2

    def belt(z):
        return full(z)[1] - 0.014

    def belt_hw(z):
        # Drawn in towards the tail, so that the rear pillars stand on the shoulder
        return full(z)[2] * 0.822 - 0.050 * smoothstep(-0.90, -1.25, z)

    full, section = _shell(bounds, wb, wr, (0.022, 0.034), rise=0.046, dome=-0.012, widest=1.020)
    mats, body, trim, glass = _start("MuscleCoupe", section, rear, front, wb, wr, (-0.90, -0.30, 0.36, 0.80), (0.80, 2.28))
    build_watertight_greenhouse(
        body, trim, glass,
        z_rear_base=-1.52, z_roof_rear=-1.06, z_roof_front=-0.06, z_front_base=0.60,
        belt_y_fn=belt, belt_hw_fn=belt_hw,
        roof_y_fn=roof, roof_hw_fn=roof_hw,
        b_pillar_z=-0.60, c_pillar_w_top=0.08, c_pillar_w_bot=0.12, a_pillar_w=0.056,
    )

    # Solid rear quarter, roof to shoulder, broad and upright. It wraps the pillar, hides the tail of the belt strip and stands on the deck.
    def deck_y(x, z):
        return trim.hull.ray_cast(to_bl(x, 2.0, z), to_bl(0, -1, 0))[0].z

    def glass_x(z, y):
        v = clamp((y - belt(z)) / (roof(z) - belt(z)), 0, 1)
        return lerp(belt_hw(z), roof_hw(z), v) - 0.011 + 0.056 * v * (1 - v)

    quarter = []
    for u in (0, 0.25, 0.5, 0.75, 1):
        z, y = lerp(-1.06, -1.52, u), lerp(roof(-1.06) - 0.006, belt(-1.52), u)
        back, lead = z - lerp(0.030, 0.062, u), z + lerp(0.20, 0.46, u)
        spread = 0.045 * u**2
        rib, glass_out = lerp(roof_hw(-1.06) + 0.018, belt_hw(-1.52) + 0.026, u) + spread, glass_x(lead, y) + spread
        row = ((rib - spread - 0.038, back), (rib, back), (glass_out + 0.040, lead), (glass_out - spread - 0.010, lead + 0.016))
        quarter.append([(x, y if u < 1 else deck_y(x, q) - 0.010, q) for x, q in row])
    for s in (-1.0, 1.0):
        for k in range(3):  # rear edge, side and front return, apart so that each edge stays crisp
            face = [[(s * x, y, z) for x, y, z in row[k:k + 2]] for row in quarter]
            body.add_open_loft(face if s > 0 else face[::-1], SLOT_PAINT, 0xFFFFFF, ao=0.96)

    # Bonnet scoop, open at the front
    def scoop(z):
        t = clamp((z - 0.98) / 0.66, 0, 1)
        w, y = lerp(0.20, 0.27, t), full(z)[1] + 0.028 + 0.058 * smoothstep(0, 0.8, t)
        return [(0.0, y - 0.10), (w, y - 0.10), (w * 0.98, y - 0.020), (w * 0.86, y), (0.0, y + 0.006)]

    body.add_symmetric_loft([0.98, 1.16, 1.36, 1.56, 1.64], scoop, SLOT_PAINT, 0xFFFFFF, ao_fn=lambda x, y, z: 0.95)
    y = full(1.64)[1] + 0.048
    trim.add_box(0, y, 1.642, 0.44, 0.044, 0.012, SLOT_GRILLE, 0x0E1115, ao=0.7)
    for s in (-1.0, 1.0):
        trim.add_mirror_pod(s, x_root=0.835, y_root=1.030, z_root=0.22, reach=0.165, cap_w=0.160, cap_h=0.092, cap_l=0.170, body_builder=body)
        trim.add_side_band(s, _spread(-1.02, 1.02, 4), lambda z: 0.268, lambda z: 0.306, 0.012, SLOT_CARBON, 0x171A1F, ao=0.80)
        # Twin gills in the rear haunch
        for z in (-0.93, -0.83):
            trim.add_side_band(s, [z - 0.030, z, z + 0.030], lambda q, z=z: 0.700 + 0.5 * (q - z), lambda q, z=z: 0.840 + 0.5 * (q - z), 0.008, SLOT_GRILLE, 0x12151A, ao=0.75)
    _handles(trim, section, (-0.56,), 0.812)
    trim.add_wheel_wells(wb, wr, track_x=0.935, inner_x=0.52, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(section, wb, wr, (-0.70, 0.66), 0.30, 0.925)
    arch = wb + wr + ARCH_PAD
    trim.add_bumper(1, arch, 0.45, [(0.402, 0.003), (0.376, 0.015), (0.270, 0.013), (0.250, 0.034), (0.232, 0.026)], SLOT_CARBON, 0x16191E)
    trim.add_bumper(-1, arch, 0.50, [(0.470, 0.003), (0.445, 0.015), (0.310, 0.012), (0.246, -0.024)], SLOT_CARBON, 0x1B1F25,
                    strips=REFLECTORS(0.400, 0.426))
    # One wide dark mouth from corner to corner, with the lamps set into it
    trim.add_fascia_band(_spread(-0.84, 0.84, 14), lambda x: 0.585, lambda x: 0.775 - 0.020 * x * x, 0.010, 0.10, SLOT_GRILLE, 0x101318, ao=0.78)
    for y in (0.640, 0.690, 0.737):
        trim.add_fascia_band(_spread(-0.42, 0.42, 6), lambda x, y=y: y - 0.006, lambda x, y=y: y + 0.006, 0.016, 0.02, SLOT_CARBON, 0x4C555F, ao=0.95)
    trim.add_fascia_band(_spread(-0.52, 0.52, 8), lambda x: 0.418, lambda x: 0.520 - 0.05 * x * x, 0.010, 0.06, SLOT_GRILLE, 0x12151A, ao=0.75)
    for k, s in enumerate((-1.0, 1.0)):
        for a, b in ((0.475, 0.605), (0.640, 0.770)):
            trim.add_fascia_band(_both(a, b, 2)[k], lambda x: 0.612, lambda x: 0.742, 0.018, 0.03, SLOT_LAMP_DARK, 0x29313B, ao=1.0)
            trim.add_fascia_band(_both(a + 0.022, b - 0.022, 2)[k], lambda x: 0.634, lambda x: 0.720, 0.025, 0.03, SLOT_DRL, 0xF3F6FF)
        trim.add_fascia_band(_both(0.788, 0.832, 2)[k], lambda x: 0.618, lambda x: 0.735, 0.018, 0.03, SLOT_AMBER, 0xFF9C1A)
    # Three upright bars each side of a dark tail panel
    trim.add_fascia_band(_spread(-0.84, 0.84, 14), lambda x: 0.720, lambda x: 0.905, 0.012, 0.09, SLOT_LAMP_DARK, 0x101318, -1.0, ao=0.82)
    for k, s in enumerate((-1.0, 1.0)):
        for x in (0.455, 0.585, 0.715):
            trim.add_fascia_band(_both(x - 0.050, x + 0.050, 2)[k], lambda x: 0.742, lambda x: 0.884, 0.020, 0.03, SLOT_TAIL, 0xE01B12, -1.0)
        trim.add_fascia_band(_both(0.310, 0.385, 1)[k], lambda x: 0.752, lambda x: 0.790, 0.020, 0.025, SLOT_REVERSE, 0xE2EEFA, -1.0, ao=0.96)
    return _finish(mats, body, trim, glass, "muscle-coupe", "muscle", wb, wr, tr,
                   (0.325, 0.590), ((0.62, 0.68), (0.585, 0.81)))


def build_roadster():
    wb, wr, tr, rear, front = 1.30, 0.33, 0.86, -2.16, 2.13

    def bounds(z):
        if z > 1.68:
            t = smoothstep(1.68, front, z)
            return 0.23 + 0.12 * t ** 1.8, 0.765 - 0.100 * t ** 1.7, 0.900 - 0.195 * t ** 1.9
        if z > 0.50:
            t = (z - 0.50) / 1.18
            return 0.22 + 0.01 * t, 0.905 - 0.140 * t ** 1.15, 0.912 - 0.012 * t
        if z > -1.05:
            k = smoothstep(-0.20, -1.05, z)
            return 0.22, 0.905 + 0.038 * k, 0.912 + 0.018 * k
        t = smoothstep(-1.05, rear, z)
        lip = 0.030 * math.exp(-((z + 2.02) / 0.14) ** 2)
        return 0.22 + 0.14 * t ** 1.7, 0.943 - 0.050 * t + lip, 0.930 - 0.150 * t ** 1.9

    pit = (-1.105, 0.345, 0.560)
    full, section = _shell(bounds, wb, wr, (0.020, 0.030), rise=0.058, dome=0.012, widest=0.950, cockpit=pit)
    mats, body, trim, glass = _start("Roadster", section, rear, front, wb, wr, (-1.12, -1.09, -0.70, -0.20, 0.33, 0.36, 0.80), (0.70, 2.00))

    # The cockpit: a dark tub just inside the painted opening, a dash and a wheel
    rings = []
    for z in (-1.092, -0.70, -0.20, 0.332):
        _, top, hw = full(z)
        w, floor = hw * 0.80 - 0.010, pit[2] + 0.012
        rings.append([(w + 0.026, top - 0.016, z), (w, floor, z), (0.0, floor - 0.006, z), (-w, floor, z), (-w - 0.026, top - 0.016, z)])
    trim._faced_loft(rings, (0, 1, 0), SLOT_INT_DARK, 0x20242A, 0.80)
    for ring, way in ((rings[0], 1), (rings[-1], -1)):
        trim._cap(ring, (0, 0, way), SLOT_INT_DARK, 0x191C21, 0.75)
    trim.add_tube_loft([[(x, 0.700, 0.325), (x, 0.700, 0.135), (x, 0.845, 0.105), (x, 0.895, 0.180), (x, 0.905, 0.325)] for x in _spread(-0.725, 0.725, 4)],
                       SLOT_INT_DARK, 0x15181C, ao=0.92, smooth=False)
    trim.add_box(0, 0.640, -0.28, 0.20, 0.13, 0.62, SLOT_INT_DARK, 0x17191E, ao=0.85)
    ring = [(0.36 + 0.150 * math.cos(a), 0.895 + 0.142 * math.sin(a), 0.020 + 0.050 * math.sin(a)) for a in (math.tau * i / 12 for i in range(13))]
    for p, q in zip(ring, ring[1:]):
        trim.add_tapered_box(p, q, 0.022, 0.022, 0.022, 0.022, SLOT_INT_DARK, 0x101215)
    trim.add_box(0.36, 0.892, 0.022, 0.27, 0.030, 0.018, SLOT_INT_DARK, 0x24282E, rot_x=-0.33)
    trim.add_tapered_box((0.36, 0.888, 0.030), (0.36, 0.835, 0.150), 0.050, 0.050, 0.060, 0.060, SLOT_INT_DARK, 0x101215)

    # Windscreen: a curved pane in a slim frame
    def pane(u, v):
        return u * lerp(0.725, 0.585, v), lerp(0.880, 1.195, v), lerp(0.500, -0.020, v) - (0.130 - 0.030 * v) * u * u

    us = _spread(-1.0, 1.0, 10)
    glass.add_open_loft([[pane(u, v) for u in us] for v in (0.0, 0.5, 1.0)], SLOT_PAINT, 0xFFFFFF, double_sided=True)
    for v, size, slot, colour in ((1.0, 0.034, SLOT_TRIM_BLK, 0x14171C), (0.03, 0.026, SLOT_TRIM_BLK, 0x14171C)):
        trim.add_curved_ribbon([pane(u, v) for u in us], size, size, slot, colour, ao=0.94)
    for s in (-1.0, 1.0):
        trim.add_tapered_box(pane(s, -0.05), pane(s, 1.02), 0.046, 0.034, 0.036, 0.032, SLOT_TRIM_BLK, 0x14171C, ao=0.94, smooth=True)
        trim.add_mirror_pod(s, x_root=0.785, y_root=0.945, z_root=0.26, reach=0.150, cap_w=0.150, cap_h=0.084, cap_l=0.160, body_builder=body)
        trim.add_side_band(s, _spread(-0.88, 0.88, 4), lambda z: 0.250, lambda z: 0.286, 0.012, SLOT_CARBON, 0x171A1F, ao=0.80)
        trim.add_side_band(s, [0.62, 0.74, 0.86], lambda z: 0.600 - 0.16 * (z - 0.62), lambda z: 0.618 + 0.24 * (z - 0.62), 0.010, SLOT_GRILLE, 0x14171C, ao=0.78)
    _handles(trim, section, (-0.50,), 0.755)
    trim.add_wheel_wells(wb, wr, track_x=0.875, inner_x=0.48, arch_pad=ARCH_PAD, segs=10)
    trim.add_coachwork(section, wb, wr, (-0.64, 0.50), 0.28, 0.860)
    arch = wb + wr + ARCH_PAD
    trim.add_bumper(1, arch, 0.40, [(0.342, 0.003), (0.318, 0.013), (0.246, 0.011), (0.222, 0.026), (0.206, 0.020)], SLOT_CARBON, 0x16191E)
    trim.add_bumper(-1, arch, 0.47, [(0.440, 0.003), (0.416, 0.013), (0.296, 0.010), (0.230, -0.024)], SLOT_CARBON, 0x1B1F25,
                    strips=REFLECTORS(0.374, 0.399))
    # An oval mouth and slim almond lamps
    trim.add_fascia_band(_spread(-0.44, 0.44, 8), lambda x: 0.345 + 0.16 * x * x, lambda x: 0.505 - 0.26 * x * x, 0.010, 0.06, SLOT_GRILLE, 0x101318, ao=0.76)
    trim.add_fascia_band(_spread(-0.40, 0.40, 6), lambda x: 0.419, lambda x: 0.431, 0.016, 0.02, SLOT_CHROME, 0xC4CCD6, ao=0.95)

    def low(x):
        return lerp(0.535, 0.600, clamp((abs(x) - 0.44) / 0.34, 0, 1))

    def high(x):
        k = clamp((abs(x) - 0.44) / 0.34, 0, 1)
        return lerp(0.575, 0.662, k) + 0.042 * math.sin(math.pi * k)

    for k, s in enumerate((-1.0, 1.0)):
        trim.add_fascia_band(_both(0.44, 0.78, 6)[k], low, high, 0.012, 0.10, SLOT_LAMP_DARK, 0x141A22, ao=0.88)
        trim.add_fascia_band(_both(0.46, 0.765, 6)[k], lambda x: low(x) + 0.007, lambda x: low(x) + 0.023, 0.020, 0.03, SLOT_DRL, 0xFFF4DF)
        for x in (0.555, 0.655):
            trim.add_fascia_band(sorted([s * (x - 0.036), s * (x + 0.036)]), lambda x: low(x) + 0.030, lambda x: high(x) - 0.012, 0.019, 0.025, SLOT_DRL, 0xEDF4FF)
        trim.add_fascia_band(sorted([s * 0.725, s * 0.765]), lambda x: low(x) + 0.028, lambda x: high(x) - 0.012, 0.019, 0.025, SLOT_AMBER, 0xFF9C1A)
        trim.add_fascia_band(_both(0.40, 0.80, 6)[k], lambda x: 0.715, lambda x: 0.825, 0.013, 0.09, SLOT_LAMP_DARK, 0x14161B, -1.0, ao=0.85)
        trim.add_fascia_band(_both(0.415, 0.785, 6)[k], lambda x: 0.784, lambda x: 0.812, 0.021, 0.03, SLOT_TAIL, 0xE61E14, -1.0)
        trim.add_fascia_band(_both(0.525, 0.785, 4)[k], lambda x: 0.730, lambda x: 0.758, 0.021, 0.03, SLOT_TAIL, 0xD4160E, -1.0)
        trim.add_fascia_band(sorted([s * 0.415, s * 0.500]), lambda x: 0.730, lambda x: 0.758, 0.021, 0.025, SLOT_REVERSE, 0xE2EEFA, -1.0, ao=0.96)
    return _finish(mats, body, trim, glass, "roadster", "roadster", wb, wr, tr,
                   (0.295, 0.575), ((0.60, 0.61), (0.62, 0.77)))
