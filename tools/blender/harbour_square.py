"""Harbour Hall and the compass fountain. Run with Blender 5.3, see docs/HARBOUR_SQUARE.md.

Metres, Y up with +Z towards the square. Each landmark has its own ground
pivot. The same orientation is used by the portico and the facade details.
"""
import argparse
from collections import defaultdict
import hashlib
from math import cos, sin, pi, tau, hypot
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb_quantize import quantize

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, default=Path('assets/models/harbour-square-1.glb'))
parser.add_argument('--blend', type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
bpy.ops.wm.read_factory_settings(use_empty=True)

# Stone in sun, shaded reveals, lime render, patinated copper and oiled iroko.
LIME, STONE, SAND, SHADE = 0xffedcd, 0xd9bd94, 0xd88566, 0x905d42
INK, SEA, MINT, GOLD, WOOD = 0x142939, 0x14606a, 0x41998a, 0xe6ac52, 0x804329
HALL, GLASS, BASIN, WATER = 'HarbourHall', 'Fanlights', 'Fountain', 'Water'
parts = defaultdict(list)
side = 0


def face(points, colour, part=HALL):
    # Rotate whole elevations a quarter turn at a time. Blender Z is up.
    vertices = []
    for x, y, z in points:
        for _ in range(side):
            x, z = z, -x
        vertices.append((x, -z, y))
    parts[part].append((vertices, colour))


def panel(x, y, z, w, h, colour, part=HALL):
    a, b, l, t = x-w/2, x+w/2, y-h/2, y+h/2
    face([(a,l,z), (b,l,z), (b,t,z), (a,t,z)], colour, part)


def block(x, y, z, w, h, d, colour):
    a, b, l, t, f, r = x-w/2, x+w/2, y-h/2, y+h/2, z+d/2, z-d/2
    panel(x, y, f, w, h, colour)
    panel(x, y, r, -w, h, colour)
    for i, p, q in [(a,r,f), (b,f,r)]:
        face([(i,l,p), (i,l,q), (i,t,q), (i,t,p)], colour)
    face([(a,t,f), (b,t,f), (b,t,r), (a,t,r)], colour)
    face([(a,l,r), (b,l,r), (b,l,f), (a,l,f)], colour)


def line(x, y, u, v, z, w, colour, part=HALL):
    k = w / (2*hypot(u-x, v-y))
    a, b = (y-v)*k, (u-x)*k
    face([(x-a,y-b,z), (u-a,v-b,z), (u+a,v+b,z), (x+a,y+b,z)], colour, part)


def turn(x, z, profile, n, part=HALL):
    """Lathe a profile in order from bottom to top. Each stop colours the incoming band."""
    for (r,y,_), (s,h,c) in zip(profile, profile[1:]):
        for i in range(n):
            def point(j, radius, height):
                a = tau*(j+.5)/n
                return (x+radius*sin(a), height, z+radius*cos(a))
            band = [point(i,r,y), point(i+1,r,y), point(i+1,s,h), point(i,s,h)]
            face(band[1:] if not r else band[:3] if not s else band, c, part)


def window(x, y, z, lit=True, shutters=False):
    # Inset cobalt casement, high transom and a projecting limestone sill.
    panel(x, y, z+.016, 2.34, 3.22, STONE)
    panel(x, y, z+.04, 2.04, 2.96, INK)
    panel(x, y, z+.06, 1.8, 2.65, 0x285168, GLASS if lit else HALL)
    panel(x, y, z+.08, .08, 2.7, INK)
    panel(x, y+.64, z+.09, 1.81, .1, INK)
    block(x, y-1.58, z+.12, 2.58, .16, .3, LIME)
    if shutters:
        for s in [-1, 1]:
            panel(x+s*1.49, y, z+.032, .59, 2.98, SEA)
            panel(x+s*1.49, y, z+.055, .45, 2.69, 0x114848)


# Streamline Moderne. Continuous shade ledges, a recessed roof terrace
# and a single stepped central pavilion in the manner of a ferry terminal.
block(0,5.84,0,39.8,12.28,23.8,SAND)
for y,w,h,d,c in [(.51,40,1.12,24,STONE), (1.12,40.06,.12,24.06,SEA),
                  (4.54,40.4,.26,24.4,LIME), (4.78,40.42,.13,24.42,SEA),
                  (9.15,40.64,.27,24.64,LIME), (9.38,40.57,.14,24.57,SEA),
                  (11.93,40.7,.44,24.7,LIME), (12.24,40.78,.17,24.78,SEA),
                  (12.48,39.78,.32,23.78,STONE),(12.74,39.98,.2,23.98,LIME)]:
    block(0,y,0,w,h,d,c)
block(0,12.87,0,38.8,.15,22.8,0x7f695a)
block(0,13.55,0,18,1.32,9,STONE)
block(0,14.26,0,18.5,.2,9.5,SEA)
block(0,14.57,0,14,.44,7,LIME)

# The side streets see a long run of sunshades and recessed upper windows.
for side in [1,2,3]:
    z = 19.9 if side != 2 else 11.9
    bays = range(-8,9,4) if side != 2 else range(-16,17,4)
    panel(0,10.52,z+.02,2*max(bays)+3.5,1.62,INK)
    for i,x in enumerate(bays):
        window(x,2.62,z,False)
        window(x,6.93,z,i%3 != 1,True)
        block(x,8.62,z+.2,3.34,.16,.56,LIME)
        panel(x,10.52,z+.06,3.24,1.24,0x32647a,GLASS if i%3==0 else HALL)
        panel(x,10.52,z+.08,.12,1.34,INK)
        panel(x,10.52,z+.1,3.27,.085,INK)
    for x in range(min(bays)-2,max(bays)+3,4):
        block(x,4.54,z+.08,.33,8.91,.32,LIME)

# Two low wings with corner glazing and three parallel bands like ship rails.
side = 0
for s in [-1,1]:
    x = 16.95*s
    window(x,2.62,11.9,False,True)
    panel(x,6.95,11.94,5.43,3.52,LIME)
    panel(x,6.95,11.97,4.99,3.18,INK)
    for k in [-1,0,1]:
        panel(x+1.57*k,6.95,12.01,1.42,2.87,0x214960,GLASS if k==0 else HALL)
        panel(x+1.57*k,7.61,12.04,1.44,.105,INK)
    for j in range(3):
        block(x,8.43+.21*j,12.17,5.55,.11,.69-.14*j,LIME)
    for k in [-1,1]:
        block(x+k*2.84,6.35,11.96,.34,11.95,.2,LIME)
    block(s*10.2,10.56,12.04,19.25,1.69,.28,INK)
    for j in range(6):
        u = s*(5.45+j*2.56)
        panel(u,10.56,12.21,2.37,1.41,0x316277,GLASS if j in (1,4) else HALL)
        panel(u,10.56,12.23,.08,1.41,INK)
    block(s*9.2,12.98,11.53,10.56,.43,1.48,LIME)
    block(s*8.35,13.29,11.52,8.86,.2,1.54,SEA)

# Five open bays beneath a straight projecting marquee with a brass edge.
for i in range(4):
    block(0,.09+.16*i,13.7-.19*i,32-.56*i,.18+.32*i,3.4-.38*i,STONE if i%2 else LIME)
for y,h,w,z,d,c in [(6.49,.19,27.37,13.23,2.76,SEA),(6.76,.36,27.91,13.27,3.11,LIME),
                    (7.33,.78,27.42,13.17,2.82,SAND),(7.83,.24,28.12,13.27,3.17,LIME),
                    (8.06,.22,28.32,13.26,3.35,SEA),(8.23,.14,28.43,13.26,3.39,GOLD)]:
    block(0,y,z,w,h,d,c)
for i,x in enumerate([-13, -7.8, -3.35, 3.35, 7.8, 13]):
    # Widen the central opening so the town's wall lanterns remain visible.
    block(x,3.58,13.8,.91,5.96,.85,LIME)
    block(x,1.01,13.8,1.23,.78,1.21,STONE)
    block(x,6.26,13.8,1.18,.34,1.11,STONE)
    for dx in [-.21,0,.21]:
        panel(x+dx,3.74,14.24,.088,4.07,STONE)
    if i in (0,2,3,5):
        block(x,3.69,14.4,.38,1.08,.32,INK)
        panel(x,3.69,14.57,.27,.79,0xffd482,GLASS)
        block(x,4.27,14.4,.53,.12,.51,GOLD)

for x in [-10.4,-5.2,5.2,10.4]:
    window(x,2.64,11.9,True,True)
    panel(x,5.51,11.94,3.65,1.01,INK)
    panel(x,5.51,11.99,3.36,.78,0x285168)
    panel(x,5.51,12.02,.1,.78,STONE)
for s in [-1,1]:
    block(s*10.51,7.29,14.61,6.32,.24,.12,SEA)
    for j in range(3):
        panel(s*10.42,7.34+.19*(j-1),14.69,6.1-.36*j,.065,LIME)

panel(0,2.65,11.94,4.75,4.31,INK)
block(0,5.39,12.04,4.75,1.33,.26,INK)
panel(0,5.39,12.2,4.36,1.07,0x255868,GLASS)
for i in range(-3,4):
    panel(i*.58,5.39,12.23,.065,1.08,GOLD)
for s in [-1,1]:
    block(2.18*s,2.73,12.04,.38,4.12,.34,LIME)
    panel(s,2.7,12.03,1.94,4.03,WOOD)
    for y in [1.78,3.64]:
        panel(s,y,12.06,1.57,1.58,0x462820)
        panel(s,y,12.09,1.4,1.42,0x693627)
    block(.22*s,2.51,12.18,.09,.79,.1,GOLD)
block(0,4.74,12.1,4.85,.18,.35,GOLD)

# Hand-drawn monoline sign, no font file.
letters = {
    'H': ['06','28','35'], 'A': ['072','35'], 'R': ['06853','42'],
    'B': ['068520','35'], 'O': ['02860'], 'U': ['6028'], 'L': ['602']
}
# Numbers run from bottom left to top right in rows of three.
block(0,7.34,14.79,14.8,1.13,.45,INK)
for i,char in enumerate('HARBOUR HALL'):
    for stroke in letters.get(char,[]):
        def point(d):
            n = int(d)
            return ((i-5.5)*1.1+(n%3-1)*.27,7.34+(n//3-1)*.38)
        for a,b in zip(stroke,stroke[1:]):
            line(*point(a),*point(b),15.04,.096,0xffda88,GLASS)

# A single stepped centre with fluted piers and a harbour sail in low relief.
block(0,10.76,12.48,8.8,5.16,2.48,LIME)
block(0,12.02,12.35,7.04,6.02,2.93,STONE)
block(0,12.61,12.19,5.62,6.18,3.46,LIME)
block(0,12.32,13.94,4.43,5.84,.21,SEA)
for s in [-1,1]:
    for i in range(3):
        u = s*(2.54+i*.55)
        block(u,11.82,13.84,.22,7.09-.52*i,.42,GOLD if i==0 else LIME)
    block(s*4.27,11.09,13.72,.37,5.47,.34,SEA)
for j in range(3):
    block(0,15.76+.23*j,12.33,5.91-1.09*j,.24,3.74-.05*j,SEA if j==1 else LIME)
# Cut from three brass and ivory sheets, facing the square.
face([(-1.24,10.72,14.12),(1.06,10.72,14.12),(1.71,11.27,14.12),(-1.73,11.27,14.12)],GOLD)
face([(-1.56,11.55,14.12),(.13,11.55,14.12),(.13,14.44,14.12)],LIME)
face([(.39,11.55,14.12),(1.57,11.55,14.12),(.39,13.72,14.12)],GOLD)
for i in range(2):
    panel(0,10.37-.26*i,14.1,3.86-i*.74,.1,LIME)
# The town supplies the shared flag, pole and two wall lanterns in both modes.

# Compass fountain. Coping, recessed tile band and glazed bowls share one mesh.
turn(0,0,[(4.79,0,None),(4.79,.22,SHADE),(4.58,.32,STONE),(4.58,.65,SEA),
          (4.76,.72,GOLD),(4.83,.8,LIME),(4.83,.97,STONE),(4.74,1.04,LIME),
          (4.27,1.04,LIME),(4.18,.94,STONE),(4.18,.51,SEA)],32,BASIN)
turn(0,0,[(1.14,.65,None),(1.14,.98,SEA),(.72,1.1,STONE),(.43,1.5,LIME),
          (.55,1.96,SEA),(1.43,2.15,0x338475),(1.84,2.54,MINT),(1.87,2.66,GOLD),
          (1.69,2.66,LIME),(1.58,2.4,SEA)],24,BASIN)
turn(0,0,[(.45,2.4,None),(.28,3.05,SEA),(.91,3.3,MINT),(.96,3.42,GOLD),
          (.81,3.42,LIME),(.79,3.25,SEA)],20,BASIN)
turn(0,0,[(.26,3.25,None),(.18,3.75,SEA),(.32,3.84,GOLD),(.32,3.99,GOLD),
          (.21,4.05,SEA),(0,4.05,SEA)],12,BASIN)
for r,h,n in [(4.22,.9,32),(1.68,2.59,24),(.82,3.37,20)]:
    turn(0,0,[(r,h,None),(.88*r,h,0x3bafbb),(0,h,0x147c91)],n,WATER)
# Slender streams follow ballistic arcs. Narrow rings mark the impact points.
for i in range(8):
    a = i*tau/8
    def stream(r,y,u,v):
        return ((r+u)*sin(a)+v*cos(a),y,(r+u)*cos(a)-v*sin(a))
    for r,y,end,base in [(1.73,2.62,3.28,.9),(.85,3.4,1.39,2.59)]:
        last = None
        for j in range(7):
            t = j/6
            ht = y+.69*t-(y-base+.73)*t*t
            ring = [stream(r+(end-r)*t,ht,.037*cos(b*tau/4),.037*sin(b*tau/4)) for b in range(4)]
            if last:
                for k in range(4):
                    face([last[k-1],last[k],ring[k],ring[k-1]],0x8fdfe4 if k%2 else 0xdbfcf8,WATER)
            last = ring
        if r>1:
            turn(end*sin(a),end*cos(a),[(.35,.916,None),(.29,.916,0xb8f7ec),
                 (.12,.94,0x5abad0),(0,1.08,0xdffff7)],10,WATER)
def material(name, roughness, metal):
    mat = bpy.data.materials.new(name)
    mat.use_backface_culling = True
    nodes = mat.node_tree.nodes
    bsdf = nodes['Principled BSDF']
    vc = nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def linear(hex_colour):
    def decode(n):
        v = n/255
        return v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4
    return tuple(decode((hex_colour >> i) & 255) for i in (16,8,0))


masonry = material('Lime and copper',.74,.06)
materials = {HALL:masonry, GLASS:material('Fanlights',.28,.09),
             BASIN:masonry, WATER:material('Basin water',.19,.1)}
counts = {}
for name, faces in parts.items():
    vertices, polys = {}, []
    for points,_ in faces:
        polys.append(tuple(vertices.setdefault(tuple(round(n,6) for n in p),len(vertices)) for p in points))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(list(vertices), [], polys)
    assert not mesh.validate(verbose=True)
    mesh.update()
    mesh.materials.append(materials[name])
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    uv = mesh.uv_layers.new(name='Local')
    col = mesh.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='CORNER')
    for p,(_,colour) in zip(mesh.polygons,faces):
        # Per-face planar projections, consistent 4 m tile size. Reuse UV space.
        assert p.area > 1e-7 and abs(p.normal.length-1) < .0001
        axis = max(range(3),key=lambda k:abs(p.normal[k]))
        rgb = linear(colour)
        for li in p.loop_indices:
            pos = mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv = (pos[(axis+1)%3]/4,pos[(axis+2)%3]/4)
            # Soft contact shade at plinths and the recessed gallery.
            shade = .73 + .27*min(1,max(0,pos.z/1.55))
            if name == HALL and 11.88 < -pos.y < 12.5 and abs(pos.x)<13.5 and pos.z<8:
                shade *= .7
            col.data[li].color = (*(v*shade for v in rgb),1)
    mesh.calc_loop_triangles()
    assert min(t.area for t in mesh.loop_triangles)>1e-8
    counts[name] = len(mesh.loop_triangles)
    if name in (BASIN,WATER):
        obj.location.y = -65  # placed for editing, exported with local pivots below

if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)
for obj in bpy.context.scene.objects:
    obj.location.y = 0
args.out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',export_yup=True,
                          export_texcoords=False,export_normals=True,export_materials='EXPORT',
                          export_vertex_color='MATERIAL',export_animations=False,export_extras=False)
data = quantize(args.out.read_bytes())
args.out.write_bytes(data)
print('Harbour Square',bpy.app.version_string,counts,sum(counts.values()),len(data),hashlib.sha256(data).hexdigest())
