"""Port Meridien harbour boat: an original 6.4 m sport motorboat, generated in Blender and exported as a GLB.

Reproduce (Blender 5.3, from the repository root):

    blender --background --factory-startup --python tools/blender/harbour_boat.py -- \
        --out assets/models/harbour-boat-1.glb [--stats tools/blender/harbour-boat-1.stats.json] [--renders DIR]

Everything is built from code: no downloaded model, texture or reference image. The output is deterministic for
a given Blender version: fixed sample directions for the baked shading, no random seeds, and the cockpit's cutter put
in a fixed order (see cutter_object).

Conventions (match js/people.js buildHarbour): metres, glTF Y up, bow towards +Z, the group's origin where the
procedural boat's is (keel at y -0.45, waterline about y -0.12), port +X, starboard -X. It stays inside the
boat's collision footprint (boatFoot: z -3.61 .. +3.23, x within 1.18).

Budget (docs/ASSET_INVENTORY.md): about 5,000 triangles, two mesh nodes (Boat: one opaque material; Windscreen: one
glass material) so the boat is two draw calls plus the game's own wake, plain GLB (no Draco or meshopt), under 200 KB.

Materials: the opaque material's colour and baked ambient occlusion are vertex colours; a 16x1 palette texture
gives each kind of surface its own roughness and metalness (glTF metallicRoughness), and a second 16x1 palette is
the emissive map that lights the navigation lights.
"""
import bpy, bmesh, math, os, sys, json, hashlib
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

# ------------------------------------------------------------------ arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = os.path.abspath(arg("--out", "assets/models/harbour-boat-1.glb"))
STATS = arg("--stats")
RENDERS = arg("--renders")

