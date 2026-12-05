"""Deterministic Blender 5.3 generator for Port Meridien's original rigged humanoid prototype.

Outputs a plain glTF 2.0 binary (.glb) with:
  - 19-bone reusable humanoid Armature (Hips -> Spine -> Chest -> Neck -> Head, L/R Arms & Legs)
  - 5 modular skinned meshes sharing one Armature for future Sims-style wardrobe & NPC reuse:
      1. SkinBody       (head with 3D facial features, neck, forearms, sculpted hands)
      2. Hair           (sculpted coastal swept hair)
      3. TopGarment     (tailored jacket/shirt with collar & sleeves, tintable)
      4. BottomGarment  (tailored trousers/chinos, tintable)
      5. Footwear       (sculpted low-top coastal sneakers)
  - 4 seamless looping skeletal animations exported as glTF animations:
      Idle, Walk, Run, Sit
  - Coordinate convention: metres, glTF Y-up, facing +Z, soles on y = 0, height ~1.74 m.
  - Budget: <= 5,000 triangles, <= 200 KB plain GLB (no Draco/meshopt/WASM).

Run from repository root:
  blender --background --factory-startup --python tools/blender/humanoid_proto.py -- \
    --out assets/models/characters/humanoid-proto-1.glb \
    --stats tools/blender/humanoid-proto-1.stats.json \
    --verify-deterministic
"""

import argparse
import hashlib
import json
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Euler


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser(description="Build deterministic rigged humanoid GLB prototype")
    p.add_argument("--out", default="assets/models/characters/humanoid-proto-1.glb")
    p.add_argument("--stats", default="tools/blender/humanoid-proto-1.stats.json")
    p.add_argument("--renders", default="", help="Optional directory to render Idle/Walk/Run/Sit poses")
    p.add_argument("--verify-deterministic", action="store_true")
    return p.parse_args(argv)


