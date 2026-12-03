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
from humanoid_kit import (FACE_ROWS, HEAD, PROFILES, ROOT, SIDES, colored_face,
                          grid_ring, head_width, ring)
from humanoid_proto import SkinnedMeshBuilder, create_armature, make_vcol_mat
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


def finish(builder, rig, rough=.88):
    bmesh.ops.recalc_face_normals(builder.bm, faces=builder.bm.faces[:])
    if builder.name == "Outer_Overshirt":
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


def top(profile, style):
    builder = SkinnedMeshBuilder(style)
    outer = style == "Outer_Overshirt"
    inner = style.endswith("_Inner")
    stripe = "Breton" in style
    rows = []
    for j, (y, z, key, extra, depth, weights) in enumerate(TORSO):
        width = profile[key] + extra if extra is not None else profile[key] * .69
        if outer:
            # Flare the open hem, then taper the opening through the lapel.
            width += .014 + .008 * (1 - j / 8)
            depth += .013
            y += -.028 if j == 0 else 0
        layer = .023 if outer else -.008 if inner else 0
        rows.append(grid_ring(builder, (0, y, z), (width + layer, depth + layer), 16, weights))

    holes = (14, 6)
    slots = {(start + step) % 16 for start in holes for step in range(4)}
    for row, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(16):
            if (inner and i not in (2, 3, 4, 5)) or (outer and i in (3, 4)):
                continue
            if not inner and row in (5, 6) and i in slots:
                continue
            k = (i + 1) % 16
            shade = (.19 if row % 2 else 1) if stripe else (.83 if outer and i in (2, 5) else .99)
            color = profile["top"] if style == "Top_Default_Inner" else WHITE
            colored_face(builder, (a[i], a[k], b[k], b[i]), color, shade)

    if inner:
        weights = dict(zip(builder.bm.verts, builder.weights))
        bmesh.ops.delete(builder.bm, geom=[v for v in builder.bm.verts if not v.link_faces], context="VERTS")
        builder.weights = [weights[v] for v in builder.bm.verts]
        return builder

    for (sign, tag), start in zip(SIDES[::-1], holes):
        indices = [(start + i) % 16 for i in range(5)]
        border = ( [rows[5][i] for i in indices] + [rows[6][indices[-1]]]
                 + [rows[7][i] for i in reversed(indices)] + [rows[6][indices[0]]] )
        u, s, f = (f"{part}.{tag}" for part in ("UpperArm", "Shoulder", "Forearm"))
        angles = [math.atan2(-v.co.y + .004, (v.co.z - 1.355) * .85) for v in border]
        sleeve_rows = [
            (.190, 1.339, .048, .053, {u: .87, s: .13}),
            (.201, 1.263, .043, .043, {u: 1}),
        ]
        if outer:
            sleeve_rows = [
                (.190, 1.339, .055, .060, {u: .87, s: .13}),
                (.210, 1.197, .046, .045, {u: .9, f: .1}),
                (.220, 1.132, .038, .039, {u: .47, f: .53}),
                (.221, 1.121, .040, .041, {u: .40, f: .60}),
            ]
        shell = [border]
        for x, y, width, depth, weights in sleeve_rows:
            p = profile["arm"]
            shell.append([builder._add_vert(sign * (x + .79 * width * p * math.cos(a)),
                                            y + .61 * width * p * math.cos(a),
                                            -.005 + depth * p * math.sin(a), weights) for a in angles])
        for k, (a, b) in enumerate(zip(shell, shell[1:])):
            shade = .78 if outer and k == len(shell) - 2 else (.25 if stripe and k % 2 == 1 else .98)
            for i, v in enumerate(a):
                j = (i + 1) % len(a)
                colored_face(builder, (v, a[j], b[j], b[i]), WHITE, shade)
    if outer:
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


def shorts(profile):
    # Reuse the welded pelvis and both thighs from the foundation topology.
    from humanoid_kit import pants_surface
    builder = pants_surface({**profile, "bottom": WHITE}, short=True)
    builder.name = "Bottom_Shorts"
    return builder


def legs(profile, ankle):
    builder = SkinnedMeshBuilder("Skin_Ankles" if ankle else "Skin_Legs")
    for sign, tag in SIDES:
        thigh, shin, foot = (f"{b}.{tag}" for b in ("Thigh", "Shin", "Foot"))
        shell = [
            (.056, .101, -.008, .024, .030, {foot: .52, shin: .48}),
            (.104, .101, -.008, .029, .032, {shin: .73, foot: .27}),
            (.124, .101, -.008, .027, .031, {shin: .80, foot: .20}),
        ] if ankle else [
            (.056, .101, -.008, .024, .029, {foot: .52, shin: .48}),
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


def build(body, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    profile = PROFILES[body]
    rig = create_armature()
    for builder, rough in [
        (hair(profile, False), .74), (hair(profile, True), .74),
        *[(top(profile, style), .89) for style in ("Top_Breton", "Top_Breton_Inner", "Top_Default_Inner", "Outer_Overshirt")],
        (shorts(profile), .87), (loafers(profile), .80), (legs(profile, False), .67), (legs(profile, True), .67),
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
