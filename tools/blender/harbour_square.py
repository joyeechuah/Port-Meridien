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
LIME, STONE, SAND, SHADE = 0xffedcd, 0xd9bd94, 0xc78352, 0x905d42
INK, SEA, MINT, GOLD, WOOD = 0x142939, 0x196562, 0x41998a, 0xe6ac52, 0x804329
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


def arch(x, y, z, r, width, colour, depth=0, part=HALL, steps=10):
    """A radial moulding, or a filled fan when the inner radius is zero."""
    def pt(i, radius, back=0):
        a = pi*i/steps
        return (x+radius*cos(a), y+radius*sin(a), z-back)
    for i in range(steps):
        j = i+1
        edge = [pt(i, r+width), pt(j, r+width), pt(j, r)]
        face(edge + ([pt(i, r)] if r else []), colour, part)
        if depth:
            face([pt(i,r), pt(j,r), pt(j,r,depth), pt(i,r,depth)], STONE)
            face([pt(i,r+width,depth), pt(j,r+width,depth), pt(j,r+width), pt(i,r+width)], colour)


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


# Main volume and hipped pantile roof. The two lower eaves continue round the back.
block(0, 6, 0, 39.8, 12.6, 23.8, SAND)
for y,w,h,d,c in [(.58,40,1.3,24,STONE), (4.87,40.24,.28,24.24,LIME),
                  (11.86,40,.32,24,STONE), (12.32,40.6,.44,24.6,LIME),
                  (12.61,40.8,.14,24.8,0x66382c)]:
    block(0,y,0,w,h,d,c)
for s in [-1, 1]:
    face([(-20.4*s,12.68,12.4*s), (20.4*s,12.68,12.4*s),
          (11*s,15.6,0), (-11*s,15.6,0)], 0xb45537)
    face([(20.4*s,12.68,12.4*s), (20.4*s,12.68,-12.4*s), (11*s,15.6,0)], 0x92432d)
block(0,15.61,0,22.5,.22,.32,0x813b2b)

# The public elevations are read obliquely through a windscreen.
for side in [1, 2, 3]:
    z = 19.9 if side != 2 else 11.9
    bays = range(-8, 9, 4) if side != 2 else range(-16, 17, 4)
    for i,x in enumerate(bays):
        if side != 2 and x == (8 if side == 3 else -8):
            continue  # south corner pavilion
        window(x,2.64,z,False)
        window(x,7.1,z,i%3 != 1,True)
        arch(x,8.74,z+.025,0,1.16,INK,steps=6)
        arch(x,8.74,z+.08,1.16,.18,LIME,steps=6)
        panel(x,10.89,z+.05,2.42,.72,SEA)
        panel(x,10.89,z+.075,2.18,.51,INK)
    for x in range(min(bays)-2,max(bays)+3,4):
        block(x,6,z+.09,.34,11.8,.3,STONE)

side = 0
for s in [-1, 1]:
    x = 16.95*s
    block(x,7.1,9,6.1,14.4,6,SAND)
    for dx in [-2.8,2.8]:
        block(x+dx,7.2,11.96,.51,14.4,.16,LIME)
    for y,w,h,c in [(.5,6.16,1.12,STONE),(5,6.34,.26,LIME),(11.86,6.34,.32,LIME),
                    (14.3,6.48,.4,LIME),(14.65,6.68,.3,SEA)]:
        block(x,y,9,w,h,w,c)
    for side in [0, 1 if s>0 else 3]:
        u,z = (x,12) if not side else (-9*s,20)
        window(u,2.68,z,False,True)
        window(u,7.53,z,True,True)
        arch(u,9.16,z+.06,0,1.12,0x1f454e,steps=8)
        arch(u,9.16,z+.16,1.12,.22,LIME,.13,steps=8)
        for dx in [-1.4,0,1.4]:
            panel(u+dx,13.12,z+.07,.86,1.18,INK)
            panel(u+dx,13.12,z+.09,.6,.95,SEA)
    side = 0
    turn(x,9,[(3.04,14.8,None),(2.65,15.5,SEA),(2.35,16.85,MINT),
              (1.81,17.91,0x2d807b),(.96,18.62,SEA),(.42,18.8,0x155551),
              (.41,19.2,GOLD),(.11,19.48,INK),(0,20.72,GOLD)],12)
    # Weathered metal joints bring out the ribs at road distance.
    for i in range(12):
        a = (i+.5)*tau/12
        def rib(r,y,b):
            return (x+r*sin(a+b), y, 9+r*cos(a+b))
        for (r,y),(q,h) in [((2.68,15.5),(2.38,16.85)), ((2.38,16.85),(1.84,17.91)),
                             ((1.84,17.91),(.99,18.62))]:
            face([rib(r,y,-.017),rib(r,y,.017),rib(q,h,.017),rib(q,h,-.017)],0x195954)
# Five open arches, recessed timber doors and gilded fanlights.
for i in range(4):
    block(0,.09+.16*i,13.7-.19*i,32-.56*i,.18+.32*i,3.4-.38*i,STONE if i%2 else LIME)