def to_bl(gx, gy, gz):
    """Map glTF Y-up (+Z forward, +X left) to Blender Z-up (X, -Z, Y)."""
    return Vector((gx, -gz, gy))


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba_linear(hex_val, ao=1.0):
    r = srgb_to_linear(((hex_val >> 16) & 0xFF) / 255.0) * ao
    g = srgb_to_linear(((hex_val >> 8) & 0xFF) / 255.0) * ao
    b = srgb_to_linear((hex_val & 0xFF) / 255.0) * ao
    return (r, g, b, 1.0)


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def make_mat(name, color_hex, rough=0.68, metal=0.02):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba_linear(color_hex)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def make_vcol_mat(name, rough=0.65, metal=0.02):
    """Tintable vertex-color PBR material (base color multiplied by material.color in Three.js)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


# 19-bone reusable humanoid skeleton layout in glTF Y-up metres (+Z forward, +X character left)
BONE_DEFS = [
    # (name, parent, head_gltf, tail_gltf)
    ("Hips", None, (0.0, 0.94, 0.0), (0.0, 1.08, 0.0)),
    ("Spine", "Hips", (0.0, 1.08, 0.0), (0.0, 1.24, 0.0)),
    ("Chest", "Spine", (0.0, 1.24, 0.0), (0.0, 1.44, 0.0)),
    ("Neck", "Chest", (0.0, 1.44, 0.0), (0.0, 1.52, 0.0)),
    ("Head", "Neck", (0.0, 1.52, 0.0), (0.0, 1.74, 0.0)),
    ("Shoulder.L", "Chest", (0.04, 1.40, 0.0), (0.19, 1.40, 0.0)),
    ("UpperArm.L", "Shoulder.L", (0.19, 1.40, 0.0), (0.22, 1.13, 0.0)),
    ("Forearm.L", "UpperArm.L", (0.22, 1.13, 0.0), (0.24, 0.87, 0.01)),
    ("Hand.L", "Forearm.L", (0.24, 0.87, 0.01), (0.25, 0.77, 0.02)),
    ("Shoulder.R", "Chest", (-0.04, 1.40, 0.0), (-0.19, 1.40, 0.0)),
    ("UpperArm.R", "Shoulder.R", (-0.19, 1.40, 0.0), (-0.22, 1.13, 0.0)),
    ("Forearm.R", "UpperArm.R", (-0.22, 1.13, 0.0), (-0.24, 0.87, 0.01)),
    ("Hand.R", "Forearm.R", (-0.24, 0.87, 0.01), (-0.25, 0.77, 0.02)),
    ("Thigh.L", "Hips", (0.10, 0.92, 0.0), (0.10, 0.50, 0.0)),
    ("Shin.L", "Thigh.L", (0.10, 0.50, 0.0), (0.10, 0.09, -0.01)),
    ("Foot.L", "Shin.L", (0.10, 0.09, -0.01), (0.10, 0.03, 0.14)),
    ("Thigh.R", "Hips", (-0.10, 0.92, 0.0), (-0.10, 0.50, 0.0)),
    ("Shin.R", "Thigh.R", (-0.10, 0.50, 0.0), (-0.10, 0.09, -0.01)),
    ("Foot.R", "Shin.R", (-0.10, 0.09, -0.01), (-0.10, 0.03, 0.14)),
]


def create_armature():
    arm_data = bpy.data.armatures.new("HumanoidRig")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    created = {}
    for name, parent, head_g, tail_g in BONE_DEFS:
        b = eb.new(name)
        b.head = to_bl(*head_g)
        b.tail = to_bl(*tail_g)
        b.roll = 0.0
        if parent:
            b.parent = created[parent]
        created[name] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


class SkinnedMeshBuilder:
    """Deterministic bmesh builder that records per-vertex bone weights alongside vertex colors."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.color.new("Col")
        self.weights = []  # parallel to vertex creation order: list of dict[bone_name -> weight]

    def _add_vert(self, gx, gy, gz, wdict):
        v = self.bm.verts.new(to_bl(gx, gy, gz))
        self.weights.append(wdict)
        return v

    def add_ring_loft(self, rings_spec, color_hex=0xFFFFFF, cap_bottom=True, cap_top=True, smooth=True):
        """Loft elliptical/sculpted rings:
        rings_spec = [(cx, cy, cz, rx, rz, n_seg, wdict, ao, sculpt_fn_or_None), ...]
        """
        v_rings = []
        for cx, cy, cz, rx, rz, n_seg, wdict, ao, sculpt_fn in rings_spec:
            ring = []
            for k in range(n_seg):
                a = (k / n_seg) * math.tau
                lx = math.cos(a) * rx
                lz = math.sin(a) * rz
                ly = 0.0
                if sculpt_fn:
                    lx, ly, lz = sculpt_fn(a, lx, ly, lz)
                v = self._add_vert(cx + lx, cy + ly, cz + lz, wdict)
                ring.append((v, ao))
            v_rings.append(ring)

        n = len(v_rings[0])
        for r in range(len(v_rings) - 1):
            ra, rb = v_rings[r], v_rings[r + 1]
            for i in range(n):
                ni = (i + 1) % n
                try:
                    f = self.bm.faces.new((ra[i][0], ra[ni][0], rb[ni][0], rb[i][0]))
                    f.smooth = smooth
                    for lp, ao in zip(f.loops, (ra[i][1], ra[ni][1], rb[ni][1], rb[i][1])):
                        lp[self.col] = hex_rgba_linear(color_hex, ao)
                except ValueError:
                    pass

        if cap_bottom:
            c0 = rings_spec[0]
            vc = self._add_vert(c0[0], c0[1], c0[2], c0[6])
            for i in range(n):
                ni = (i + 1) % n
                try:
                    f = self.bm.faces.new((vc, v_rings[0][ni][0], v_rings[0][i][0]))
                    f.smooth = smooth
                    for lp in f.loops:
                        lp[self.col] = hex_rgba_linear(color_hex, c0[7])
                except ValueError:
                    pass

        if cap_top:
            c1 = rings_spec[-1]
            vc = self._add_vert(c1[0], c1[1], c1[2], c1[6])
            for i in range(n):
                ni = (i + 1) % n
                try:
                    f = self.bm.faces.new((vc, v_rings[-1][i][0], v_rings[-1][ni][0]))
                    f.smooth = smooth
                    for lp in f.loops:
                        lp[self.col] = hex_rgba_linear(color_hex, c1[7])
                except ValueError:
                    pass

    def add_sphere(self, cx, cy, cz, rx, ry, rz, wdict, color_hex=0xFFFFFF, ao=1.0, segs=8, rings=5):
        """Add an oriented sculpted ellipsoid (eyes, nose tip, ears, fingers, shoe toe)."""
        v_rings = []
        v_bot = self._add_vert(cx, cy - ry, cz, wdict)
        v_top = self._add_vert(cx, cy + ry, cz, wdict)
        for r in range(1, rings):
            phi = -math.pi * 0.5 + math.pi * (r / rings)
            cp, sp = math.cos(phi), math.sin(phi)
            ring = []
            for s in range(segs):
                th = (s / segs) * math.tau
                v = self._add_vert(cx + math.cos(th) * cp * rx, cy + sp * ry, cz + math.sin(th) * cp * rz, wdict)
                ring.append(v)
            v_rings.append(ring)
        rgba = hex_rgba_linear(color_hex, ao)
        # Bottom cap
        for s in range(segs):
            ns = (s + 1) % segs
            f = self.bm.faces.new((v_bot, v_rings[0][ns], v_rings[0][s]))
            f.smooth = True
            for lp in f.loops:
                lp[self.col] = rgba
        # Mid rings
        for r in range(len(v_rings) - 1):
            ra, rb = v_rings[r], v_rings[r + 1]
            for s in range(segs):
                ns = (s + 1) % segs
                f = self.bm.faces.new((ra[s], ra[ns], rb[ns], rb[s]))
                f.smooth = True
                for lp in f.loops:
                    lp[self.col] = rgba
        # Top cap
        for s in range(segs):
            ns = (s + 1) % segs
            f = self.bm.faces.new((v_top, v_rings[-1][s], v_rings[-1][ns]))
            f.smooth = True
            for lp in f.loops:
                lp[self.col] = rgba

    def to_skinned_object(self, arm_obj, material):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
        self.bm.verts.ensure_lookup_table()
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        obj.data.materials.append(material)
        bpy.context.collection.objects.link(obj)
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", type="ARMATURE")
        mod.object = arm_obj

        # Create vertex groups cleanly in deterministic bone order
        vgroups = {name: obj.vertex_groups.new(name=name) for name, _, _, _ in BONE_DEFS}
        for vi, wdict in enumerate(self.weights):
            tot = sum(wdict.values()) or 1.0
            for bname, w in sorted(wdict.items()):
                if w > 1e-4:
                    vgroups[bname].add([vi], w / tot, "REPLACE")
        return obj


