"""Read-only validation of the shipped Character Foundation and modular wardrobe GLBs.

Run from the repository root with Blender 5.3:

    blender -b --factory-startup --python-exit-code 1 --python tools/blender/validate_wardrobe.py -- --out docs/character-validation

The script imports the shipped GLBs. It never writes assets. Poses come from the glTF
clips with three.js semantics (linear/slerp keys, 0.18 s crossfades, the game's aim
override); Blender's Armature modifier then evaluates every mesh. Styles are found
from mesh names, so new pack meshes are checked without code changes. Rules,
thresholds and reviewed exceptions live in wardrobe_validation_rules.json.

Each check samples discrete poses. It does not establish continuous clearance
between samples.
"""
import argparse
import hashlib
import json
import math
import struct
import sys
import time
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_point_line
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[2]
RULES_PATH = Path(__file__).with_name("wardrobe_validation_rules.json")
# glTF (x, y, z) with Y up -> Blender (x, -z, y) with Z up.
Y2Z = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
Z2Y = Y2Z.inverted()
START = time.perf_counter()


def log(*parts):
    print(f"[{time.perf_counter() - START:7.1f}s]", *parts, flush=True)


# ---------------------------------------------------------------- glTF data

def read_glb(path):
    raw = Path(path).read_bytes()
    if raw[:4] != b"glTF" or struct.unpack_from("<I", raw, 4)[0] != 2:
        raise ValueError(f"{path} is not a glTF 2 binary")
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    return doc, raw[20 + length + 8:], hashlib.sha256(raw).hexdigest()


def accessor(doc, blob, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
    fmt = {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[a["componentType"]]
    size = struct.calcsize(fmt)
    stride = view.get("byteStride", comps * size)
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    scale = {5123: 65535, 5121: 255}.get(a["componentType"]) if a.get("normalized") else None
    out = []
    for i in range(a["count"]):
        values = struct.unpack_from("<" + fmt * comps, blob, start + i * stride)
        if scale:
            values = tuple(v / scale for v in values)
        out.append(values if comps > 1 else values[0])
    return out


def quat(xyzw):
    x, y, z, w = xyzw
    return Quaternion((w, x, y, z))


def slerp(a, b, t):
    # three.js Quaternion.slerpFlat takes the short path.
    if a.dot(b) < 0:
        b = -b
    return a.slerp(b, t)


def trs_matrix(t, r, s):
    return Matrix.Translation(t) @ r.to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1))


class Rig:
    """The foundation's joints, rest pose and clips, read from the GLB alone."""

    def __init__(self, doc, blob):
        self.doc = doc
        nodes = doc["nodes"]
        self.parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        skin = doc["skins"][0]
        self.joints = skin["joints"]
        self.names = [nodes[j]["name"] for j in self.joints]
        self.index = {name: j for name, j in zip(self.names, self.joints)}
        self.ibm = [Matrix([m[c * 4:(c + 1) * 4] for c in range(4)]).transposed()
                    for m in accessor(doc, blob, skin["inverseBindMatrices"])]
        self.rest = {}
        for i, n in enumerate(nodes):
            if "matrix" in n:
                raise ValueError("Matrix node transforms are not supported")
            self.rest[i] = (Vector(n.get("translation", (0, 0, 0))), quat(n.get("rotation", (0, 0, 0, 1))),
                            Vector(n.get("scale", (1, 1, 1))))
        self.clips = {}
        for anim in doc["animations"]:
            channels, keys = [], set()
            for ch in anim["channels"]:
                sampler = anim["samplers"][ch["sampler"]]
                if sampler.get("interpolation", "LINEAR") not in ("LINEAR", "STEP"):
                    raise ValueError("Unsupported interpolation " + sampler["interpolation"])
                times = accessor(doc, blob, sampler["input"])
                values = accessor(doc, blob, sampler["output"])
                keys.update(round(t, 6) for t in times)
                channels.append((ch["target"]["node"], ch["target"]["path"], times, values,
                                 sampler.get("interpolation", "LINEAR")))
            self.clips[anim["name"]] = {"channels": channels, "keys": sorted(keys),
                                        "duration": max(keys)}

    def sample(self, clip, t):
        """Local TRS per animated node at clip time t, as three.js LoopRepeat plays it."""
        clip = self.clips[clip]
        duration = clip["duration"]
        if t > duration:
            t = math.fmod(t, duration)
        local = {i: [*self.rest[i]] for i in self.rest}
        slot = {"translation": 0, "rotation": 1, "scale": 2}
        for node, path, times, values, interp in clip["channels"]:
            if t <= times[0]:
                k, f = 0, 0.0
            elif t >= times[-1]:
                k, f = len(times) - 1, 0.0
            else:
                k = max(i for i, x in enumerate(times) if x <= t)
                f = 0.0 if interp == "STEP" else (t - times[k]) / (times[k + 1] - times[k])
            a = values[k]
            b = values[min(k + 1, len(values) - 1)]
            if path == "rotation":
                value = slerp(quat(a), quat(b), f) if f else quat(a)
            else:
                value = Vector(a).lerp(Vector(b), f) if f else Vector(a)
            local[node][slot[path]] = value
        return local

    @staticmethod
    def blend(a, b, w):
        """AnimationMixer crossfade: the outgoing action first, then the incoming one at weight w."""
        return {i: [a[i][0].lerp(b[i][0], w), slerp(a[i][1], b[i][1], w), a[i][2].lerp(b[i][2], w)] for i in a}

    def aim(self, local, aim):
        for name, euler in aim.items():
            if name.startswith("_"):
                continue
            j = self.index[name]
            local[j][1] = self.rest[j][1] @ Euler(euler, "XYZ").to_quaternion()
        return local

    def world(self, local):
        out = {}

        def solve(i):
            if i not in out:
                m = trs_matrix(*local[i])
                out[i] = solve(self.parent[i]) @ m if i in self.parent else m
            return out[i]

        for j in self.joints:
            solve(j)
        return out

    def rest_local(self):
        return {i: [*v] for i, v in self.rest.items()}


# ---------------------------------------------------------------- Blender scene

def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


class Scene:
    def __init__(self, rules, body):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.rules = rules
        self.paths = {k: ROOT / rules[k].format(body=body) for k in ("foundation", "pack")}
        doc, blob, self.foundation_sha = read_glb(self.paths["foundation"])
        self.rig = Rig(doc, blob)
        self.pack_doc, self.pack_blob, self.pack_sha = read_glb(self.paths["pack"])
        self.found_doc, self.found_blob = doc, blob
        found = import_glb(self.paths["foundation"])
        self.armature = next(o for o in found if o.type == "ARMATURE")
        pack = import_glb(self.paths["pack"])
        self.objects = {}
        for obj in found + pack:
            if obj.type != "MESH" or not any(m.type == "ARMATURE" for m in obj.modifiers):
                continue
            for mod in obj.modifiers:
                if mod.type == "ARMATURE":
                    mod.object = self.armature
            self.objects[obj.name] = obj
        for obj in pack:
            if obj.type == "ARMATURE":
                bpy.data.objects.remove(obj)
        anim = self.armature.animation_data
        self.actions = {a.name: a for a in bpy.data.actions}
        anim.action = None
        for track in anim.nla_tracks:
            track.mute = True
        bones = self.armature.data.bones
        self.bone_names = [b.name for b in bones]
        rest_world = self.rig.world(self.rig.rest_local())
        arm_w = self.armature.matrix_world
        self.correction = {}
        for name, j in self.rig.index.items():
            self.correction[name] = (Y2Z @ rest_world[j]).inverted() @ arm_w @ bones[name].matrix_local

    def set_pose(self, local):
        world = self.rig.world(local)
        arm_inv = self.armature.matrix_world.inverted()
        pose = {name: arm_inv @ Y2Z @ world[j] @ self.correction[name] for name, j in self.rig.index.items()}
        bones = self.armature.data.bones
        for pb in self.armature.pose.bones:
            rest = bones[pb.name].matrix_local
            if pb.parent:
                parent = pb.parent.name
                pb.matrix_basis = rest.inverted() @ bones[parent].matrix_local @ pose[parent].inverted() @ pose[pb.name]
            else:
                pb.matrix_basis = rest.inverted() @ pose[pb.name]
        bpy.context.view_layer.update()
        return world

    def evaluate(self):
        graph = bpy.context.evaluated_depsgraph_get()
        out = {}
        for name, obj in self.objects.items():
            ev = obj.evaluated_get(graph)
            mesh = ev.to_mesh()
            mw = ev.matrix_world
            out[name] = [mw @ v.co for v in mesh.vertices]
            ev.to_mesh_clear()
        return out

    def topology(self):
        graph = bpy.context.evaluated_depsgraph_get()
        topo = {}
        for name, obj in self.objects.items():
            ev = obj.evaluated_get(graph)
            mesh = ev.to_mesh()
            mesh.calc_loop_triangles()
            tris = [(tuple(t.vertices), t.material_index) for t in mesh.loop_triangles]
            mats = [m.name if m else "" for m in obj.data.materials]
            groups = [{obj.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 0}
                      for v in mesh.vertices]
            topo[name] = {"tris": tris, "materials": mats, "groups": groups}
            ev.to_mesh_clear()
        return topo


