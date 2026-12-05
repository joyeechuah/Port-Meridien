"""Build the two original Character Foundation GLBs using the prototype bind rig."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from humanoid_proto import (  # noqa: E402
    SkinnedMeshBuilder, create_animation_clips, create_armature, export_humanoid,
    hex_rgba_linear, make_vcol_mat, to_bl,
)


ROOT = Path(__file__).resolve().parents[2]
PROFILES = {
    "masc": {
        "skin": 0xC99677, "lip": 0xA96457, "hair": 0x34271F, "iris": 0x594532,
        "top": 0x4C6C70, "bottom": 0x50545B,
        "jaw": 1.03, "head": 1.00, "neck": .051, "brow": .003,
        "shoulder": .182, "chest": .158, "waist": .127, "hip": .153,
        "arm": 1.0, "leg": 1.0, "shoe": 1.0,
    },
    "fem": {
        "skin": 0xBC896E, "lip": 0x9E5B55, "hair": 0x2D2426, "iris": 0x536457,
        "top": 0x96715D, "bottom": 0x4D535A,
        "jaw": .90, "head": .965, "neck": .043, "brow": .001,
        "shoulder": .158, "chest": .145, "waist": .115, "hip": .169,
        "arm": .87, "leg": .95, "shoe": .91,
    },
}
HEAD = {"Head": 1.0}
SIDES = ((-1, "R"), (1, "L"))
FACE_ROWS = (
    # y, half width, front depth, back depth, centre z
    (1.488, .045, .039, .047, -.008),
    (1.514, .050, .059, .064, -.008),
    (1.529, .057, .078, .071, -.006),
    (1.548, .066, .083, .077, -.005),
    (1.563, .069, .084, .080, -.005),
    (1.578, .073, .084, .085, -.005),
    (1.594, .077, .083, .090, -.005),
    (1.608, .079, .081, .093, -.005),
    (1.623, .080, .082, .096, -.006),
    (1.638, .079, .085, .098, -.007),
    (1.658, .078, .084, .098, -.008),
    (1.681, .074, .077, .092, -.009),
    (1.702, .066, .065, .078, -.011),
    (1.722, .049, .046, .057, -.013),
    (1.738, .022, .022, .030, -.014),
    (1.743, .006, .006, .008, -.014),
)


def bell(x, center, width):
    return math.exp(-((x - center) / width) ** 2)


def face_relief(x, y, profile, nose=True):
    """A low bridge under the modelled nose (NOSE_ROWS), supraorbital ridge, sockets and cheeks. With nose False,
    the face as the modelled nose and lips stand on it."""
    x = abs(x)
    nose = (.006 * bell(y, 1.600, .020) * bell(x, 0, .012)) if nose else 0
    sockets = -.009 * bell(x, .033, .014) * bell(y, 1.621, .009)
    ridge = profile["brow"] * bell(x, .031, .025) * bell(y, 1.640, .011)
    cheek = .006 * bell(x, .050, .020) * bell(y, 1.595, .020)
    muzzle = .005 * bell(x, 0, .027) * bell(y, 1.557, .014)
    return nose + sockets + ridge + cheek + muzzle


def head_width(y, width, profile):
    taper = max(0, min(1, (1.598 - y) / .058))
    return width * profile["head"] * (1 + (profile["jaw"] - 1) * taper)


def surface(x, y, profile, nose=True):
    """Approximate the surface of the loft for small inset facial details."""
    for a, b in zip(FACE_ROWS, FACE_ROWS[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            _, width, depth, _, z = (u + (v - u) * t for u, v in zip(a, b))
            ratio = min(.995, abs(x) / head_width(y, width, profile))
            return z + depth * (1 - ratio ** 2) ** .34 + face_relief(x, y, profile, nose)
    raise ValueError(f"Facial detail outside head: {y}")


def ring(x, y, z, rx, rz, segments, weights, shade=1, sculpt=None):
    return x, y, z, rx, rz, segments, weights, shade, sculpt


def make_head(builder, profile):
    def sculpt(y, front_depth, back_depth, width):
        def point(a, x, dy, z):
            facing = math.sin(a)
            z = (front_depth * facing ** .68 + face_relief(x, y, profile) * facing ** .4
                 if facing > 0 else back_depth * facing)
            return x, dy, z
        return point

    neck = profile["neck"]
    rings = [
        ring(0, 1.401, -.015, neck * 1.23, .048, 20, {"Chest": .73, "Neck": .27}, .86),
        ring(0, 1.453, -.013, neck, .041, 20, {"Chest": .25, "Neck": .75}, .95),
    ]
    for y, width, front, back, z in FACE_ROWS:
        width = head_width(y, width, profile)
        weights = {"Neck": .35, "Head": .65} if y == FACE_ROWS[0][0] else HEAD
        rings.append(ring(0, y, z, width, front, 20, weights,
                          .94 if y < 1.54 else 1, sculpt(y, front, back, width)))
    builder.add_ring_loft(rings, profile["skin"])

    for sign, _ in SIDES:
        make_eye(builder, profile, sign)
        builder.add_sphere(sign * .077 * profile["head"], 1.609, -.010, .008, .022, .010,
                           HEAD, profile["skin"], .91, 7, 4)
        builder.add_sphere(sign * .082 * profile["head"], 1.608, -.004, .004, .012, .004,
                           HEAD, profile["skin"], .76, 6, 3)
    make_nose(builder, profile)
    make_lips(builder, profile)


# The eye opening (glTF metres, left eye; the right mirrors it): inner and outer corner x, centre height, how much
# higher the outer corner sits, and the upper and lower lid's height above and below the centre line.
EYE = {"inner": .0205, "outer": .0445, "y": 1.6215, "tilt": .0012, "upper": .0042, "lower": .0030}
# The iris: centre along the opening (0 inner corner, 1 outer), radius, pupil radius; and the colours' shades.
IRIS = {"t": .48, "r": .0047, "pupil": .0016, "inner": 1.25, "limbal": .55}
# How far each layer stands off the face: the sclera, the lid crease and edge, and the closed lid in front of them
# all. The iris stands off the sclera (a flat strip across the socket's hollow): its rim and the cornea at its centre.
EYE_LIFT = {"sclera": .0027, "crease": .0016, "lid": .0047, "closed": .0060}
IRIS_LIFT = {"rim": .0005, "cornea": .0012}
EYE_SEGMENTS = 8
LASH = 0x2B201C
PUPIL = 0x141110
SCLERA = 0xDDD5CC


def head_face(builder, verts, colors, material=1, inside=None):
    """One face coloured per corner ((hex, shade) each); with `inside`, oriented away from that glTF point."""
    if inside is not None:
        a, b, c = (Vector((v.co.x, v.co.z, -v.co.y)) for v in verts[:3])
        centre = sum((Vector((v.co.x, v.co.z, -v.co.y)) for v in verts), Vector()) / len(verts)
        if (b - a).cross(c - a).dot(centre - Vector(inside)) < 0:
            verts, colors = verts[::-1], colors[::-1]
    face = builder.bm.faces.new(verts)
    face.material_index = material
    face.smooth = True
    for loop, color in zip(face.loops, colors):
        loop[builder.col] = hex_rgba_linear(*color)


def strip(builder, rows, colors, material=1):
    """Quads between rows of vertices that run left to right, each row above the one before; colours per vertex."""
    for r, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(len(a) - 1):
            head_face(builder, (a[i], a[i + 1], b[i + 1], b[i]),
                      (colors[r][i], colors[r][i + 1], colors[r + 1][i + 1], colors[r + 1][i]), material)


def blink_vert(builder, point, closed=None):
    """A face vertex; `closed` is where the Blink shape key moves it."""
    v = builder._add_vert(*point, HEAD)
    if closed is not None:
        builder.blink[len(builder.weights) - 1] = closed
    return v


def make_eye(builder, profile, sign):
    """Sclera, iris and pupil within the opening, an upper lid the Blink shape key draws down to the lower lid,
    and the brow. Columns run left to right, so the right eye's run from its outer corner."""
    e = EYE
    def opening(t):
        """x, centre height, and the upper and lower edge at t across the opening from the inner corner."""
        x = sign * (e["inner"] + (e["outer"] - e["inner"]) * t)
        y = e["y"] + e["tilt"] * (t - .5)
        return x, y, y + e["upper"] * math.sin(math.pi * t ** .9) ** .75, y - e["lower"] * math.sin(math.pi * t ** 1.1) ** .9

    def on_face(x, y, lift):
        return x, y, surface(x, y, profile) + lift

    columns = [i / EYE_SEGMENTS if sign > 0 else 1 - i / EYE_SEGMENTS for i in range(EYE_SEGMENTS + 1)]
    edges = [opening(t) for t in columns]
    skin = profile["skin"]
    corner = lambda t, shade: (0xC79C91 if t < .12 else SCLERA, shade * (.86 if t > .9 else 1))
    sclera = [[builder._add_vert(*on_face(x, low, EYE_LIFT["sclera"]), HEAD) for x, _, _, low in edges],
              [builder._add_vert(*on_face(x, up, EYE_LIFT["sclera"]), HEAD) for x, _, up, _ in edges]]
    strip(builder, sclera, [[corner(t, .9) for t in columns], [corner(t, .66) for t in columns]])

    # The iris and round pupil, cut by the lids where the opening is lower than the iris. They stand off the
    # sclera's strip, which lies in front of the socket's hollow between the lids.
    x0, y0, up0, low0 = opening(IRIS["t"])
    def across(x):
        t = (abs(x) - e["inner"]) / (e["outer"] - e["inner"])
        return opening(min(1, max(0, t)))
    def clamp(x, y):
        _, _, up, low = across(x)
        return min(up - .0001, max(low + .0001, y))
    def on_sclera(x, y, lift):
        _, _, up, low = across(x)
        k = (y - low) / max(1e-6, up - low)
        z = (1 - k) * surface(x, low, profile) + k * surface(x, up, profile) + EYE_LIFT["sclera"]
        return x, y, max(z, surface(x, y, profile) + EYE_LIFT["sclera"]) + lift
    iris = profile["iris"]
    lighter = tuple(min(255, int(((iris >> k) & 255) * IRIS["inner"])) for k in (16, 8, 0))
    lighter = (lighter[0] << 16) | (lighter[1] << 8) | lighter[2]
    yc = y0 + .0003
    centre = builder._add_vert(*on_sclera(x0, yc, IRIS_LIFT["cornea"]), HEAD)
    rings = []
    for radius, lift in ((IRIS["pupil"], IRIS_LIFT["cornea"] - .0001), (IRIS["pupil"] + .0005, IRIS_LIFT["cornea"] - .0002),
                         (IRIS["r"], IRIS_LIFT["rim"])):
        ring_ = []
        for k in range(EYE_SEGMENTS):
            a = k * math.tau / EYE_SEGMENTS
            x = x0 + radius * math.cos(a)
            ring_.append(builder._add_vert(*on_sclera(x, clamp(x, yc + radius * math.sin(a)), lift), HEAD))
        rings.append(ring_)
    shades = ((PUPIL, 1), (lighter, 1), (iris, IRIS["limbal"]))
    inside = (x0, y0, surface(x0, y0, profile) - .02)
    for k in range(EYE_SEGMENTS):
        n = (k + 1) % EYE_SEGMENTS
        head_face(builder, (centre, rings[0][k], rings[0][n]), (shades[0],) * 3, inside=inside)
        for r in range(2):
            head_face(builder, (rings[r][k], rings[r][n], rings[r + 1][n], rings[r + 1][k]),
                      (shades[r], shades[r], shades[r + 1], shades[r + 1]), inside=inside)
    # A small catchlight on the cornea, up and towards the nose.
    cx, cy = x0 - sign * .0011, yc + .0011
    light = [builder._add_vert(*on_sclera(cx + dx, cy + dy, IRIS_LIFT["cornea"] + .0001), HEAD)
             for dx, dy in ((-.00045, -.00045), (.00045, -.00045), (.00045, .00045), (-.00045, .00045))]
    head_face(builder, light, ((0xF2EFEA, 1),) * 4, inside=inside)

    # The upper lid: a skin band from the crease to the lash line, which ends in a dark edge. Blink draws the
    # edge down to the lower lid, in front of the eye, and the crease part of the way.
    crease, line, lash = [], [], []
    for x, _, up, low in edges:
        height = up - low
        crease.append(blink_vert(builder, on_face(x, up + .0034, EYE_LIFT["crease"]),
                                 on_face(x, up + .0034 - .55 * height, EYE_LIFT["closed"] - .0010)))
        line.append(blink_vert(builder, on_face(x, up + .0007, EYE_LIFT["lid"]),
                               on_face(x, low + .0010, EYE_LIFT["closed"])))
        lash.append(blink_vert(builder, on_face(x, up - .0003, EYE_LIFT["lid"] + .0002),
                               on_face(x, low + .0001, EYE_LIFT["closed"] + .0002)))
    strip(builder, [lash, line, crease], [[(LASH, 1)] * len(edges), [(skin, .74)] * len(edges),
                                         [(skin, .93)] * len(edges)])

    # The brow, fuller at its inner end.
    def brow(t, edge):
        x = sign * (.016 + .034 * t)
        y = 1.6385 + .0042 * math.sin(math.pi * t ** .8)
        return on_face(x, y + edge * (.0007 + .0013 * (1 - t) * math.sin(math.pi * min(1, t + .25))), .0018)
    brow_rows = [[builder._add_vert(*brow(t, edge), HEAD) for t in columns[:-1]] for edge in (-1, 1)]
    strip(builder, brow_rows, [[(profile["hair"], .95)] * EYE_SEGMENTS] * 2)