def _head_sculpt(row_t):
    """Subtle realistic facial contours on the head loft (chin, jaw, brow, cheekbones, occiput)."""
    def fn(a, lx, ly, lz):
        # a = pi/2 is +Z (face front), a = -pi/2 is -Z (back of head)
        front = max(0.0, math.sin(a))
        back = max(0.0, -math.sin(a))
        # Taper jaw/chin cleanly at lower face
        if row_t < 0.35:
            t = 1.0 - row_t / 0.35
            lx *= 1.0 - 0.16 * t * front
            lz += 0.012 * (front ** 3) * (1.0 - t * 0.4)
        # Subtle eye socket recession at row_t ~ 0.56
        eye_band = math.exp(-((row_t - 0.56) / 0.10) ** 2)
        eye_x = math.exp(-((abs(math.cos(a)) - 0.38) / 0.18) ** 2)
        if front > 0.5:
            lz -= 0.010 * eye_band * eye_x
        # Subtle brow ridge above eyes (row_t ~ 0.68)
        brow_band = math.exp(-((row_t - 0.68) / 0.08) ** 2)
        if front > 0.6:
            lz += 0.008 * brow_band * (front ** 2)
        # Rounded cranium at back
        if row_t > 0.55:
            lz -= 0.012 * back * math.sin((row_t - 0.4) * math.pi)
        return lx, ly, lz
    return fn