# ---------------------------------------------------------------- pieces

class Piece:
    """A triangle subset of one evaluated object, with welded topology for edges."""

    def __init__(self, name, slot, obj, tris, rest, groups, modular):
        self.name, self.slot, self.obj, self.tris, self.modular = name, slot, obj, tris, modular
        used = sorted({i for t in tris for i in t})
        self.verts = used
        key = {i: tuple(round(c, 6) for c in rest[i]) for i in used}
        canon = {}
        self.weld = {i: canon.setdefault(key[i], i) for i in used}
        edges = {}
        for t in tris:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                e = tuple(sorted((self.weld[a], self.weld[b])))
                edges[e] = edges.get(e, 0) + 1
        self.boundary = [[(a, b) for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))
                          if edges[tuple(sorted((self.weld[a], self.weld[b])))] == 1] for t in tris]
        self.probes = sorted(set(self.weld.values()))
        self.faces_at = {}
        for f, t in enumerate(tris):
            for i in t:
                self.faces_at.setdefault(self.weld[i], []).append(f)
        self.groups = groups
        self.sign = [1] * len(tris)
        self.orientation = None

    def components(self):
        parent = list(range(len(self.tris)))

        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        owner = {}
        for f, t in enumerate(self.tris):
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                e = tuple(sorted((self.weld[a], self.weld[b])))
                if e in owner:
                    parent[find(f)] = find(owner[e])
                else:
                    owner[e] = f
        groups = {}
        for f in range(len(self.tris)):
            groups.setdefault(find(f), []).append(f)
        return list(groups.values())

    def orient(self, coords, segments):
        """All materials are double-sided, so winding is not visible. Orient each connected
        component by a majority vote of 'away from the nearest bone', then use one sign for
        the whole component when its winding is consistent."""
        directed = {}
        for f, t in enumerate(self.tris):
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                directed.setdefault((self.weld[a], self.weld[b]), []).append(f)
        report = {"components": 0, "flipped": 0, "inconsistent_edges": 0, "weakest_majority": 1.0}
        for comp in self.components():
            bone_votes = [outward_vote(self.tris[f], coords, segments) for f in comp]
            # A second vote, away from the component's own centre, for parts such as a
            # hanging ponytail lock that surround no bone. Use the more decisive vote.
            centre = sum((coords[i] for f in comp for i in self.tris[f]), Vector()) / (3 * len(comp))
            centre_votes = []
            for f in comp:
                a, b, c = (coords[i] for i in self.tris[f])
                n = (b - a).cross(c - a)
                centre_votes.append(0 if n.length == 0 else 1 if ((a + b + c) / 3 - centre).dot(n) > 0 else -1)
            choices = []
            for votes in (bone_votes, centre_votes):
                usable = [v for v in votes if v]
                share = sum(v > 0 for v in usable) / max(1, len(usable))
                choices.append((max(share, 1 - share), share, votes))
            _, out, votes = max(choices, key=lambda c: c[0])
            flip = -1 if out < .5 else 1
            bad = 0
            faces = set(comp)
            for (a, b), owners in directed.items():
                if owners[0] in faces and len(owners) > 1:
                    bad += len(owners) - 1
            report["components"] += 1
            report["flipped"] += flip < 0
            report["inconsistent_edges"] += bad
            report["weakest_majority"] = min(report["weakest_majority"], max(out, 1 - out))
            for f, v in zip(comp, votes):
                self.sign[f] = (v or flip) if bad else flip
        report["weakest_majority"] = round(report["weakest_majority"], 3)
        self.orientation = report
        return report

    def tree(self, coords):
        return BVHTree.FromPolygons([coords[i] for i in range(len(coords))], self.tris, all_triangles=True)

    def bones(self, indices):
        names = set()
        for i in indices:
            names.update(self.groups[i])
        return sorted(names)


def gltf(v):
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]


MASKED = "Skin.Masked."


def is_skin(p):
    return p.name == "Skin" or p.name.startswith(MASKED)


def in_arm_mask(rule, v):
    x, y = v.x, v.z
    return abs(x) > rule["abs_x_above"] and rule["y_from"] <= y < rule["y_below"]


def build_pieces(scene, rules, rest, topo):
    slots = rules["slots"]
    pieces = {}
    for name, obj in scene.objects.items():
        tris_all = topo[name]["tris"]
        mats = topo[name]["materials"]
        groups = topo[name]["groups"]
        if name.startswith("Body_"):
            skin = [t for t, m in tris_all if not mats[m].startswith("FaceDetails")]
            face = [t for t, m in tris_all if mats[m].startswith("FaceDetails")]
            pieces["Skin"] = Piece("Skin", "skin", name, skin, rest[name], groups, False)
            # The skin each outer style is worn over: its arm faces removed (runtime ARM_MASKS).
            for outer, mask in rules["arm_masks"].items():
                if outer.startswith("_"):
                    continue
                masked = [t for t in skin if not all(in_arm_mask(mask, rest[name][i]) for i in t)]
                pieces[MASKED + outer] = Piece(MASKED + outer, "skin", name, masked, rest[name], groups, False)
            pieces["Face"] = Piece("Face", "face", name, face, rest[name], groups, False)
            continue
        tris = [t for t, _ in tris_all]
        if name in slots["foundation"]:
            pieces[name] = Piece(name, slots["foundation"][name], name, tris, rest[name], groups, False)
            continue
        slot = next((s for p, s in slots["prefixes"].items() if name.startswith(p)), None)
        if slot is None:
            raise ValueError(f"Mesh {name} has no slot prefix in {RULES_PATH.name}")
        if slot == "top" and name.endswith(slots["inner_suffix"]):
            slot = "inner"
        pieces[name] = Piece(name, slot, name, tris, rest[name], groups, True)
    return pieces


def patch_allowed(rules, patch, other):
    """A patch is worn with a piece unless its worn_with entry lists that piece's slot without it."""
    need = rules["worn_with"]["patches"].get(patch.name)
    if need is None:
        return True
    slot = "top" if other.slot == "inner" else other.slot
    want = need.get(slot)
    return want is None or other.name in want


def compatible(rules, a, b):
    for p, q in ((a, b), (b, a)):
        if p.slot == "patch" and not patch_allowed(rules, p, q):
            return False
        if p.slot == "inner" and q.slot == "top":
            return False
    return True