# The nose, modelled on the face (skin material): per row from the bridge down, height, half-width and how far it
# stands in front of the face without the relief's bridge. Each row is an arch from one side, sunk into the face, over
# the front and back down the other.
NOSE_ROWS = (
    (1.627, .0055, .0016),
    (1.611, .0063, .0070),
    (1.597, .0074, .0132),
    (1.586, .0102, .0186),
    (1.578, .0134, .0150),
    (1.5715, .0085, .0036),
)
NOSE_ARCH = (180, 135, 90, 45, 0)
NOSTRIL = 0x6A443A


def make_nose(builder, profile):
    skin = profile["skin"]
    rows, colors = [], []
    for r, (y, half, out) in enumerate(reversed(NOSE_ROWS)):
        row, color = [], []
        for a in NOSE_ARCH:
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            x = half * c
            z = surface(x, y, profile, nose=False) + (out * s ** .7 if s > .01 else -.003)
            row.append(builder._add_vert(x, y, z, HEAD))
            nostril = r == 0 and 0 < s < .9
            color.append((NOSTRIL, .7) if nostril else (skin, .86 if r == 1 and s < .9 else 1))
        rows.append(row)
        colors.append(color)
    for r, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(len(a) - 1):
            y = (NOSE_ROWS[-1 - r][0] + NOSE_ROWS[-2 - r][0]) / 2
            head_face(builder, (a[i], a[i + 1], b[i + 1], b[i]),
                      (colors[r][i], colors[r][i + 1], colors[r + 1][i + 1], colors[r + 1][i]), 0,
                      inside=(0, y, surface(0, y, profile, nose=False) - .01))
    y = NOSE_ROWS[-1][0]
    under = builder._add_vert(0, y + .004, surface(0, y + .004, profile, nose=False) - .002, HEAD)
    for i in range(len(rows[0]) - 1):
        head_face(builder, (under, rows[0][i], rows[0][i + 1]), ((NOSTRIL, .6), colors[0][i], colors[0][i + 1]), 0,
                  inside=(0, y + .01, surface(0, y, profile, nose=False)))