def build_modular_meshes(arm_obj):
    mat_skin = make_vcol_mat("SkinMat", rough=0.62, metal=0.02)
    mat_hair = make_vcol_mat("HairMat", rough=0.58, metal=0.04)
    mat_top = make_vcol_mat("TopGarmentMat", rough=0.78, metal=0.02)
    mat_bot = make_vcol_mat("BottomGarmentMat", rough=0.82, metal=0.02)
    mat_shoe = make_vcol_mat("FootwearMat", rough=0.60, metal=0.04)

    # 1. SkinBody: Neck + sculpted 3D Head/Face + Forearms + Hands
    skin = SkinnedMeshBuilder("SkinBody")
    # Neck
    skin.add_ring_loft([
        (0.0, 1.41, 0.0, 0.056, 0.054, 10, {"Chest": 0.65, "Neck": 0.35}, 0.88, None),
        (0.0, 1.47, 0.002, 0.052, 0.050, 10, {"Neck": 0.85, "Head": 0.15}, 0.94, None),
        (0.0, 1.52, 0.004, 0.050, 0.049, 10, {"Neck": 0.35, "Head": 0.65}, 0.96, None),
    ], color_hex=0xE2B99B, cap_bottom=True, cap_top=False)

    # Sculpted Head with 3D facial geometry (12 radial segs x 9 height rows)
    head_profile = [
        (0.00, 1.515, 0.006, 0.044, 0.050, 0.86),
        (0.14, 1.540, 0.010, 0.064, 0.074, 0.92),
        (0.28, 1.572, 0.010, 0.075, 0.088, 0.96),
        (0.42, 1.605, 0.008, 0.080, 0.095, 0.98),
        (0.56, 1.636, 0.006, 0.082, 0.097, 1.00),
        (0.70, 1.668, 0.003, 0.082, 0.098, 1.00),
        (0.84, 1.700, -0.002, 0.074, 0.090, 0.98),
        (0.95, 1.725, -0.006, 0.052, 0.066, 0.96),
        (1.00, 1.740, -0.008, 0.020, 0.024, 0.96),
    ]
    head_rings = [
        (0.0, y, z, rx, rz, 14, {"Head": 1.0}, ao, _head_sculpt(t))
        for t, y, z, rx, rz, ao in head_profile
    ]
    skin.add_ring_loft(head_rings, color_hex=0xE5BE9F, cap_bottom=True, cap_top=True)

    # 3D Facial Features: nose bridge/tip, sculpted lips, eyes (sclera + dark iris), brow arches, ears
    skin.add_sphere(0.0, 1.618, 0.106, 0.013, 0.022, 0.016, {"Head": 1.0}, color_hex=0xDFAF8E, ao=0.98, segs=6, rings=4)
    skin.add_sphere(0.0, 1.604, 0.112, 0.014, 0.011, 0.014, {"Head": 1.0}, color_hex=0xDFAF8E, ao=0.96, segs=6, rings=4)
    # Upper & lower lips
    skin.add_sphere(0.0, 1.576, 0.099, 0.023, 0.007, 0.009, {"Head": 1.0}, color_hex=0xB87062, ao=0.94, segs=6, rings=3)
    skin.add_sphere(0.0, 1.568, 0.097, 0.020, 0.007, 0.009, {"Head": 1.0}, color_hex=0xC27B6D, ao=0.92, segs=6, rings=3)
    for s in (-1.0, 1.0):
        # Eyes (whites + iris pupils)
        skin.add_sphere(s * 0.030, 1.635, 0.094, 0.012, 0.009, 0.008, {"Head": 1.0}, color_hex=0xF2F3F5, ao=1.0, segs=6, rings=3)
        skin.add_sphere(s * 0.030, 1.635, 0.100, 0.0065, 0.0065, 0.004, {"Head": 1.0}, color_hex=0x26201D, ao=1.0, segs=6, rings=3)
        # Eyebrows
        skin.add_sphere(s * 0.032, 1.652, 0.097, 0.018, 0.0045, 0.006, {"Head": 1.0}, color_hex=0x33241B, ao=0.95, segs=6, rings=3)
        # Ears
        skin.add_sphere(s * 0.083, 1.622, -0.002, 0.011, 0.024, 0.014, {"Head": 1.0}, color_hex=0xDDB08F, ao=0.92, segs=6, rings=4)

    # Exposed forearms (lower half) + sculpted hands & thumbs
    for s, tag in ((1.0, "L"), (-1.0, "R")):
        fa = f"Forearm.{tag}"
        ha = f"Hand.{tag}"
        ua = f"UpperArm.{tag}"
        skin.add_ring_loft([
            (s * 0.222, 1.08, 0.002, 0.038, 0.038, 8, {ua: 0.25, fa: 0.75}, 0.90, None),
            (s * 0.232, 0.96, 0.007, 0.033, 0.032, 8, {fa: 1.0}, 0.96, None),
            (s * 0.240, 0.87, 0.012, 0.028, 0.024, 8, {fa: 0.40, ha: 0.60}, 0.95, None),
            (s * 0.246, 0.81, 0.017, 0.032, 0.018, 8, {ha: 1.0}, 0.97, None),
            (s * 0.248, 0.76, 0.020, 0.025, 0.013, 8, {ha: 1.0}, 0.94, None),
        ], color_hex=0xE2B99B, cap_bottom=True, cap_top=True)
        # Thumb
        skin.add_sphere(s * 0.230, 0.815, 0.034, 0.010, 0.022, 0.011, {ha: 1.0}, color_hex=0xDFB596, ao=0.95, segs=6, rings=3)

    # 2. Hair: sculpted coastal swept hair cap (modular, tintable!)
    hair = SkinnedMeshBuilder("Hair")
    hair_rings = [
        (0.0, 1.622, -0.022, 0.086, 0.090, 12, {"Head": 1.0}, 0.82, lambda a, x, y, z: (x, y + 0.018 * max(0.0, math.sin(a)), z)),
        (0.0, 1.665, -0.014, 0.090, 0.104, 12, {"Head": 1.0}, 0.92, lambda a, x, y, z: (x, y + 0.012 * max(0.0, math.sin(a)), z)),
        (0.0, 1.708, -0.006, 0.085, 0.102, 12, {"Head": 1.0}, 0.98, None),
        (0.0, 1.744, -0.004, 0.064, 0.078, 12, {"Head": 1.0}, 1.00, None),
        (0.0, 1.762, -0.002, 0.024, 0.032, 12, {"Head": 1.0}, 1.00, None),
    ]
    hair.add_ring_loft(hair_rings, color_hex=0x3B2A20, cap_bottom=True, cap_top=True)
    # Sculpted side-swept front wave
    hair.add_sphere(0.016, 1.720, 0.066, 0.062, 0.028, 0.044, {"Head": 1.0}, color_hex=0x453226, ao=1.0, segs=8, rings=4)

    # 3. TopGarment: tailored Mediterranean shirt/jacket torso + rounded shoulder caps + sleeves (tintable via OUTFITS!)
    top = SkinnedMeshBuilder("TopGarment")
    torso_rings = [
        (0.0, 0.905, 0.0, 0.172, 0.124, 14, {"Hips": 0.85, "Spine": 0.15}, 0.86, None),
        (0.0, 1.04, 0.0, 0.160, 0.115, 14, {"Hips": 0.30, "Spine": 0.70}, 0.92, None),
        (0.0, 1.16, 0.004, 0.168, 0.120, 14, {"Spine": 0.55, "Chest": 0.45}, 0.96, None),
        (0.0, 1.28, 0.006, 0.184, 0.124, 14, {"Chest": 0.95, "Spine": 0.05}, 0.98, None),
        (0.0, 1.375, 0.004, 0.186, 0.108, 14, {"Chest": 0.85, "Shoulder.L": 0.075, "Shoulder.R": 0.075}, 1.00, None),
        (0.0, 1.430, 0.002, 0.115, 0.080, 14, {"Chest": 0.80, "Neck": 0.20}, 0.96, None),
        (0.0, 1.455, 0.002, 0.068, 0.062, 14, {"Chest": 0.55, "Neck": 0.45}, 0.90, None),
    ]
    top.add_ring_loft(torso_rings, color_hex=0xFFFFFF, cap_bottom=True, cap_top=True)
    # Rounded shoulder caps + rolled-cuff sleeves covering shoulders & upper arms
    for s, tag in ((1.0, "L"), (-1.0, "R")):
        sh = f"Shoulder.{tag}"
        ua = f"UpperArm.{tag}"
        fa = f"Forearm.{tag}"
        top.add_sphere(s * 0.182, 1.372, 0.002, 0.060, 0.056, 0.060, {sh: 0.45, ua: 0.55}, color_hex=0xFFFFFF, ao=0.98, segs=10, rings=5)
        top.add_ring_loft([
            (s * 0.188, 1.370, 0.001, 0.055, 0.056, 10, {sh: 0.40, ua: 0.60}, 0.97, None),
            (s * 0.202, 1.280, 0.0, 0.051, 0.051, 10, {ua: 1.0}, 0.98, None),
            (s * 0.214, 1.175, 0.002, 0.047, 0.047, 10, {ua: 0.85, fa: 0.15}, 0.94, None),
            (s * 0.222, 1.080, 0.003, 0.045, 0.045, 10, {ua: 0.30, fa: 0.70}, 0.90, None),
        ], color_hex=0xFFFFFF, cap_bottom=True, cap_top=True)

    # 4. BottomGarment: pelvis tucked cleanly inside shirt hem + tailored trousers/chinos (tintable!)
    bot = SkinnedMeshBuilder("BottomGarment")
    bot.add_ring_loft([
        (0.0, 0.82, 0.0, 0.160, 0.112, 12, {"Hips": 0.70, "Thigh.L": 0.15, "Thigh.R": 0.15}, 0.84, None),
        (0.0, 0.89, 0.0, 0.164, 0.114, 12, {"Hips": 1.0}, 0.90, None),
        (0.0, 0.94, 0.0, 0.154, 0.108, 12, {"Hips": 0.85, "Spine": 0.15}, 0.88, None),
    ], color_hex=0xFFFFFF, cap_bottom=True, cap_top=True)
    # Left & Right legs with clean knee weighting
    for s, tag in ((1.0, "L"), (-1.0, "R")):
        th = f"Thigh.{tag}"
        sn = f"Shin.{tag}"
        ft = f"Foot.{tag}"
        bot.add_ring_loft([
            (s * 0.098, 0.88, 0.0, 0.076, 0.080, 10, {"Hips": 0.35, th: 0.65}, 0.86, None),
            (s * 0.100, 0.70, 0.002, 0.068, 0.070, 10, {th: 1.0}, 0.94, None),
            (s * 0.100, 0.52, 0.004, 0.056, 0.058, 10, {th: 0.60, sn: 0.40}, 0.94, None),
            (s * 0.100, 0.46, 0.002, 0.054, 0.056, 10, {th: 0.25, sn: 0.75}, 0.92, None),
            (s * 0.100, 0.28, -0.004, 0.048, 0.050, 10, {sn: 1.0}, 0.90, None),
            (s * 0.100, 0.11, -0.008, 0.042, 0.044, 10, {sn: 0.80, ft: 0.20}, 0.84, None),
        ], color_hex=0xFFFFFF, cap_bottom=True, cap_top=True)

    # 5. Footwear: sculpted low-top Mediterranean sneakers (soles exactly at y = 0.0!)
    shoe = SkinnedMeshBuilder("Footwear")
    for s, tag in ((1.0, "L"), (-1.0, "R")):
        ft = f"Foot.{tag}"
        sn = f"Shin.{tag}"
        # Ankle collar + heel + mid-shoe + toe box
        shoe.add_ring_loft([
            (s * 0.100, 0.000, 0.040, 0.048, 0.128, 10, {ft: 1.0}, 0.82, None),
            (s * 0.100, 0.024, 0.042, 0.050, 0.130, 10, {ft: 1.0}, 0.94, None),
            (s * 0.100, 0.062, 0.020, 0.046, 0.095, 10, {ft: 0.90, sn: 0.10}, 0.98, None),
            (s * 0.100, 0.108, -0.008, 0.043, 0.048, 10, {ft: 0.45, sn: 0.55}, 0.92, None),
        ], color_hex=0xECECE8, cap_bottom=True, cap_top=True)

    objs = [
        skin.to_skinned_object(arm_obj, mat_skin),
        hair.to_skinned_object(arm_obj, mat_hair),
        top.to_skinned_object(arm_obj, mat_top),
        bot.to_skinned_object(arm_obj, mat_bot),
        shoe.to_skinned_object(arm_obj, mat_shoe),
    ]
    return objs