def pair_list(rules, pieces):
    def members(slot):
        """A check names a slot, or one piece by its mesh name (a skin patch that only one slot covers)."""
        if slot == "skin":
            return []
        if slot in pieces:
            return [pieces[slot]]
        return [p for p in pieces.values() if p.slot == slot and not is_skin(p)]

    pairs = []
    for kind in ("contain", "cross"):
        for inside, outside in rules["checks"][kind]:
            for b in members(outside):
                skins = [pieces.get(MASKED + b.name, pieces["Skin"])] if inside == "skin" else members(inside)
                for a in skins:
                    if a is not b and compatible(rules, a, b):
                        pairs.append((kind, a.name, b.name))
    for inside, outside in rules["checks"]["uncovered"]:
        for b in members(outside):
            pairs.append(("uncovered", "Face" if inside == "face" else inside, b.name))
    for slot in rules["checks"]["self"]:
        for p in members(slot):
            pairs.append(("self", p.name, p.name))
    return pairs


# ---------------------------------------------------------------- metrics

def cross_hits(a, ca, b, cb):
    """Intersecting triangle pairs (index in a, index in b). For a piece against itself,
    pairs that share a welded vertex are neighbours, not crossings."""
    if a is b:
        tree = a.tree(ca)
        return [(i, j) for i, j in tree.overlap(tree) if i < j and
                not ({a.weld[v] for v in a.tris[i]} & {a.weld[v] for v in a.tris[j]})]
    return a.tree(ca).overlap(b.tree(cb))


def seam_of(hits, same):
    """Triangles of each side that intersect at bind pose."""
    left = {i for i, _ in hits}
    right = {j for _, j in hits}
    return (left | right, left | right) if same else (left, right)


def new_hits(hits, seam):
    """Crossings in which neither triangle was part of a bind-pose intersection. An
    authored seam (a leg entering a shoe, a ponytail lock set into the hair shell) may
    slide along either piece as they deform; any other contact counts."""
    return [(i, j) for i, j in hits if i not in seam[0] and j not in seam[1]]


def where_hit(piece, coords, hits):
    return gltf(sum((coords[i] for i in piece.tris[hits[0][0]]), Vector()) / 3) if hits else None


def pseudo_normal(piece, coords, index, loc):
    """Outward normal at the nearest point. When that point lies on an edge or corner,
    one face's normal can give the wrong side (a point below a closed hem is 'behind' the
    sloped wall above it), so use the angle-weighted normal of every face meeting there."""
    t = piece.tris[index]
    a, b, c = (coords[i] for i in t)
    v0, v1, v2 = b - a, c - a, loc - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    if den == 0:
        return Vector()
    w1 = (d11 * d20 - d01 * d21) / den
    w2 = (d00 * d21 - d01 * d20) / den
    weights = (1 - w1 - w2, w1, w2)
    feature = [piece.weld[i] for i, w in zip(t, weights) if w > 1e-4]
    if len(feature) == 3:
        n = v0.cross(v1)
        return n.normalized() * piece.sign[index]
    faces = set(piece.faces_at[feature[0]])
    for v in feature[1:]:
        faces &= set(piece.faces_at[v])
    total = Vector()
    for f in faces:
        p = [coords[i] for i in piece.tris[f]]
        n = (p[1] - p[0]).cross(p[2] - p[0])
        if n.length == 0:
            continue
        weight = 1.0
        if len(feature) == 1:
            k = next(j for j, i in enumerate(piece.tris[f]) if piece.weld[i] == feature[0])
            e1, e2 = p[(k + 1) % 3] - p[k], p[(k + 2) % 3] - p[k]
            weight = e1.angle(e2, 0.0)
        total += n.normalized() * piece.sign[f] * weight
    return total


def vertex_normals(piece, coords):
    """Outward normal at each welded vertex, from the oriented faces around it."""
    acc = {}
    for f, t in enumerate(piece.tris):
        a, b, c = (coords[i] for i in t)
        n = (b - a).cross(c - a)
        if n.length == 0:
            continue
        n = n.normalized() * piece.sign[f]
        for i in t:
            w = piece.weld[i]
            acc[w] = acc.get(w, Vector()) + n
    return {w: n.normalized() for w, n in acc.items() if n.length > 0}


def barycentric(a, b, c, p):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    w1 = (d11 * d20 - d01 * d21) / den
    w2 = (d00 * d21 - d01 * d20) / den
    return (1 - w1 - w2, w1, w2)


def anchors(inner, ci, outer, co, reach):
    """Vertices of the inside piece that the outer piece covers at bind pose: a ray along
    the vertex's outward normal reaches the back of an outer face within `reach`. A vertex
    whose ray escapes, or first meets the front of a face, is visible or outside that
    layer (an open front, a hem, a sleeve beside the torso) and is not checked.
    Each covered vertex keeps the face and point it was covered by, so the check follows
    that same point of the outer layer as both deform."""
    tree = outer.tree(co)
    normals = vertex_normals(inner, ci)
    out = []
    for v in inner.probes:
        n = normals.get(v)
        if n is None:
            continue
        loc, _, idx, _ = tree.ray_cast(ci[v] + n * 1e-6, n, reach)
        if loc is None or pseudo_normal(outer, co, idx, loc).dot(n) <= 0:
            continue
        out.append((v, idx, barycentric(*(co[i] for i in outer.tris[idx]), loc)))
    return out


def containment(inner, ci, outer, co, anchored):
    """Signed distance of each covered vertex from its covering point, along the outer
    layer's outward normal there: negative while it stays behind, positive once through."""
    worst, where = -math.inf, None
    for v, idx, w in anchored:
        t = outer.tris[idx]
        point = co[t[0]] * w[0] + co[t[1]] * w[1] + co[t[2]] * w[2]
        n = pseudo_normal(outer, co, idx, point)
        if n.length == 0:
            continue
        d = (ci[v] - point).dot(n.normalized())
        if d > worst:
            worst, where = d, gltf(ci[v])
    return worst, where


def occluded(face, cf, hair, ch, reach):
    """Face vertices with hair in front of them: a ray along the vertex normal meets the
    hair within `reach`."""
    tree = hair.tree(ch)
    return [v for v, n in vertex_normals(face, cf).items()
            if tree.ray_cast(cf[v] + n * 1e-6, n, reach)[0] is not None]


# ---------------------------------------------------------------- fixtures