# The lips: half-width, the mouth line's height, and for the upper and lower lip the height of the outer edge and
# of the fullest line from the mouth line, and how far that line stands off the face.
LIPS = {"half": .0215, "y": 1.5565, "upper": (.0041, .0019, .0042), "lower": (-.0058, -.0030, .0052), "dip": .0010}
LIP_SEGMENTS = 8
MOUTH = 0x5A3530


def make_lips(builder, profile):
    lip = profile["lip"]
    def row(height, lift, base_lift, dip=0):
        verts = []
        for i in range(LIP_SEGMENTS + 1):
            t = i / LIP_SEGMENTS
            arc = math.sin(math.pi * t)
            x = (2 * t - 1) * LIPS["half"]
            y = LIPS["y"] + height * arc ** .7 - dip * bell(t, .5, .09)
            verts.append(builder._add_vert(x, y, surface(x, y, profile) + base_lift + lift * arc ** .7, HEAD))
        return verts
    def shades(color, shade):
        return [(color, shade * (.8 if i in (0, LIP_SEGMENTS) else 1)) for i in range(LIP_SEGMENTS + 1)]
    edge, full, lift = LIPS["upper"]
    strip(builder, [row(0, .0004, .0022), row(full, lift - .0024, .0024), row(edge, 0, .0018, LIPS["dip"])],
          [shades(MOUTH, 1), shades(lip, .93), shades(lip, .86)])
    edge, full, lift = LIPS["lower"]
    strip(builder, [row(edge, 0, .0016), row(full, lift - .0024, .0024), row(0, .0004, .0022)],
          [shades(lip, .88), shades(lip, 1.06), shades(MOUTH, 1)])