def create_animation_clips(arm_obj, adjust=None):
    """Create 4 clean looping glTF animation actions (Idle, Walk, Run, Sit) pushed to NLA tracks.
    adjust(name, t, rots, hips_loc) may return changed (rots, hips_loc) for a clip's key at phase t; the prototype
    passes none, and the Character Foundation (tools/blender/humanoid_kit.py) uses it for its own gait and sitting."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"

    fps = 30
    bpy.context.scene.render.fps = fps

    def key_pose(frame, bone_rots, hips_loc=(0.0, 0.0, 0.0)):
        # Reset every bone cleanly so clips don't leak poses into one another
        for b in pb:
            b.location = (0.0, 0.0, 0.0)
            b.rotation_euler = (0.0, 0.0, 0.0)
        # Hips translation in bone local space (since Hips points up along +Z in Blender, local Y is up!)
        pb["Hips"].location = hips_loc
        pb["Hips"].keyframe_insert(data_path="location", frame=frame)
        for name, (rx, ry, rz) in bone_rots.items():
            pb[name].rotation_euler = (rx, ry, rz)
        for b in pb:
            b.keyframe_insert(data_path="rotation_euler", frame=frame)

    def make_action(name, total_frames, eval_fn):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        # Sample smoothly at regular keyframes (0..total_frames inclusive for seamless looping)
        step = 4 if total_frames >= 32 else 3
        frames = list(range(0, total_frames, step)) + [total_frames]
        for fr in frames:
            t = (fr / total_frames) * math.tau
            rots, hloc = eval_fn(t)
            if adjust:
                rots, hloc = adjust(name, t, rots, hloc)
            key_pose(fr, rots, hloc)
        # Push into an NLA track so glTF exporter exports ALL 4 clips cleanly!
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, act)
        strip.action_frame_start = 0
        strip.action_frame_end = total_frames
        arm_obj.animation_data.action = None
        return act

    # Note on bone local axes (vertical bones pointing along Blender +Z / glTF +Y):
    #   +X rotation pitches forward/back (in Blender bone local space for +Z bone: +rx pitches toward -Y = glTF +Z forward!)
    #   Wait: verify direction: bone pointing +Z with roll=0 has local X = world +X, local Y = world +Z, local Z = world -Y (= glTF +Z).
    #   By right-hand rule around local +X: positive rotation swings local +Y toward local +Z (world -Y = glTF +Z forward!).
    #   For legs pointing DOWN (-Z), local Y = -Z, local Z = +Y (glTF -Z backward):
    #   Positive rx swings foot toward glTF -Z (backward); negative rx swings thigh/leg FORWARD (+Z)!

    def idle_fn(t):
        br = math.sin(t)
        sw = math.sin(t * 0.5)
        rots = {
            "Spine": (0.015 * br, 0.0, 0.015 * sw),
            "Chest": (-0.025 * br, 0.0, -0.01 * sw),
            "Head": (0.02 * br, 0.06 * sw, 0.0),
            "UpperArm.L": (0.04 + 0.02 * br, 0.0, 0.11 + 0.015 * br),
            "Forearm.L": (-0.18 - 0.03 * br, 0.0, 0.0),
            "UpperArm.R": (-0.03 - 0.02 * br, 0.0, -0.11 - 0.015 * br),
            "Forearm.R": (-0.22 + 0.03 * br, 0.0, 0.0),
            "Thigh.L": (-0.02, 0.0, -0.02),
            "Thigh.R": (0.02, 0.0, 0.02),
        }
        return rots, (0.0, 0.006 * br, 0.0)

    def walk_fn(t):
        s = math.sin(t)
        c = math.cos(t)
        bob = abs(c) * 0.028 - 0.014
        rots = {
            "Hips": (0.04, 0.07 * s, 0.03 * s),
            "Spine": (0.03, -0.05 * s, -0.02 * s),
            "Chest": (0.02, -0.06 * s, 0.0),
            "Head": (-0.03, 0.04 * s, 0.0),
            "Thigh.L": (-0.42 * s, 0.0, 0.0),
            "Shin.L": (max(0.0, c) * 0.58 + 0.05, 0.0, 0.0),
            "Foot.L": (-0.12 * s, 0.0, 0.0),
            "Thigh.R": (0.42 * s, 0.0, 0.0),
            "Shin.R": (max(0.0, -c) * 0.58 + 0.05, 0.0, 0.0),
            "Foot.R": (0.12 * s, 0.0, 0.0),
            "UpperArm.L": (0.34 * s, 0.0, 0.10),
            "Forearm.L": (-0.28 - max(0.0, -s) * 0.25, 0.0, 0.0),
            "UpperArm.R": (-0.34 * s, 0.0, -0.10),
            "Forearm.R": (-0.28 - max(0.0, s) * 0.25, 0.0, 0.0),
        }
        return rots, (0.0, bob, 0.0)

    def run_fn(t):
        s = math.sin(t)
        c = math.cos(t)
        bob = abs(c) * 0.055 - 0.030
        rots = {
            "Hips": (0.14, 0.12 * s, 0.04 * s),
            "Spine": (0.10, -0.08 * s, -0.03 * s),
            "Chest": (0.08, -0.10 * s, 0.0),
            "Head": (-0.16, 0.06 * s, 0.0),
            "Thigh.L": (-0.82 * s - 0.12, 0.0, 0.0),
            "Shin.L": (max(0.0, c) * 1.18 + 0.14, 0.0, 0.0),
            "Foot.L": (-0.20 * s, 0.0, 0.0),
            "Thigh.R": (0.82 * s - 0.12, 0.0, 0.0),
            "Shin.R": (max(0.0, -c) * 1.18 + 0.14, 0.0, 0.0),
            "Foot.R": (0.20 * s, 0.0, 0.0),
            "UpperArm.L": (0.72 * s + 0.08, 0.0, 0.14),
            "Forearm.L": (-1.15 - 0.22 * max(0.0, -s), 0.0, 0.0),
            "UpperArm.R": (-0.72 * s + 0.08, 0.0, -0.14),
            "Forearm.R": (-1.15 - 0.22 * max(0.0, s), 0.0, 0.0),
        }
        return rots, (0.0, bob, 0.0)

    def sit_fn(t):
        br = math.sin(t)
        rots = {
            "Hips": (-0.06, 0.0, 0.0),
            "Spine": (0.04 + 0.015 * br, 0.0, 0.0),
            "Chest": (0.02 - 0.02 * br, 0.0, 0.0),
            "Head": (0.04 * br, 0.05 * math.sin(t * 0.5), 0.0),
            "Thigh.L": (-1.52, 0.0, -0.06),
            "Shin.L": (1.48, 0.0, 0.0),
            "Foot.L": (0.04, 0.0, 0.0),
            "Thigh.R": (-1.52, 0.0, 0.06),
            "Shin.R": (1.48, 0.0, 0.0),
            "Foot.R": (0.04, 0.0, 0.0),
            "UpperArm.L": (-0.36 + 0.02 * br, 0.0, 0.16),
            "Forearm.L": (-0.72, 0.0, -0.18),
            "UpperArm.R": (-0.36 + 0.02 * br, 0.0, -0.16),
            "Forearm.R": (-0.72, 0.0, 0.18),
        }
        return rots, (0.0, -0.40, 0.0)

    actions = [
        make_action("Idle", 72, idle_fn),
        make_action("Walk", 30, walk_fn),
        make_action("Run", 20, run_fn),
        make_action("Sit", 60, sit_fn),
    ]
    bpy.ops.object.mode_set(mode="OBJECT")
    return actions


def build_humanoid():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm_obj = create_armature()
    meshes = build_modular_meshes(arm_obj)
    actions = create_animation_clips(arm_obj)
    return arm_obj, meshes, actions


def export_humanoid(arm_obj, meshes, actions, out_path, stats_path):
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(stats_path)), exist_ok=True)

    keep = [arm_obj] + meshes
    for o in bpy.data.objects:
        o.select_set(o in keep)

    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out_path),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=False,
        export_normals=True,
        export_vertex_color="MATERIAL",
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_draco_mesh_compression_enable=False,
        # Only the foundation bodies have a shape key (Blink); its normals barely change, so they are left out.
        export_morph_normal=False,
    )

    with open(out_path, "rb") as f:
        raw = f.read()
    sha256 = hashlib.sha256(raw).hexdigest()

    per_mesh = {o.name: len(o.data.polygons) for o in meshes}
    total_tris = sum(per_mesh.values())
    total_verts = sum(len(o.data.vertices) for o in meshes)

    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for o in meshes:
        for v in o.data.vertices:
            gx, gy, gz = v.co.x, v.co.z, -v.co.y
            mn[0] = min(mn[0], gx); mx[0] = max(mx[0], gx)
            mn[1] = min(mn[1], gy); mx[1] = max(mx[1], gy)
            mn[2] = min(mn[2], gz); mx[2] = max(mx[2], gz)

    stats = {
        "asset": os.path.basename(out_path),
        "blender_version": bpy.app.version_string,
        "bytes": len(raw),
        "sha256": sha256,
        "bones": len(BONE_DEFS),
        "meshes": len(meshes),
        "triangles": total_tris,
        "triangles_by_mesh": per_mesh,
        "vertices": total_verts,
        "animations": [a.name for a in actions],
        "bounds_gltf_m": {
            "x": [round(mn[0], 3), round(mx[0], 3)],
            "y": [round(mn[1], 3), round(mx[1], 3)],
            "z": [round(mn[2], 3), round(mx[2], 3)],
        },
        "budgets": {
            "max_bytes": 200000,
            "max_triangles": 5000,
            "max_meshes": 5,
        },
    }
    with open(stats_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(stats, f, indent=2)
        f.write("\n")
    return stats


def render_pose_previews(arm_obj, meshes, actions, out_dir):
    """Render 4 studio pose previews (Idle, Walk, Run, Sit) with coastal Riviera outfit colors."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = "AgX"

    # Tint TopGarment & BottomGarment for preview
    tints = {"TopGarment": 0x2B5C8F, "BottomGarment": 0xD2C3A8}
    for o in meshes:
        if o.name in tints and o.data.materials:
            nt = o.data.materials[0].node_tree
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            vc = next((n for n in nt.nodes if n.type == "VERTEX_COLOR"), None)
            if bsdf and vc:
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 1.0
                mix.inputs["B"].default_value = hex_rgba_linear(tints[o.name])
                nt.links.new(vc.outputs["Color"], mix.inputs["A"])
                nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    world = bpy.data.worlds.new("CharWorld")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.16, 0.19, 0.24, 1.0)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.1

    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0.0, 0.0, 0.0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_mat("CharFloor", 0x2E333A, rough=0.65))

    def add_light(name, loc, rot_deg, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
        bpy.context.collection.objects.link(lo)

    add_light("Key", (2.2, -2.6, 2.8), (52, 0, 36), 340, 2.2, (1.0, 0.97, 0.93))
    add_light("Fill", (-2.6, -1.8, 2.1), (62, 0, -52), 180, 2.4, (0.85, 0.92, 1.0))
    add_light("Rim", (0.0, 2.8, 2.5), (-52, 0, 180), 240, 2.4, (0.95, 0.97, 1.0))

    cam_d = bpy.data.cameras.new("CharCam")
    cam_d.lens = 52.0
    cam = bpy.data.objects.new("CharCam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.location = to_bl(1.45, 1.15, 2.35)
    cam.rotation_euler = (to_bl(0.0, 0.88, 0.0) - cam.location).to_track_quat("-Z", "Y").to_euler()

    # Clear NLA tracks and play each action at its signature pose frame
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)

    pose_frames = {"Idle": 18, "Walk": 8, "Run": 5, "Sit": 15}
    for act in actions:
        arm_obj.animation_data.action = act
        scene.frame_set(pose_frames.get(act.name, 0))
        bpy.context.view_layer.update()
        scene.render.filepath = os.path.abspath(os.path.join(out_dir, f"humanoid_{act.name.lower()}.png"))
        bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    arm, meshes, actions = build_humanoid()
    stats = export_humanoid(arm, meshes, actions, args.out, args.stats)
    if args.verify_deterministic:
        sha1 = stats["sha256"]
        arm2, meshes2, actions2 = build_humanoid()
        stats2 = export_humanoid(arm2, meshes2, actions2, args.out, args.stats)
        if stats2["sha256"] != sha1:
            raise RuntimeError(f"Non-deterministic humanoid GLB: {sha1} != {stats2['sha256']}")
        arm, meshes, actions, stats = arm2, meshes2, actions2, stats2

    if stats["bytes"] > stats["budgets"]["max_bytes"]:
        raise RuntimeError(f"Humanoid exceeds byte budget: {stats['bytes']}")
    if stats["triangles"] > stats["budgets"]["max_triangles"]:
        raise RuntimeError(f"Humanoid exceeds triangle budget: {stats['triangles']}")

    if args.renders:
        render_pose_previews(arm, meshes, actions, args.renders)

    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