block(0,8.48,13.05,27,1.34,2.5,LIME)
block(0,9.25,13.07,27.5,.24,2.84,STONE)
block(0,9.5,13.07,27.8,.28,2.9,SEA)
for i in range(6):
    x = (i-2.5)*5.2
    block(x,3.16,13.8,.86,5.12,.85,LIME)
    block(x,1.01,13.8,1.23,.78,1.21,STONE)
    block(x,5.54,13.8,1.2,.46,1.3,STONE)
    block(x,5.85,13.8,1.34,.18,1.42,LIME)
    panel(x,3.44,14.24,.41,3.4,STONE)
    panel(x,3.44,14.25,.26,3.18,0xe7ceae)
    if i in (0,2,3,5):
        block(x,3.69,14.4,.38,1.08,.32,INK)
        panel(x,3.69,14.57,.27,.79,0xffd482,GLASS)
        block(x,4.27,14.4,.53,.12,.51,GOLD)

for x in [-10.4,-5.2,0,5.2,10.4]:
    arch(x,5.91,14.25,2.15,.45,LIME,.93,steps=12)
    arch(x,5.91,14.27,2.14,.09,0xba8560,steps=12)
    # Fill the spandrels. The clear span below is real, right through to the back wall.
    for i in range(12):
        a,b = pi*i/12, pi*(i+1)/12
        l,r = x+2.6*cos(a), x+2.6*cos(b)
        face([(l,5.91+2.6*sin(a),14.2),(l,8.55,14.2),
              (r,8.55,14.2),(r,5.91+2.6*sin(b),14.2)],STONE)
    block(x,8.21,14.31,.42,.83,.24,STONE)
    panel(x,8.2,14.45,.22,.38,SEA)
    if x:
        window(x,2.64,11.9,True,True)
        window(x,6.98,11.9,False)
        window(x,10.65,11.9,True)
    else:
        panel(0,2.65,11.94,4.75,4.31,INK)
        arch(0,4.79,12.08,0,1.98,0x276979,part=GLASS)
        arch(0,4.79,12.15,1.98,.34,LIME,.2)
        for i in range(1,8):
            line(0,4.79,1.99*cos(i*pi/8),4.79+1.99*sin(i*pi/8),12.12,.075,GOLD)
        for s in [-1,1]:
            block(2.18*s,2.73,12.04,.38,4.12,.34,LIME)
            panel(s,2.7,12.03,1.94,4.03,WOOD)
            for y in [1.78,3.64]:
                panel(s,y,12.06,1.57,1.58,0x462820)
                panel(s,y,12.09,1.4,1.42,0x693627)
            block(.22*s,2.51,12.18,.09,.79,.1,GOLD)
        block(0,4.74,12.1,4.85,.18,.35,GOLD)

# Hand-drawn monoline sign and the harbour compass, no font file.
letters = {
    'H': ['06','28','35'], 'A': ['072','35'], 'R': ['06853','42'],
    'B': ['068520','35'], 'O': ['02860'], 'U': ['6028'], 'L': ['602']
}
# Numbers run from bottom left to top right in rows of three.
block(0,8.76,14.37,14.8,1.13,.28,INK)
for i,char in enumerate('HARBOUR HALL'):
    for stroke in letters.get(char,[]):
        def point(d):
            n = int(d)
            return ((i-5.5)*1.1+(n%3-1)*.27,8.76+(n//3-1)*.38)
        for a,b in zip(stroke,stroke[1:]):
            line(*point(a),*point(b),14.53,.096,0xffda88,GLASS)

face([(-11,9.6,14.1),(11,9.6,14.1),(0,14.6,14.1)],LIME)
face([(-9.3,9.87,14.14),(9.3,9.87,14.14),(0,14.07,14.14)],SEA)
for s in [-1,1]:
    line(0,14.6,s*11.3,9.5,14.23,.31,0x93523a)
    face([(0,14.6,14.1),(11.3*s,9.5,14.1),(11.3*s,9.5,11.8),(0,14.6,11.8)][::s],0xb25337)
for i in range(8):
    def star(angle,r,z):
        return (sin(angle)*r,11.6+cos(angle)*r,z)
    a = i*tau/8
    tip = star(a,1.69 if i%2==0 else 1.12,14.29)
    face([star(a,0,14.29),tip,star(a-pi/8,.54,14.29)],GOLD)
    face([star(a,0,14.29),star(a+pi/8,.54,14.29),tip],LIME)
block(0,16.82,0,.1,3,.1,INK)
block(1.05,17.76,0,2.1,1.1,.045,SEA)

# Compass fountain. Coping, recessed tile band and glazed bowls share one mesh.
turn(0,0,[(4.79,0,None),(4.79,.22,SHADE),(4.58,.32,STONE),(4.58,.65,SEA),
          (4.76,.72,GOLD),(4.83,.8,LIME),(4.83,.97,STONE),(4.74,1.04,LIME),
          (4.27,1.04,LIME),(4.18,.94,STONE),(4.18,.51,SEA)],32,BASIN)
turn(0,0,[(1.14,.65,None),(1.14,.98,SEA),(.72,1.1,STONE),(.43,1.5,LIME),
          (.55,1.96,SEA),(1.43,2.15,0x338475),(1.84,2.54,MINT),(1.87,2.66,GOLD),
          (1.69,2.66,LIME),(1.58,2.4,SEA)],24,BASIN)
turn(0,0,[(.45,2.4,None),(.28,3.05,SEA),(.91,3.3,MINT),(.96,3.42,GOLD),
          (.81,3.42,LIME),(.79,3.25,SEA)],20,BASIN)
turn(0,0,[(.26,3.25,None),(.11,3.75,SEA),(.27,3.93,GOLD),(.03,4.32,GOLD),
          (0,4.39,SEA)],12,BASIN)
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