def make_hair(profile, variant):
    hair = SkinnedMeshBuilder("Hair")

    def scalp(a, y):
        for row, nxt in zip(FACE_ROWS, FACE_ROWS[1:]):
            if row[0] <= y <= nxt[0]:
                fraction = (y - row[0]) / (nxt[0] - row[0])
                _, width, front, back, z = (x + (v - x) * fraction for x, v in zip(row, nxt))
                facing = math.sin(a)
                return ((head_width(y, width, profile) + .004) * math.cos(a),
                        z + (front + .004) * facing ** .68 if facing >= 0 else z + (back + .004) * facing)
        return .006 * math.cos(a), -.014 + .009 * math.sin(a)

    def curve(fraction):
        def point(a, x, y, z):
            front = max(0, math.sin(a))
            back = max(0, -math.sin(a))
            # A raised forehead, temple points and a tapered nape follow
            # the same head profile used by both interchangeable caps.
            hairline = 1.622 + .054 * front ** .6 - .038 * back - .016 * abs(math.cos(a))
            hairline += .005 * math.sin(2 * a) * front
            if variant == "fem":
                hairline -= .007 * back
            h = hairline + (1.747 - hairline) * fraction
            gx, gz = scalp(a, min(h, 1.743))
            lift = math.sin(math.pi * fraction) * .005
            return gx + lift * math.cos(a), h - 1.747, gz + .014 + lift * math.sin(a)
        return point

    hair.add_ring_loft([
        ring(0, 1.747, -.014, 1, 1, 18, HEAD, shade, curve(fraction))
        for fraction, shade in ((0, .78), (.14, .85), (.42, .94), (.68, .99), (.86, 1), (1, .97))
    ], profile["hair"], cap_bottom=False)
    if variant == "fem":
        hair.add_sphere(.004, 1.632, -.103, .035, .035, .028, HEAD, profile["hair"], .85, 8, 4)
    return hair


def grid_ring(builder, center, size, segments, weights):
    x, y, z = center
    rx, rz = size
    return [builder._add_vert(x + math.cos(a) * rx, y, z + math.sin(a) * rz, weights)
            for a in (i * math.tau / segments for i in range(segments))]


def colored_face(builder, verts, color, shade=1):
    face = builder.bm.faces.new(verts)
    face.smooth = True
    for loop in face.loops:
        loop[builder.col] = hex_rgba_linear(color, shade)


def join_rings(builder, rows, color, skip=None):
    for j, (a, b) in enumerate(zip(rows, rows[1:])):
        n = len(a)
        for i in range(n):
            if skip and skip(j, i):
                continue
            k = (i + 1) % n
            colored_face(builder, (a[i], a[k], b[k], b[i]), color)


def cap(builder, row, color):
    colored_face(builder, row, color, .92)


