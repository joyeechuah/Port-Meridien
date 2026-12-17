"""Export isolated wardrobe packs with the Character Foundation's bind rig."""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from humanoid_kit import (FACE_ROWS, HEAD, PROFILES, ROOT, SIDES, cap, colored_face,
                          grid_ring, head_width, join_rings, ring)
from humanoid_proto import SkinnedMeshBuilder, create_armature, hex_rgba_linear, make_vcol_mat
from glb_quantize import quantize

WHITE = 0xffffff
PACK_DIR = ROOT / "tools/character-preview/packs"
# Full shirts keep a welded sleeve. The same rows and weights locate the
# visible front panel beneath the open overshirt.
TORSO = (
    (.951, -.005, "hip", -.005, .090, {"Hips": .85, "Spine": .15}),
    (1.028, -.008, "waist", .004, .083, {"Hips": .44, "Spine": .56}),
    (1.107, -.003, "waist", .006, .086, {"Spine": .71, "Chest": .29}),
    (1.186, .005, "chest", -.010, .103, {"Spine": .20, "Chest": .80}),
    (1.265, .004, "chest", .002, .106, {"Chest": 1}),
    (1.305, .003, "shoulder", -.012, .100, {"Chest": 1}),
    (1.373, -.004, "shoulder", 0, .074, {"Chest": .83, "Shoulder.L": .085, "Shoulder.R": .085}),
    (1.416, -.010, "shoulder", None, .063, {"Chest": .95, "Neck": .05}),
    (1.430, -.012, "neck", .013, .053, {"Chest": .69, "Neck": .31}),
)

# The overshirt's extra half-width at the sides, per TORSO row. The hanging arms pass
# close to the torso, so the open shell is fuller front and back than at the sides.
OUTER_SIDE = (.012, -.002, -.010, -.010, 0, .012, .023, .023, .023)
# The overshirt's side-panel rows under each armhole (TORSO row, UpperArm "u" and Shoulder "s" weight; the rest
# Chest), the share of that blend at the front corner column, and its sleeve root's UpperArm and Shoulder weight.
OUTER_UNDERARM = ((3, {"u": .1}), (4, {"u": .45}), (5, {"u": .65, "s": .10}))
# The front corner column's share of that blend, per row (row 5 follows the arm more, so an arm raised forward lifts
# it clear of the armhole's front instead of into it).
OUTER_FRONT = {3: .5, 4: .5, 5: .73}
OUTER_ROOT = (.50, .10)
# The lower half of the sleeve's first two rings is reshaped so the armpit is not a deep fold that collapses into the
# chest panel when the arm is raised forward, per ring: outward, down (per body: the fem ring is smaller) and spread
# front and back, each times how far round towards the armpit the ring is. The root ring moves out of the torso; the
# next ring moves in and widens, so the arm stays clear of the sleeve's inside below the armhole.
OUTER_ARMPIT = ((.030, {"masc": -.005, "fem": .005}, .010), (-.006, {"masc": 0, "fem": 0}, .016))
# The bomber shares the overshirt's body and armpit. Its rib hem is gathered at the waistband, where the hanging forearm
# clears the hips: y, z, half-width beyond the waist, depth and weights (as the bottoms' waistband at that height). Its
# sides draw in above the hem (extra half-width per TORSO row).
BOMBER_HEM = (.975, -.007, .020, .088, {"Hips": .85, "Spine": .15})
BOMBER_SIDE = {1: -.010, 2: -.006}
# The bomber's knit rib shade at the hem, cuff and collar. The cuff is a band of its own; the hem and collar shade
# their outer edge only, so the rib fades into the body without splitting the vertices they share with it.
BOMBER_RIB = .80
# Below the overshirt's first two sleeve rings the bomber's sleeve continues to the wrist: x, y, width and depth (both
# times the profile's arm), the ring's centre z, its weights, and how far it still leans with the upper arm (1 as the
# overshirt's rings, 0 level). The arm skin under it is removed down to the wrist (ARM_MASKS), so the sleeve holds no
# forearm: it stays full at the elbow and narrows to the wrist without reaching further in, towards the hips the
# hanging hand passes, than the wrist itself. The cuff's last ring closes on the wrist with the wrist's own weights.
BOMBER_SLEEVE = (
    (.220, 1.132, .041, .042, -.005, "elbow", .5),
    (.227, 1.065, .039, .041, -.003, "fore", 0),
    (.242, .915, .0222, .027, .0096, "wrist", 0),
    (.2385, .871, .0195, .0215, .013, "cuff", 0),
)
# The bomber's knit stand collar: its height above the neckline and how far it leans in towards the neck.
BOMBER_COLLAR = (.030, .92)
# How far the inner tops' panel side edges are drawn in, clear of the overshirt's underarm blend.
INNER_EDGE = .8
# The skin patches' lowest ring, inside the shoe below the low shoes' collar: y, x, z, rx, rz, and its Foot weight.
PATCH_FOOT = (.048, .101, -.008, .022, .027)
PATCH_FOOT_W = .52
# How far the bare-shoulder patch's top ring sits inside the sleeveless top's armhole: at the top, and more at the armpit.
PATCH_INSET = (.002, .016)
# The UpperArm weight the sleeveless armhole's ring gives up to the Chest at the armpit.
ARMHOLE_MEDIAL = .5
# The skirt's hem height, 0.396 m below its waistband (the owner's range is 0.36-0.40 m, mid-thigh to just above
# the knee at y .50), and how much lower it is at the back.
SKIRT_HEM = .585
SKIRT_BACK = 0
# The power that squares the skirt's cross-section below the hips (1 is an ellipse).
SKIRT_SQUARE = 1
# Half the width (m) across the front and back centre where the skirt blends from one thigh to the other.
SKIRT_SPLIT = .035
# How much of the thighs' share the skirt's row just under the hips gives up at the sides.
SKIRT_SIDE_EASE = .25
# How much narrower the sleeveless top is at the two torso rows under its armholes.
SLEEVELESS_SIDE = .08
# How far along the bare-shoulder patch its rings are for its weights: the armhole (0), the arm skin's top ring and
# its second ring (1).
PATCH_RINGS = (0, .5, 1)
# How far outside the arm skin's rings the patch passes.
PATCH_OVER = .0015

