"""Measure overlaps on evaluated wardrobe meshes, in Blender world metres."""
import argparse
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from humanoid_kit import PROFILES, build, match_grounding, measure_bind_contact
from wardrobe_kit import finish, legs, loafers, shorts, top


def evaluated(obj, depsgraph, point_filter=None):
    """Vertex selection happens in bind space; positions come from the modifier."""
    ob = obj.evaluated_get(depsgraph)
    mesh = ob.to_mesh()
    try:
        vertices = [ob.matrix_world @ v.co for v in mesh.vertices]
        if point_filter:
            return [p for v, p in zip(obj.data.vertices, vertices) if point_filter(v.co)]
        return vertices, [p.vertices[:] for p in mesh.polygons]
    finally:
        ob.to_mesh_clear()


def protrusion(points, outer):
    tree = BVHTree.FromPolygons(*outer, all_triangles=True)
    offsets = []
    for point in points:
        loc, normal, _, _ = tree.find_nearest(point)
        if loc is not None:
            offsets.append((point - loc).dot(normal))
    if not offsets:
        raise ValueError("No overlap probes")
    return max(offsets)


def intersections(inner, outer):
    # Signed nearest-face tests are ambiguous through an open front: use
    # evaluated triangle intersections for the two clothing surfaces.
    a, b = (BVHTree.FromPolygons(*part, all_triangles=True) for part in (inner, outer))
    return a.overlap(b)


def fixtures():
    # A front-facing triangle and a true positive 3 mm intrusion. An open
    # region requested by a garment is excluded by the bind-space mask.
    triangle = [Vector((0, 0, 0)), Vector((1, 0, 0)), Vector((0, 1, 0))]
    body = (triangle, [(0, 1, 2)])
    assert protrusion([Vector((.2, .2, -.003))], body) < 0
    assert protrusion([Vector((.2, .2, .003))], body) > .002
    probes = [Vector((.2, .2, -.003)), Vector((.8, .8, .100))]
    assert protrusion([p for p in probes if p.x + p.y < 1], body) < 0
    across = ([Vector((.2, .2, -.01)), Vector((.2, .2, .01)), Vector((.4, .2, 0))], [(0, 1, 2)])
    away = ([v + Vector((0, 0, .05)) for v in across[0]], across[1])
    assert len(intersections(across, body)) == 1
    assert not intersections(away, body)


def measure(body, contacts):
    rig, foundation, actions = build(body)
    profile = PROFILES[body]
    other = "fem" if body == "masc" else "masc"
    match_grounding(rig, actions, contacts[body], contacts[other])
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    pieces = {b.name: finish(b, rig) for b in (top(profile, "Outer_Overshirt"), top(profile, "Top_Breton_Inner"),
              shorts(profile), legs(profile, False), loafers(profile))}
    results = {}
    for action in actions:
        rig.animation_data.action = action
        start, end = tuple(action.frame_range)
        results[action.name] = []
        for t in (.0, .25, .5, .75):
            frame = int(round(start + t * (end - start)))
            bpy.context.scene.frame_set(frame)
            dg = bpy.context.evaluated_depsgraph_get()
            inner = evaluated(pieces["Top_Breton_Inner"], dg)
            # The top of the lower-leg skin overlaps the inside of the shorts
            # above the cuff plane. The exposed calf below it is intentional.
            leg = evaluated(pieces["Skin_Legs"], dg, lambda p: .601 <= p.z <= .610)
            coat = evaluated(pieces["Outer_Overshirt"], dg)
            cuff = evaluated(pieces["Bottom_Shorts"], dg)
            shoe, _ = evaluated(pieces["Shoes_Loafers"], dg)
            pairs = intersections(inner, coat)
            results[action.name].append({"frame":frame, "jacket_overlap":len(pairs),
                                         "shorts_m":protrusion(leg, cuff), "sole_m":min(v.z for v in shoe)})
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    fixtures()
    contacts = measure_bind_contact()
    output = {body: measure(body, contacts) for body in PROFILES}
    for body, clips in output.items():
        for clip, rows in clips.items():
            for row in rows:
                assert row["jacket_overlap"] == 0, (body, clip, row)
                assert row["shorts_m"] <= .002, (body, clip, row)
                if clip == "Idle":
                    assert -.005 <= row["sole_m"] <= .015, (body, clip, row)
    args.out.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8", newline="\n")
    for body, clips in output.items():
        for clip, rows in clips.items():
            print(body, clip, "max overlap, shorts (m):", round(max(r["jacket_overlap"] for r in rows), 5),
                  round(max(r["shorts_m"] for r in rows), 5), "sole:",
                  [round(r["sole_m"], 5) for r in rows])


if __name__ == "__main__":
    main()