def pants_surface(profile, short=False, hem=None):
    pants = SkinnedMeshBuilder("BottomGarment")
    hip = profile["hip"]
    color = profile["bottom"]
    # Split the continuous pelvis surface down a shared curved inseam. Both
    # legs reuse those vertices, so a bent hip cannot reveal a cuff or gap.
    rows = [
        grid_ring(pants, (0, y, z), (width, depth), 16, weights)
        for y, z, width, depth, weights in (
            (.833, -.005, hip, .082, {"Hips": .88, "Thigh.L": .06, "Thigh.R": .06}),
            (.893, -.006, hip, .095, {"Hips": 1}),
            (.945, -.007, hip - .013, .085, {"Hips": 1}),
            (.981, -.008, profile["waist"] + .004, .074, {"Hips": .82, "Spine": .18}),
        )
    ]
    join_rings(pants, rows, color)
    cap(pants, rows[-1], color)
    crotch = [pants._add_vert(0, .810 - .022 * math.sin(i * math.pi / 8),
                              -.005 + .082 * math.cos(i * math.pi / 8),
                              {"Hips": .76, "Thigh.L": .12, "Thigh.R": .12})
              for i in range(1, 8)]
    # From the front centre to the back through the left hip and vice versa.
    left = [rows[0][i % 16] for i in range(12, 21)] + crotch
    right = rows[0][4:13] + crotch[::-1]
    for sign, tag in SIDES:
        thigh, shin, foot = (f"{base}.{tag}" for base in ("Thigh", "Shin", "Foot"))
        p = profile["leg"]
        shell = [left if sign > 0 else right]
        leg_rows = (
            (.772, .098, -.004, .072, .076, {"Hips": .34, thigh: .66}),
            (.642, .100, .003, .056, .061, {thigh: 1}),
            (.535, .100, .011, .049, .052, {thigh: .70, shin: .30}),
            (.481, .100, .008, .046, .049, {thigh: .27, shin: .73}),
            (.332, .100, -.004, .050, .051, {shin: 1}),
            (.104, .101, -.008, .035, .038, {shin: .73, foot: .27}),
        )
        if hem:
            # A modular style's own hem replaces the lowest row (tools/blender/wardrobe_kit.py).
            leg_rows = leg_rows[:-1] + hem(thigh, shin, foot)
        if short:
            leg_rows = leg_rows[:2] + (
                (.610, .100, .004, .053, .058, {thigh: 1}),
                (.604, .100, .004, .055, .060, {thigh: 1}),
                (.581, .100, .004, .054, .059, {thigh: 1}),
            )
        for y, x, z, width, depth, weights in leg_rows:
            loop = grid_ring(pants, (sign * x, y, z), (width * p, depth * p), 16, weights)
            offset = 12 if sign > 0 else 4
            shell.append(loop[offset:] + loop[:offset])
        join_rings(pants, shell, color)
        if not short:
            cap(pants, shell[-1], color)
    bmesh.ops.recalc_face_normals(pants.bm, faces=pants.bm.faces[:])
    return pants


def shirt_surface(profile, sleeve_rings=2):
    """The foundation shirt. With sleeve_rings=1 each sleeve stops open at its root ring on the shoulder.
    `armholes` keeps each side's sleeve rings, from the torso border, and their angles around the upper arm."""
    shirt = SkinnedMeshBuilder("TopGarment")
    chest, waist, hip, shoulder = (profile[k] for k in ("chest", "waist", "hip", "shoulder"))
    color = profile["top"]
    rows = [grid_ring(shirt, (0, y, z), (width, depth), 16, weights)
            for y, z, width, depth, weights in (
        (.933, -.005, hip + .004, .094, {"Hips": .85, "Spine": .15}),
        (1.035, -.008, waist + .004, .083, {"Hips": .44, "Spine": .56}),
        (1.126, -.003, waist, .086, {"Spine": .71, "Chest": .29}),
        (1.225, .005, chest, .106, {"Spine": .20, "Chest": .80}),
        (1.305, .003, shoulder - .012, .100, {"Chest": 1}),
        (1.373, -.004, shoulder, .074, {"Chest": .83, "Shoulder.L": .085, "Shoulder.R": .085}),
        (1.416, -.010, shoulder * .69, .063, {"Chest": .95, "Neck": .05}),
        (1.430, -.012, profile["neck"] + .013, .053, {"Chest": .69, "Neck": .31}),
    )]
    holes = (14, 6)
    slots = {(start + step) % 16 for start in holes for step in range(4)}
    join_rings(shirt, rows, color, lambda j, i: j in (4, 5) and i in slots)
    cap(shirt, rows[0], color)
    shirt.armholes = []
    # The sleeves use the torso's open border. Project it around the angled
    # upper arm to preserve the correspondence from the shoulder to the cuff.
    for (sign, tag), start in zip(SIDES[::-1], holes):
        idx = [(start + i) % 16 for i in range(5)]
        border = ([rows[4][i] for i in idx] + [rows[5][idx[-1]]]
                  + [rows[6][i] for i in reversed(idx)] + [rows[5][idx[0]]])
        upper = f"UpperArm.{tag}"
        shoulder_bone = f"Shoulder.{tag}"
        axis_x, axis_y = .79, .61
        p = profile["arm"]
        angles = []
        for v in border:
            z, y = -v.co.y, v.co.z
            outward = (y - 1.355) * .85
            angles.append(math.atan2(z + .004, outward))
        sleeve = [border]
        for x, y, width, depth, weights in (
            (.190, 1.339, .047, .053, {upper: .87, shoulder_bone: .13}),
            (.201, 1.263, .043, .043, {upper: 1}),
        )[:sleeve_rings]:
            sleeve.append([shirt._add_vert(sign * (x + axis_x * width * p * math.cos(a)),
                                            y + axis_y * width * p * math.cos(a),
                                            -.003 + depth * p * math.sin(a), weights)
                           for a in angles])
        join_rings(shirt, sleeve, color)
        if sleeve_rings == 2:
            cap(shirt, sleeve[-1], color)
        shirt.armholes.append((sign, tag, sleeve, angles))
    bmesh.ops.recalc_face_normals(shirt.bm, faces=shirt.bm.faces[:])
    return shirt


