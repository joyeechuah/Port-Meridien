"""Build the two original Character Foundation GLBs using the prototype bind rig."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh

sys.path.insert(0, str(Path(__file__).resolve().parent))
from humanoid_proto import (  # noqa: E402
    SkinnedMeshBuilder, create_animation_clips, create_armature, export_humanoid,
    hex_rgba_linear, make_vcol_mat,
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


def face_relief(x, y, profile):
    """Continuous bridge, nose tip and alae, supraorbital ridge, sockets and cheeks."""
    x = abs(x)
    nose = (.022 * bell(y, 1.590, .011) + .012 * bell(y, 1.608, .023)) * bell(x, 0, .012)
    nose += .007 * bell(y, 1.585, .008) * bell(x, .012, .007)
    sockets = -.009 * bell(x, .033, .014) * bell(y, 1.621, .009)
    ridge = profile["brow"] * bell(x, .031, .025) * bell(y, 1.640, .011)
    cheek = .006 * bell(x, .050, .020) * bell(y, 1.595, .020)
    muzzle = .005 * bell(x, 0, .027) * bell(y, 1.557, .014)
    return nose + sockets + ridge + cheek + muzzle


def head_width(y, width, profile):
    taper = max(0, min(1, (1.598 - y) / .058))
    return width * profile["head"] * (1 + (profile["jaw"] - 1) * taper)


def surface(x, y, profile):
    """Approximate the surface of the loft for small inset facial details."""
    for a, b in zip(FACE_ROWS, FACE_ROWS[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            _, width, depth, _, z = (u + (v - u) * t for u, v in zip(a, b))
            ratio = min(.995, abs(x) / head_width(y, width, profile))
            return z + depth * (1 - ratio ** 2) ** .34 + face_relief(x, y, profile)
    raise ValueError(f"Facial detail outside head: {y}")


def ring(x, y, z, rx, rz, segments, weights, shade=1, sculpt=None):
    return x, y, z, rx, rz, segments, weights, shade, sculpt


def detail(builder, segments, point, color):
    """Create a two-row ribbon with a single material and bone."""
    rows = [[builder._add_vert(*point(i / segments, side), HEAD)
             for i in range(segments + 1)] for side in (-1, 1)]
    for i in range(segments):
        face = builder.bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
        face.material_index = 1
        face.smooth = True
        for loop in face.loops:
            loop[builder.col] = hex_rgba_linear(color)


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

    # The thin almond patches sit within the modelled eye sockets. Iris, pupil,
    # lash line and eyebrow use the same primitive and material as the skin.
    for sign, _ in SIDES:
        def eye(t, edge, shift=0):
            x = sign * (.020 + .027 * t)
            arc = max(.06, math.sin(math.pi * t))
            y = 1.622 + .003 * (t - .5) + edge * .0048 * arc + shift
            return x, y, surface(x, y, profile) + .0027


        def colored_eye(t, edge, center, width, height, lift):
            t = t if sign > 0 else 1 - t
            u = center + (2 * t - 1) * width
            x, y, _ = eye(u, 0)
            y += edge * height * math.sqrt(max(.003, 1 - (2 * t - 1) ** 2))
            return x, y, surface(x, y, profile) + lift

        detail(builder, 8, lambda t, side: eye(t if sign > 0 else 1 - t, side), 0xE8DED3)
        detail(builder, 8, lambda t, side: colored_eye(t, side, .48, .17, .0040, .0036),
               profile["iris"])
        detail(builder, 6, lambda t, side: colored_eye(t, side, .48, .083, .0026, .0043),
               0x2A221E)


        def lid(t, edge):
            t = t if sign > 0 else 1 - t
            x, y, _ = eye(t, 1)
            y += edge * .0008
            return x, y, surface(x, y, profile) + .0031

        def brow(t, edge):
            t = t if sign > 0 else 1 - t
            x = sign * (.017 + .032 * t)
            y = 1.639 + .004 * math.sin(math.pi * t) + edge * (.0005 + .0012 * math.sin(math.pi * t))
            return x, y, surface(x, y, profile) + .0018

        detail(builder, 8, lid, 0x59403A)
        detail(builder, 7, brow, profile["hair"])
        builder.add_sphere(sign * .077 * profile["head"], 1.609, -.010, .008, .022, .010,
                           HEAD, profile["skin"], .91, 7, 4)
        builder.add_sphere(sign * .082 * profile["head"], 1.608, -.004, .004, .012, .004,
                           HEAD, profile["skin"], .76, 6, 3)

    def lips(t, edge):
        x = (2 * t - 1) * .022
        arc = math.sin(t * math.pi)
        y = 1.5565 + .001 * (abs(2 * t - 1)) + edge * .0027 * arc
        return x, y, surface(x, y, profile) + .0027

    detail(builder, 14, lips, profile["lip"])
    detail(builder, 12, lambda t, edge: (
        (x := (2 * t - 1) * .021),
        (y := 1.5567 + .0009 * abs(2 * t - 1) + edge * .00048 * math.sin(t * math.pi)),
        surface(x, y, profile) + .0032,
    ), 0x704841)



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


def make_top_and_hands(skin, profile):
    top = shirt_surface(profile)
    for sign, tag in SIDES:
        u, f, h = (f"{base}.{tag}" for base in ("UpperArm", "Forearm", "Hand"))
        p = profile["arm"]
        skin.add_ring_loft([
            ring(sign * .197, 1.275, -.003, .032 * p, .034 * p, 9, {u: 1}),
            ring(sign * .210, 1.197, -.010, .032 * p, .032 * p, 9, {u: .9, f: .1}),
            ring(sign * .220, 1.132, -.007, .028 * p, .029 * p, 9, {u: .47, f: .53}),
            ring(sign * .224, 1.065, -.003, .032 * p, .032 * p, 9, {f: 1}),
            ring(sign * .239, .874, .013, .017 * p, .019 * p, 9, {f: .42, h: .58}),
            ring(sign * .244, .841, .018, .018 * p, .025 * p, 9, {h: 1}),
            ring(sign * .245, .804, .021, .016 * p, .021 * p, 9, {h: 1}, .96),
            ring(sign * .244, .780, .024, .011 * p, .017 * p, 9, {h: 1}, .93),
        ], profile["skin"])
        # Stylized finger ridges with a distinct thumb. The hand remains one
        # socket-compatible pose with no finger joints.
        for i, dz in enumerate((-.011, -.004, .003, .010)):
            skin.add_sphere(sign * (.244 - .001 * i), .784 + .0016 * abs(i - 1), .024 + dz,
                            .007 * p, .014 - .0016 * abs(i - 1), .0048, {h: 1},
                            profile["skin"], .96, 5, 3)
        skin.add_sphere(sign * .232, .827, .036, .009 * p, .021, .008, {h: 1},
                        profile["skin"], .96, 6, 3)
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
    make_head(skin, profile)
    top = make_top_and_hands(skin, profile)
    pants, shoes = make_bottom_and_shoes(profile)
    builders = [skin, make_hair(profile, variant), top, pants, shoes]
    objects = [b.to_skinned_object(rig, make_vcol_mat(f"{b.name}Surface", rough, 0))
               for b, rough in zip(builders, (.67, .74, .89, .88, .80))]
    objects[0].data.materials.append(make_vcol_mat("FaceDetailsSurface", .67, 0))
    # glTF skin meshes are scene roots; the rig is referenced by the Armature modifier.
    for obj in objects:
        obj.parent = None
    actions = create_animation_clips(rig)
    spread_arms(rig, actions)
    return rig, objects, actions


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
            stats["budgets"] = {"max_bytes": 200000, "max_triangles": 3200, "max_meshes": 5,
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