# ------------------------------------------------------------------ helpers
def smooth01(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

def lerp(a, b, t):
    return a + (b - a) * t

def g2b(x, y, z):
    """game (x port, y up, z bow) -> Blender (x, -z, y); the glTF exporter's Y-up turns it back"""
    return Vector((x, -z, y))

def srgb_lin(h):
    """an sRGB hex colour (as the game writes them) -> linear RGBA, which glTF stores"""
    out = []
    for k in (16, 8, 0):
        c = ((h >> k) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# surface kinds: palette texel (u), roughness, metalness, emissive sRGB hex
KINDS = {
    "gel":    (0, 0.28, 0.0, 0x000000),   # glossy gelcoat
    "liner":  (1, 0.55, 0.0, 0x000000),   # non-skid cockpit liner
    "vinyl":  (2, 0.62, 0.0, 0x000000),   # marine upholstery
    "teak":   (3, 0.78, 0.0, 0x000000),
    # polished stainless, but not a metal here: a metal shows only what it reflects, and the game gives this
    # material no reflections (no scene.environment or envMap), so the metal part of it draws black there
    "steel":  (4, 0.30, 0.0, 0x000000),
    "paint":  (5, 0.32, 0.35, 0x000000),  # outboard paint
    "rubber": (6, 0.75, 0.0, 0x000000),
    "panel":  (7, 0.22, 0.0, 0x000000),   # instrument glass
    "red":    (8, 0.30, 0.0, 0xff2a1e),   # port light
    "green":  (9, 0.30, 0.0, 0x22ff66),   # starboard light
    "white":  (10, 0.30, 0.0, 0xfff6e0),  # stern light
}
PAL_W = 16

# colours (sRGB hex, as in the game's code)
C = {
    "hull": 0xf4f3ef, "deck": 0xeeece6, "accent": 0x1f4d6e, "stripe": 0xc9a25a, "bottom": 0x26333d,
    "liner": 0xe2ded5, "sole": 0x3a2f24, "teak": 0xa8774a, "teak2": 0x956841, "vinyl": 0xf1ece0,
    "vinylD": 0x1f4d6e, "steel": 0xe6e8ea, "graphite": 0x2c3036, "silver": 0xb9bec4, "black": 0x141618,
    "panel": 0x0d1115, "gauge": 0xe8eef2, "red": 0xff3b2e, "green": 0x2bdc6a, "white": 0xfff8ea, "rub": 0x3a3d40,
}

# ------------------------------------------------------------------ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

class Part:
    """a bmesh with a colour and a surface kind per face"""
    def __init__(self):
        self.bm = bmesh.new()
        self.face_info = {}  # face -> (hex, kind)

    def tag(self, faces, hex_, kind):
        for f in faces:
            self.face_info[f] = (hex_, kind)

def quad_strip_loft(rings, closed):
    """rings: list of lists of game-space points; returns bmesh, faces grid [r][i]"""
    bm = bmesh.new()
    vr = [[bm.verts.new(g2b(*p)) for p in ring] for ring in rings]
    n = len(rings[0])
    grid = []
    for r in range(len(vr) - 1):
        row = []
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            row.append(bm.faces.new((vr[r][i], vr[r][j], vr[r + 1][j], vr[r + 1][i])))
        grid.append(row)
    return bm, vr, grid

# ------------------------------------------------------------------ hull
ZS, ZB = -3.05, 3.20

def sheer_w(z):
    if z <= -0.2:
        return lerp(1.09, 1.15, smooth01(ZS, -1.4, z))
    t = min(0.9985, (z + 0.2) / (ZB + 0.2))  # 0 at -0.2 .. 1 at the stem
    return 1.15 * (1 - t ** 1.7) ** 0.72   # a fine entry: full amidships, sharp at the stem

def sheer_y(z):
    return 0.60 + 0.25 * smooth01(-0.8, ZB, z) ** 1.2

def keel_y(z):
    # flat aft and midship, carrying the forefoot deeper forward before sweeping smoothly into the stem
    t = min(1.0, max(0.0, (z - 0.75) / (ZB - 0.75)))
    return -0.45 + 0.58 * (1 - math.sqrt(max(0.0, 1 - t ** 2.6)))

def chine(z):
    w = sheer_w(z)
    k = keel_y(z)
    # a shallow V aft, so the sides reach well into the water whether the boat is moored or under way (with the V as
    # deep as at the bow they ended about level with it, and the boat looked as if it hovered), deepening to the bow
    rise = lerp(0.12, 0.25, smooth01(0.8, 2.8, z))
    return w * lerp(0.86, 0.55, smooth01(1.2, ZB, z)), min(k + rise, sheer_y(z) - 0.16)

def hull_ring(z):
    w, sy, ky = sheer_w(z), sheer_y(z), keel_y(z)
    cw, cy = chine(z)
    crown = 0.05 * smooth01(0.3, 1.0, z)
    # taper rub-rail overhang smoothly toward the stem so it wraps cleanly without pinching or exceeding 1.18 m half-beam
    rub_t = smooth01(ZB, ZB - 0.55, z)
    rub_hi = 0.024 * rub_t + 0.004
    rub_lo = 0.021 * rub_t + 0.003
    half = [
        (0.55 * w, sy + crown * 0.75),
        (0.92 * w, sy + 0.012),
        (w, sy - 0.015),                         # sheer edge
        (w + rub_hi, sy - 0.05),                 # rub rail
        (w + rub_lo, sy - 0.10),
        (lerp(w + rub_lo * 0.4, cw, 0.45), lerp(sy - 0.10, cy, 0.5)),  # topside (flares out above the chine)
        (cw, cy),                                # chine
        (cw - min(0.07, cw * 0.3), cy - 0.025),  # chine flat / spray rail, narrower where the bow is
        (cw * 0.52, lerp(cy - 0.025, ky, 0.58)),  # bottom panel
        (min(0.035, cw * 0.25), ky + 0.012),
    ]
    # one side never crosses the middle of the boat, or the hull folds through itself, nor is the bottom wider than
    # the chine above it
    bottom = [x for x, _ in half[6:]]
    assert min(x for x, _ in half) > 0 and bottom == sorted(bottom, reverse=True), f"the hull folds at z {z:.2f}: {bottom}"
    ring = [(0.0, sy + crown)]
    ring += [(x, y, ) for x, y in half]
    ring.append((0.0, ky))
    ring += [(-x, y) for x, y in reversed(half)]
    return [(x, y, z) for x, y in ring]

# profile segment index -> surface; the ring has 1 + 10 + 1 + 10 = 22 points
HALF_SEG = ["deck", "deck", "deck", "rub", "rub", "upper", "lower", "chine", "bottom", "bottom", "bottom"]

def hull_part():
    zs = []
    n = 24
    for i in range(n):
        t = i / (n - 1)
        zs.append(lerp(ZS, ZB - 0.005, 1 - (1 - t) ** 1.35))  # rings closer together towards the bow
    rings = [hull_ring(z) for z in zs]
    bm, vr, grid = quad_strip_loft(rings, closed=True)
    npts = len(rings[0])
    p = Part(); p.bm = bm
    for r, row in enumerate(grid):
        for i, f in enumerate(row):
            # segment i joins points i and i+1 (ring index); map to the half-profile segment
            k = i if i < 11 else (npts - 1 - i)
            seg = HALF_SEG[min(k, 10)]
            cz = (zs[r] + zs[r + 1]) / 2
            cy = sum(v.co.z for v in f.verts) / 4
            if seg == "deck":
                p.tag([f], C["deck"], "gel")
            elif seg == "rub":
                p.tag([f], C["rub"], "rubber")
            elif seg == "upper":
                p.tag([f], C["accent"], "gel")
            elif seg == "chine" or (seg == "bottom" and (cy > -0.13 or cz > 1.5)):
                p.tag([f], C["hull"], "gel")
            elif seg == "lower":
                p.tag([f], C["hull"], "gel")
            else:
                p.tag([f], C["bottom"], "gel")
    # transom cap, and a watertight colour-matched stem strip closing the narrow bow without a blunt white crease
    stern = bm.faces.new(list(reversed(vr[0])))
    p.tag([stern], C["hull"], "gel")
    last = vr[-1]
    def tag_seg(f, k):
        seg = HALF_SEG[min(k, 10)]
        cy = sum(v.co.z for v in f.verts) / len(f.verts)
        if seg == "deck": p.tag([f], C["deck"], "gel")
        elif seg == "rub": p.tag([f], C["rub"], "rubber")
        elif seg == "upper": p.tag([f], C["accent"], "gel")
        elif seg == "chine" or seg == "lower" or (seg == "bottom" and cy > -0.13): p.tag([f], C["hull"], "gel")
        else: p.tag([f], C["bottom"], "gel")
    # bridge port (1..10) to starboard (21..12) across the narrow bow tip, keeping the mesh 100% closed and manifold
    tag_seg(bm.faces.new((last[0], last[1], last[npts - 1])), 0)
    for k in range(1, 10):
        tag_seg(bm.faces.new((last[k], last[k + 1], last[npts - k - 1], last[npts - k])), k)
    tag_seg(bm.faces.new((last[10], last[11], last[12])), 10)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return p

# ------------------------------------------------------------------ primitives
def rounded_box(p, cx, cy, cz, sx, sy, sz, hex_, kind, bevel=0.02, seg=1, rot=None):
    """a bevelled box centred on (cx,cy,cz) game, size sx,sy,sz; rot: Euler in game axes (x pitch, y yaw, z roll)"""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    for v in tmp.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    if bevel:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=min(bevel, sx / 2.2, sy / 2.2, sz / 2.2), segments=seg, affect='EDGES', profile=0.5)
    R = Euler(rot, 'YXZ').to_matrix() if rot else Matrix.Identity(3)
    for v in tmp.verts:
        q = R @ v.co
        v.co = g2b(cx + q.x, cy + q.y, cz + q.z)
    merge_into(p, tmp, hex_, kind)

def plank(p, cx, y, cz, sx, sz, hex_, kind):
    """a flat, upward-facing quad (a deck plank whose 12 mm sides nobody sees): 4 vertices instead of a box's 24"""
    tmp = bmesh.new()
    vs = [tmp.verts.new(g2b(cx + dx * sx / 2, y, cz + dz * sz / 2)) for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = tmp.faces.new(vs)
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
    me = bpy.data.meshes.new("tmp"); tmp.to_mesh(me); tmp.free()
    before = set(p.bm.faces); p.bm.from_mesh(me); bpy.data.meshes.remove(me)
    p.tag([g for g in p.bm.faces if g not in before], hex_, kind)

def cylinder(p, a, b, r, hex_, kind, seg=8, cap=True, r2=None):
    """a cylinder (or cone, with r2) from game point a to game point b"""
    a, b = Vector(a), Vector(b)
    tmp = bmesh.new()
    res = bmesh.ops.create_cone(tmp, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length)
    d = (b - a).normalized()
    R = Vector((0, 0, 1)).rotation_difference(d).to_matrix()
    mid = (a + b) / 2
    for v in tmp.verts:
        q = R @ v.co
        v.co = g2b(mid.x + q.x, mid.y + q.y, mid.z + q.z)
    merge_into(p, tmp, hex_, kind)

def tube(p, pts, r, hex_, kind, seg=5):
    """a tube swept along game points"""
    tmp = bmesh.new()
    rings = []
    for i, c in enumerate(pts):
        c = Vector(c)
        t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        w = t.cross(u).normalized()
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            q = c + (u * math.cos(a) + w * math.sin(a)) * r
            ring.append(tmp.verts.new(g2b(q.x, q.y, q.z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(seg):
            j = (k + 1) % seg
            tmp.faces.new((rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]))
    tmp.faces.new(list(reversed(rings[0])))
    tmp.faces.new(rings[-1])
    merge_into(p, tmp, hex_, kind)

def merge_into(p, tmp, hex_, kind):
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    me = bpy.data.meshes.new("tmp")
    tmp.to_mesh(me); tmp.free()
    before = set(p.bm.faces)
    p.bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    p.tag([f for f in p.bm.faces if f not in before], hex_, kind)

def bm_to_object(name, p, mat):
    """bmesh + per-face (colour, kind) -> object with a linear float colour attribute and palette UVs"""
    bm = p.bm
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        hex_, kind = p.face_info.get(f, (C["hull"], "gel"))
        u = (KINDS[kind][0] + 0.5) / PAL_W
        for l in f.loops:
            l[uv].uv = (u, 0.5)
    bm.faces.index_update()
    info = {f.index: p.face_info.get(f, (C["hull"], "gel"))[0] for f in bm.faces}
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    attr = me.color_attributes.new("Col", 'FLOAT_COLOR', 'CORNER')
    for poly in me.polygons:
        col = srgb_lin(info.get(poly.index, C["hull"]))
        for li in poly.loop_indices:
            attr.data[li].color = col
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob

# ------------------------------------------------------------------ materials
def palette_image(name, pixels, non_color):
    img = bpy.data.images.new(name, PAL_W, 1, alpha=False)
    img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
    img.pixels = pixels
    img.filepath_raw = os.path.join(bpy.app.tempdir, name + ".png")
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img

def make_boat_material():
    mr, em = [0.0] * (PAL_W * 4), [0.0] * (PAL_W * 4)
    for i in range(PAL_W):
        mr[i * 4:i * 4 + 4] = [0.0, 0.5, 0.0, 1.0]
        em[i * 4 + 3] = 1.0
    for kind, (u, rough, metal, emi) in KINDS.items():
        mr[u * 4:u * 4 + 4] = [0.0, rough, metal, 1.0]       # glTF: G roughness, B metalness
        em[u * 4:u * 4 + 3] = [((emi >> s) & 255) / 255 for s in (16, 8, 0)]
    m = bpy.data.materials.new("Boat")
    m.use_backface_culling = True  # single-sided: the hull is closed, and doubleSided doubles the fragment work
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
    t_mr = nt.nodes.new("ShaderNodeTexImage"); t_mr.image = palette_image("boat_mr", mr, True); t_mr.interpolation = 'Closest'
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_mr.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], b.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    t_em = nt.nodes.new("ShaderNodeTexImage"); t_em.image = palette_image("boat_em", em, False); t_em.interpolation = 'Closest'
    nt.links.new(t_em.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.0
    return m

def make_glass_material():
    m = bpy.data.materials.new("Glass")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb_lin(0x9fc4d8)
    b.inputs["Roughness"].default_value = 0.05
    b.inputs["Alpha"].default_value = 0.42
    m.use_backface_culling = False
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = 'BLENDED'
    return m

BOAT_M, GLASS_M = make_boat_material(), make_glass_material()

# ------------------------------------------------------------------ build: hull with the cockpit cut into it
hull = hull_part()
hull_ob = bm_to_object("HullTmp", hull, BOAT_M)

def cutter_object():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    x0, x1, z0, z1, y0, y1 = -0.95, 0.95, -2.84, 0.62, 0.16, 2.2
    for v in bm.verts:
        v.co = g2b(lerp(x0, x1, v.co.x + 0.5), lerp(y0, y1, v.co.z + 0.5), lerp(z0, z1, v.co.y + 0.5))
    # round the four vertical corners and the floor's edges
    vert = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1.0]
    bmesh.ops.bevel(bm, geom=vert, offset=0.28, segments=4, affect='EDGES', profile=0.5)
    floor = [e for e in bm.edges if e.verts[0].co.z < y0 + 1e-4 and e.verts[1].co.z < y0 + 1e-4]
    bmesh.ops.bevel(bm, geom=floor, offset=0.06, segments=2, affect='EDGES', profile=0.5)
    # the remap above swaps two axes (a mirror), which turns the box inside out; a difference with an inside-out
    # cutter adds volume instead of removing it (the cockpit was never cut)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # The bevels above give the same shape every time but list its faces in an order that changes from run to run, and
    # the boolean passes that on to the hull, so the exported file's bytes changed. Put the box in one fixed order:
    # vertices by position, each face starting at its lowest vertex (its winding kept), then the faces in order
    pts = sorted(tuple(v.co) for v in bm.verts)
    at = {co: i for i, co in enumerate(pts)}
    faces = []
    for f in bm.faces:
        ids = [at[tuple(v.co)] for v in f.verts]
        k = ids.index(min(ids))
        faces.append(tuple(ids[k:] + ids[:k]))
    bm.free()
    assert len(at) == len(pts), "two of the cutter's vertices share a position"
    me = bpy.data.meshes.new("Cutter")
    me.from_pydata(pts, [], sorted(faces))
    ob = bpy.data.objects.new("Cutter", me); scene.collection.objects.link(ob)
    return ob

cut = cutter_object()
mod = hull_ob.modifiers.new("cockpit", "BOOLEAN")
mod.operation, mod.solver, mod.object = 'DIFFERENCE', 'EXACT', cut
bpy.context.view_layer.objects.active = hull_ob
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.data.objects.remove(cut, do_unlink=True)

# recolour the faces the cut made (cockpit sole and liner walls) and give them their surface kind
def recolour_cockpit(ob):
    me = ob.data
    col = me.color_attributes["Col"]
    uv = me.uv_layers["UVMap"]
    for poly in me.polygons:
        c = poly.center; n = poly.normal
        gx, gy, gz = c.x, c.z, -c.y          # Blender -> game
        ny = n.z
        inside = abs(gx) < 0.955 and -2.845 < gz < 0.625 and gy > 0.155
        if not inside:
            continue
        if ny > 0.8 and gy < 0.2:
            hex_, kind = C["sole"], "liner"
        else:
            hex_, kind = C["liner"], "liner"
        lc = srgb_lin(hex_)
        u = (KINDS[kind][0] + 0.5) / PAL_W
        for li in poly.loop_indices:
            col.data[li].color = lc
            uv.data[li].uv = (u, 0.5)

recolour_cockpit(hull_ob)

# ------------------------------------------------------------------ build: fittings (one part, joined to the hull)
fit = Part()
SOLE = 0.16

# teak planks on the cockpit sole, with dark caulking between them (the sole itself)
for k in range(15):
    x = -0.84 + k * 0.12
    plank(fit, x, SOLE + 0.008, -1.10, 0.105, 3.0, C["teak"] if k % 2 else C["teak2"], "teak")

# swim platform either side of the outboard, teak on gelcoat
for s in (1, -1):
    rounded_box(fit, s * 0.66, -0.02, -3.20, 0.62, 0.08, 0.32, C["hull"], "gel", bevel=0.02)
    for k in range(4):
        plank(fit, s * (0.42 + k * 0.155), 0.024, -3.20, 0.13, 0.30, C["teak"] if k % 2 else C["teak2"], "teak")

# dash under the windscreen: full width, rising towards the bow
def dash():
    tmp = bmesh.new()
    # profile in (z, y) from the cockpit side, extruded across x
    prof = [(0.62, SOLE), (0.62, 0.92), (0.44, 0.94), (0.30, 0.84), (0.26, 0.62), (0.30, SOLE)]
    for side in (-0.93, 0.93):
        pass
    L = [tmp.verts.new(g2b(-0.93, y, z)) for z, y in prof]
    R = [tmp.verts.new(g2b(0.93, y, z)) for z, y in prof]
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new((L[i], L[j], R[j], R[i]))
    tmp.faces.new(L); tmp.faces.new(list(reversed(R)))
    bmesh.ops.bevel(tmp, geom=[e for e in tmp.edges], offset=0.015, segments=1, affect='EDGES')
    before = set(fit.bm.faces)
    merge_into(fit, tmp, C["liner"], "liner")
    # an anti-glare top: the faces looking up (Blender +Z) are dark
    for f in fit.bm.faces:
        if f not in before and f.normal.z > 0.45:
            fit.tag([f], C["graphite"], "rubber")
dash()

# instrument panel at the helm (starboard, -x): a dark glass face, two gauges with steel bezels and a display
PANEL_ROT = (math.radians(-35.5), 0, 0)   # lies on the dash's sloped face, between (z .44, y .94) and (z .30, y .84)
rounded_box(fit, -0.45, 0.898, 0.372, 0.62, 0.012, 0.16, C["panel"], "panel", bevel=0, rot=PANEL_ROT)
def on_panel(dx, dy):
    """a point on the panel face, dx across, dy up its slope"""
    R = Euler(PANEL_ROT, 'YXZ').to_matrix()
    q = R @ Vector((dx, 0.008, dy))
    return Vector((-0.45 + q.x, 0.898 + q.y, 0.372 + q.z))
for dx in (-0.19, 0.19):
    c = on_panel(dx, 0.02)
    nrm = (Euler(PANEL_ROT, 'YXZ').to_matrix() @ Vector((0, 1, 0)))
    cylinder(fit, c, c + nrm * 0.012, 0.058, C["steel"], "steel", seg=12)
    cylinder(fit, c + nrm * 0.003, c + nrm * 0.0145, 0.047, C["gauge"], "panel", seg=12)
c = on_panel(0.0, 0.01)
rounded_box(fit, c.x, c.y, c.z, 0.16, 0.012, 0.09, 0x1b2a36, "panel", bevel=0, rot=PANEL_ROT)

# steering wheel: rim, three spokes, hub, and the column into the dash
WC = Vector((-0.45, 0.86, 0.17))
WN = Vector((0, math.sin(math.radians(32)), -math.cos(math.radians(32))))   # facing the helmsman
def wheel():
    u = Vector((1, 0, 0)); w = WN.cross(u).normalized()
    pts = [WC + (u * math.cos(a) + w * math.sin(a)) * 0.17 for a in [2 * math.pi * k / 16 for k in range(17)]]
    tube(fit, [tuple(p) for p in pts], 0.017, C["black"], "rubber", seg=5)
    for k in range(3):
        a = math.pi / 2 + 2 * math.pi * k / 3
        tip = WC + (u * math.cos(a) + w * math.sin(a)) * 0.16
        cylinder(fit, tuple(WC), tuple(tip), 0.009, C["steel"], "steel", seg=5, cap=False)
    cylinder(fit, tuple(WC - WN * 0.02), tuple(WC + WN * 0.02), 0.035, C["steel"], "steel", seg=10)
    cylinder(fit, tuple(WC - WN * 0.02), tuple(WC - WN * 0.20), 0.022, C["black"], "rubber", seg=8)
wheel()

# throttle: a steel lever with a black grip, beside the wheel
cylinder(fit, (-0.10, 0.86, 0.36), (-0.10, 0.98, 0.30), 0.012, C["steel"], "steel", seg=6)
rounded_box(fit, -0.10, 0.99, 0.295, 0.09, 0.035, 0.04, C["black"], "rubber", bevel=0)
# a steel grab handle on the passenger's side of the dash
tube(fit, [(0.22, 0.90, 0.40), (0.25, 0.97, 0.38), (0.60, 0.97, 0.38), (0.63, 0.90, 0.40)], 0.012, C["steel"], "steel", seg=6)

# helm and passenger bucket seats on pedestals
def seat(x):
    rounded_box(fit, x, SOLE + 0.17, -0.20, 0.30, 0.34, 0.30, C["liner"], "liner", bevel=0.04, seg=1)
    cylinder(fit, (x, SOLE + 0.02, -0.20), (x, SOLE + 0.36, -0.20), 0.045, C["steel"], "steel", seg=8, cap=False)
    rounded_box(fit, x, SOLE + 0.41, -0.18, 0.54, 0.13, 0.52, C["vinyl"], "vinyl", bevel=0.06, seg=1)
    rounded_box(fit, x, SOLE + 0.77, -0.47, 0.54, 0.62, 0.13, C["vinyl"], "vinyl", bevel=0.06, seg=1, rot=(math.radians(-12), 0, 0))
    for s in (1, -1):   # side bolsters
        rounded_box(fit, x + s * 0.25, SOLE + 0.70, -0.42, 0.07, 0.50, 0.16, C["vinylD"], "vinyl", bevel=0.03, seg=1, rot=(math.radians(-12), 0, 0))
    rounded_box(fit, x, SOLE + 1.02, -0.52, 0.40, 0.05, 0.10, C["vinylD"], "vinyl", bevel=0.02, seg=1, rot=(math.radians(-12), 0, 0))
seat(-0.45)
seat(0.45)

# stern bench and its backrest against the aft wall, with a sun pad on the aft deck above
rounded_box(fit, 0, SOLE + 0.17, -2.55, 1.80, 0.34, 0.50, C["liner"], "liner", bevel=0.03, seg=1)
rounded_box(fit, 0, SOLE + 0.40, -2.55, 1.80, 0.13, 0.50, C["vinyl"], "vinyl", bevel=0.06, seg=1)
rounded_box(fit, 0, SOLE + 0.68, -2.77, 1.80, 0.42, 0.12, C["vinyl"], "vinyl", bevel=0.06, seg=1, rot=(math.radians(-10), 0, 0))
rounded_box(fit, 0, 0.67, -2.95, 1.80, 0.07, 0.10, C["vinylD"], "vinyl", bevel=0.02, seg=1)

# bow rails: a stainless pulpit along both sides of the foredeck, with stanchions
def deck_y(z, xf=1.0):
    return sheer_y(z) + 0.05 * smooth01(0.3, 1.0, z) * 0.9
rail = []
for k in range(10):
    z = lerp(1.25, 3.0, k / 9)
    w = sheer_w(z) - 0.10
    rail.append((w, deck_y(z) + 0.30, z))
tip = (0.0, deck_y(3.08) + 0.30, 3.08)
tube(fit, rail + [tip] + [(-x, y, z) for x, y, z in reversed(rail)], 0.014, C["steel"], "steel", seg=6)
for k in (0, 4, 8):
    x, y, z = rail[k]
    for s in (1, -1):
        cylinder(fit, (s * x, deck_y(z) - 0.01, z), (s * x, y, z), 0.011, C["steel"], "steel", seg=6, cap=False)

# cleats: bow pair and stern pair, set in from the deck's edge wherever the hull is that wide
for s, z in ((1, 2.3), (-1, 2.3), (1, -2.92), (-1, -2.92)):
    x = s * (sheer_w(z) - 0.12)
    y = deck_y(z) if z > 0 else sheer_y(z) + 0.01
    rounded_box(fit, x, y + 0.03, z, 0.05, 0.035, 0.20, C["steel"], "steel", bevel=0)

# navigation lights: red to port (+x) and green to starboard (-x) on the bow's sides, a white light on a staff aft
for s, hex_, kind in ((1, C["red"], "red"), (-1, C["green"], "green")):
    z = 1.9
    rounded_box(fit, s * (sheer_w(z) + 0.01), sheer_y(z) - 0.02, z, 0.05, 0.05, 0.16, hex_, kind, bevel=0.012, rot=(0, s * math.radians(-12), 0))
cylinder(fit, (0.85, sheer_y(-2.9), -2.92), (0.85, sheer_y(-2.9) + 0.80, -2.92), 0.014, C["steel"], "steel", seg=6)
rounded_box(fit, 0.85, sheer_y(-2.9) + 0.84, -2.92, 0.05, 0.07, 0.05, C["white"], "white", bevel=0.015)

# swim ladder mounted cleanly aft of the starboard swim platform (platform ends at z=-3.36, teak top at y=0.024)
for dx in (-0.08, 0.08):
    tube(fit, [
        (-0.70 + dx, 0.024, -3.18),
        (-0.70 + dx, 0.105, -3.20),
        (-0.70 + dx, 0.105, -3.38),
        (-0.70 + dx, 0.03,  -3.41),
        (-0.70 + dx, -0.40, -3.41),
    ], 0.011, C["steel"], "steel", seg=5)
for y in (-0.10, -0.30):
    cylinder(fit, (-0.78, y, -3.41), (-0.62, y, -3.41), 0.012, C["steel"], "steel", seg=5)

# outboard: bracket, rounded cowling with a silver band, leg, cavitation plate, gearcase and a three-blade prop
rounded_box(fit, 0, 0.36, -3.10, 0.28, 0.40, 0.10, C["steel"], "steel", bevel=0.015)
def cowling():
    z0, z1 = -3.12, -3.58
    rings = []
    for i in range(9):
        t = i / 8
        z = lerp(z0, z1, t)
        f = lerp(1.0, 0.72, smooth01(0.45, 1.0, t))
        hw, hh = 0.25 * f, 0.30 * lerp(1.0, 0.86, t)
        cy = 0.88 - 0.05 * t
        ring = []
        for k in range(14):
            a = 2 * math.pi * k / 14
            c, s = math.cos(a), math.sin(a)
            ring.append((hw * math.copysign(abs(c) ** 0.8, c), cy + hh * math.copysign(abs(s) ** 0.8, s) - 0.04 * t * max(0.0, s), z))
        rings.append(ring)
    bm, vr, grid = quad_strip_loft(rings, closed=True)
    bm.faces.new(list(reversed(vr[0]))); bm.faces.new(vr[-1])
    p = fit
    before = set(p.bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new("tmp"); bm.to_mesh(me); bm.free()
    p.bm.from_mesh(me); bpy.data.meshes.remove(me)
    for f in p.bm.faces:
        if f in before:
            continue
        y = sum(v.co.z for v in f.verts) / len(f.verts)
        band = 0.80 < y < 0.86 and abs(f.normal.y) < 0.6   # the band runs round the sides, not across the end caps
        p.tag([f], C["silver"] if band else C["graphite"], "steel" if band else "paint")
cowling()
rounded_box(fit, 0, 0.14, -3.32, 0.12, 0.80, 0.22, C["graphite"], "paint", bevel=0.05, seg=1)
rounded_box(fit, 0, -0.26, -3.33, 0.30, 0.025, 0.44, C["graphite"], "paint", bevel=0)
cylinder(fit, (0, -0.44, -3.12), (0, -0.44, -3.50), 0.07, C["graphite"], "paint", seg=10, r2=0.05)
rounded_box(fit, 0, -0.55, -3.36, 0.03, 0.14, 0.20, C["graphite"], "paint", bevel=0)
for k in range(3):
    a = 2 * math.pi * k / 3
    rounded_box(fit, 0.10 * math.cos(a), -0.44 + 0.10 * math.sin(a), -3.53, 0.11, 0.02, 0.06, C["steel"], "steel", bevel=0, rot=(0, 0, a))

fit_ob = bm_to_object("Fittings", fit, BOAT_M)

# join hull + fittings into one mesh, one material
bpy.ops.object.select_all(action='DESELECT')
hull_ob.select_set(True); fit_ob.select_set(True)
bpy.context.view_layer.objects.active = hull_ob
bpy.ops.object.join()
boat = hull_ob
boat.name = boat.data.name = "Boat"
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))

# ------------------------------------------------------------------ windscreen: a curved, raked wrap-around
def windscreen():
    tmp = bmesh.new()
    cols = 18
    lo, hi, frame = [], [], []
    for k in range(cols + 1):
        th = lerp(-math.pi / 2, math.pi / 2, k / cols)
        s = abs(math.sin(th))
        x = 0.97 * math.sin(th)
        z = 0.34 + 0.32 * math.cos(th)
        y = lerp(0.93, sheer_y(z) + 0.04, s ** 2.2)
        h = lerp(0.40, 0.05, s ** 1.6)   # tapers to a sliver where it meets the gunwale
        # raked back towards the cockpit and leaning slightly inwards at the sides
        top = Vector((x * lerp(0.97, 1.0, s), y + h, z - h * 0.75))
        lo.append(tmp.verts.new(g2b(x, y, z)))
        hi.append(tmp.verts.new(g2b(*top)))
        frame.append(tuple(top))
    for k in range(cols):
        tmp.faces.new((lo[k], lo[k + 1], hi[k + 1], hi[k]))
    me = bpy.data.meshes.new("Windscreen"); tmp.to_mesh(me); tmp.free()
    me.materials.append(GLASS_M)
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new("Windscreen", me); scene.collection.objects.link(ob)
    return ob, frame

glass, frame = windscreen()
# its stainless top rail belongs to the opaque mesh
frame_part = Part()
tube(frame_part, frame, 0.013, C["steel"], "steel", seg=6)
fr = bm_to_object("Frame", frame_part, BOAT_M)
bpy.ops.object.select_all(action='DESELECT')
boat.select_set(True); fr.select_set(True); bpy.context.view_layer.objects.active = boat
bpy.ops.object.join()

# ------------------------------------------------------------------ baked ambient occlusion into the vertex colours
def bake_ao(ob, rays=40, dist=0.9, strength=0.85):
    me = ob.data
    me.calc_loop_triangles()
    bm = bmesh.new(); bm.from_mesh(me)
    bvh = BVHTree.FromBMesh(bm)
    # fixed (Fibonacci) directions in the hemisphere around +Z, turned onto each normal
    dirs = []
    for i in range(rays):
        z = 1 - (i + 0.5) / rays
        r = math.sqrt(max(0.0, 1 - z * z))
        a = i * math.pi * (3 - math.sqrt(5))
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    col = me.color_attributes["Col"]
    corner_n = [0] * len(me.loops) * 3
    me.corner_normals.foreach_get("vector", corner_n) if hasattr(me, "corner_normals") else None
    cache = {}
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            n = Vector(corner_n[li * 3:li * 3 + 3]) if any(corner_n[li * 3:li * 3 + 3]) else poly.normal
            key = (vi, round(n.x, 2), round(n.y, 2), round(n.z, 2))
            if key not in cache:
                p = me.vertices[vi].co + n * 0.004
                R = Vector((0, 0, 1)).rotation_difference(n).to_matrix()
                occ = 0.0; wsum = 0.0
                for d in dirs:
                    dd = R @ d
                    w = d.z
                    hit = bvh.ray_cast(p, dd, dist)
                    if hit[0] is not None:
                        occ += w * (1 - (hit[3] / dist)) ** 0.5
                    wsum += w
                ao = 1 - strength * occ / wsum
                # a little sky light: faces looking down get less of it
                ao *= lerp(0.78, 1.0, (n.z + 1) / 2)
                cache[key] = max(0.25, min(1.0, ao))
            ao = cache[key]
            c = col.data[li].color
            col.data[li].color = (c[0] * ao, c[1] * ao, c[2] * ao, 1.0)
    bm.free()

bake_ao(boat)

# ------------------------------------------------------------------ export
def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
boat.select_set(True); glass.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
    export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='AUTO',
    export_vertex_color='MATERIAL', export_animations=False, export_extras=False,
    export_draco_mesh_compression_enable=False)

data = open(OUT, "rb").read()
stats = {
    "file": os.path.basename(OUT),
    "bytes": len(data),
    "sha256": hashlib.sha256(data).hexdigest(),
    "blender": bpy.app.version_string,
    "triangles": {"Boat": tris(boat), "Windscreen": tris(glass)},
    "triangles_total": tris(boat) + tris(glass),
    "mesh_nodes": 2,
    "materials": ["Boat (vertex colour, palette metallicRoughness + emissive)", "Glass (blended)"],
    "draw_calls_with_wake": 3,
}
print("BOAT_STATS", json.dumps(stats))
if STATS:
    with open(STATS, "w", newline="\n") as f:
        json.dump(stats, f, indent=2); f.write("\n")

# ------------------------------------------------------------------ renders (optional)
if RENDERS:
    os.makedirs(RENDERS, exist_ok=True)
    r = scene.render
    r.engine = 'BLENDER_EEVEE'; r.resolution_x, r.resolution_y = 1280, 800; r.image_settings.file_format = 'PNG'
    scene.eevee.taa_render_samples = 48
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new("Sky"); scene.world = world; world.use_nodes = True
    bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = srgb_lin(0x9cc3e0); bg.inputs["Strength"].default_value = 1.1
    sea = bpy.data.materials.new("Sea"); sea.use_nodes = True
    sb = sea.node_tree.nodes["Principled BSDF"]; sb.inputs["Base Color"].default_value = srgb_lin(0x1c5a73); sb.inputs["Roughness"].default_value = 0.12
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.12)); bpy.context.active_object.data.materials.append(sea)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN')); scene.collection.objects.link(sun)
    sun.data.energy = 3.2; sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(-38))
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); scene.collection.objects.link(cam); scene.camera = cam
    def shot(name, frm, at=(0, 0.45, -0.2), lens=40):
        cam.location = g2b(*frm); cam.data.lens = lens
        cam.rotation_euler = (g2b(*at) - g2b(*frm)).to_track_quat('-Z', 'Y').to_euler()
        r.filepath = os.path.join(RENDERS, name + ".png"); bpy.ops.render.render(write_still=True)
    shot("boat-front-quarter", (5.6, 2.6, 6.4))
    shot("boat-rear-quarter", (-5.4, 2.8, -6.6))
    shot("boat-side", (9.5, 1.2, 0.2), lens=45)
    shot("boat-cockpit", (1.6, 4.6, -4.6), at=(0, 0.5, 0.0), lens=32)