def fixtures(th):
    """Synthetic positives and negatives for every metric, run before the assets."""
    def piece(verts, tris):
        p = Piece("fixture", "fixture", "fixture", tris, verts, [{} for _ in verts], True)
        return p, verts

    plane = [Vector((0, 0, 0)), Vector((1, 0, 0)), Vector((1, 1, 0)), Vector((0, 1, 0))]
    sheet, cs = piece(plane, [(0, 1, 2), (0, 2, 3)])          # normal +Z, open on all edges
    poke = [Vector((.4, .4, -.01)), Vector((.6, .4, .01)), Vector((.5, .6, .01))]
    apart = [v + Vector((0, 0, .05)) for v in poke]
    tri_poke, cp = piece(poke, [(0, 1, 2)])
    tri_apart, ca = piece(apart, [(0, 1, 2)])
    results = {
        "crossing_detected": len(cross_hits(tri_poke, cp, sheet, cs)) >= 1,
        "separated_not_crossing": not cross_hits(tri_apart, ca, sheet, cs),
    }
    def dot_at(centre, normal):
        """A 1 mm triangle at `centre` facing `normal`, standing in for a garment vertex."""
        n = Vector(normal).normalized()
        u = n.orthogonal().normalized() * .001
        w = n.cross(u)
        verts = [centre + u, centre - u * .5 + w * .866, centre - u * .5 - w * .866]
        if (verts[1] - verts[0]).cross(verts[2] - verts[0]).dot(n) < 0:
            verts[1], verts[2] = verts[2], verts[1]
        return piece(verts, [(0, 1, 2)])

    reach = th["coverage_m"]
    under, cu = dot_at(Vector((.5, .5, -.003)), (0, 0, 1))
    held = anchors(under, cu, sheet, cs, reach)
    results["covered_inside_negative"] = len(held) == 3 and abs(containment(under, cu, sheet, cs, held)[0] + .003) < 1e-6
    raised = [v + Vector((0, 0, .006)) for v in cu]
    results["protrusion_3mm_detected"] = abs(containment(under, raised, sheet, cs, held)[0] - .003) < 1e-6
    beyond, cb = dot_at(Vector((1.02, .5, -.003)), (0, 0, 1))
    results["beyond_open_edge_not_covered"] = not anchors(beyond, cb, sheet, cs, reach)
    front, cfr = dot_at(Vector((.5, .5, .003)), (0, 0, -1))
    results["in_front_of_surface_not_covered"] = not anchors(front, cfr, sheet, cs, reach)
    # A closed hem: a wall sloping outward as it descends, closed by a floor whose normal
    # points down. A point below the floor looking up is outside the garment; at the
    # shared edge the outward normal combines both faces.
    hem = [Vector((1, 0, 0)), Vector((1, 1, 0)), Vector((.8, .5, 1)), Vector((0, .5, 0))]
    closed, ch = piece(hem, [(0, 1, 2), (1, 0, 3)])
    below, cbl = dot_at(Vector((.6, .5, -.02)), (0, 0, 1))
    results["below_closed_hem_not_covered"] = not anchors(below, cbl, closed, ch, reach)
    results["edge_normal_uses_both_faces"] = pseudo_normal(closed, ch, 0, Vector((1, .5, 0))).dot(Vector((.05, 0, -.3))) > 0
    hidden, chd = dot_at(Vector((.5, .5, -.01)), (0, 0, 1))
    results["occluded_detected"] = len(occluded(hidden, chd, sheet, cs, reach)) == 3
    aside = [v + Vector((2, 0, 0)) for v in cs]
    results["clear_not_occluded"] = not occluded(hidden, chd, sheet, aside, reach)
    # Self crossing: a strip folded back through itself, and a flat strip whose
    # neighbours only share an edge.
    fold = [Vector((0, 0, 0)), Vector((1, 0, 0)), Vector((1, 1, 0)), Vector((0, 1, 0)),
            Vector((.5, .5, -.2)), Vector((.5, .5, .2)), Vector((.5, 1.5, .2))]
    folded, cf = piece(fold, [(0, 1, 2), (0, 2, 3), (4, 5, 6)])
    results["self_crossing_detected"] = len(cross_hits(folded, cf, folded, cf)) >= 1
    results["shared_edges_not_self_crossing"] = not cross_hits(sheet, cs, sheet, cs)
    # Duplicate seam vertices (as a colour split leaves them) are welded.
    seam = plane + [Vector((1, 0, 0)), Vector((1, 1, 0)), Vector((2, 0, 0)), Vector((2, 1, 0))]
    split, cseam = piece(seam, [(0, 1, 2), (0, 2, 3), (4, 6, 7), (4, 7, 5)])
    results["colour_seam_not_self_crossing"] = not cross_hits(split, cseam, split, cseam)
    # The bind-pose seam: a crossing that persists is excluded; a new one elsewhere is not.
    grid_v = [Vector((x / 4, y / 4, 0)) for y in range(5) for x in range(5)]
    grid_t = [t for y in range(4) for x in range(4)
              for t in ((y * 5 + x, y * 5 + x + 1, y * 5 + x + 6), (y * 5 + x, y * 5 + x + 6, y * 5 + x + 5))]
    grid, cg = piece(grid_v, grid_t)
    two, ct = piece(poke + [Vector((.1, .1, .02)), Vector((.2, .1, .04)), Vector((.15, .2, .04))], [(0, 1, 2), (3, 4, 5)])
    seam = seam_of(cross_hits(two, ct, grid, cg), False)
    results["bind_seam_excluded"] = seam[0] == {0} and not new_hits(cross_hits(two, ct, grid, cg), seam)
    lowered = ct[:3] + [v - Vector((0, 0, .03)) for v in ct[3:]]
    results["new_crossing_counted"] = len(new_hits(cross_hits(two, lowered, grid, cg), seam)) >= 1
    failed = [k for k, ok in results.items() if not ok]
    if failed:
        raise AssertionError("Validator fixtures failed: " + ", ".join(failed))
    return results


def asset_fixtures(pieces, rest, th):
    """End-to-end positives on the real assets: a validator that misses these is broken."""
    out = {}
    inner = next((p for p in pieces.values() if p.slot == "inner"), None)
    outer = next((p for p in pieces.values() if p.slot == "outer"), None)
    if inner and outer:
        ci, co = rest[inner.obj], rest[outer.obj]
        held = anchors(inner, ci, outer, co, th["coverage_m"])
        probes = [h[0] for h in held]
        pushed = list(ci)
        for v in probes:
            p = ci[v]
            pushed[v] = p + Vector((p.x, p.y, 0)).normalized() * .06
        worst = containment(inner, pushed, outer, co, held)[0]
        out["inner_pushed_60mm_through_outer"] = {"probes": len(probes), "protrusion_m": round(worst, 5),
                                                  "detected": len(probes) > 0 and worst > th["protrusion_m"]}
        # Excluding the bind-pose seam must not hide a panel pushed through the outer.
        seam = seam_of(cross_hits(inner, ci, outer, co), False)
        n = len(new_hits(cross_hits(inner, pushed, outer, co), seam))
        out["inner_pushed_crossings_outside_bind_seam"] = {"crossings": n, "detected": n > 0}
    legs = next((p for p in pieces.values() if p.name == "Skin_Legs"), None)
    shorts = next((p for p in pieces.values() if p.slot == "bottom" and p.modular), None)
    if legs and shorts:
        cl, cs = rest[legs.obj], rest[shorts.obj]
        # Shifted 40 mm sideways, the patch cuts through the cuff walls.
        shifted = [p + Vector((math.copysign(.04, p.x), 0, 0)) for p in cl]
        seam = seam_of(cross_hits(legs, cl, shorts, cs), False)
        n = len(new_hits(cross_hits(legs, shifted, shorts, cs), seam))
        out["leg_patch_shifted_40mm_through_cuff"] = {"crossings": n, "detected": n > 0}
        # Inflated 1.8x about the leg axis, the covered top edge leaves the cuff.
        held = anchors(legs, cl, shorts, cs, th["coverage_m"])
        probes = held
        fat = list(cl)
        for v in legs.probes:
            p = cl[v]
            axis = Vector((math.copysign(.1, p.x), 0, p.z))
            fat[v] = axis + (p - axis) * 1.8
        worst = containment(legs, fat, shorts, cs, held)[0]
        out["leg_patch_inflated_out_of_cuff"] = {"probes": len(probes), "protrusion_m": round(worst, 5),
                                                 "detected": len(probes) > 0 and worst > th["protrusion_m"]}
    face = pieces.get("Face")
    hair = next((p for p in pieces.values() if p.slot == "hair" and p.modular), None)
    if face and hair:
        cf, chr_ = rest[face.obj], rest[hair.obj]
        # Lowered 60 mm, any hairstyle hangs over the eyes.
        lowered = [p - Vector((0, 0, .06)) for p in chr_]
        n = len(occluded(face, cf, hair, lowered, th["coverage_m"]))
        out[f"{hair.name}_lowered_60mm_hides_face"] = {"vertices": n, "detected": n > 0}
    failed = [k for k, v in out.items() if not v["detected"]]
    if failed:
        raise AssertionError("Asset fixtures were not detected: " + json.dumps({k: out[k] for k in failed}))
    return out


# ---------------------------------------------------------------- poses