def finish(builder, rig, rough=.88):
    bmesh.ops.recalc_face_normals(builder.bm, faces=builder.bm.faces[:])
    if builder.name.startswith("Outer_"):
        # An open shell has no signed volume for Blender to orient reliably.
        # Check a known front panel on the torso, then fix the main shell.
        centers = [(face, face.calc_center_median()) for face in builder.bm.faces]
        panel = min(centers, key=lambda item: (item[1].x - .10) ** 2 + (item[1].y + .11) ** 2 + (item[1].z - 1.25) ** 2)[0]
        if panel.normal.y > 0:
            shell = [face for face, center in centers if len(face.verts) == 4]
            bmesh.ops.reverse_faces(builder.bm, faces=shell)
    obj = builder.to_skinned_object(rig, make_vcol_mat(builder.name + "Surface", rough, 0))
    obj.parent = None
    return obj


def graded_face(builder, verts, color, shades):
    """colored_face with a shade for each corner."""
    face = builder.bm.faces.new(verts)
    face.smooth = True
    for loop, shade in zip(face.loops, shades):
        loop[builder.col] = hex_rgba_linear(color, shade)


def scalp_point(profile, a, y):
    for lo, hi in zip(FACE_ROWS, FACE_ROWS[1:]):
        if lo[0] <= y <= hi[0]:
            t = (y - lo[0]) / (hi[0] - lo[0])
            _, width, front, back, z = (l + (h - l) * t for l, h in zip(lo, hi))
            s = math.sin(a)
            return head_width(y, width, profile) * math.cos(a), z + (front * s ** .68 if s >= 0 else back * s)
    return .006 * math.cos(a), -.014 + .008 * math.sin(a)


def hair(profile, pony):
    builder = SkinnedMeshBuilder("Hair_Ponytail" if pony else "Hair_Crop")

    def sculpt(t):
        def at(a, x, y, z):
            front, back = max(0, math.sin(a)), max(0, -math.sin(a))
            edge = 1.627 + .046 * front ** .55 - .038 * back - .012 * abs(math.cos(a))
            if not pony:
                edge += .010 * front * math.sin(6 * a) + .007 * math.sin(2 * a)
            crest = 1.750 + (.018 * front * math.sin(3 * a + 3 * t) if not pony else 0) * math.sin(math.pi * t)
            h = edge + (crest - edge) * t
            x, z = scalp_point(profile, a, min(h, 1.743))
            lift = .004 + math.sin(math.pi * t) * (.004 if pony else .010 + .005 * math.sin(5 * a + 2 * t))
            return x + lift * math.cos(a), h - 1.750, z + .014 + lift * math.sin(a)
        return at

    builder.add_ring_loft([ring(0, 1.750, -.014, 1, 1, 16, HEAD, shade, sculpt(t))
                           for t, shade in ((0, .78), (.22, .88), (.55, 1), (.82, .96), (1, .92))],
                          WHITE, cap_bottom=False)
    if pony:
        builder.add_ring_loft([ring(x, y, z, rx, rz, 8, HEAD, shade) for x, y, z, rx, rz, shade in (
            (0, 1.699, -.085, .021, .019, .78), (.002, 1.683, -.111, .024, .024, .80),
            (.006, 1.651, -.130, .033, .028, .92), (.012, 1.600, -.146, .028, .024, 1),
            (.018, 1.548, -.156, .017, .017, .88), (.013, 1.508, -.169, .005, .007, .76),
        )], WHITE)
    return builder