# The arm skin from the shoulder to the wrist: x, y, z, radius across (x) and front to back (z), both times the
# profile's arm, and weights by part (u upper arm, f forearm, h hand). The rows at 1.275, 1.197, 1.132, 1.065 and the
# wrist at .874 are those the garments fit (tools/blender/wardrobe_kit.py: the sleeves, the bare-shoulder patch and
# the bomber's cuff) and the outer styles' arm masks remove (ARM_MASKS in tools/character-preview/wardrobe.js). The
# rows between them shape the arm: a fuller upper arm under the sleeve's hem, a slimmer elbow, the forearm's belly
# below it and a taper to the wrist.
ARM_ROWS = (
    (.197, 1.275, -.003, .032, .034, {"u": 1}),
    (.204, 1.236, -.004, .0385, .0405, {"u": 1}),
    (.210, 1.197, -.010, .032, .032, {"u": .9, "f": .1}),
    (.220, 1.132, -.007, .0255, .0285, {"u": .47, "f": .53}),
    (.224, 1.065, -.003, .0365, .0355, {"f": 1}),
    (.230, .975, .004, .0275, .0275, {"f": 1}),
    (.239, .874, .013, .017, .019, {"f": .42, "h": .58}),
)
# The hand hangs with its palm towards the thigh (-x on the left) and the thumb in front: rows below the wrist, each y
# as a length below it (times the profile's arm), x, z, thickness, width and shade. Palm, knuckles (a shaded crease),
# then the fingers as one block that curls a little towards the palm, closed at the tips.
HAND_ROWS = (
    (.027, .241, .017, .0150, .030, 1),
    (.061, .243, .019, .0145, .0375, 1),
    (.088, .244, .021, .0130, .0365, .90),
    (.118, .241, .024, .0110, .0335, .97),
    (.146, .236, .027, .0085, .0280, .95),
)
# The thumb, from inside the palm's front edge down and forward along the index finger: length below the wrist,
# x, z, radius and shade; closed at its tip.
THUMB_ROWS = (
    (.020, .236, .036, .0105, 1),
    (.050, .2325, .056, .0090, .97),
    (.074, .2305, .063, .0072, .95),
)
ARM_SEGMENTS = 10


def make_top_and_hands(skin, profile):
    top = shirt_surface(profile)
    p = profile["arm"]
    wrist = ARM_ROWS[-1][1]
    for sign, tag in SIDES:
        names = {k: f"{base}.{tag}" for k, base in (("u", "UpperArm"), ("f", "Forearm"), ("h", "Hand"))}
        h = names["h"]
        rows = [ring(sign * x, y, z, rx * p, rz * p, ARM_SEGMENTS, {names[k]: w for k, w in weights.items()})
                for x, y, z, rx, rz, weights in ARM_ROWS]
        rows += [ring(sign * x, wrist - length * p, z, rx * p, rz * p, ARM_SEGMENTS, {h: 1}, shade)
                 for length, x, z, rx, rz, shade in HAND_ROWS]
        skin.add_ring_loft(rows, profile["skin"])
        skin.add_ring_loft([ring(sign * x, wrist - length * p, z, r * p, r * p, 6, {h: 1}, shade)
                            for length, x, z, r, shade in THUMB_ROWS], profile["skin"], cap_bottom=False)
    return top


def make_bottom_and_shoes(profile):
    pants = pants_surface(profile)
    shoes = SkinnedMeshBuilder("Footwear")
    for sign, tag in SIDES:
        s, f = (f"{base}.{tag}" for base in ("Shin", "Foot"))
        length = profile["shoe"]
        def toe(a, x, y, z):
            return x * (1 + .14 * math.sin(a)), y, z
        base = [
            ring(sign * .101, .000, .050 * length, .043 * length, .113 * length, 10, {f: 1}, .73, toe),
            ring(sign * .101, .013, .050 * length, .045 * length, .115 * length, 10, {f: 1}, 1, toe),
        ]
        shoes.add_ring_loft(base, 0xD5CBB9, cap_top=False)
        shoes.add_ring_loft([
            base[-1],
            ring(sign * .101, .034, .052 * length, .044 * length, .110 * length, 10, {f: 1}, .98, toe),
            ring(sign * .101, .051, .032 * length, .039 * length, .084 * length, 10, {f: 1}, .95, toe),
            ring(sign * .101, .074, .004, .035 * length, .051 * length, 10, {f: .91, s: .09}),
            ring(sign * .101, .105, -.006, .033 * length, .038 * length, 10, {f: .28, s: .72}, .82),
        ], 0x596365, cap_bottom=False)
    return pants, shoes