def flexion(rig, local, joint):
    j = rig.index[joint]
    return rig.rest[j][1].rotation_difference(local[j][1]).angle


def unique_times(times):
    out = {}
    for t in sorted(times):
        out.setdefault(f"{t:.4f}", t)
    return list(out.values())


def sampling_plan(rig, rules):
    s = rules["sampling"]
    poses = []

    def add(label, kind, spec):
        poses.append({"label": label, "kind": kind, "spec": spec})

    peaks = {}
    for clip, data in rig.clips.items():
        keys = data["keys"]
        chosen = set(keys if clip in s["every_key"] else keys[::s["stride"].get(clip, 1)])
        candidates = sorted(set(keys) | {(a + b) / 2 for a, b in zip(keys, keys[1:])})
        best = {}
        for t in candidates:
            local = rig.sample(clip, t)
            for joint in s["flexion_joints"]:
                angle = flexion(rig, local, joint)
                if angle > best.get(joint, (-1, 0))[0]:
                    best[joint] = (angle, t)
        peak_times = sorted({t for _, t in best.values()})
        peaks[clip] = {joint: [round(math.degrees(a), 1), round(t, 4)] for joint, (a, t) in best.items()}
        step = (keys[1] - keys[0]) / 2 if len(keys) > 1 else 0
        for t in peak_times:
            chosen.update(x for x in (t - step, t, t + step) if 0 <= x <= data["duration"])
        # Half-key steps land within float error of a key; merge times that would print
        # (and sample) the same, so no pose repeats.
        for t in unique_times(chosen):
            add(f"{clip}@{t:.4f}", "clip", (clip, t))
        if clip in s["aim_clips"]:
            for t in unique_times(set(keys[::s["aim_stride"]]) | set(peak_times)):
                add(f"{clip}@{t:.4f}+aim", "aim", (clip, t))
    fade = s["fade_s"]
    for a in rig.clips:
        for b in rig.clips:
            if a == b:
                continue
            sums = {}
            for t in rig.clips[a]["keys"]:
                local = rig.sample(a, t)
                sums[t] = sum(flexion(rig, local, j) for j in s["flexion_joints"])
            starts = sorted({0.0, max(sums, key=sums.get)})
            for start in starts:
                for w in s["fade_weights"]:
                    dt = w * fade
                    add(f"{a}@{start + dt:.4f}>{b}@{dt:.4f} w={w:.2f}", "fade", (a, start + dt, b, dt, w))
    labels = [p["label"] for p in poses]
    if len(set(labels)) != len(labels):
        raise AssertionError("Sampling plan repeats a pose: " + str([l for l in set(labels) if labels.count(l) > 1][:6]))
    return poses, peaks


def local_for(rig, rules, pose):
    if pose["kind"] == "clip":
        return rig.sample(*pose["spec"])
    if pose["kind"] == "aim":
        return rig.aim(rig.sample(*pose["spec"]), rules["sampling"]["aim"])
    a, ta, b, tb, w = pose["spec"]
    return Rig.blend(rig.sample(a, ta), rig.sample(b, tb), w)


# ---------------------------------------------------------------- coordinate checks

def lbs(rig, doc, blob, mesh_name, world, indices):
    """Linear blend skinning from the raw glTF, the same equation three.js applies."""
    mesh = next(m for m in doc["meshes"] if m["name"] == mesh_name)
    prim = mesh["primitives"][0]
    pos = accessor(doc, blob, prim["attributes"]["POSITION"])
    joints = accessor(doc, blob, prim["attributes"]["JOINTS_0"])
    weights = accessor(doc, blob, prim["attributes"]["WEIGHTS_0"])
    out = {}
    for i in indices:
        v = Vector((*pos[i], 1))
        acc = Vector((0, 0, 0, 0))
        for j, w in zip(joints[i], weights[i]):
            if w:
                acc += w * (world[rig.joints[j]] @ rig.ibm[j] @ v)
        out[i] = acc.xyz
    return out, pos