def smoothstep(lo, hi, x):
    t = max(0.0, min(1.0, (x - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def hair_shell(name, profile, edge, crest, lift, rows, segments=16, hang=None, shade=None):
    """A hair cap lofted from its edge (height edge(a) at angle a, sin a toward the front) to its crown (crest(a)),
    lying on the scalp and standing off it by lift(a, t, i, k) at column i of row k. rows are (t, shade) from the edge
    up; shade(a, t, i, k), when given, multiplies the row's shade per vertex. Below hang (metres) the shell hangs
    straight down from the head's outline there instead of following the jaw. The crown closes on one vertex."""
    builder = SkinnedMeshBuilder(name)
    grid = []
    for k, (t, row_shade) in enumerate(rows):
        row = []
        for i in range(segments):
            a = i * math.tau / segments
            h = edge(a) + (crest(a) - edge(a)) * t
            on = min(h, 1.743) if hang is None else max(hang, min(h, 1.743))
            x, z = scalp_point(profile, a, on)
            # Stand off along the head's normal (from its centre), so the volume also rounds the crown.
            d = (x, h - HEAD_CENTRE[1], z - HEAD_CENTRE[2])
            m = math.sqrt(sum(c * c for c in d))
            out = lift(a, t, i, k) / m
            value = row_shade * (shade(a, t, i, k) if shade else 1)
            row.append((builder._add_vert(x + out * d[0], h + out * d[1], z + out * d[2], HEAD), value))
        grid.append(row)
    top = builder._add_vert(0, 1.743 + lift(math.pi / 2, 1, 0, len(rows)), -.014, HEAD)

    def face(vs):
        f = builder.bm.faces.new([v for v, _ in vs])
        f.smooth = True
        for loop, (_, value) in zip(f.loops, vs):
            loop[builder.col] = hex_rgba_linear(WHITE, value)
    for lo, hi in zip(grid, grid[1:]):
        for i in range(segments):
            k = (i + 1) % segments
            face((lo[i], lo[k], hi[k], hi[i]))
    crown = rows[-1][1]
    for i in range(segments):
        face((grid[-1][i], grid[-1][(i + 1) % segments], (top, crown)))
    return builder


HEAD_CENTRE = (0, 1.615, -.008)


def crown(t):
    """Hair volume from the edge (0) to the crown (1), so the top rounds off instead of closing to a point."""
    return math.sin(math.pi * t / 2)


def hair_swept(profile):
    """Short sides and a quiff lifted at the front and swept back over the crown, streaked front to back."""
    def edge(a):
        front, back = max(0, math.sin(a)), max(0, -math.sin(a))
        return 1.630 + .048 * front ** .55 - .036 * back - .012 * abs(math.cos(a))

    def lift(a, t, i, k):
        front = max(0, math.sin(a))
        return .004 + crown(t) * .010 + .020 * front ** 2 * math.sin(math.pi * min(1, t * 1.4))
    return hair_shell("Hair_Swept", profile, edge, lambda a: 1.751, lift,
                      ((0, .78), (.25, .88), (.55, .98), (.8, 1), (1, .93)),
                      shade=lambda a, t, i, k: .9 if i % 2 and t > .1 else 1)


def hair_parted(profile):
    """A side part on the left of the crown, shown as a dark line; the fuller right side falls lower across the brow."""
    part = math.radians(58)

    def near(a):
        d = (a - part + math.pi) % math.tau - math.pi
        return math.exp(-(d / .2) ** 2)

    def edge(a):
        front, back = max(0, math.sin(a)), max(0, -math.sin(a))
        return 1.627 + .046 * front ** .55 - .038 * back - .012 * abs(math.cos(a)) - .014 * front * max(0, -math.cos(a))

    def lift(a, t, i, k):
        out = .004 + crown(t) * (.010 + .006 * max(0, -math.cos(a)))
        return out * (1 - .8 * near(a) * smoothstep(.45, .8, t) * (1 - smoothstep(.85, 1, t)))
    return hair_shell("Hair_Parted", profile, edge, lambda a: 1.751, lift,
                      ((0, .78), (.22, .88), (.55, .99), (.82, .95), (1, .92)),
                      shade=lambda a, t, i, k: 1 - .45 * near(a) * smoothstep(.4, .7, t))


def hair_bob(profile):
    """A chin-length bob: a hem at the jaw at the sides and back that rises to a fringe at the brow, hanging straight
    from the head's widest row so the face stays open."""
    def edge(a):
        return 1.562 + .106 * smoothstep(.2, .72, math.sin(a))
    return hair_shell("Hair_Bob", profile, edge, lambda a: 1.751,
                      lambda a, t, i, k: .009 + .013 * (1 - t) ** 2 + crown(t) * .006,
                      ((0, .70), (.12, .82), (.34, .93), (.6, 1), (.84, .97), (1, .92)), hang=1.623)


def hair_curly(profile):
    """Close curls: a cap quilted into knots, alternate vertices raised and lit, the rest set back and shaded (baked
    occlusion). The knots fade out at the hairline so it stays clean."""
    def edge(a):
        front, back = max(0, math.sin(a)), max(0, -math.sin(a))
        return 1.632 + .042 * front ** .6 - .034 * back - .010 * abs(math.cos(a))

    def knot(i, k):
        return (i + k) % 2 == 0

    def lift(a, t, i, k):
        return .006 + crown(t) * .012 + (.013 * smoothstep(0, .3, t) if knot(i, k) else 0)
    rows = tuple((t, .9) for t in (0, .16, .33, .5, .67, .84))
    return hair_shell("Hair_Curly", profile, edge, lambda a: 1.756, lift, rows, segments=20,
                      shade=lambda a, t, i, k: 1 if knot(i, k) and t > 0 else .66)


def top(profile, style):
    builder = SkinnedMeshBuilder(style)
    outer = style.startswith("Outer_")
    bomber = style == "Outer_Bomber"
    inner = style.endswith("_Inner")
    stripe = "Breton" in style
    rows = []
    for j, (y, z, key, extra, depth, weights) in enumerate(TORSO):
        if bomber and j == 0:
            y, z, extra, depth, weights = BOMBER_HEM
            rows.append(grid_ring(builder, (0, y, z), (profile["waist"] + extra, depth), 16, weights))
            continue
        width = profile[key] + extra if extra is not None else profile[key] * .69
        if outer:
            # Flare the open hem, then taper the opening through the lapel.
            width += .014 + .008 * (1 - j / 8) if j < 2 or j > 4 else 0
            y += -.028 if j == 0 else 0
            depth += .013
        layer = .023 if outer else -.008 if inner else 0
        side = OUTER_SIDE[j] + (BOMBER_SIDE.get(j, 0) if bomber else 0) if outer else layer
        rows.append(grid_ring(builder, (0, y, z), (width + side, depth + layer), 16, weights))

    holes = (14, 6)
    slots = {(start + step) % 16 for start in holes for step in range(4)}
    for row, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(16):
            if (inner and i not in (2, 3, 4, 5)) or (outer and i in (3, 4)):
                continue
            if not inner and row in (5, 6) and i in slots:
                continue
            k = (i + 1) % 16
            shade = (.19 if row % 2 else 1) if stripe else (.83 if outer and not bomber and i in (2, 5) else .99)
            if i == 3 and "Polo" in style and row >= 5:
                shade = .84
            color = profile["top"] if style == "Top_Default_Inner" else WHITE
            if bomber and row == 0:
                graded_face(builder, (a[i], a[k], b[k], b[i]), color, (BOMBER_RIB, BOMBER_RIB, shade, shade))
            else:
                colored_face(builder, (a[i], a[k], b[k], b[i]), color, shade)

    if inner:
        # Draw the panel's side edges in, clear of the outer layer's underarm blend: the open
        # front still shows only the panel's middle.
        for row in rows:
            for i in (2, 6):
                row[i].co.x *= INNER_EDGE
        weights = dict(zip(builder.bm.verts, builder.weights))
        bmesh.ops.delete(builder.bm, geom=[v for v in builder.bm.verts if not v.link_faces], context="VERTS")
        builder.weights = [weights[v] for v in builder.bm.verts]
        return builder

    for (sign, tag), start in zip(SIDES[::-1], holes):
        indices = [(start + i) % 16 for i in range(5)]
        border = ( [rows[5][i] for i in indices] + [rows[6][indices[-1]]]
                 + [rows[7][i] for i in reversed(indices)] + [rows[6][indices[0]]] )
        u, s, f, h = (f"{part}.{tag}" for part in ("UpperArm", "Shoulder", "Forearm", "Hand"))
        if outer:
            # Let the side panel under the armhole follow the arm a little, and the sleeve root
            # the chest, so a lowered or swinging arm does not fold its sleeve into the panel.
            order = {v: k for k, v in enumerate(builder.bm.verts)}
            # Less at the front corner column, which also edges the inner top's front panel.
            for row, blend in OUTER_UNDERARM:
                for i in indices:
                    share = OUTER_FRONT[row] if math.sin(i * math.tau / 16) > .5 else 1
                    builder.weights[order[rows[row][i]]] = {"Chest": 1 - share * sum(blend.values()),
                                                            **{dict(u=u, s=s)[k]: share * w for k, w in blend.items()}}
        angles = [math.atan2(-v.co.y + .004, (v.co.z - 1.355) * .85) for v in border]
        sleeve_rows = [
            (.190, 1.339, .048, .053, {u: .87, s: .13}),
            (.201, 1.263, .043, .043, {u: 1}),
        ]
        if outer:
            sleeve_rows = [
                (.190, 1.339, .055, .060, {u: OUTER_ROOT[0], s: OUTER_ROOT[1], "Chest": 1 - sum(OUTER_ROOT)}),
                (.210, 1.197, .046, .045, {u: .9, f: .1}),
                (.220, 1.132, .038, .039, {u: .47, f: .53}),
                (.221, 1.121, .040, .041, {u: .40, f: .60}),
            ]
        if bomber:
            named = {"elbow": {u: .47, f: .53}, "fore": {f: 1}, "wrist": {f: .55, h: .45}, "cuff": {f: .42, h: .58}}
            sleeve_rows = sleeve_rows[:2] + [(x, y, width, depth, named[w], z, lean)
                                             for x, y, width, depth, z, w, lean in BOMBER_SLEEVE]
        shell = [border]
        body = next(name for name, values in PROFILES.items() if values is profile)
        for r, (x, y, width, depth, weights, *level) in enumerate(sleeve_rows):
            p = profile["arm"]
            cz, (cx, cy) = (level[0], (math.cos(level[1] * math.atan2(.61, .79)), math.sin(level[1] * math.atan2(.61, .79)))
                            ) if level else (-.005, (.79, .61))
            ring_ = []
            for a in angles:
                out, down, spread = OUTER_ARMPIT[r] if outer and r < len(OUTER_ARMPIT) else (0, {body: 0}, 0)
                low = max(0.0, -math.cos(a))
                ring_.append(builder._add_vert(sign * (x + cx * width * p * math.cos(a) + out * low),
                                               y + cy * width * p * math.cos(a) + down[body] * low,
                                               cz + depth * p * math.sin(a) + spread * low * math.sin(a),
                                               weights))
            shell.append(ring_)
        for k, (a, b) in enumerate(zip(shell, shell[1:])):
            shade = (BOMBER_RIB if bomber else .78) if outer and k == len(shell) - 2 else (.25 if stripe and k % 2 == 1 else .99 if outer else .98)
            for i, v in enumerate(a):
                j = (i + 1) % len(a)
                colored_face(builder, (v, a[j], b[j], b[i]), WHITE, shade)
    if bomber:
        # A knit stand collar rises from the neckline, open at the front like the body.
        neck, z = rows[-1], TORSO[-1][1]
        rise, lean = BOMBER_COLLAR
        collar = [builder._add_vert(v.co.x * lean, v.co.z + rise, z + (-v.co.y - z) * lean, {"Chest": .6, "Neck": .4})
                  for v in neck]
        for i in range(16):
            if i not in (3, 4):
                k = (i + 1) % 16
                graded_face(builder, (neck[i], neck[k], collar[k], collar[i]), WHITE, (.99, .99, BOMBER_RIB, BOMBER_RIB))
    elif outer:
        # A folded collar attaches to the back neck and falls into two points.
        for sign, tag in SIDES:
            a, b, c, d, e = [builder._add_vert(sign * x, y, z, weights) for x, y, z, weights in (
                (.010, 1.445, -.064, {"Chest": .78, "Neck": .22}),
                (.060, 1.467, -.014, {"Chest": .78, "Neck": .22}),
                (.066, 1.449, .085, {"Chest": .82, "Neck": .18}),
                (.103, 1.378, .111, {"Chest": .94, f"Shoulder.{tag}": .06}),
                (.071, 1.424, .079, {"Chest": .94, f"Shoulder.{tag}": .06}),
            )]
            colored_face(builder, (a, b, e), WHITE, .93)
            colored_face(builder, (b, c, e), WHITE, .95)
            colored_face(builder, (c, d, e), WHITE, .87)
    return builder


def striped_tee(profile):
    """The foundation shirt's own surface, so it deforms exactly as the shirt it replaces, striped
    with vertex colour: alternate torso bands dark, and the lower sleeve band."""
    from humanoid_kit import shirt_surface
    builder = shirt_surface({**profile, "top": WHITE})
    builder.name = "Top_Breton"
    weights = dict(zip(builder.bm.verts, builder.weights))
    rows = sorted({round(v.co.z, 4) for v in builder.bm.verts if not any(k.startswith("UpperArm") for k in weights[v])})
    for face in builder.bm.faces:
        arm = [any(k.startswith("UpperArm") for k in weights[v]) for v in face.verts]
        if any(arm):
            dark = any(weights[v].get(k) == 1 for v in face.verts for k in weights[v] if k.startswith("UpperArm"))
        else:
            y = face.calc_center_median().z
            dark = sum(1 for r in rows if r < y) % 2 == 0
        for loop in face.loops:
            loop[builder.col] = hex_rgba_linear(WHITE, .19 if dark else 1)
    return builder


def shade_faces(builder, shade, keep):
    """Set the vertex colour of every face for which keep(face, weights) holds (white, darkened by shade)."""
    weights = dict(zip(builder.bm.verts, builder.weights))
    for face in builder.bm.faces:
        if keep(face, [weights[v] for v in face.verts]):
            for loop in face.loops:
                loop[builder.col] = hex_rgba_linear(WHITE, shade)


def gltf_center(face):
    c = face.calc_center_median()
    return c.x, c.z, -c.y


def lay_collar(builder, profile, front=62, shade=.9):
    """A flat collar on the foundation shirt's yoke: its inner edge stands just off the neck row (1.430 m), its outer
    edge lies just outside the 1.416 row, and it opens at the front from `front` degrees either side of centre, where
    the outer edge drops into a point. Weighted as the shirt rows it lies on."""
    neck = profile["neck"] + .013
    orx, orz, ocz = profile["shoulder"] * .69, .063, -.010
    for sign, tag in SIDES:
        inner, outer = [], []
        steps = [-90 + (front + 90) * k / 7 for k in range(8)]
        for k, deg in enumerate(steps):
            a = math.radians(deg)
            inner.append(builder._add_vert(sign * (neck + .010) * math.cos(a), 1.444, -.012 + (.063) * math.sin(a),
                                           {"Chest": .69, "Neck": .31}))
            # The front point drops onto the chest, between the 1.416 and 1.373 rows.
            y, t = (1.389, .63) if k == 7 else (1.419, 0)
            rx, rz, cz = (lo + (hi - lo) * t for lo, hi in ((orx, profile["shoulder"]), (orz, .074), (ocz, -.004)))
            outer.append(builder._add_vert(sign * (rx + .008) * math.cos(a), y, cz + (rz + .008) * math.sin(a),
                                           {"Chest": .95, "Neck": .05} if k < 7 else {"Chest": .89, "Neck": .03,
                                                                                      "Shoulder.L": .04, "Shoulder.R": .04}))
        for k in range(7):
            quad = (inner[k], inner[k + 1], outer[k + 1], outer[k]) if sign > 0 else (inner[k + 1], inner[k], outer[k], outer[k + 1])
            colored_face(builder, quad, WHITE, shade if k < 6 else shade - .04)


def camp_shirt(profile):
    """A short-sleeved camp-collar shirt on the foundation shirt's surface: a flat open collar and banded sleeve ends."""
    from humanoid_kit import shirt_surface
    builder = shirt_surface({**profile, "top": WHITE})
    builder.name = "Top_Camp"
    shade_faces(builder, .97, lambda f, w: True)
    shade_faces(builder, .86, lambda f, w: all(x.get(k) == 1 for x in w for k in x if k.startswith("UpperArm")) and any(k.startswith("UpperArm") for x in w for k in x))
    lay_collar(builder, profile, shade=.80)
    return builder


# The polo's collar: half the front opening (degrees either side of centre), how far the fall lies out from the neck
# row towards the 1.416 m yoke row, and its number of segments. The placket's half width, its bottom and how far it stands off the shirt.
POLO_COLLAR = (14, .45, 12)
POLO_CROWD = .5  # how much the collar's columns crowd towards its points (0 even, 1 none at the very ends)
POLO_PLACKET = (.013, 1.335, .003)


def polo(profile):
    """A polo on the foundation shirt's surface: a collar turned down from a fold just above the neckline onto the
    yoke all round, its two points falling either side of a centred placket, and ribbed cuffs. The collar is one
    sheet from the fold outwards: the stand under it would never show, and folding the sheet back on itself would
    leave the validation harness no clear outward side."""
    from humanoid_kit import shirt_surface
    builder = shirt_surface({**profile, "top": WHITE})
    builder.name = "Top_Polo"
    shade_faces(builder, .97, lambda f, w: True)
    shade_faces(builder, .80, lambda f, w: all(x.get(k) == 1 for x in w for k in x if k.startswith("UpperArm")) and any(k.startswith("UpperArm") for x in w for k in x))
    neck, shoulder = profile["neck"] + .013, profile["shoulder"]
    opening, reach, segments = POLO_COLLAR
    # The shirt's rows near the neck, as (y, centre z, half width, half depth): the 1.373, 1.416 and 1.430 m rows.
    chest, yoke, top = (1.373, -.004, shoulder, .074), (1.416, -.010, shoulder * .69, .063), (1.430, -.012, neck, .053)

    def on_row(row, a):
        y, cz, rx, rz = row
        return rx * math.cos(a), y, cz + rz * math.sin(a)

    def front_z(x, y):
        """The shirt's front at (x, y) between the chest and yoke rows: each row's ellipse, blended by height."""
        t = (y - chest[0]) / (yoke[0] - chest[0])
        _, cz, rx, rz = (u + (v - u) * t for u, v in zip(chest, yoke))
        return cz + rz * math.sqrt(1 - (x / rx) ** 2)

    def between(p, q, t, lift=0.0):
        x, y, z = (u + (v - u) * t for u, v in zip(p, q))
        return x, y + lift, z

    # One ring of columns from the left front point round the back to the right one, open at the front. The columns
    # crowd towards the points (half the spacing there), where the collar's edge runs over the chest's curve and a
    # long straight edge would dip under the shirt; the back, flatter, takes the wider spacing.
    angles = [math.radians(90 + opening + (360 - 2 * opening) * (k / segments - POLO_CROWD * math.sin(
        2 * math.pi * k / segments) / (2 * math.pi))) for k in range(segments + 1)]
    fold, fall = [], []
    for k, a in enumerate(angles):
        fold.append(builder._add_vert((neck + .008) * math.cos(a), 1.458, -.012 + .061 * math.sin(a),
                                      {"Chest": .55, "Neck": .45}))
        if k in (0, segments):
            # The points drop onto the chest beside the placket, a quarter of the way from the yoke row to the chest's,
            # and stand off the shirt where they land: drawn in towards the centre, they meet more of the chest's curve.
            x, y, _ = between(on_row(yoke, a), on_row(chest, a), .256)
            x, y = x * .75, y - .011
            fall.append(builder._add_vert(x, y, front_z(x, y) + .005,
                                          {"Chest": .89, "Neck": .03, "Shoulder.L": .04, "Shoulder.R": .04}))
        else:
            x, y, z = between(on_row(top, a), on_row(yoke, a), reach, lift=.005)
            grow = 1 + .004 / math.hypot(x, z + .011)
            fall.append(builder._add_vert(x * grow, y, -.011 + (z + .011) * grow, {"Chest": .92, "Neck": .08}))
    for i in range(segments):
        colored_face(builder, (fold[i], fold[i + 1], fall[i + 1], fall[i]), WHITE, .95)
    # The placket: a strip on the front centre line, standing just off the shirt, from the neckline down.
    half, bottom, lift = POLO_PLACKET
    weights = {1.430: {"Chest": .69, "Neck": .31}, 1.416: {"Chest": .95, "Neck": .05}, 1.373: {"Chest": .83,
               "Shoulder.L": .085, "Shoulder.R": .085}, bottom: {"Chest": 1}}
    centre = {1.430: -.012 + .053, 1.416: -.010 + .063, 1.373: -.004 + .074,
              bottom: .003 + .100 + (-.004 + .074 - .003 - .100) * (bottom - 1.305) / (1.373 - 1.305)}
    strip = [[builder._add_vert(side * half, y, centre[y] + lift, weights[y]) for side in (-1, 1)]
             for y in (1.430, 1.416, 1.373, bottom)]
    for (left, right), (lower_left, lower_right) in zip(strip, strip[1:]):
        colored_face(builder, (left, lower_left, lower_right, right), WHITE, .88)
    return builder


def sleeveless(profile):
    """A sleeveless coastal top: the foundation shirt's surface cut at each sleeve's root on the shoulder point,
    the open armhole edged in a darker binding."""
    from humanoid_kit import shirt_surface
    builder = shirt_surface({**profile, "top": WHITE}, sleeve_rings=1)
    builder.name = "Top_Sleeveless"
    edge = {v for _, _, sleeve, _ in builder.armholes for v in sleeve[-1]}
    order = {v: k for k, v in enumerate(builder.bm.verts)}
    for v in builder.bm.verts:
        # Take the sides in under the armholes, clear of the bare arm's inner side.
        if any(abs(v.co.z - y) < 1e-4 for y in (1.225, 1.305)) and not any(k.startswith("UpperArm") for k in builder.weights[order[v]]):
            v.co.x *= 1 - SLEEVELESS_SIDE
    for sign, tag, sleeve, angles in builder.armholes:
        for v, a in zip(sleeve[-1], angles):
            builder.weights[order[v]] = armhole_weights(tag, a)
    shade_faces(builder, .97, lambda f, w: True)
    shade_faces(builder, .84, lambda f, w: any(v in edge for v in f.verts))
    return builder


def armhole_weights(tag, a):
    """The sleeveless armhole's ring at angle a around the arm: the armpit side (cos a -1) follows the chest more."""
    m = (1 - math.cos(a)) / 2
    arm = .87 - ARMHOLE_MEDIAL * m
    return {f"UpperArm.{tag}": arm, f"Shoulder.{tag}": .13, "Chest": .87 - arm} if m else {f"UpperArm.{tag}": .87, f"Shoulder.{tag}": .13}


def shoulders(profile):
    """The bare upper arm under the sleeveless top: a skin sleeve from just inside the armhole's ring (its weights
    too) over the arm skin's top two rings. Along it the arm takes over, later on the armpit side,
    so under a raised arm the armpit stretches with the chest instead of folding into the top."""
    builder = SkinnedMeshBuilder("Skin_Shoulders")
    p = profile["arm"]
    from humanoid_kit import shirt_surface
    for sign, tag, _, angles in shirt_surface(profile, sleeve_rings=1).armholes:
        u, f = f"UpperArm.{tag}", f"Forearm.{tag}"
        def inset(a):
            # Deeper at the armpit (cos a -1), where the top's root band folds back to the torso's side.
            return PATCH_INSET[0] + PATCH_INSET[1] * ((1 - math.cos(a)) / 2) ** 1.5
        top = [(sign * (.190 + .79 * (.047 * p - inset(a)) * math.cos(a)), 1.339 + .61 * (.047 * p - inset(a)) * math.cos(a),
                -.003 + (.053 * p - inset(a)) * math.sin(a)) for a in angles]
        # Then just outside the arm skin's top two rings, so its top (shaded as a capped end) stays covered. It ends
        # open at the second ring, with that ring's weights.
        arm_rings = [[(sign * (x + (rx * p + grow) * math.cos(a)), y, z + (rz * p + grow) * math.sin(a)) for a in angles]
                     for x, y, z, rx, rz, grow in ((.197, 1.275, -.003, .032, .034, PATCH_OVER),
                                                   (.210, 1.197, -.010, .032, .032, PATCH_OVER))]
        rows = []
        for t, ring_ in zip(PATCH_RINGS, [top] + arm_rings):
            row = []
            for point, angle in zip(ring_, angles):
                m = (1 - math.cos(angle)) / 2
                start = armhole_weights(tag, angle)
                arm = smoothstep(.3 * m, .6 + .35 * m, t) if t else 0
                weights = {k: w * (1 - arm) for k, w in start.items()}
                weights[u] += arm
                if t == 1:
                    weights = {u: .9, f: .1}
                row.append(builder._add_vert(*point, weights))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a)):
                k = (i + 1) % len(a)
                colored_face(builder, (a[i], a[k], b[k], b[i]), profile["skin"])
    return builder


def shorts(profile):
    # Reuse the welded pelvis and both thighs from the foundation topology.
    from humanoid_kit import pants_surface
    builder = pants_surface({**profile, "bottom": WHITE}, short=True)
    builder.name = "Bottom_Shorts"
    return builder


def chinos(profile):
    """The foundation trousers' surface, ending at the same height in a wider turned-up cuff."""
    from humanoid_kit import pants_surface
    builder = pants_surface({**profile, "bottom": WHITE}, hem=lambda thigh, shin, foot: (
        (.126, .101, -.008, .040, .043, {shin: .78, foot: .22}),
        (.104, .101, -.008, .041, .044, {shin: .73, foot: .27}),
    ))
    builder.name = "Bottom_Chinos"
    shade_faces(builder, .97, lambda f, w: True)
    shade_faces(builder, .84, lambda f, w: gltf_center(f)[1] < .126)
    return builder


def skirt(profile):
    """The coastal skirt: an A-line on the trousers' waist rows to a hem just above the knee, a little lower at the
    back, with an inner lip at the hem and a dark disc closing it under the hips. Lower down it follows the thighs,
    each side its own."""
    builder = SkinnedMeshBuilder("Bottom_Skirt")
    hip, waist = profile["hip"], profile["waist"]
    body = .158  # the lower rows hang from both thighs side by side, not from the hips
    rows = [grid_ring(builder, (0, y, z), (width, depth), 16, weights) for y, z, width, depth, weights in (
        (.981, -.008, waist + .004, .074, {"Hips": .82, "Spine": .18}),
        (.945, -.007, hip - .013, .085, {"Hips": 1}),
        (.893, -.006, hip - .008, .095, {"Hips": 1}),
    )]
    hem = SKIRT_HEM
    inner = []
    # Row height, extra half-width over the hips, front and back extent (z), and the thighs' share of its weights, as
    # the trousers' legs blend from the hips. The back stays close to the trousers' line, so a seated skirt does not
    # hang below the thighs; the room for a striding thigh is at the front.
    for y, flare, front, back, leg in ((.80, hip - body - .010, .080, -.092, .40), (.70, .002, .082, -.086, .85),
                                       (.62, .008, .086, -.074, 1), (hem, .020, .090, -.068, 1), (hem + .012, .012, .086, -.064, 1)):
        ring_ = []
        for i in range(16):
            a = i * math.tau / 16
            # Squared off (a superellipse), to clear the fronts and backs of both thighs side by side.
            c, s_ = (math.copysign(abs(f(a)) ** SKIRT_SQUARE, f(a)) for f in (math.cos, math.sin))
            x, z = c * (body + flare), s_ * (front if s_ > 0 else -back)
            yy = y - SKIRT_BACK * max(0.0, -math.sin(a)) if y <= hem + .012 else y
            # Each thigh owns the skirt over it; only the gap between them blends.
            left = smoothstep(-SKIRT_SPLIT, SKIRT_SPLIT, x)
            share = leg
            if y == .80:
                # Less at the sides, where the hands hang beside the hips, but not round the back, which sits on the seat.
                share *= 1 - SKIRT_SIDE_EASE * math.cos(a) ** 2 * smoothstep(-.7, -.3, math.sin(a))
            # Front of the hem and lip only: part of the thigh weight onto the shin, as the trousers' knee
            # band does, so the hem folds over the kneecap in Sit. The .62 ring and everything above stay on
            # the hips and thighs — shin weight there crosses the masc thigh in Sit. The back stays on the
            # hips and thighs so a seated skirt does not drop through the bench. At rest the thigh and shin
            # are colinear, so the standing bind pose is unchanged.
            ahead = max(0.0, math.sin(a))
            shin_frac = ahead * .55 if y <= hem + .012 + 1e-9 else 0.0
            thigh_w = share * (1 - shin_frac)
            shin_w = share * shin_frac
            weights = {k: w for k, w in (
                ("Hips", 1 - share),
                ("Thigh.L", thigh_w * left), ("Thigh.R", thigh_w * (1 - left)),
                ("Shin.L", shin_w * left), ("Shin.R", shin_w * (1 - left)),
            ) if w > 1e-4}
            ring_.append(builder._add_vert(x, yy, z, weights))
            if y == hem:
                # The lip's own copy of the hem, so the inside of the lip does not pull the hem's outer normals in.
                inner.append(builder._add_vert(x, yy, z, weights))
        rows.append(ring_)
    *body_rows, lip = rows
    join_rings(builder, body_rows, WHITE)
    cap(builder, rows[0], WHITE)
    colored_face(builder, rows[2][::-1], WHITE, .30)
    for i in range(16):
        k = (i + 1) % 16
        colored_face(builder, (inner[i], inner[k], lip[k], lip[i]), WHITE, .72)
    return builder


def thighs(profile):
    """Bare thighs under the skirt: from the leg patch's top ring (y .607) up into the skirt, where its dark closing
    disc hides the rest."""
    builder = SkinnedMeshBuilder("Skin_Thighs")
    for sign, tag in SIDES:
        thigh = f"Thigh.{tag}"
        # The top ring has the skirt's weights at its height, so the two move together.
        builder.add_ring_loft([ring(sign * x, y, z, rx * profile["leg"], rz * profile["leg"], 10, weights)
                               for y, x, z, rx, rz, weights in ((.607, .100, .005, .045, .049, {thigh: 1}),
                                                                (.70, .099, .000, .052, .056, {"Hips": .15, thigh: .85}))],
                              profile["skin"], cap_top=False, cap_bottom=False)
    return builder


def legs(profile, ankle):
    builder = SkinnedMeshBuilder("Skin_Ankles" if ankle else "Skin_Legs")
    for sign, tag in SIDES:
        thigh, shin, foot = (f"{b}.{tag}" for b in ("Thigh", "Shin", "Foot"))
        shell = [
            (*PATCH_FOOT, {foot: PATCH_FOOT_W, shin: 1 - PATCH_FOOT_W}),
            (.104, .101, -.008, .029, .032, {shin: .73, foot: .27}),
            (.124, .101, -.008, .027, .031, {shin: .80, foot: .20}),
        ] if ankle else [
            (*PATCH_FOOT, {foot: PATCH_FOOT_W, shin: 1 - PATCH_FOOT_W}),
            (.115, .101, -.008, .029, .032, {shin: .75, foot: .25}),
            (.327, .100, -.004, .044, .047, {shin: 1}),
            (.481, .100, .008, .040, .043, {thigh: .27, shin: .73}),
            (.535, .100, .011, .043, .046, {thigh: .70, shin: .30}),
            (.607, .100, .005, .045, .049, {thigh: 1}),
        ]
        builder.add_ring_loft([ring(sign * x, y, z, rx * profile["leg"], rz * profile["leg"], 10, weights)
                               for y, x, z, rx, rz, weights in shell], profile["skin"],
                              cap_top=False, cap_bottom=False)
    return builder


def loafers(profile):
    builder = SkinnedMeshBuilder("Shoes_Loafers")
    for sign, tag in SIDES:
        s, f = (f"{b}.{tag}" for b in ("Shin", "Foot"))
        p = profile["shoe"]
        sole = [ring(sign*.101, y, .050*p, rx*p, rz*p, 10, {f: 1}, value) for y, rx, rz, value in (
            (0, .041, .108, .62), (.013, .042, .109, .72), (.023, .041, .108, 1),
        )]
        builder.add_ring_loft(sole, WHITE, cap_top=False)
        builder.add_ring_loft([sole[-1], *[
            ring(sign*.101, y, z*p, rx*p, rz*p, 10, weights, value)
            for y, z, rx, rz, weights, value in (
                (.039, .041, .039, .095, {f: 1}, .94),
                (.052, .025, .037, .070, {f: .94, s: .06}, 1),
                (.068, -.006, .028, .034, {f: .62, s: .38}, .83),
            )]], WHITE, cap_bottom=False, cap_top=False)
    return builder


def low_shoe(profile, name, sole, upper):
    """A low shoe per foot: a sole loft from the ground (y, rx, rz, shade; Foot only) and an upper from the sole's
    top ring to an open collar (y, z, rx, rz, Foot weight, shade). The collar is the rest of its weight on the Shin."""
    builder = SkinnedMeshBuilder(name)
    for sign, tag in SIDES:
        s, f = (f"{b}.{tag}" for b in ("Shin", "Foot"))
        p = profile["shoe"]
        base = [ring(sign * .101, y, .050 * p, rx * p, rz * p, 10, {f: 1}, value) for y, rx, rz, value in sole]
        builder.add_ring_loft(base, WHITE, cap_top=False)
        builder.add_ring_loft([base[-1], *[
            ring(sign * .101, y, z * p, rx * p, rz * p, 10, {f: w, s: 1 - w} if w < 1 else {f: 1}, value)
            for y, z, rx, rz, w, value in upper]], WHITE, cap_bottom=False, cap_top=False)
    return builder


def sneakers(profile):
    """Low-top sneakers: a deep cupsole lit pale against a darker upper, and a padded collar just under the ankle."""
    return low_shoe(profile, "Shoes_Sneakers",
                    ((0, .043, .111, .70), (.017, .045, .113, 1), (.031, .044, .112, 1)),
                    ((.046, .041, .041, .097, 1, .62), (.061, .022, .038, .072, .9, .60), (.076, -.006, .030, .036, .6, .50)))


def boat_shoes(profile):
    """Boat shoes: a thin sole, a moccasin upper and a darker lace rim round the low collar."""
    return low_shoe(profile, "Shoes_Boat",
                    ((0, .041, .108, .55), (.012, .042, .109, .74)),
                    ((.031, .045, .040, .101, 1, 1), (.049, .025, .037, .072, .94, .93), (.066, -.006, .028, .034, .62, .70)))


def build(body, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    profile = PROFILES[body]
    rig = create_armature()
    for builder, rough in [
        (hair(profile, False), .74), (hair(profile, True), .74), (hair_swept(profile), .72), (hair_parted(profile), .74),
        (hair_bob(profile), .70), (hair_curly(profile), .82),
        (striped_tee(profile), .89), (camp_shirt(profile), .86), (polo(profile), .9), (sleeveless(profile), .88),
        *[(top(profile, style), .89) for style in ("Top_Breton_Inner", "Top_Camp_Inner", "Top_Polo_Inner", "Top_Sleeveless_Inner",
                                                   "Top_Default_Inner", "Outer_Overshirt", "Outer_Bomber")],
        (shorts(profile), .87), (chinos(profile), .88), (skirt(profile), .86), (loafers(profile), .80), (sneakers(profile), .78), (boat_shoes(profile), .74), (legs(profile, False), .67), (legs(profile, True), .67), (shoulders(profile), .67), (thighs(profile), .67),
    ]:
        finish(builder, rig, rough)
    out.mkdir(parents=True, exist_ok=True)
    target = out / f"wardrobe-{body}-1.glb"
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB", export_yup=True, export_apply=False,
                              export_texcoords=False, export_normals=True, export_vertex_color="MATERIAL",
                              export_materials="EXPORT", export_skins=True, export_animations=False,
                              export_draco_mesh_compression_enable=False)
    data = quantize(target.read_bytes())
    target.write_bytes(data)
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=PACK_DIR)
    parser.add_argument("--verify-deterministic", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    manifest = {body: build(body, args.out.resolve()) for body in PROFILES}
    if args.verify_deterministic:
        repeat = {body: build(body, args.out.resolve()) for body in PROFILES}
        if repeat != manifest:
            raise ValueError("Wardrobe pack generation was not deterministic")
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