def build(variant):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    profile = PROFILES[variant]
    rig = create_armature()
    skin = SkinnedMeshBuilder("Body_Masc" if variant == "masc" else "Body_Fem")
    skin.blink = {}
    make_head(skin, profile)
    top = make_top_and_hands(skin, profile)
    pants, shoes = make_bottom_and_shoes(profile)
    builders = [skin, make_hair(profile, variant), top, pants, shoes]
    blink = dict(skin.blink)
    objects = [b.to_skinned_object(rig, make_vcol_mat(f"{b.name}Surface", rough, 0))
               for b, rough in zip(builders, (.67, .74, .89, .88, .80))]
    add_blink(objects[0], blink)
    objects[0].data.materials.append(make_vcol_mat("FaceDetailsSurface", .67, 0))
    # glTF skin meshes are scene roots; the rig is referenced by the Armature modifier.
    for obj in objects:
        obj.parent = None
    actions = create_animation_clips(rig, adjust_clip)
    spread_arms(rig, actions)
    return rig, objects, actions


def add_blink(obj, closed):
    """The Blink shape key (a glTF morph target): the upper lids' vertices at their closed positions."""
    obj.shape_key_add(name="Basis", from_mix=False)
    key = obj.shape_key_add(name="Blink", from_mix=False)
    key.value = 0
    for index, point in closed.items():
        key.data[index].co = to_bl(*point)


# The foundation's gait and sitting, set over the prototype's clips (humanoid_proto.create_animation_clips), the same
# on both bodies so they keep shared tracks.
# Walk and Run roll each thigh towards the centre line (radians; on the left +z), so the feet land closer together
# than the hips, and roll the foot back so its sole stays level. 0.05 brings a foot 41 mm in.
STANCE = {"Walk": .035, "Run": .045}
# Run: the share of the prototype's swing kept by the thighs (which swung +-0.82 rad about a 0.12 rad lean), the feet,
# the arms (+-0.72 about 0.08) and the hips' turn; and the share of the swinging leg's knee bend. The shorter stride
# keeps the feet nearer the ground, so the body rises up to `lift` (m) more between footfalls to keep the flight; the
# lift is nil at each footfall (phase `contact`, radians, and half a cycle later).
RUN_SWING = {"thigh": .68, "foot": .7, "arm": .72, "hips": .6, "knee": .9, "lift": .035, "contact": .44}
# Sit: the arms rest with the palms down on the thighs, a little in from their centre lines, instead of reaching
# into the lap (the hands were hidden from the front). Solved for the wrist at x 0.13, y 0.6245 and z 0.22 m, the
# palm down and the fingers level, turned 0.2 in. The forearm turns at most 0.4 rad sideways at the elbow: a first
# solve with 1.02 rad sheared the elbow's skin through the overshirt's sleeve, and one with none bent the wrist
# through the bomber's cuff. The fingertips reach the skirt's hem lip, which stands above the trousers there, and
# clear it by 6.1 mm (fem) and 10.4 mm (masc) at the lowest breath; over the trousers the hands rest 16-22 mm up.
# Left side; the right mirrors it.
SIT_ARMS = {
    "UpperArm": (-.1076, .6131, -.1786),
    "Forearm": (-1.1297, .1058, -.4002),
    "Hand": (-.0863, .8068, -.5791),
}


def adjust_clip(name, t, rots, hips):
    rots = dict(rots)
    if name == "Run":
        swing = lambda bone, k, centre=0: (centre + (rots[bone][0] - centre) * k, *rots[bone][1:])
        for side in "LR":
            rots[f"Thigh.{side}"] = swing(f"Thigh.{side}", RUN_SWING["thigh"], -.12)
            rots[f"Foot.{side}"] = swing(f"Foot.{side}", RUN_SWING["foot"])
            rots[f"UpperArm.{side}"] = swing(f"UpperArm.{side}", RUN_SWING["arm"], .08)
            rots[f"Shin.{side}"] = swing(f"Shin.{side}", RUN_SWING["knee"], .14)
        rx, ry, rz = rots["Hips"]
        rots["Hips"] = (rx, ry * RUN_SWING["hips"], rz)
        hips = (hips[0], hips[1] + RUN_SWING["lift"] * math.sin(t - RUN_SWING["contact"]) ** 2, hips[2])
    if name in STANCE:
        for side, sign in (("L", 1), ("R", -1)):
            for bone, roll in (("Thigh", STANCE[name]), ("Foot", -STANCE[name])):
                rx, ry, rz = rots.get(f"{bone}.{side}", (0, 0, 0))
                rots[f"{bone}.{side}"] = (rx, ry, rz + sign * roll)
    if name == "Sit":
        for bone, (rx, ry, rz) in SIT_ARMS.items():
            rots[f"{bone}.L"] = (rx, ry, rz)
            rots[f"{bone}.R"] = (rx, -ry, -rz)
    return rots, hips