def coordinate_checks(scene, rules, poses):
    th = rules["thresholds"]
    rig = scene.rig
    result = {}
    world = scene.set_pose(rig.rest_local())
    rest = scene.evaluate()
    worst_rest = 0.0
    for doc, blob in ((scene.found_doc, scene.found_blob), (scene.pack_doc, scene.pack_blob)):
        for mesh in doc["meshes"]:
            obj = mesh["name"]
            if obj not in rest:
                continue
            tree = KDTree(len(rest[obj]))
            for i, v in enumerate(rest[obj]):
                tree.insert(v, i)
            tree.balance()
            total = 0
            for prim in mesh["primitives"]:
                pts = accessor(doc, blob, prim["attributes"]["POSITION"])
                total += len(pts)
                for p in pts:
                    worst_rest = max(worst_rest, tree.find(Y2Z @ Vector(p))[2])
    result["rest_vs_gltf_m"] = worst_rest
    # Pose driving: our glTF sampler versus Blender's own imported actions at key times.
    anim = scene.armature.animation_data
    worst_action = 0.0
    checks = []
    for clip in ("Walk", "Run", "Sit"):
        keys = rig.clips[clip]["keys"]
        for t in (keys[len(keys) // 3], keys[2 * len(keys) // 3]):
            scene.set_pose(rig.sample(clip, t))
            ours = scene.evaluate()
            for pb in scene.armature.pose.bones:
                pb.matrix_basis = Matrix.Identity(4)
            anim.action = scene.actions[clip]
            if hasattr(anim, "action_slot") and anim.action_slot is None and scene.actions[clip].slots:
                anim.action_slot = scene.actions[clip].slots[0]
            frame = t * bpy.context.scene.render.fps
            bpy.context.scene.frame_set(int(math.floor(frame)), subframe=frame - math.floor(frame))
            theirs = scene.evaluate()
            anim.action = None
            d = max((a - b).length for name in ours for a, b in zip(ours[name], theirs[name]))
            worst_action = max(worst_action, d)
            checks.append([clip, round(t, 4), d])
    result["sampler_vs_blender_action_m"] = worst_action
    # Skinning: our raw-glTF LBS versus Blender's Armature modifier, for posed probes.
    probe_rows = []
    worst_lbs = 0.0
    sample_poses = [p for p in poses if p["kind"] in ("aim", "fade")][::25] + \
                   [p for p in poses if p["kind"] == "clip"][::40]
    for pose in sample_poses:
        local = local_for(rig, rules, pose)
        world = scene.set_pose(local)
        evaluated = scene.evaluate()
        for doc, blob in ((scene.found_doc, scene.found_blob), (scene.pack_doc, scene.pack_blob)):
            for mesh in doc["meshes"]:
                name = mesh["name"]
                if name not in evaluated or len(mesh["primitives"]) != 1:
                    continue
                count = doc["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]["count"]
                picks = sorted({0, count // 2, count - 1})
                ours, raw = lbs(rig, doc, blob, name, world, picks)
                tree = KDTree(len(evaluated[name]))
                for i, v in enumerate(scene.evaluate_rest_cache[name]):
                    tree.insert(v, i)
                tree.balance()
                for i in picks:
                    k = tree.find(Y2Z @ Vector(raw[i]))[1]
                    blender = Z2Y @ evaluated[name][k]
                    worst_lbs = max(worst_lbs, (blender - ours[i]).length)
                    probe_rows.append({"mesh": name, "vertex": i, "pose": pose["label"],
                                       "kind": pose["kind"], "spec": list(pose["spec"]),
                                       "position": [round(c, 5) for c in blender]})
    result["lbs_vs_blender_m"] = worst_lbs
    result["action_samples"] = [[c, t, round(d, 7)] for c, t, d in checks]
    bad = {k: v for k, v in result.items() if k.endswith("_m") and v > th["coordinate_m"]}
    if bad:
        raise AssertionError(f"Coordinate checks exceed {th['coordinate_m']} m: {bad}")
    return {k: (round(v, 7) if isinstance(v, float) else v) for k, v in result.items()}, probe_rows


# ---------------------------------------------------------------- feet

def feet(scene, pieces, rest, rules, poses_by_clip):
    th = rules["thresholds"]
    rig = scene.rig
    out = {}
    for shoe in [p for p in pieces.values() if p.slot == "shoes"]:
        sides = {"L": [v for v in shoe.probes if rest[shoe.obj][v].x > 0],
                 "R": [v for v in shoe.probes if rest[shoe.obj][v].x < 0]}
        row = {}
        for clip in ("Idle", "Walk", "Run", "Sit"):
            keys = rig.clips[clip]["keys"]
            track = {s: [] for s in sides}
            soles = []
            for t in keys:
                scene.set_pose(rig.sample(clip, t))
                coords = scene.evaluate()[shoe.obj]
                for s, verts in sides.items():
                    low = min(coords[v].z for v in verts)
                    band = [coords[v] for v in verts if coords[v].z <= low + th["contact_band_m"]]
                    c = sum(band, Vector()) / len(band)
                    track[s].append((t, low, c))
                soles.append(min(track["L"][-1][1], track["R"][-1][1]))
            speeds, lateral = [], []
            for s in sides:
                for (t0, h0, c0), (t1, h1, c1) in zip(track[s], track[s][1:]):
                    if h0 < th["stance_m"] and h1 < th["stance_m"]:
                        dt = t1 - t0
                        # glTF +Z (Blender -Y) is forward, so a planted foot of an
                        # in-place clip moves toward Blender +Y.
                        speeds.append((c1.y - c0.y) / dt)
                        lateral.append(abs(c1.x - c0.x) / dt)
            mean = sum(speeds) / len(speeds) if speeds else 0.0
            sd = math.sqrt(sum((v - mean) ** 2 for v in speeds) / len(speeds)) if speeds else 0.0
            entry = {"sole_min_m": round(min(soles), 5), "sole_max_m": round(max(soles), 5),
                     "stance_intervals": len(speeds),
                     "planted_backward_mps": round(mean, 3), "planted_speed_sd_mps": round(sd, 3),
                     "lateral_mps_max": round(max(lateral), 3) if lateral else 0.0}
            game = rules["game_speeds_mps"].get(clip)
            if game and mean > 0:
                entry["game_mps"] = game
                entry["slide_mps"] = round(game - mean, 3)
            row[clip] = entry
        idle = row["Idle"]
        lo, hi = th["sole_rest_m"]
        row["idle_grounded"] = lo <= idle["sole_min_m"] and idle["sole_max_m"] <= hi
        out[shoe.name] = row
    return out


def to_blender(v):
    return Vector((v[0], -v[2], v[1]))


def hold_piece(rig, local, rule):
    """The pistol as js/people.js builds it (two boxes in a socket on Hand.R), in Blender
    space for one pose."""
    hand = rig.world(local)[rig.index[rule["bone"]]]
    socket = hand @ Matrix.Translation(rule["socket"]["position"]) @ Euler(rule["socket"]["rotation"], "XYZ").to_matrix().to_4x4()
    verts, tris = [], []
    for box in rule["boxes"]:
        m = socket @ Matrix.Translation(box["position"]) @ Euler(box.get("rotation", (0, 0, 0)), "XYZ").to_matrix().to_4x4()
        half = [c / 2 for c in box["size"]]
        base = len(verts)
        for i in range(8):
            corner = Vector([half[k] if i >> k & 1 else -half[k] for k in range(3)])
            verts.append(to_blender(m @ corner))
        for a, b, c, d in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            tris += [(base + a, base + b, base + c), (base + a, base + c, base + d)]
    return Piece("Pistol", "held", "Pistol", tris, verts, [{} for _ in verts], False), verts


def hand_clearance(scene, pieces, rules, poses):
    """Hand.R attachment: the pistol against every worn piece in the aim poses. The grip
    sits in the hand, so skin weighted mostly to the hand or fingers is left out."""
    rule = rules["hand_r"]
    rig = scene.rig
    worn = [p for p in pieces.values() if p.slot not in ("face",) and not p.name.startswith(MASKED)]
    keep = {}
    for p in worn:
        if p.slot == "skin":
            keep[p.name] = {f for f, t in enumerate(p.tris)
                            if not any(sum(w for g, w in p.groups[i].items() if g in rule["grip_bones"]) > .5 for i in t)}
    out = {p.name: {"crossing_poses": 0, "worst": None, "clearance_min_m": math.inf} for p in worn}
    for pose in poses:
        if pose["kind"] != "aim":
            continue
        local = local_for(rig, rules, pose)
        scene.set_pose(local)
        coords = scene.evaluate()
        gun, gv = hold_piece(rig, local, rule)
        gtree = gun.tree(gv)
        for p in worn:
            c = coords[p.obj]
            hits = [h for h in cross_hits(p, c, gun, gv) if p.name not in keep or h[0] in keep[p.name]]
            row = out[p.name]
            if hits:
                row["crossing_poses"] += 1
                if not row["worst"] or len(hits) > row["worst"][1]:
                    row["worst"] = [pose["label"], len(hits)]
            tris = keep.get(p.name, range(len(p.tris)))
            near = min((gtree.find_nearest(c[i])[3] for f in tris for i in p.tris[f]), default=math.inf)
            row["clearance_min_m"] = min(row["clearance_min_m"], near)
        if "fixture" not in out:
            # Positive check: the same pistol moved onto the chest must cross the shirt.
            top = next(p for p in worn if p.slot == "top")
            ct = coords[top.obj]
            chest = sum((ct[v] for v in top.probes), Vector()) / len(top.probes)
            front = max((ct[v] for v in top.probes), key=lambda v: -v.y)
            target = Vector((chest.x, front.y, chest.z))
            centre = sum(gv, Vector()) / len(gv)
            moved = [v - centre + target for v in gv]
            out["fixture"] = {"pistol_on_chest_crossings": len(cross_hits(top, ct, gun, moved))}
    for name, row in out.items():
        if name != "fixture":
            row["clearance_min_m"] = round(row["clearance_min_m"], 4)
    if not out.get("fixture", {}).get("pistol_on_chest_crossings"):
        raise AssertionError("Hand.R fixture: a pistol on the chest was not detected")
    return out


def seating(scene, pieces, rules):
    """Seat contact in the Sit clip: the lowest point of each piece over the seat (from just
    behind the hips to mid-thigh), against the seat heights the game places the rig at."""
    rule = rules["seating"]
    rig = scene.rig
    hips = rig.index["Hips"]
    fp = rule["footprint"]
    rows = {}
    for t in rig.clips["Sit"]["keys"]:
        local = rig.sample("Sit", t)
        hz = rig.world(local)[hips].translation.z
        scene.set_pose(local)
        coords = scene.evaluate()
        for p in pieces.values():
            if p.slot not in ("skin", "patch", "bottom", "top", "inner", "outer") or p.name.startswith(MASKED):
                continue
            c = coords[p.obj]
            ys = [c[v].z for v in p.probes
                  if abs(c[v].x) < fp["abs_x_m"] and hz - fp["behind_hips_m"] < -c[v].y < hz + fp["ahead_of_hips_m"]]
            if ys:
                lo = min(ys)
                row = rows.setdefault(p.name, {"slot": p.slot, "modular": p.modular, "contact_min_m": lo, "contact_max_m": lo})
                row["contact_min_m"] = min(row["contact_min_m"], lo)
                row["contact_max_m"] = max(row["contact_max_m"], lo)
    for name, row in rows.items():
        row["contact_min_m"], row["contact_max_m"] = round(row["contact_min_m"], 4), round(row["contact_max_m"], 4)
        row["gap_to_seat_m"] = {k: round(row["contact_min_m"] - v["seat_above_origin_m"], 4)
                                for k, v in rule["seats"].items() if not k.startswith("_")}
    return rows


# ---------------------------------------------------------------- run

def bone_segments(rig, world_joints):
    segs = []
    pos = {name: (Y2Z @ world_joints[j]).translation for name, j in rig.index.items()}
    nodes = rig.doc["nodes"]
    for name, j in rig.index.items():
        parent = rig.parent.get(j)
        if parent in rig.joints:
            segs.append((pos[nodes[parent]["name"]], pos[name]))
        else:
            segs.append((pos[name], pos[name] + Vector((0, 0, .001))))
    segs.append((pos["Head"], pos["Head"] + Vector((0, 0, .15))))
    return segs


def outward_vote(tri, coords, segments):
    a, b, c = (coords[i] for i in tri)
    n = (b - a).cross(c - a)
    if n.length == 0:
        return 0
    centre = (a + b + c) / 3
    best = None
    for p, q in segments:
        point, f = intersect_point_line(centre, p, q)
        point = p if f < 0 else q if f > 1 else point
        d = (centre - point).length
        if best is None or d < best[0]:
            best = (d, point)
    return 1 if (centre - best[1]).dot(n) > 0 else -1


def counterpart(pieces, rules, name):
    p = pieces[name]
    if not p.modular:
        return name
    found = {v: k for k, v in rules["slots"]["foundation"].items()}
    return found.get(p.slot)


def run_body(rules, body, args):
    th = rules["thresholds"]
    scene = Scene(rules, body)
    rig = scene.rig
    scene.set_pose(rig.rest_local())
    rest = scene.evaluate()
    scene.evaluate_rest_cache = rest
    topo = scene.topology()
    pieces = build_pieces(scene, rules, rest, topo)
    segments = bone_segments(rig, rig.world(rig.rest_local()))
    normals = {p.name: p.orient(rest[p.obj], segments) for p in pieces.values()}
    pairs = pair_list(rules, pieces)
    for kind, a, b in pairs:
        for name in ((a, b) if kind in ("contain", "uncovered") else ()):
            if normals[name]["weakest_majority"] < th["orientation_majority_min"]:
                raise AssertionError(f"{name} has no clear outward side ({normals[name]}); coverage rays would be unreliable")
    log(body, "pieces", len(pieces), "pairs", len(pairs))
    poses, peaks = sampling_plan(rig, rules)
    log(body, "poses", len(poses))
    if args.quick:
        poses = poses[::4]
    coords_check, probe_rows = coordinate_checks(scene, rules, poses)
    log(body, "coordinates", coords_check)
    asset_fix = asset_fixtures(pieces, rest, th)
    held, probes = {}, {}
    for pair in pairs:
        kind, a, b = pair
        if kind == "contain":
            held[pair] = anchors(pieces[a], rest[pieces[a].obj], pieces[b], rest[pieces[b].obj], th["coverage_m"])
            probes[pair] = [h[0] for h in held[pair]]

    def measure(pair, coords, seam=None):
        kind, a, b = pair
        pa, pb = pieces[a], pieces[b]
        ca, cb = coords[pa.obj], coords[pb.obj]
        if kind == "uncovered":
            hidden = occluded(pa, ca, pb, cb, th["coverage_m"])
            return {"covered": len(hidden), "where": gltf(ca[hidden[0]]) if hidden else None}
        hits = cross_hits(pa, ca, pb, cb)
        if seam is not None:
            hits = new_hits(hits, seam)
        row = {"crossings": len(hits), "where": where_hit(pa, ca, hits), "hits": hits}
        if kind == "contain":
            worst, at = containment(pa, ca, pb, cb, held[pair])
            row.update({"protrusion_m": worst, "protrusion_at": at})
        return row

    # The bind pose is never shown in game. Intersections there are authored: they are
    # reported as their own check, and excluded (with the triangles involved) when the
    # animated poses are measured, so those count only contacts that skinning introduces.
    # For a layered pair, a bind-pose crossing by a triangle with an uncovered corner is
    # where the inner piece enters the outer one (a leg into a shoe, the scalp at a
    # hairline) and is accepted; one by a fully covered triangle is reported.
    at_bind, seams = {}, {}
    for pair in pairs:
        kind, a, b = pair
        row = measure(pair, rest)
        hits = row.pop("hits", [])
        seams[pair] = seam_of(hits, kind == "self")
        if kind == "contain":
            covered = set(probes[pair])
            pa = pieces[a]
            hits = [h for h in hits if all(pa.weld[i] in covered for i in pa.tris[h[0]])]
            row["seam_triangles"] = len(seams[pair][0])
        row["crossings"] = len(hits)
        row["where"] = where_hit(pieces[a], rest[pieces[a].obj], hits)
        at_bind[pair] = row
    series = {pair: [] for pair in pairs}
    for n_pose, pose in enumerate(poses):
        if n_pose % 50 == 0:
            log(body, "pose", n_pose)
        scene.set_pose(local_for(rig, rules, pose))
        coords = scene.evaluate()
        for pair in pairs:
            row = measure(pair, coords, seams.get(pair))
            row.pop("hits", None)
            series[pair].append(row)

    def failing(kind, row):
        out = []
        if row.get("crossings"):
            out.append(("crossing", row["crossings"], row["where"]))
        if row.get("covered"):
            out.append(("covered", row["covered"], row["where"]))
        if kind == "contain" and row["protrusion_m"] > th["protrusion_m"]:
            out.append(("protrusion", round(row["protrusion_m"], 5), row["protrusion_at"]))
        return out

    known = {(e["body"], e["id"], e["check"]): e for e in rules["known"]["entries"]}
    index = {f"{a}|{b}|{k}": (k, a, b) for k, a, b in pairs}
    rows, failures = [], []
    for pair in pairs:
        kind, a, b = pair
        values = series[pair]
        fails = [(c, pose["label"], n, w) for pose, row in zip(poses, values) for c, n, w in failing(kind, row)]
        bind = at_bind[pair]
        if bind.get("crossings") and kind != "uncovered":
            fails.append(("bind-crossing", "bind", bind["crossings"], bind["where"]))
        if bind.get("covered"):
            fails.append(("bind-covered", "bind", bind["covered"], bind["where"]))
        if kind == "contain" and not probes[pair]:
            fails.append(("no-coverage", "bind", 0, None))
        entry = {"id": f"{a}|{b}|{kind}", "kind": kind, "a": a, "b": b, "poses": len(values),
                 "modular": pieces[a].modular or pieces[b].modular,
                 "at_bind": {k: (None if v == -math.inf else round(v, 5)) if isinstance(v, float) else v
                             for k, v in bind.items() if k != "protrusion_at"}}
        if kind == "contain":
            clearance = [r["protrusion_m"] for r in values if r["protrusion_m"] > -math.inf]
            entry["probes"] = len(probes[pair])
            entry["probe_bones"] = pieces[a].bones(probes[pair])
            entry["max_protrusion_m"] = round(max(clearance), 5) if clearance else None
            entry["min_protrusion_m"] = round(min(clearance), 5) if clearance else None
            entry["pose_invariant"] = bool(clearance) and max(clearance) - min(clearance) < 1e-6
        if kind == "uncovered":
            entry["vertices"] = len(pieces[a].probes)
        entry["failing_poses"] = len({f[1] for f in fails if f[1] != "bind"})
        by = {}
        for f in fails:
            by.setdefault(f[0], []).append(f)
        entry["worst"] = {k: list(max(v, key=lambda f: f[2])[1:]) for k, v in sorted(by.items())}
        # Classify each failing check on its own: a foundation-only pair is the baseline;
        # a modular piece fails the same way as the foundation piece it replaces at every
        # failing pose (inherited); a reviewed entry in the rules (known); otherwise fail.
        ca_, cb_ = counterpart(pieces, rules, a), counterpart(pieces, rules, b)
        base_id = f"{ca_}|{cb_}|{kind}" if ca_ and cb_ else None
        base = index.get(base_id) if base_id != entry["id"] else None
        if base:
            entry["counterpart"] = base_id
        checks = {}
        for check, items in by.items():
            if not entry["modular"]:
                verdict = "baseline"
            elif base and check.startswith("bind-"):
                field = {"bind-crossing": "crossings", "bind-covered": "covered"}[check]
                verdict = "inherited" if at_bind[base].get(field) else "fail"
            elif base:
                bad = {f[1] for f in items}
                theirs = {pose["label"] for pose, row in zip(poses, series[base])
                          if any(c == check for c, _, _ in failing(kind, row))}
                verdict = "inherited" if bad <= theirs else "fail"
            else:
                verdict = "fail"
            if verdict == "fail" and (body, entry["id"], check) in known:
                verdict = "known"
            checks[check] = verdict
        for (kb, kid, kc), e in known.items():
            if kb == body and kid == entry["id"] and kc not in by:
                checks[kc] = "known-now-passing"
        entry["checks"] = checks
        rank = ["pass", "baseline", "inherited", "known", "fail", "known-now-passing"]
        entry["status"] = max(checks.values(), key=rank.index, default="pass")
        rows.append(entry)
        if entry["status"] in ("fail", "known-now-passing"):
            failures.append(entry["id"])
    log(body, "hand and seat")
    hold = hand_clearance(scene, pieces, rules, poses)
    seats = seating(scene, pieces, rules)
    poses_by_clip = {}
    foot = feet(scene, pieces, rest, rules, poses_by_clip)
    for name, row in foot.items():
        if pieces[name].modular and not row["idle_grounded"]:
            failures.append(f"{name}|idle grounding")
    for name, row in hold.items():
        if name == "fixture" or not pieces[name].modular or not row["crossing_poses"]:
            continue
        base = counterpart(pieces, rules, name)
        if not (base and hold.get(base, {}).get("crossing_poses")):
            failures.append(f"{name}|Hand.R pistol")
    # A new garment may not sit lower on a seat than the foundation's trousers.
    floor = seats.get(rules["slots"]["foundation_bottom"], {}).get("contact_min_m")
    for name, row in seats.items():
        if row["modular"] and floor is not None and row["contact_min_m"] < floor - rules["seating"]["modular_below_foundation_m"]:
            failures.append(f"{name}|seat contact")
    catalogue = {}
    for p in pieces.values():
        if p.modular:
            catalogue.setdefault(p.slot, []).append(p.name)
    counts = {}
    for pose in poses:
        counts[pose["kind"]] = counts.get(pose["kind"], 0) + 1
    return {
        "assets": {"foundation": [rules["foundation"].format(body=body), scene.foundation_sha],
                   "pack": [rules["pack"].format(body=body), scene.pack_sha]},
        "catalogue": {k: sorted(v) for k, v in sorted(catalogue.items())},
        "poses": counts, "peak_flexion_deg_at_s": peaks,
        "coordinates": coords_check, "asset_fixtures": asset_fix,
        "outward_normals": normals, "pairs": rows, "feet": foot, "hand_r": hold, "seating": seats,
        "failures": failures,
    }, probe_rows


def summary(results):
    lines = ["# Modular wardrobe validation results", "",
             "Generated by `tools/blender/validate_wardrobe.py` from the shipped GLBs. Do not edit by hand.", ""]
    for body, r in results["bodies"].items():
        lines += [f"## {body}", "",
                  f"Poses: {', '.join(f'{k} {v}' for k, v in sorted(r['poses'].items()))}. "
                  f"Catalogue: {', '.join(n for v in r['catalogue'].values() for n in v)}.", "",
                  "Bind: intersections present in the authored bind pose. Animated: worst count of new "
                  "contacts in one sampled pose (bind seams excluded). Protrusion: deepest covered vertex "
                  "past its covering point (negative is clearance).", "",
                  "| Pair | Check | Covered vertices | Protrusion max (mm) | Bind | Animated | Failing poses | Status |",
                  "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |"]
        for p in r["pairs"]:
            mx = p.get("max_protrusion_m")
            worst = p["worst"].get("crossing") or p["worst"].get("covered")
            detail = ", ".join(f"{c} {v}" for c, v in sorted(p["checks"].items()))
            bind = p["at_bind"].get("crossings", p["at_bind"].get("covered", ""))
            lines.append(f"| {p['a']} / {p['b']} | {p['kind']} | {p.get('probes', '')} | "
                         f"{'' if mx is None else round(mx * 1000, 2)} | {bind} | {worst[1] if worst else 0} | "
                         f"{p['failing_poses']} | {p['status']}{f' ({detail})' if detail else ''} |")
        lines += ["", "| Shoes | Clip | Sole min/max (mm) | Planted backward speed (m/s) | Game speed | Lateral max (m/s) |",
                  "| --- | --- | --- | ---: | ---: | ---: |"]
        for shoe, row in r["feet"].items():
            for clip in ("Idle", "Walk", "Run", "Sit"):
                e = row[clip]
                lines.append(f"| {shoe} | {clip} | {e['sole_min_m'] * 1000:.1f} / {e['sole_max_m'] * 1000:.1f} | "
                             f"{e['planted_backward_mps']} | {e.get('game_mps', '')} | {e['lateral_mps_max']} |")
        lines += ["", f"Hand.R pistol in the aim poses (fixture: a pistol on the chest crosses the shirt "
                      f"{r['hand_r']['fixture']['pistol_on_chest_crossings']} times).", "",
                  "| Piece | Poses crossing | Least clearance (mm) |", "| --- | ---: | ---: |"]
        for name, row in r["hand_r"].items():
            if name != "fixture":
                lines.append(f"| {name} | {row['crossing_poses']} | {row['clearance_min_m'] * 1000:.0f} |")
        seat_names = list(next(iter(r["seating"].values()))["gap_to_seat_m"]) if r["seating"] else []
        lines += ["", "Seat contact in the Sit clip: lowest point over the seat, above the rig's origin. "
                      "Gap: contact minus the seat height the game uses (negative sinks into the seat).", "",
                  "| Piece | Contact (mm) | " + " | ".join(f"Gap {n} (mm)" for n in seat_names) + " |",
                  "| --- | ---: | " + " | ".join("---:" for _ in seat_names) + " |"]
        for name, row in r["seating"].items():
            lines.append(f"| {name} | {row['contact_min_m'] * 1000:.0f} | " +
                         " | ".join(f"{row['gap_to_seat_m'][n] * 1000:.0f}" for n in seat_names) + " |")
        lines.append("")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--bodies", default=None)
    parser.add_argument("--quick", action="store_true", help="a quarter of the poses, for iteration only")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    bodies = args.bodies.split(",") if args.bodies else rules["bodies"]
    results = {"blender": bpy.app.version_string, "quick": args.quick,
               "rules_sha256": hashlib.sha256(RULES_PATH.read_bytes().replace(b"\r\n", b"\n")).hexdigest(),
               "fixtures": fixtures(rules["thresholds"]), "bodies": {}, "probes": {}}
    for body in bodies:
        results["bodies"][body], results["probes"][body] = run_body(rules, body, args)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "results.json").write_text(json.dumps(results, indent=1) + "\n", encoding="utf-8", newline="\n")
    (args.out / "RESULTS.md").write_text(summary(results), encoding="utf-8", newline="\n")
    failures = {b: r["failures"] for b, r in results["bodies"].items() if r["failures"]}
    for body, r in results["bodies"].items():
        print(body, "poses", r["poses"], "failures", r["failures"])
    if failures:
        raise SystemExit("Wardrobe validation failed: " + json.dumps(failures))


if __name__ == "__main__":
    main()
