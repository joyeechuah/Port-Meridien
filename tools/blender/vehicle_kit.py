"""Reusable deterministic Blender 5.3 vehicle generation kit for Port Meridien.

Design constraints:
  - glTF 2.0 binary (.glb) with KHR_mesh_quantization, no Draco/meshopt/WASM (strict CSP & three.js r128).
  - Budget per vehicle: <= 5,000 triangles, <= 200 KB, exactly 3 meshes:
      1. Body   (dynamic paint tintable via material.color, baked vertex-color AO)
      2. Trim   (shared 16x1 metallicRoughness + 16x1 emissive palettes, vertex colors)
      3. Glass  (smooth tinted transparent greenhouse glass)
  - Coordinate convention: metres, glTF Y-up, nose toward +Z, port (driver left) +X,
    road plane at y = 0. Blender's glTF exporter maps Blender (X, Y, Z) -> glTF (X, Z, -Y)
    when export_yup=True, so all kit helpers accept glTF (gx, gy, gz) and emit (gx, -gz, gy).
  - Byte-for-byte deterministic: purely parametric bmesh construction (no random
    seeds, no non-deterministic boolean/bevel face ordering).
"""

import hashlib
import json
import math
import os
import struct
import zlib

import bpy
import bmesh
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree
from glb_quantize import quantize

# Standardized 16-slot material palette shared across all Port Meridien vehicles
SLOT_PAINT = 0       # Gloss body paint (r=0.25, m=0.36)
SLOT_TRIM_BLK = 1    # Satin black window surrounds, pillars, wheel-well liners
SLOT_CARBON = 2      # Dark aero carbon / splitter / side skirts / diffuser
SLOT_CHROME = 3      # Bright chrome / brushed metal grille frame & accents
SLOT_GRILLE = 4      # Dark metallic grille mesh / vents
SLOT_LAMP_DARK = 5   # Smoked lamp reflector housing
SLOT_DRL = 6         # Warm-white LED DRL / headlamp core (emissive)
SLOT_AMBER = 7       # Amber turn-signal / marker lamp (emissive)
SLOT_TAIL = 8        # Ruby LED taillight bar (emissive)
SLOT_REVERSE = 9     # White reverse lamp strip (emissive)
SLOT_INT_DARK = 10   # Interior charcoal dash / console / steering wheel
SLOT_INT_SEAT = 11   # Interior contoured seat leather
SLOT_LIVERY_BLU = 12 # Police / civic stripe accent
SLOT_COP_RED = 13    # Police lightbar red lens (emissive)
SLOT_COP_BLUE = 14   # Police lightbar blue lens (emissive)
SLOT_RUBBER = 15     # Matte rubber / skid plate / step bumper