# Extra upper-arm abduction (radians, away from the body) for the foundation clips, the same on both bodies so they
# keep shared tracks. With the prototype's swing the wrist crossed the trousers in Idle/Walk/Run crossfades (fem at
# 10 sampled poses, masc at 6); 0.015 rad already clears every sampled pose, and 0.05 leaves room between samples.
# Sit keeps the prototype's pose (the seat attachments and the foundation spec rely on it).
ARM_SPREAD = {"Idle": .05, "Walk": .05, "Run": .05}


def spread_arms(rig, actions):
    """Add ARM_SPREAD to both upper arms' authored keys, at the same frames, so the clips keep their size.
    A negative Z rotation moves the left upper arm away from the body and a positive one the right."""
    animation = rig.animation_data
    for track in animation.nla_tracks:
        track.mute = True
    bones = rig.pose.bones
    for action in actions:
        extra = ARM_SPREAD.get(action.name, 0)
        if not extra:
            continue
        animation.action = action
        frames = sorted({round(key.co.x) for curve in action_curves(action)
                         if curve.data_path == 'pose.bones["UpperArm.L"].rotation_euler' and curve.array_index == 2
                         for key in curve.keyframe_points})
        for frame in frames:
            bpy.context.scene.frame_set(frame)
            for side, sign in (("L", -1), ("R", 1)):
                bone = bones[f"UpperArm.{side}"]
                bone.rotation_euler.z += sign * extra
                bone.keyframe_insert(data_path="rotation_euler", index=2, frame=frame)
    animation.action = None
    for track in animation.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(0)


def action_curves(action):
    """F-curves of a single-slot action (Blender 4.4+ keeps them in a layer's channel bag)."""
    return action.layers[0].strips[0].channelbag(action.slots[0]).fcurves



def sample_feet(rig, footwear, actions):
    """Measure the authored gait with the same Blender armature modifier as export."""
    scene = bpy.context.scene
    animation = rig.animation_data
    for track in animation.nla_tracks:
        track.mute = True
    samples = {}
    for action in actions:
        if action.name == "Sit":
            continue
        animation.action = action
        heights = []
        for frame in range(round(action.frame_range[1]) + 1):
            scene.frame_set(frame)
            graph = bpy.context.evaluated_depsgraph_get()
            posed = footwear.evaluated_get(graph)
            sole = min(vertex.co.z for vertex in posed.data.vertices)
            hips = rig.pose.bones["Hips"].location.y
            heights.append((sole, hips))
        samples[action.name] = heights
    animation.action = None
    for track in animation.nla_tracks:
        track.mute = False
    return samples


def match_grounding(rig, actions, samples, reference):
    """Apply one shared contact curve to both bodies; retain the run's flight."""
    animation = rig.animation_data
    for track in animation.nla_tracks:
        track.mute = True
    hips = rig.pose.bones["Hips"]
    for action in actions:
        if action.name == "Sit":
            continue
        animation.action = action
        for frame, ((sole, authored), (other_sole, _)) in enumerate(
            zip(samples[action.name], reference[action.name])
        ):
            floor = min(sole, other_sole)
            correction = max(0, -floor) if action.name == "Run" else -floor
            hips.location.y = authored + correction
            hips.keyframe_insert(data_path="location", index=1, frame=frame)
    animation.action = None
    for track in animation.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(0)


def measure_bind_contact():
    reference = {}
    for variant in PROFILES:
        rig, meshes, actions = build(variant)
        shoes = next(obj for obj in meshes if obj.name == "Footwear")
        reference[variant] = sample_feet(rig, shoes, actions)
    return reference


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "assets/models/characters")
    parser.add_argument("--stats", type=Path, default=ROOT / "tools/blender")
    parser.add_argument("--verify-deterministic", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    contact = measure_bind_contact()
    for variant in PROFILES:
        asset = f"body-{variant}-1"
        stats_file = args.stats / f"{asset}.stats.json"
        digest = None
        for _ in range(2 if args.verify_deterministic else 1):
            rig, meshes, actions = build(variant)
            other = "fem" if variant == "masc" else "masc"
            match_grounding(rig, actions, contact[variant], contact[other])
            stats = export_humanoid(rig, meshes, actions, args.out / f"{asset}.glb", stats_file)
            stats["budgets"] = {"max_bytes": 205000, "max_triangles": 3200, "max_meshes": 5,
                                "max_draw_calls": 7, "max_bones": 19, "max_textures": 0}
            for name in ("bytes", "triangles", "meshes", "bones"):
                if stats[name] > stats["budgets"][f"max_{name}"]:
                    raise ValueError(f"{asset} exceeds {name} budget: {stats[name]}")
            if not 1.74 <= stats["bounds_gltf_m"]["y"][1] <= 1.76 or stats["bounds_gltf_m"]["y"][0] != 0:
                raise ValueError(f"{asset} has incompatible rest bounds")
            if digest and digest != stats["sha256"]:
                raise ValueError(f"{asset} generation was not deterministic")
            digest = stats["sha256"]
            stats_file.write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps(stats))


if __name__ == "__main__":
    main()