UNDERSIDE = 0x1C1E20   # the paint's colour is multiplied by it: near black whatever the car's colour


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(e0, e1, x):
    if e0 == e1:
        return 0.0 if x < e0 else 1.0
    t = clamp((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba_linear(hex_val, ao=1.0):
    r = srgb_to_linear(((hex_val >> 16) & 0xFF) / 255.0) * ao
    g = srgb_to_linear(((hex_val >> 8) & 0xFF) / 255.0) * ao
    b = srgb_to_linear((hex_val & 0xFF) / 255.0) * ao
    return (r, g, b, 1.0)


def to_bl(gx, gy, gz):
    """Map glTF Y-up (+Z forward, +X left) to Blender Z-up before export_yup."""
    return Vector((gx, -gz, gy))


def slot_u(slot_index):
    return (slot_index + 0.5) / 16.0


def make_png_16x1(pixels_rgba):
    """Create a deterministic 16x1 RGBA PNG in memory with zero external deps."""
    w, h = 16, 1
    assert len(pixels_rgba) == w
    raw = bytearray([0])
    for r, g, b, a in pixels_rgba:
        raw.extend((r, g, b, a))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def load_packed_image(name, png_bytes, non_color=False):
    tmp_path = os.path.join(bpy.app.tempdir, f"pm_veh_{name}.png")
    with open(tmp_path, "wb") as f:
        f.write(png_bytes)
    img = bpy.data.images.load(tmp_path)
    img.name = name
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pack()
    try:
        os.remove(tmp_path)
    except OSError:
        pass
    return img


def build_shared_materials(prefix="Vehicle"):
    """Build the 3 standardized PBR materials matching js/cars.js carGlbWarm()."""
    mr = [(255, 128, 128, 255)] * 16
    em = [(0, 0, 0, 255)] * 16

    def set_mr(slot, rough, metal):
        mr[slot] = (255, int(round(rough * 255)), int(round(metal * 255)), 255)

    set_mr(SLOT_PAINT, 0.25, 0.36)
    set_mr(SLOT_TRIM_BLK, 0.46, 0.06)
    set_mr(SLOT_CARBON, 0.34, 0.14)
    set_mr(SLOT_CHROME, 0.24, 0.65)
    set_mr(SLOT_GRILLE, 0.38, 0.68)
    set_mr(SLOT_LAMP_DARK, 0.10, 0.35)
    set_mr(SLOT_DRL, 0.10, 0.15)
    set_mr(SLOT_AMBER, 0.14, 0.15)
    set_mr(SLOT_TAIL, 0.12, 0.15)
    set_mr(SLOT_REVERSE, 0.14, 0.15)
    set_mr(SLOT_INT_DARK, 0.76, 0.03)
    set_mr(SLOT_INT_SEAT, 0.72, 0.04)
    set_mr(SLOT_LIVERY_BLU, 0.28, 0.22)
    set_mr(SLOT_COP_RED, 0.10, 0.15)
    set_mr(SLOT_COP_BLUE, 0.10, 0.15)
    set_mr(SLOT_RUBBER, 0.82, 0.02)

    em[SLOT_DRL] = (255, 243, 220, 255)
    em[SLOT_AMBER] = (255, 154, 24, 255)
    em[SLOT_TAIL] = (230, 30, 20, 255)
    em[SLOT_REVERSE] = (220, 232, 248, 255)
    em[SLOT_COP_RED] = (255, 32, 32, 255)
    em[SLOT_COP_BLUE] = (30, 112, 255, 255)

    mr_img = load_packed_image(f"{prefix}_mr", make_png_16x1(mr), non_color=True)
    em_img = load_packed_image(f"{prefix}_em", make_png_16x1(em), non_color=False)

    def make_mat(name, use_vcol=True, use_emissive=False, base_color=(1, 1, 1, 1), alpha=1.0, rough=0.2, metal=0.5):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        if use_vcol:
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = base_color

        if alpha < 1.0:
            bsdf.inputs["Roughness"].default_value = rough
            bsdf.inputs["Metallic"].default_value = metal
            bsdf.inputs["Alpha"].default_value = alpha
            m.blend_method = "BLEND"
        else:
            tex_mr = nt.nodes.new("ShaderNodeTexImage")
            tex_mr.image = mr_img
            tex_mr.interpolation = "Closest"
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(tex_mr.outputs["Color"], sep.inputs["Color"])
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
            nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

            if use_emissive:
                tex_em = nt.nodes.new("ShaderNodeTexImage")
                tex_em.image = em_img
                tex_em.interpolation = "Closest"
                nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 1.0
        return m

    mat_body = make_mat(f"{prefix}BodyMat", use_vcol=True, use_emissive=False)
    mat_trim = make_mat(f"{prefix}TrimMat", use_vcol=True, use_emissive=True)
    mat_glass = make_mat(
        f"{prefix}GlassMat",
        use_vcol=False,
        base_color=(0.05, 0.08, 0.11, 1.0),
        alpha=0.56,
        rough=0.05,
        metal=0.18,
    )
    return mat_body, mat_trim, mat_glass


def sample_section_xy(section_fn, z, y_target):
    """Find outer +X surface coordinate on section_fn(z) at height y_target (between sill and beltline)."""
    pts = section_fn(z)
    # Outer flank runs from index 1 (sill inner) up to index -2 (deck edge)
    flank = pts[1:-1]
    best_x = flank[0][0]
    for i in range(len(flank) - 1):
        x0, y0 = flank[i]
        x1, y1 = flank[i + 1]
        if (y0 <= y_target <= y1) or (y1 <= y_target <= y0):
            t = 0.0 if abs(y1 - y0) < 1e-6 else clamp((y_target - y0) / (y1 - y0), 0.0, 1.0)
            best_x = max(best_x, lerp(x0, x1, t))
    if y_target >= flank[-1][1]:
        return flank[-1][0]
    if y_target <= flank[0][1]:
        return flank[0][0]
    return best_x


class MeshBuilder:
    """Wrapper around bmesh with deterministic glTF-space automotive geometry helpers."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.col = self.bm.loops.layers.float_color.new("Col")
        self.lit = self.bm.verts.layers.float_vector.new("lit")   # the normal to shade a corner by; none: worked out

    def _paint_face(self, face, u_slot, rgba, smooth=True):
        face.smooth = smooth
        u = slot_u(u_slot)
        for lp in face.loops:
            lp[self.uv].uv = (u, 0.5)
            lp[self.col] = rgba

    def add_symmetric_loft(
        self,
        zs,
        section_fn,
        u_slot=SLOT_PAINT,
        base_hex=0xFFFFFF,
        cap_ends=True,
        ao_fn=None,
        smooth=True,
        bonnet=None,
        round_ends=False,
        underside=False,
    ):
        """Build a closed symmetric loft around X=0 from half-sections [(x>=0, y), ...]."""
        rings = []
        # Roll the outer edges into the bumper without moving the centre
        # of the fascia, where the plate and lamps are anchored.
        stations = [(z, 0.0) for z in zs]
        if round_ends:
            bevel = [(0.0, 1.0), (0.009, 0.38), (0.032, 0.0)]
            stations[:1] = [(zs[0] + inset, roll) for inset, roll in bevel]
            stations[-1:] = [(zs[-1] - inset, roll) for inset, roll in reversed(bevel)]
        for z, roll in stations:
            half = section_fn(z)
            if roll:
                centre = (half[0][1] + half[-1][1]) / 2
                half = [(x * (1 - 0.048 * roll), lerp(y, centre, 0.15 * roll)) for x, y in half]
            if bonnet:
                # Press a shoulder into the actual skin, fading out at both ends.
                # Keep the same ring size through the deck and under the cabin.
                start, end = bonnet
                t = clamp((z - start) / (end - start), 0.0, 1.0)
                (x1, y1), (x0, y0) = half[-3:-1]
                shoulder = lerp(0.38, 0.72, t)
                crown = 0.034 * math.sin(math.pi * t)
                half.insert(-2, (lerp(x0, x1, shoulder), lerp(y0, y1, shoulder) + crown))
            full = list(half)
            for x, y in reversed(half[1:-1]):
                full.append((-x, y))
            ring_verts = []
            for idx, (x, y) in enumerate(full):
                v = self.bm.verts.new(to_bl(x, y, z))
                ring_verts.append((v, x, y, z, idx))
            rings.append(ring_verts)

        n = len(rings[0])
        u = slot_u(u_slot)
        for r in range(len(rings) - 1):
            ra = rings[r]
            rb = rings[r + 1]
            for i in range(n):
                ni = (i + 1) % n
                # the floor, and the roof of each wheel opening: bright paint showed between the tyre and the arch
                under = underside and (i < 2 or i >= n - 2)
                v0 = ra[i][0]
                v1 = ra[ni][0]
                v2 = rb[ni][0]
                v3 = rb[i][0]
                try:
                    f = self.bm.faces.new((v0, v1, v2, v3))
                    f.smooth = smooth
                    for lp in f.loops:
                        co = lp.vert.co
                        gx, gy, gz = co.x, co.z, -co.y
                        ao = ao_fn(gx, gy, gz) if ao_fn else clamp(0.68 + 0.32 * smoothstep(0.18, 1.05, gy), 0.68, 1.0)
                        lp[self.col] = hex_rgba_linear(UNDERSIDE if under else base_hex, ao)
                        lp[self.uv].uv = (slot_u(SLOT_RUBBER) if under else u, 0.5)
                except ValueError:
                    pass

        if cap_ends:
            for end_idx, rev in ((0, True), (-1, False)):
                ring = rings[end_idx]
                z_end = ring[0][3]
                cy = sum(p[2] for p in ring) / len(ring)
                vc = self.bm.verts.new(to_bl(0.0, cy, z_end))
                for i in range(n):
                    ni = (i + 1) % n
                    v0 = ring[i][0]
                    v1 = ring[ni][0]
                    verts = (vc, v1, v0) if rev else (vc, v0, v1)
                    try:
                        f = self.bm.faces.new(verts)
                        f.smooth = False
                        for lp in f.loops:
                            co = lp.vert.co
                            gx, gy, gz = co.x, co.z, -co.y
                            ao = ao_fn(gx, gy, gz) if ao_fn else 0.86
                            lp[self.col] = hex_rgba_linear(base_hex, ao)
                            lp[self.uv].uv = (u, 0.5)
                    except ValueError:
                        pass

    def add_open_loft(self, rings_xyz, u_slot, color_hex, ao=1.0, smooth=True, closed_ring=False, double_sided=False):
        """Loft between explicit lists of 3D glTF points [(x, y, z), ...]."""
        v_rings = [[self.bm.verts.new(to_bl(x, y, z)) for (x, y, z) in ring] for ring in rings_xyz]
        rgba = hex_rgba_linear(color_hex, ao)
        n = len(v_rings[0])
        count = n if closed_ring else n - 1
        for r in range(len(v_rings) - 1):
            ra, rb = v_rings[r], v_rings[r + 1]
            for i in range(count):
                ni = (i + 1) % n
                try:
                    f = self.bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
                    self._paint_face(f, u_slot, rgba, smooth=smooth)
                except ValueError:
                    pass
                if double_sided:
                    try:
                        f2 = self.bm.faces.new((ra[i], rb[i], rb[ni], ra[ni]))
                        self._paint_face(f2, u_slot, rgba, smooth=smooth)
                    except ValueError:
                        pass

    def add_tube_loft(self, rings_xyz, u_slot, color_hex, ao=1.0, smooth=True, cap_start=True, cap_end=True):
        """Closed-ring tube loft with optional end caps."""
        v_rings = [[self.bm.verts.new(to_bl(x, y, z)) for (x, y, z) in ring] for ring in rings_xyz]
        rgba = hex_rgba_linear(color_hex, ao)
        n = len(v_rings[0])
        for r in range(len(v_rings) - 1):
            ra, rb = v_rings[r], v_rings[r + 1]
            for i in range(n):
                ni = (i + 1) % n
                try:
                    f = self.bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
                    self._paint_face(f, u_slot, rgba, smooth=smooth)
                except ValueError:
                    pass
        if cap_start and n >= 3:
            try:
                f = self.bm.faces.new(list(reversed(v_rings[0])))
                self._paint_face(f, u_slot, rgba, smooth=False)
            except ValueError:
                pass
        if cap_end and n >= 3:
            try:
                f = self.bm.faces.new(v_rings[-1])
                self._paint_face(f, u_slot, rgba, smooth=False)
            except ValueError:
                pass

    def add_box(self, cx, cy, cz, sx, sy, sz, u_slot, color_hex, rot_x=0.0, rot_y=0.0, rot_z=0.0, ao=1.0, smooth=False):
        """Add an oriented box in glTF space."""
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        corners = [
            (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
            (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
        ]
        cxr, sxr = math.cos(rot_x), math.sin(rot_x)
        cyr, syr = math.cos(rot_y), math.sin(rot_y)
        czr, szr = math.cos(rot_z), math.sin(rot_z)
        verts = []
        for lx, ly, lz in corners:
            x0 = lx * czr - ly * szr
            y0 = lx * szr + ly * czr
            y1 = y0 * cxr - lz * sxr
            z1 = y0 * sxr + lz * cxr
            x2 = x0 * cyr + z1 * syr
            z2 = -x0 * syr + z1 * cyr
            verts.append(self.bm.verts.new(to_bl(cx + x2, cy + y1, cz + z2)))
        quads = [
            (0, 3, 2, 1), (4, 5, 6, 7),
            (0, 1, 5, 4), (2, 3, 7, 6),
            (0, 4, 7, 3), (1, 2, 6, 5),
        ]
        rgba = hex_rgba_linear(color_hex, ao)
        for q in quads:
            f = self.bm.faces.new([verts[i] for i in q])
            self._paint_face(f, u_slot, rgba, smooth=smooth)

    def add_tapered_box(self, p0, p1, w0, h0, w1, h1, u_slot, color_hex, ao=1.0, smooth=False):
        """Connect two rectangular cross-sections centered at glTF p0 -> p1."""
        x0, y0, z0 = p0
        x1, y1, z1 = p1
        d = Vector((x1 - x0, y1 - y0, z1 - z0))
        if d.length < 1e-6:
            return
        fwd = d.normalized()
        up_ref = Vector((0.0, 1.0, 0.0)) if abs(fwd.y) < 0.92 else Vector((0.0, 0.0, 1.0))
        right = up_ref.cross(fwd).normalized()
        up = fwd.cross(right).normalized()

        def ring(p, hw, hh):
            pv = Vector(p)
            return [
                tuple(pv - right * hw - up * hh),
                tuple(pv + right * hw - up * hh),
                tuple(pv + right * hw + up * hh),
                tuple(pv - right * hw + up * hh),
            ]

        self.add_tube_loft([ring(p0, w0 * 0.5, h0 * 0.5), ring(p1, w1 * 0.5, h1 * 0.5)], u_slot, color_hex, ao=ao, smooth=smooth)

    def add_curved_ribbon(self, pts_xyz, thickness_y, thickness_z, u_slot, color_hex, ao=1.0, smooth=True):
        """Sweep a rectangular bar along a 3D curve (DRLs, taillights, chrome moldings)."""
        # A rail running along Z needs its section in XY, not parallel to its path.
        dx, dz = pts_xyz[-1][0] - pts_xyz[0][0], pts_xyz[-1][2] - pts_xyz[0][2]
        length = math.hypot(dx, dz)
        rings = []
        for x, y, z in pts_xyz:
            rings.append([(x + a * dz / length, y + b, z - a * dx / length)
                          for a, b in [(-thickness_z/2, -thickness_y/2), (thickness_z/2, -thickness_y/2),
                                       (thickness_z/2, thickness_y/2), (-thickness_z/2, thickness_y/2)]])
        self.add_tube_loft(rings, u_slot, color_hex, ao=ao, smooth=smooth)

    def wrap_onto(self, body):
        """Measure lamps, grilles and bumpers off the finished body shell, as it is really faceted."""
        body.bm.normal_update()   # faces made by hand have no normal until asked
        self.body, self.skin, self.body_tris = body, {}, {}
        body.bm.verts.index_update()
        body.bm.verts.ensure_lookup_table()
        # in triangles, split as to_object will split them: a bent quad cut along its other diagonal stands off this one
        whole = body.bm.copy()
        made_of = whole.faces.layers.int.new("made_of")
        for k, f in enumerate(whole.faces):
            f[made_of] = k
        bmesh.ops.triangulate(whole, faces=whole.faces[:])
        self.hull = BVHTree.FromBMesh(whole)
        for f in whole.faces:
            self.body_tris.setdefault(f[made_of], []).append([body.bm.verts[v.index] for v in f.verts])
        whole.free()

    def on_hull(self, x, y, sign, pad):
        """The point of the body straight ahead of (x, y), seen from the front (sign 1) or the rear (-1), pad metres
        out from the skin. Below or beside the body it takes the nearest skin above or towards the middle."""
        for k in range(24):
            px, py = x * (1 - 0.012 * k), y + 0.012 * k
            hit, normal, _, _ = self.hull.ray_cast(Vector(to_bl(px, py, sign * 4.0)), Vector(to_bl(0, 0, -sign)))
            if hit:
                gx, gz = hit.x, -hit.y
                nx, nz = normal.x, -normal.y
                if nz * sign < 0:
                    nx, nz = -nx, -nz
                size = max(1e-6, math.hypot(nx, nz))
                return gx + (x - px) + nx / size * pad, y, gz + nz / size * pad
        raise ValueError(f"no body at x {x}, y {y}")

    def _cap(self, points, towards, slot, color_hex, ao):
        """One flat face through these points, looking towards a direction."""
        verts = [Vector(to_bl(*q)) for q in points]
        if (verts[1] - verts[0]).cross(verts[-1] - verts[0]).dot(Vector(to_bl(*towards))) < 0:
            verts.reverse()
        self._paint_face(self.bm.faces.new([self.bm.verts.new(v) for v in verts]), slot, hex_rgba_linear(color_hex, ao), False)

    def glow(self, x, y, sign):
        """Where the game hangs a lamp's glow at night: just ahead of the lamp, one on each side."""
        z = round(self.on_hull(x, y, sign, 0.030)[2], 3)
        return [[x, y, z], [-x, y, z]]

    def plate(self, y, sign):
        """Where a number plate hangs at height y: just in front of everything behind its 46 x 10 cm. Call it last."""
        trees = [BVHTree.FromBMesh(m.bm) for m in (self, self.body)]
        out = []
        for i in range(13):
            for j in range(5):
                start = to_bl(lerp(-0.235, 0.235, i / 12), y + lerp(-0.052, 0.052, j / 4), sign * 4.0)
                for tree in trees:
                    hit = tree.ray_cast(start, to_bl(0, 0, -sign))[0]
                    if hit is not None:
                        out.append(-hit.y * sign)
        return [0.0, y, round(sign * (max(out) + 0.008), 3)]

    def _faced_loft(self, rings, outward, slot, color_hex, ao, smooth=True):
        """An open strip of quads whose faces look towards outward."""
        m = len(rings[0]) // 2
        a, b, d = Vector(rings[0][m - 1]), Vector(rings[0][m]), Vector(rings[1][m - 1])
        self.add_open_loft(rings if (b - a).cross(d - a).dot(Vector(outward)) > 0 else rings[::-1], slot, color_hex, ao, smooth)

    @staticmethod
    def _joints(fns, x0, x1, far=0.0015):
        """The fewest places to break a curved outline so that straight pieces keep within far metres of it."""
        keep, todo = [x0, x1], [(x0, x1)]
        while todo:
            a, b = todo.pop()
            worst, at = far, None
            for fn in fns:
                for k in range(1, 16):
                    off = abs(fn(lerp(a, b, k / 16)) - lerp(fn(a), fn(b), k / 16))
                    if off > worst:
                        worst, at = off, lerp(a, b, k / 16)
            if at is not None:
                keep.append(at)
                todo += [(a, at), (at, b)]
        return sorted(keep)

    @staticmethod
    def _bends(path, far=0.0008):
        """The fewest points of a path that keep straight pieces within far metres of all of it."""
        keep, todo = {0, len(path) - 1}, [(0, len(path) - 1)]
        while todo:
            a, b = todo.pop()
            worst, at, run = far, None, path[b] - path[a]
            for k in range(a + 1, b):
                t = clamp((path[k] - path[a]).dot(run) / max(1e-12, run.length_squared), 0.0, 1.0)
                off = (path[k] - path[a] - run * t).length
                if off > worst:
                    worst, at = off, k
            if at is not None:
                keep.add(at)
                todo += [(a, at), (at, b)]
        return sorted(keep)

    def _skin_faces(self, sign):
        """The body's faces that look forwards (sign 1) or back (-1): corners and their normals. Bent quads go in two."""
        if sign not in self.skin:
            faces = []
            for k, f in enumerate(self.body.bm.faces):
                if k not in self.body_tris:
                    break   # added to the body since
                loops = [v for v in f.verts]
                flat = len(loops) == 3 or max(abs((v.co - loops[0].co).dot(f.normal)) for v in loops) < 0.0008
                for part in [loops] if flat else self.body_tris[k]:
                    n = (part[1].co - part[0].co).cross(part[-1].co - part[0].co)
                    if n.y * -sign > 0.04 * n.length and n.length > 1e-9:
                        faces.append([(v.co.copy(), v.normal.copy()) for v in part])
            self.skin[sign] = faces
        return self.skin[sign]

    def add_fascia_band(self, xs, y_lo_fn, y_hi_fn, pad, depth_in, u_slot, color_hex, forward_sign=1.0, ao=1.0, smooth=True):
        """A lamp, grille or strip lying on the nose or the tail, between two heights from the first of xs to the last.
        It is cut out of the body's own faces and lifted pad metres off them, so it fits however the body bends. Its
        edge turns straight down into the skin: depth_in is how far, up to 8 mm. What lies 3 mm over another band, like a
        lens on its housing, needs no such edge: 0.
        """
        sign = 1.0 if forward_sign > 0 else -1.0
        ahead = Vector((0.0, -sign, 0.0))
        joints = self._joints((y_lo_fn, y_hi_fn), xs[0], xs[-1])
        points, pieces = {}, []

        def corner(co, normal):
            key = tuple(round(c * 5000) for c in co)
            if key not in points:
                points[key] = (co, normal.normalized())
            return key

        for x0, x1 in zip(joints, joints[1:]):
            lo0, lo1, hi0, hi1 = y_lo_fn(x0), y_lo_fn(x1), y_hi_fn(x0), y_hi_fn(x1)
            sides = (lambda c: c.x - x0, lambda c: x1 - c.x,
                     lambda c: c.z - lerp(lo0, lo1, (c.x - x0) / (x1 - x0)), lambda c: lerp(hi0, hi1, (c.x - x0) / (x1 - x0)) - c.z)
            for poly in self._skin_faces(sign):
                for side in sides:
                    kept = []
                    for (a, na), (b, nb) in zip(poly, poly[1:] + poly[:1]):
                        da, db = side(a), side(b)
                        if da >= 0:
                            kept.append((a, na))
                        if da * db < 0:
                            t = da / (da - db)
                            kept.append((a.lerp(b, t), na.lerp(nb, t)))
                    poly = kept
                    if len(poly) < 3:
                        break
                if len(poly) < 3:
                    continue
                middle = sum((c for c, _ in poly), Vector()) / len(poly)
                hit = self.hull.ray_cast(middle + ahead * 3.0, -ahead)[0]
                across = (poly[1][0] - poly[0][0]).cross(poly[2][0] - poly[0][0])
                if hit is None or abs((hit - middle).dot(across)) > 0.002 * across.length and (hit - middle).length > 0.003:
                    continue   # behind another part of the body
                keys = []
                for c, n in poly:
                    k = corner(c, n)
                    if k not in keys:
                        keys.append(k)
                if len(keys) > 2:
                    pieces.append(keys)
        if not pieces:
            raise ValueError(f"no body under the band from x {xs[0]} to {xs[-1]}")
        out = pad if callable(pad) else lambda x: pad
        top = {k: self.bm.verts.new(c + n * out(c.x)) for k, (c, n) in points.items() if any(k in piece for piece in pieces)}
        rgba, under, faces = hex_rgba_linear(color_hex, ao), {}, []
        for k, v in top.items():
            under[v] = points[k]
            v[self.lit] = points[k][1]   # shaded like the body under it
        for keys in pieces:
            try:
                faces.append(self.bm.faces.new([top[k] for k in keys]))
            except ValueError:
                continue
        foot = {}

        def buried(v):
            if v not in foot:
                c, n = under[v]
                foot[v] = (self.bm.verts.new(v.co), self.bm.verts.new(c - n * min(depth_in, 0.008)))
                foot[v][0][self.lit] = foot[v][1][self.lit] = n
            return foot[v]

        after = {l.vert: l.link_loop_next.vert for f in faces for l in f.loops if len(l.edge.link_faces) == 1}
        rim = []
        while after and depth_in:   # the rim runs straight past the points where the edge does not bend
            path = [min(after, key=lambda v: tuple(v.co))]
            while path[-1] in after:
                path.append(after.pop(path[-1]))
            half = max(range(len(path)), key=lambda k: (path[k].co - path[0].co).length)
            joints = [k + base for part, base in ((path[:half + 1], 0), (path[half:], half)) for k in self._bends([v.co for v in part])]
            if len(set(joints)) > 3:
                rim += [(path[a], path[b]) for a, b in zip(joints, joints[1:]) if a != b]
        for f in faces:
            self._paint_face(f, u_slot, rgba, smooth)
        for a, b in rim:
            (a0, a1), (b0, b1) = buried(a), buried(b)
            self._paint_face(self.bm.faces.new([b0, a0, a1, b1]), u_slot, rgba, True)

    def add_side_band(self, side, zs, y_lo_fn, y_hi_fn, pad, u_slot, color_hex, ao=1.0, smooth=True):
        """A flush strip or panel on the flank, following the skin's bulge between its lower and upper edges."""
        s = 1.0 if side > 0 else -1.0
        tall = max(y_hi_fn(z) - y_lo_fn(z) for z in zs)
        rows = 1 + (tall > 0.05) + (tall > 0.16)
        rings = []
        for z in zs:
            yl, yh = y_lo_fn(z), y_hi_fn(z)
            face = []
            for i in range(rows + 1):
                y = lerp(yl, yh, i / rows)
                hit, _, _, _ = self.hull.ray_cast(Vector(to_bl(s * 2.0, y, z)), Vector(to_bl(-s, 0, 0)))
                face.append((hit.x + s * pad, y, z))
            rings.append([(face[0][0] - s * (pad + 0.02), yl, z), *face, (face[-1][0] - s * (pad + 0.02), yh, z)])
        a, b, d = Vector(rings[0][1]), Vector(rings[0][2]), Vector(rings[1][1])
        if (b - a).cross(d - a).dot(Vector((s, 0, 0))) < 0:
            rings = rings[::-1]
        self.add_open_loft(rings, u_slot, color_hex, ao, smooth)
        for end, other in ((rings[0], rings[-1]), (rings[-1], rings[0])):
            self._cap(end, (0, 0, end[0][2] - other[0][2]), u_slot, color_hex, ao)

    def add_bumper(self, sign, arch_z, y_ref, levels, u_slot, color_hex, ao=0.80, strips=()):
        """A lower bumper that follows the car's own outline round both corners to the wheel arches.
        arch_z: where the wheel opening ends. levels: (height, how far out from the body's outline at y_ref), top first.
        strips: (from angle, to angle, low, high, slot, colour) laid on it, in degrees from the middle."""
        origin = Vector(to_bl(0, y_ref, sign * (arch_z + 0.012)))

        def outline(deg):
            a = math.radians(deg)
            hit, _, _, _ = self.hull.ray_cast(origin, Vector(to_bl(math.sin(a), 0, sign * math.cos(a))))
            return hit.x, -hit.y

        def plan(deg):
            # (past 90 degrees lies the wheel opening)
            (x0, z0), (x1, z1), (x, z) = outline(max(-90, deg - 1.5)), outline(min(90, deg + 1.5)), outline(deg)
            nx, nz = (z0 - z1), (x1 - x0)
            if nx * math.sin(math.radians(deg)) + nz * sign * math.cos(math.radians(deg)) < 0:
                nx, nz = -nx, -nz
            size = math.hypot(nx, nz)
            return x, z, nx / size, nz / size

        def out_at(y):
            for (ya, oa), (yb, ob) in zip(levels, levels[1:]):
                if yb <= y <= ya:
                    return lerp(ob, oa, (y - yb) / max(1e-6, ya - yb))
            return levels[0][1]

        half = [0]
        for d1 in (18, 34, 46, 55, 62, 69, 77, 90):
            d0 = half[-1]
            (x0, z0), (x1, z1) = outline(d0), outline(d1)
            far, at = 0.004, None
            for k in range(1, 12):
                x, z = outline(lerp(d0, d1, k / 12))
                bulge = abs((x - x0) * (z1 - z0) - (z - z0) * (x1 - x0)) / math.hypot(x1 - x0, z1 - z0)
                if bulge > far:
                    far, at = bulge, lerp(d0, d1, k / 12)
            half += [d1] if at is None else [at, d1]
        angles = [-d for d in half[:0:-1]] + half
        rings = []
        splitter, shelf = max(o for _, o in levels) > 0.02, []
        for deg in angles:
            x, z, nx, nz = plan(deg)
            # a splitter runs back into the car before the wheel, and a shelf closes its top where the nose falls away
            # behind it: it was a plank in front of the car, with a sharp end beside the tyre
            flush = 1.0 - smoothstep(52, 84, abs(deg))
            ring = [(x + nx * o, y, z + nz * o) for y, o in ((y, min(o + 0.004 * (k == 0), 0.010) + max(0.0, o - 0.010) * flush) for k, (y, o) in enumerate(levels))]
            if splitter:
                shelf.append([(x - nx * 0.11, levels[0][0] - 0.006, z - nz * 0.11), ring[0]])
            ring.append((x - nx * 0.16, levels[-1][0] + 0.004, z - nz * 0.16))
            rings.append(ring)
        mid = len(half) - 1
        a, b, d = Vector(rings[mid][0]), Vector(rings[mid][1]), Vector(rings[mid + 1][0])
        flip = (b - a).cross(d - a).dot(Vector((0, 0, sign))) < 0
        self.add_open_loft(rings[::-1] if flip else rings, u_slot, color_hex, ao, smooth=False)
        if splitter:   # matt as well: where it lies on the paint, its thin edge glittered
            self._faced_loft(shelf, (0, 1, 0), SLOT_RUBBER, 0x0C0E10, 0.7, smooth=False)
        # close the two ends, inside the wheel openings
        for ring in (rings[0], rings[-1]):
            self._cap(ring, (0, 0, -sign), SLOT_RUBBER, 0x0C0E10, 0.7)   # matt: a glossy end caught the sky as a white corner
        for d0, d1, lo, hi, slot, colour in strips:
            steps = max(2, int(abs(d1 - d0) / 9) + 1)
            band = []
            for i in range(steps + 1):
                x, z, nx, nz = plan(lerp(d0, d1, i / steps))
                band.append([(x + nx * o, y, z + nz * o) for y, o in
                             ((lo, out_at(lo) - 0.004), (lo, out_at(lo) + 0.008), (hi, out_at(hi) + 0.008), (hi, out_at(hi) - 0.004))])
            a, b, d = Vector(band[0][1]), Vector(band[0][2]), Vector(band[1][1])
            x, z, nx, nz = plan((d0 + d1) / 2)
            if (b - a).cross(d - a).dot(Vector((nx, 0, nz))) < 0:
                band = band[::-1]
            self.add_open_loft(band, slot, colour, 1.0, smooth=False)

    def add_side_panel(self, side, zs, y_lo_fn, y_hi_fn, section_fn, out_pad, depth_in, u_slot, color_hex, ao=1.0, smooth=True):
        """Build a sleek flush side trim panel (vent, rocker molding, stripe) hugging section_fn(z)."""
        s = 1.0 if side > 0 else -1.0
        rings = []
        for z in zs:
            yl = y_lo_fn(z)
            yh = y_hi_fn(z)
            xl = sample_section_xy(section_fn, z, yl)
            xh = sample_section_xy(section_fn, z, yh)
            xo_l = s * (xl + out_pad)
            xi_l = s * (xl - depth_in)
            xo_h = s * (xh + out_pad)
            xi_h = s * (xh - depth_in)
            if s > 0:
                rings.append([(xi_l, yl, z), (xo_l, yl, z), (xo_h, yh, z), (xi_h, yh, z)])
            else:
                rings.append([(xo_l, yl, z), (xi_l, yl, z), (xi_h, yh, z), (xo_h, yh, z)])
        self.add_tube_loft(rings, u_slot, color_hex, ao=ao, smooth=smooth)

    def add_mirror_pod(self, side, x_root, y_root, z_root, reach=0.135, cap_w=0.135, cap_h=0.075, cap_l=0.175,
                       body_builder=None, u_slot=SLOT_PAINT, color_hex=0xFFFFFF):
        """Build an aerodynamic teardrop mirror cap (on body_builder) + black stalk (on self)."""
        s = 1.0 if side > 0 else -1.0
        self.add_tapered_box(
            (s * (x_root - 0.12), y_root - 0.046, z_root + 0.005),
            (s * (x_root + reach * 0.82), y_root + 0.056, z_root - 0.015),
            0.036, 0.038, 0.028, 0.032, SLOT_TRIM_BLK, 0x16191E, ao=0.90,
        )
        cx = s * (x_root + reach)
        cy = y_root + 0.066
        cz = z_root - 0.020
        target = body_builder if body_builder is not None else self
        rings = []
        stations = [(-0.50, 0.40, 0.46), (-0.18, 0.92, 0.92), (0.18, 1.00, 1.00), (0.45, 0.88, 0.86)]
        n_seg = 8
        for fz, sw, sh in stations:
            r_pts = []
            for k in range(n_seg):
                a = (k / n_seg) * math.tau
                lx = math.cos(a) * (cap_w * 0.5 * sw)
                ly = math.sin(a) * (cap_h * 0.5 * sh)
                lz = -fz * cap_l
                rx = cx + lx - s * fz * 0.016
                r_pts.append((rx, cy + ly, cz + lz))
            rings.append(r_pts)
        target.add_tube_loft(rings[::-1], u_slot, color_hex, ao=0.96, smooth=True)
        self.add_box(cx, cy, cz - cap_l * 0.45, cap_w * 0.74, cap_h * 0.66, 0.012, SLOT_CHROME, 0xB8C6D4, ao=0.95)

    def add_wheel_wells(self, wb, wr, track_x, inner_x=0.52, arch_pad=0.056, segs=10):
        """Add curved dark inner wheel-arch liners behind each of the 4 wheel openings."""
        ra = wr + arch_pad
        for wz in (wb, -wb):
            for s in (-1.0, 1.0):
                outer_ring = []
                inner_ring = []
                for i in range(segs + 1):
                    ang = math.pi * (i / segs)
                    gz = wz + math.cos(ang) * ra
                    gy = wr + math.sin(ang) * ra
                    outer_ring.append((s * (track_x + 0.025), gy, gz))
                    inner_ring.append((s * inner_x, gy, gz))
                # seen from the wheel's side only: the body closes it from above
                mid = segs // 2
                p0, p1, q0 = Vector(outer_ring[mid]), Vector(outer_ring[mid + 1]), Vector(inner_ring[mid])
                pair = [outer_ring, inner_ring] if (p1 - p0).cross(q0 - p0).y < 0 else [inner_ring, outer_ring]
                self.add_open_loft(pair, SLOT_TRIM_BLK, 0x0C0E10, ao=0.70, smooth=True)
                self.add_box(s * inner_x, wr + ra * 0.34, wz, 0.03, ra * 0.90, ra * 1.55, SLOT_TRIM_BLK, 0x0A0C0E, ao=0.65)

    def add_cabin_lining(self, stations, section):
        """Inset a dark reveal under the transparent shell, masking the painted deck."""
        def lining(z):
            return [(x * 0.979, y - 0.017) for x, y in section(z)]

        self.add_symmetric_loft(stations, lining, SLOT_INT_DARK, 0x293D50,
                                ao_fn=lambda x, y, z: clamp((y - 0.7) * 1.6, 0.38, 1.0))

    def add_coachwork(self, section, wb, wr, cuts, sill, belt, *, cladding=False):
        """Trace the door returns and rolled edges of the four wheel openings."""
        for side in (-1, 1):
            def strip(points, slot, colour):
                rings = []
                for z, low, high in points:
                    rings.append([(side * (sample_section_xy(section, z, y) + 0.012), y, z)
                                  for y in (low, high)])
                # Vertical first, then along +Z gives an outward normal on the left.
                self.add_open_loft(rings if side > 0 else rings[::-1], slot, colour)

            span = wb - wr - 0.09
            zs = [-span, -span * 0.72, 0, span * 0.72, span]
            strip([(z, sill, sill + 0.022) for z in zs], SLOT_TRIM_BLK, 0x303942)
            for cut in cuts:
                rings = []
                for t in (0, 0.08, 0.19, 0.32, 0.47, 0.63, 0.76, 0.84, 0.92, 1):
                    y = lerp(sill, belt, t)
                    z = cut + 0.045 * (t - 0.5) ** 2 + 0.05 * max(0, 1 - t * 9)
                    x = sample_section_xy(section, z, y)
                    rings.append([(side * (x + 0.012), y, z + d) for d in (-0.006, 0.006)])
                self.add_open_loft(rings[::-1] if side > 0 else rings, SLOT_TRIM_BLK, 0x30363B)

            for axle in (-wb, wb):
                radius = wr + 0.052
                rings = []
                for i in range(15):
                    angle = math.pi * i / 14
                    pair = []
                    for outer in (False, True):
                        # starts a little inside, over the straight runs between the opening's corners
                        r = radius - 0.018 + (0.073 if cladding else 0.043) * outer
                        z = axle + r * math.cos(angle)
                        y = wr + r * math.sin(angle)
                        edge = max(x for x, _ in section(z))
                        pair.append((side * (edge + (0.003 if outer else 0.016)), y, z))
                    rings.append(pair)
                self.add_open_loft(rings[::-1] if side > 0 else rings, SLOT_RUBBER,
                                   0x29333F if cladding else 0x161C23)

    def to_object(self, material):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
        mesh = bpy.data.meshes.new(self.name)
        if self.name == "Glass":
            # Glass has a separate tinted shader. No vertex tint or palette lookup.
            self.bm.loops.layers.float_color.remove(self.col)
            self.bm.loops.layers.uv.remove(self.uv)
        lit = [v[self.lit].copy() for v in self.bm.verts]
        self.bm.verts.layers.float_vector.remove(self.lit)
        self.bm.to_mesh(mesh)
        self.bm.free()
        if any(n.length_squared for n in lit):
            usual = [n.vector.copy() for n in mesh.corner_normals]
            mesh.normals_split_custom_set([lit[l.vertex_index] if lit[l.vertex_index].length_squared else usual[l.index] for l in mesh.loops])
        obj = bpy.data.objects.new(self.name, mesh)
        obj.data.materials.append(material)
        bpy.context.collection.objects.link(obj)
        return obj


def build_watertight_greenhouse(
    body,
    trim,
    glass,
    z_rear_base,
    z_roof_rear,
    z_roof_front,
    z_front_base,
    belt_y_fn,
    belt_hw_fn,
    roof_y_fn,
    roof_hw_fn,
    b_pillar_z=-0.42,
    c_pillar_w_top=0.11,
    c_pillar_w_bot=0.16,
    a_pillar_w=0.052,
    painted_a_pillar=True,
    painted_c_pillar=True,
    chrome_dlo=False,
    roof_slot=SLOT_PAINT,
    roof_hex=0xFFFFFF,
):
    """Build a mathematically flush, watertight greenhouse:
      - Smooth wrap-around Glass (windscreen + side windows + rear backlight)
      - Flush sculpted roof canopy on Body (or Trim for contrast roofs)
      - Integrated A-pillars & C-pillars terminating flush inside the roof rail (zero horns!)
      - Satin-black B-pillar divider & optional chrome window beltline trim.
    """
    # 1. Unified Glass shell from z_rear_base -> z_front_base
    def glass_sec(z):
        yb = belt_y_fn(z) - 0.02
        hwb = belt_hw_fn(z) - 0.012
        if z > z_roof_front:
            t = (z - z_roof_front) / (z_front_base - z_roof_front)
            yt = lerp(roof_y_fn(z_roof_front), yb + 0.03, t)
            hwt = lerp(roof_hw_fn(z_roof_front), hwb * 0.90, t)
        elif z < z_roof_rear:
            t = (z - z_roof_rear) / (z_rear_base - z_roof_rear)
            yt = lerp(roof_y_fn(z_roof_rear), yb + 0.03, t)
            hwt = lerp(roof_hw_fn(z_roof_rear), hwb * 0.88, t)
        else:
            yt = roof_y_fn(z)
            hwt = roof_hw_fn(z)
        hwt -= 0.010
        yt -= 0.012
        xm = lerp(hwb, hwt, 0.50) + 0.014
        ym = lerp(yb, yt, 0.52)
        return [
            (0.0, yb),
            (hwb, yb),
            (xm, ym),
            (hwt, yt),
            (0.0, yt + 0.014),
        ]

    glass_zs = [
        z_rear_base,
        lerp(z_rear_base, z_roof_rear, 0.38),
        lerp(z_rear_base, z_roof_rear, 0.75),
        z_roof_rear,
        lerp(z_roof_rear, z_roof_front, 0.35),
        lerp(z_roof_rear, z_roof_front, 0.70),
        z_roof_front,
        lerp(z_roof_front, z_front_base, 0.35),
        lerp(z_roof_front, z_front_base, 0.72),
        z_front_base,
    ]
    trim.add_cabin_lining(glass_zs, glass_sec)
    glass.add_symmetric_loft(glass_zs, glass_sec, u_slot=SLOT_PAINT, base_hex=0xFFFFFF, cap_ends=True)

    # 2. Flush sculpted roof panel strictly spanning [z_roof_rear, z_roof_front]
    roof_target = body if roof_slot == SLOT_PAINT else trim
    roof_zs = [lerp(z_roof_rear - 0.03, z_roof_front + 0.03, i / 6.0) for i in range(7)]

    def roof_sec(z):
        zc = clamp(z, z_roof_rear, z_roof_front)
        hw = roof_hw_fn(zc) + 0.012
        yt = roof_y_fn(zc)
        # Subtle bevel at leading/trailing roof header
        edge_drop = 0.0
        if z > z_roof_front:
            edge_drop = 0.014
        elif z < z_roof_rear:
            edge_drop = 0.014
        return [
            (0.0, yt - 0.030 - edge_drop),
            (hw * 0.94, yt - 0.032 - edge_drop),
            (hw, yt - 0.008 - edge_drop),
            (hw * 0.65, yt + 0.012 - edge_drop * 0.5),
            (0.0, yt + 0.022 - edge_drop * 0.5),
        ]

    roof_target.add_symmetric_loft(roof_zs, roof_sec, u_slot=roof_slot, base_hex=roof_hex, cap_ends=True, ao_fn=lambda x, y, z: 0.97)

    # Helper: build a flush contoured pillar rib following the exact glass edge from z_a to z_b
    def build_pillar(target, side, z_top, z_bot, w_top, w_bot, slot, col_hex, ao=0.95):
        s = 1.0 if side > 0 else -1.0
        rings = []
        n_steps = 5
        for i in range(n_steps + 1):
            t = i / n_steps
            z = lerp(z_top, z_bot, t)
            # Sample exact greenhouse surface contour
            if z_top < z_bot:
                u = clamp((z - z_roof_front) / (z_front_base - z_roof_front), 0.0, 1.0)
                y_s = lerp(roof_y_fn(z_roof_front) - 0.008, belt_y_fn(z) + 0.01, u)
                x_s = lerp(roof_hw_fn(z_roof_front) + 0.004, belt_hw_fn(z) - 0.004, u)
            else:
                u = clamp((z - z_roof_rear) / (z_rear_base - z_roof_rear), 0.0, 1.0)
                y_s = lerp(roof_y_fn(z_roof_rear) - 0.008, belt_y_fn(z) + 0.01, u)
                x_s = lerp(roof_hw_fn(z_roof_rear) + 0.004, belt_hw_fn(z) - 0.004, u)
            w = lerp(w_top, w_bot, t)
            dz_half = w * 0.52
            in_d = 0.026
            out_d = 0.012
            # 4-corner ring oriented cleanly along the pillar cross-section
            if s > 0:
                rings.append([
                    (s * (x_s - in_d), y_s - 0.014, z - dz_half),
                    (s * (x_s + out_d), y_s + 0.008, z - dz_half),
                    (s * (x_s + out_d), y_s + 0.008, z + dz_half),
                    (s * (x_s - in_d), y_s - 0.014, z + dz_half),
                ])
            else:
                rings.append([
                    (s * (x_s + out_d), y_s + 0.008, z - dz_half),
                    (s * (x_s - in_d), y_s - 0.014, z - dz_half),
                    (s * (x_s - in_d), y_s - 0.014, z + dz_half),
                    (s * (x_s + out_d), y_s + 0.008, z + dz_half),
                ])
        target.add_tube_loft(rings, slot, col_hex, ao=ao, smooth=True)

    # 3. Flush A-pillars, C-pillars, B-pillars, and window trim
    a_target = body if painted_a_pillar else trim
    a_slot = SLOT_PAINT if painted_a_pillar else SLOT_TRIM_BLK
    a_hex = 0xFFFFFF if painted_a_pillar else 0x14171C
    c_target = body if painted_c_pillar else trim
    c_slot = SLOT_PAINT if painted_c_pillar else SLOT_TRIM_BLK
    c_hex = 0xFFFFFF if painted_c_pillar else 0x14171C

    for s in (-1.0, 1.0):
        build_pillar(a_target, s, z_roof_front - 0.01, z_front_base - 0.02, a_pillar_w, a_pillar_w * 1.15, a_slot, a_hex, ao=0.95)
        build_pillar(c_target, s, z_roof_rear + 0.02, z_rear_base + 0.03, c_pillar_w_top, c_pillar_w_bot, c_slot, c_hex, ao=0.96)
        # Solid sail panel closes the rear quarter. Taper towards the roof rail.
        corner = []
        for t in (0.0, 0.25, 0.5, 0.75, 1.0):
            z = lerp(z_roof_rear, z_rear_base, t)
            xt, yt = glass_sec(z)[3]
            lead = z_roof_rear + c_pillar_w_top - t * (z_roof_rear - z_rear_base - c_pillar_w_bot)
            corner.append([(s * (xt + 0.019), yt + 0.004, z),
                           (s * (xt + 0.028), yt + 0.004, lead)])
        c_target.add_open_loft(corner if s > 0 else corner[::-1], c_slot, c_hex)
        # B-pillar tucked flush behind side glass edge
        if b_pillar_z is not None:
            yb = belt_y_fn(b_pillar_z)
            yt = roof_y_fn(b_pillar_z) - 0.012
            xb = belt_hw_fn(b_pillar_z) - 0.008
            xt = roof_hw_fn(b_pillar_z) - 0.004
            trim.add_tapered_box(
                (s * xb, yb, b_pillar_z),
                (s * xt, yt, b_pillar_z),
                0.030, 0.056, 0.026, 0.050, SLOT_TRIM_BLK, 0x121519, ao=0.86,
            )
        # Window beltline trim (chrome or satin-black)
        dlo_slot = SLOT_CHROME if chrome_dlo else SLOT_TRIM_BLK
        dlo_hex = 0xD6DDE5 if chrome_dlo else 0x16191E
        dlo_zs = [lerp(z_front_base - 0.06, z_rear_base + 0.14, i / 5.0) for i in range(6)]
        dlo_pts = [(s * (belt_hw_fn(z) + 0.012), belt_y_fn(z) + 0.057, z) for z in dlo_zs]
        trim.add_curved_ribbon(dlo_pts, 0.022, 0.021, dlo_slot, dlo_hex, ao=0.94)
        # Upper roof drip rail molding
        rail_zs = [lerp(z_roof_front, z_roof_rear, i / 4.0) for i in range(5)]
        rail_pts = [(s * (roof_hw_fn(z) + 0.008), roof_y_fn(z) - 0.010, z) for z in rail_zs]
        trim.add_curved_ribbon(rail_pts, 0.014, 0.014, dlo_slot, dlo_hex, ao=0.94)


def build_adaptive_zs(z_rear, z_front, wb, wr, arch_pad=0.056, extra_zs=()):
    """Generate sorted deterministic Z-stations densely sampling fascias and wheel arches."""
    ra = wr + arch_pad
    zs = [
        z_rear,
        z_rear + 0.04,
        z_rear + 0.12,
        z_rear + 0.25,
        z_rear + 0.44,
        z_front - 0.44,
        z_front - 0.25,
        z_front - 0.12,
        z_front - 0.04,
        z_front,
    ]
    for wz in (-wb, wb):
        for f in (-1.06, -0.96, -0.78, -0.48, 0.0, 0.48, 0.78, 0.96, 1.06):
            z = wz + f * ra
            if z_rear + 0.03 < z < z_front - 0.03:
                zs.append(z)
    mid_lo = -wb + ra + 0.12
    mid_hi = wb - ra - 0.12
    if mid_hi > mid_lo:
        for i in range(5):
            zs.append(lerp(mid_lo, mid_hi, i / 4.0))
    for ez in extra_zs:
        if z_rear + 0.02 < ez < z_front - 0.02:
            zs.append(ez)
    zs.sort()
    keep = [zs[0]]
    must = {round(z_rear, 4), round(z_front, 4), round(-wb, 4), round(wb, 4)}
    for z in zs[1:]:
        if (z - keep[-1]) >= 0.025 or round(z, 4) in must:
            keep.append(z)
    if abs(keep[-1] - z_front) > 1e-4:
        keep[-1] = z_front
    return keep


def wheel_arch_height(z, wb, wr, arch_pad=0.056):
    """Exact circular wheel arch cutout height at longitudinal coordinate z."""
    ra = wr + arch_pad
    best = 0.0
    for wz in (-wb, wb):
        dz = abs(z - wz)
        if dz < ra:
            best = max(best, wr + math.sqrt(max(0.0, ra * ra - dz * dz)))
    return best


def fender_flare_amount(z, wb, wr, flare_front=0.028, flare_rear=0.040, arch_pad=0.056):
    """Smooth outward muscular flare over front and rear wheel arches."""
    ra = wr + arch_pad
    df = abs(z - wb)
    dr = abs(z + wb)
    ff = flare_front * (1.0 - smoothstep(ra * 0.45, ra + 0.34, df))
    fr = flare_rear * (1.0 - smoothstep(ra * 0.45, ra + 0.42, dr))
    return ff + fr


def export_vehicle_glb(objs, out_path, stats_path, meta=None):
    """Export the three objects, pack the GLB and record the actual runtime bytes."""
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(stats_path)), exist_ok=True)

    for o in bpy.data.objects:
        o.select_set(o in objs)

    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out_path),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="MATERIAL",
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )

    per_mesh = {o.name: len(o.data.polygons) for o in objs}
    total_tris = sum(per_mesh.values())
    total_verts = sum(len(o.data.vertices) for o in objs)
    with open(out_path, "rb") as f:
        raw = quantize(f.read())
    with open(out_path, "wb") as f:
        f.write(raw)
    sha256 = hashlib.sha256(raw).hexdigest()

    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for o in objs:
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
        "meshes": len(objs),
        "triangles": total_tris,
        "triangles_by_mesh": per_mesh,
        "vertices": total_verts,
        "bounds_gltf_m": {
            "x": [round(mn[0], 3), round(mx[0], 3)],
            "y": [round(mn[1], 3), round(mx[1], 3)],
            "z": [round(mn[2], 3), round(mx[2], 3)],
        },
        "budgets": {
            "max_bytes": 200000,
            "max_triangles": 5000,
            "max_meshes": 3,
        },
    }
    if meta:
        stats["meta"] = meta

    with open(stats_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(stats, f, indent=2)
        f.write("\n")

    return stats


def render_studio_views(objs, out_dir, name_prefix, paint_hex=0x2B6CB0, wb=1.44, wr=0.36, tr=0.90):
    """Render 4 well-framed studio inspection views with temporary stand-in wheels."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"

    body_obj = next((o for o in objs if o.name == "Body"), None)
    if body_obj and body_obj.data.materials:
        mat = body_obj.data.materials[0]
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        vc = next((n for n in nt.nodes if n.type == "VERTEX_COLOR"), None)
        if bsdf and vc:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = hex_rgba_linear(paint_hex, 1.0)
            nt.links.new(vc.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.17, 0.21, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("StudioFloor")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.18, 0.20, 0.23, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.55
    floor.data.materials.append(fmat)

    tmat = bpy.data.materials.new("PrevTire")
    tmat.use_nodes = True
    tmat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.02, 0.02, 0.025, 1.0)
    tmat.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.78
    rmat = bpy.data.materials.new("PrevRim")
    rmat.use_nodes = True
    rmat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.65, 0.68, 0.72, 1.0)
    rmat.node_tree.nodes.get("Principled BSDF").inputs["Metallic"].default_value = 0.92
    rmat.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.22

    for sx in (-1.0, 1.0):
        for wz in (-wb, wb):
            loc = to_bl(sx * tr, wr, wz)
            bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=wr, depth=0.26, location=loc, rotation=(0.0, math.pi * 0.5, 0.0))
            t = bpy.context.active_object
            t.data.materials.append(tmat)
            bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=wr * 0.67, depth=0.275, location=loc, rotation=(0.0, math.pi * 0.5, 0.0))
            r = bpy.context.active_object
            r.data.materials.append(rmat)

    def add_light(name, loc, rot_deg, energy, size, color=(1.0, 0.98, 0.95)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
        bpy.context.collection.objects.link(lo)

    add_light("Key", (4.8, -5.2, 5.4), (48, 0, 38), 1150, 4.2, (1.0, 0.97, 0.92))
    add_light("Fill", (-5.2, -3.2, 3.8), (58, 0, -52), 540, 4.5, (0.85, 0.92, 1.0))
    add_light("Rim", (0.0, 5.8, 4.8), (-50, 0, 180), 780, 5.0, (0.95, 0.97, 1.0))

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target = to_bl(0.0, 0.72, 0.0)
    views = [
        ("front_3q", to_bl(4.4, 1.65, 5.2)),
        ("rear_3q", to_bl(-4.4, 1.70, -5.2)),
        ("side", to_bl(6.8, 1.10, 0.0)),
        ("top_3q", to_bl(3.8, 3.95, 4.0)),
    ]
    paths = []
    for label, pos in views:
        cam_obj.location = pos
        direction = target - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        out_png = os.path.join(out_dir, f"{name_prefix}_{label}.png")
        scene.render.filepath = os.path.abspath(out_png)
        bpy.ops.render.render(write_still=True)
        paths.append(out_png)
    return paths
