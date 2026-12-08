# Survival Energy · cenário 3D da favela (hero do site)
# Gera a favela proceduralmente no Blender 5.3, faz bake de oclusão (Cycles/GPU) nas cores de vértice,
# exporta 3d/build/favela.raw.glb + models/favela.json (paradas da câmera, caminhos, hotspots, luzes).
# Passo a passo para regenerar o cenário do site:
#   1) blender -b --factory-startup -P 3d/favela.py              -> 3d/build/favela.raw.glb (~22 MB) + models/favela.json
#      (-- render: também renderiza as prévias em Cycles; -- quick: prévias rápidas; -- stops: uma prévia por parada)
#   2) npx gltfpack@1.3 -i 3d/build/favela.raw.glb -o models/favela.glb -cc -kn -km -vp 15 -vt 16
#      (quantiza e comprime com EXT_meshopt_compression: ~5,6 MB; UV com 16 bits porque as UVs são em metros)
#   3) npx esbuild js/src/favela3d.js --bundle --minify --format=iife --target=es2020 --outfile=js/favela3d.min.js
#      e troque o ?v= em js/src/favela3d.js (VERSION) e no index.html
import bpy, math, random, json, os, sys
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'src')
OUT_GLB = os.path.join(HERE, 'build', 'favela.raw.glb')
OUT_JSON = os.path.join(PROJ, 'models', 'favela.json')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RENDER = 'render' in ARGS
NOBAKE = 'nobake' in ARGS
R = random.Random(55)

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

def srgb2lin(c):
    c = c / 255.0 if c > 1 else c
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hexcol(h, jitter=0.0):
    h = h.lstrip('#')
    rgb = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    if jitter:
        k = 1 + R.uniform(-jitter, jitter)
        rgb = [max(0, min(255, v * k)) for v in rgb]
    return (srgb2lin(rgb[0]), srgb2lin(rgb[1]), srgb2lin(rgb[2]), 1.0)

WHITE = (1.0, 1.0, 1.0, 1.0)

# ---------------------------------------------------------------- geometry batches
class Geo:
    def __init__(self, name):
        self.name = name; self.v = []; self.uv = []; self.col = []; self.f = []
    def grid(self, o, eu, ev, nu, nv, uvf, col):
        """o: origin Vector, eu/ev: edge vectors (full length). uvf(p)->(u,v). nu,nv subdivisions"""
        base = len(self.v)
        for j in range(nv + 1):
            for i in range(nu + 1):
                p = o + eu * (i / nu) + ev * (j / nv)
                self.v.append((p.x, p.y, p.z)); self.uv.append(uvf(p, i / nu, j / nv)); self.col.append(col)
        for j in range(nv):
            for i in range(nu):
                a = base + j * (nu + 1) + i
                self.f.append((a, a + 1, a + nu + 2, a + nu + 1))
    def quad(self, p0, p1, p2, p3, uvs, col=WHITE):
        base = len(self.v)
        for p, t in zip((p0, p1, p2, p3), uvs):
            self.v.append(tuple(p)); self.uv.append(t); self.col.append(col)
        self.f.append((base, base + 1, base + 2, base + 3))
    def tri(self, p0, p1, p2, uvs, col=WHITE):
        base = len(self.v)
        for p, t in zip((p0, p1, p2), uvs):
            self.v.append(tuple(p)); self.uv.append(t); self.col.append(col)
        self.f.append((base, base + 1, base + 2))

G = {}
def geo(name):
    if name not in G: G[name] = Geo(name)
    return G[name]

def nseg(length, cell):
    return max(1, int(math.ceil(length / cell)))

# world-projected UVs (texture scale = metres per tile)
def uv_wall_x(scale, ou=0.0, ov=0.0):   # wall running along X
    return lambda p, a, b: (p.x / scale + ou, p.z / scale + ov)
def uv_wall_y(scale, ou=0.0, ov=0.0):   # wall running along Y
    return lambda p, a, b: (p.y / scale + ou, p.z / scale + ov)
def uv_top(scale, ou=0.0, ov=0.0):
    return lambda p, a, b: (p.x / scale + ou, p.y / scale + ov)

def box(name, x0, y0, z0, x1, y1, z1, col, scale=1.5, cell=2.0, faces='xXyYzZ', ou=0.0, ov=0.0):
    g = geo(name)
    V = Vector
    if 'y' in faces:  # south face (normal -Y)
        g.grid(V((x0, y0, z0)), V((x1 - x0, 0, 0)), V((0, 0, z1 - z0)), nseg(x1 - x0, cell), nseg(z1 - z0, cell), uv_wall_x(scale, ou, ov), col)
    if 'Y' in faces:  # north face (normal +Y)
        g.grid(V((x1, y1, z0)), V((x0 - x1, 0, 0)), V((0, 0, z1 - z0)), nseg(x1 - x0, cell), nseg(z1 - z0, cell), lambda p, a, b: (-p.x / scale + ou, p.z / scale + ov), col)
    if 'x' in faces:  # west face (normal -X)
        g.grid(V((x0, y1, z0)), V((0, y0 - y1, 0)), V((0, 0, z1 - z0)), nseg(y1 - y0, cell), nseg(z1 - z0, cell), lambda p, a, b: (-p.y / scale + ou, p.z / scale + ov), col)
    if 'X' in faces:  # east face (normal +X)
        g.grid(V((x1, y0, z0)), V((0, y1 - y0, 0)), V((0, 0, z1 - z0)), nseg(y1 - y0, cell), nseg(z1 - z0, cell), uv_wall_y(scale, ou, ov), col)
    if 'Z' in faces:  # top
        g.grid(V((x0, y0, z1)), V((x1 - x0, 0, 0)), V((0, y1 - y0, 0)), nseg(x1 - x0, cell), nseg(y1 - y0, cell), uv_top(scale, ou, ov), col)
    if 'z' in faces:  # bottom
        g.grid(V((x0, y1, z0)), V((x1 - x0, 0, 0)), V((0, y0 - y1, 0)), nseg(x1 - x0, cell), nseg(y1 - y0, cell), uv_top(scale, ou, ov), col)

def cylinder(name, cx, cy, z0, z1, r, col, sides=14, scale=1.0, cap=True):
    """smooth side (shared ring vertices) + flat top cap"""
    g = geo(name)
    base = len(g.v)
    for zz in (z0, z1):
        for i in range(sides + 1):
            a = 2 * math.pi * i / sides
            g.v.append((cx + r * math.cos(a), cy + r * math.sin(a), zz)); g.uv.append((i / sides * 2 * math.pi * r / scale, zz / scale)); g.col.append(col)
    for i in range(sides):
        a = base + i; b = base + sides + 1 + i
        g.f.append((a, a + 1, b + 1, b))
    if cap:
        cb = len(g.v)
        g.v.append((cx, cy, z1)); g.uv.append((0.5, 0.5)); g.col.append(col)
        for i in range(sides):
            a = 2 * math.pi * i / sides
            g.v.append((cx + r * math.cos(a), cy + r * math.sin(a), z1)); g.uv.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a))); g.col.append(col)
        for i in range(sides):
            g.f.append((cb, cb + 1 + i, cb + 1 + (i + 1) % sides))

def tube(name, pts, r, col, sides=4):
    """tube along a polyline with shared ring vertices (smooth, light)"""
    g = geo(name)
    pts = [Vector(p) for p in pts]
    clean = [pts[0]]
    for p in pts[1:]:
        if (p - clean[-1]).length > 1e-5: clean.append(p)
    pts = clean
    n = len(pts)
    if n < 2: return
    rings = []
    for k in range(n):
        p = pts[k]
        d = (pts[1] - p) if k == 0 else (p - pts[k - 1]) if k == n - 1 else (pts[k + 1] - pts[k - 1])
        if d.length < 1e-6: d = Vector((1, 0, 0))
        d.normalize()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        s1 = d.cross(up).normalized(); s2 = d.cross(s1).normalized()
        rings.append(len(g.v))
        for i in range(sides):
            t = 2 * math.pi * i / sides
            q = p + s1 * math.cos(t) * r + s2 * math.sin(t) * r
            g.v.append((q.x, q.y, q.z)); g.uv.append((i / sides, k / (n - 1))); g.col.append(col)
    for k in range(n - 1):
        a, b = rings[k], rings[k + 1]
        for i in range(sides):
            i2 = (i + 1) % sides
            g.f.append((a + i, a + i2, b + i2, b + i))

def catenary(p0, p1, sag, n=10):
    p0 = Vector(p0); p1 = Vector(p1); pts = []
    for i in range(n + 1):
        t = i / n; p = p0.lerp(p1, t); p.z -= sag * 4 * t * (1 - t); pts.append(tuple(p))
    return pts

# vertical decal/poster quad on a wall plane. axis: 'x+' wall facing +X at x=const, etc.
def wall_quad(name, face, c, w, h, uvrect, col=WHITE, rot=0.0, off=0.02, segs=1):
    """face: '+x','-x','+y','-y' (direction the quad faces). c=(x,y,z) centre on the wall."""
    g = geo(name)
    cx, cy, cz = c
    # "right" as seen by a viewer looking at the quad's front face
    if face == '+x':   right = Vector((0, 1, 0));  nrm = Vector((1, 0, 0))
    elif face == '-x': right = Vector((0, -1, 0)); nrm = Vector((-1, 0, 0))
    elif face == '+y': right = Vector((-1, 0, 0)); nrm = Vector((0, 1, 0))
    else:              right = Vector((1, 0, 0));  nrm = Vector((0, -1, 0))
    up = Vector((0, 0, 1))
    if rot:
        cr, sr = math.cos(rot), math.sin(rot)
        right, up = right * cr + up * sr, up * cr - right * sr
    o = Vector((cx, cy, cz)) + nrm * off
    u0, v0, u1, v1 = uvrect
    if segs == 1:
        g.quad(o - right * w / 2 - up * h / 2, o + right * w / 2 - up * h / 2, o + right * w / 2 + up * h / 2, o - right * w / 2 + up * h / 2, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], col)
    else:
        g.grid(o - right * w / 2 - up * h / 2, right * w, up * h, 1, segs, lambda p, a, b: (u0 + (u1 - u0) * a, v0 + (v1 - v0) * b), col)

def px2uv(x0, y0, x1, y1, W=2048, H=2048):
    return (x0 / W, 1 - y1 / H, x1 / W, 1 - y0 / H)

# ---------------------------------------------------------------- terrain & corridors
SLOPE = 0.42
def ground(x, y):
    if y < -21.0:
        return -min(-21.0 - y, 45.0) * 0.30
    if y <= -1.2:
        return 0.0
    h = (y + 1.2) * SLOPE
    h += 0.55 * math.sin(x * 0.055 + y * 0.03) * min(1.0, (y + 1.2) / 6)
    if y > 70: h += (y - 70) * 0.25
    return h

STREET = (-140.0, -10.5, 140.0, -1.5)
STREET2 = (9.0, -90.0, 17.5, -10.5)      # rua transversal descendo para o sul (abre a vista da câmera de abertura)
STAIRS = (-1.4, -1.5, 1.4, 47.0)
LAND_Y0, LAND_Y1 = 12.4, 15.6
BECO = (-20.4, 13.0, -1.4, 15.0)
BECO2 = (-20.4, 13.0, -18.6, 44.6)
LAJE_HOUSE = (-29.6, 35.6, -20.4, 44.6)
SHOP = (-9.6, -1.5, -1.4, 5.6)
CORRIDORS = [STREET, STREET2, STAIRS, BECO, BECO2]
LAJE_BASE = ground((LAJE_HOUSE[0] + LAJE_HOUSE[2]) / 2, LAJE_HOUSE[1]) + 0.15
LAJE_TOP = LAJE_BASE + 2 * 2.8

def stairs_z(y):
    if y <= -1.5: return 0.15
    if y <= LAND_Y0: return 0.15 + (y + 1.5) * 0.43
    if y <= LAND_Y1: return 0.15 + (LAND_Y0 + 1.5) * 0.43
    return 0.15 + (LAND_Y0 + 1.5) * 0.43 + (y - LAND_Y1) * 0.43
LAND_Z = stairs_z(LAND_Y0)
B2_Y0, B2_Y1 = BECO[3], LAJE_HOUSE[1]
def beco2_z(y):
    if y <= B2_Y0: return LAND_Z
    t = min(1.0, (y - B2_Y0) / (B2_Y1 - B2_Y0))
    return LAND_Z + t * (ground(-19.5, B2_Y1) + 0.1 - LAND_Z)

def overlap(a, b, m=0.0):
    return a[0] < b[2] - m and a[2] > b[0] + m and a[1] < b[3] - m and a[3] > b[1] + m

def split_rect(h, c):
    """pieces of rect h outside rect c (left, right, and the bottom/top strips between them)"""
    if not overlap(h, c): return [h]
    out = []
    if h[0] < c[0]: out.append((h[0], h[1], c[0], h[3]))
    if h[2] > c[2]: out.append((c[2], h[1], h[2], h[3]))
    mx0, mx1 = max(h[0], c[0]), min(h[2], c[2])
    if h[1] < c[1]: out.append((mx0, h[1], mx1, c[1]))
    if h[3] > c[3]: out.append((mx0, c[3], mx1, h[3]))
    return [r for r in out if r[2] - r[0] >= 2.4 and r[3] - r[1] >= 2.8]

# ---------------------------------------------------------------- palette
PLASTER = ['#e9dcb8', '#d9a066', '#6fa8a0', '#c96a5a', '#7fb069', '#e4c84f', '#9cc3d5', '#d98fa0', '#f0ece2', '#b9b4a8', '#3d6fb6', '#e07b39', '#88c0b0', '#f2b5a0']

# ---------------------------------------------------------------- data for the site (three.js coords: x, z, -y)
def T(v): return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]
DATA = {'stops': [], 'paths': [], 'hotspots': [], 'lamps': [], 'kites': [], 'overview': {}, 'sun': None}

HOUSES = []

def near_tour(r):
    # houses close to the camera path get finer AO grids
    for c in (STAIRS, BECO, BECO2, (-20, -12, 20, 0), LAJE_HOUSE):
        if overlap(r, (c[0] - 14, c[1] - 14, c[2] + 14, c[3] + 14)): return True
    return False

def adj_base(r):
    """floor level for a house rect: follows the corridor it fronts, else the downhill ground."""
    x0, y0, x1, y1 = r
    xc, yc = (x0 + x1) / 2, (y0 + y1) / 2
    e = 0.06
    if abs(y0 - STREET[3]) < e and y1 > STREET[3]: return 0.15, 'street', '-y', None
    if abs(y1 - STREET[1]) < e and y0 < STREET[1]: return 0.15, 'street', '+y', None
    if (abs(x1 - STREET2[0]) < e or abs(x0 - STREET2[2]) < e) and y0 < STREET2[3]:
        return ground((STREET2[0] + STREET2[2]) / 2, yc) + 0.15, 'street2', ('+x' if abs(x1 - STREET2[0]) < e else '-x'), yc
    if (abs(x1 - STAIRS[0]) < e or abs(x0 - STAIRS[2]) < e) and y1 > STAIRS[1] and y0 < STAIRS[3]:
        yd = min(max(y0 + 1.0, STAIRS[1]), STAIRS[3])
        return stairs_z(yd) + 0.18, 'stairs', ('+x' if abs(x1 - STAIRS[0]) < e else '-x'), yd
    if (abs(y0 - BECO[3]) < e or abs(y1 - BECO[1]) < e) and x1 > BECO[0] and x0 < BECO[2]:
        return LAND_Z + 0.18, 'beco', ('-y' if abs(y0 - BECO[3]) < e else '+y'), None
    if (abs(x1 - BECO2[0]) < e or abs(x0 - BECO2[2]) < e) and y1 > BECO2[1] and y0 < BECO2[3]:
        yd = min(max(y0 + 1.0, BECO2[1]), BECO2[3])
        return beco2_z(yd) + 0.18, 'beco2', ('+x' if abs(x1 - BECO2[0]) < e else '-x'), yd
    return ground(xc, y0) + 0.05, None, '-y', None

def carve(r, blockers):
    pieces = [r]
    for c in blockers:
        if not overlap(r, c): continue
        nxt = []
        for q in pieces: nxt.extend(split_rect(q, c))
        pieces = nxt
        if not pieces: break
    return pieces

def place_houses():
    rects = [(SHOP, {'floors': 3, 'shop': True}), (LAJE_HOUSE, {'floors': 2, 'laje': True})]
    reserved = [SHOP, LAJE_HOUSE]
    def add(r):
        for q in carve(r, CORRIDORS + reserved):
            rects.append((q, {})); reserved.append(q)
    def row_x(ye, xa, xb, north):      # a row of houses fronting a corridor edge that runs along X
        x = xa
        while x < xb:
            w = R.uniform(3.6, 6.4); d = R.uniform(5.0, 7.6)
            add((x, ye, min(x + w, xb), ye + d) if north else (x, ye - d, min(x + w, xb), ye))
            x += w + R.choice([0.0, 0.0, 0.0, 0.0, 0.3])
    def row_y(xe, ya, yb, east):       # a row fronting a corridor edge that runs along Y
        y = ya
        while y < yb:
            d = R.uniform(3.8, 6.2); w = R.uniform(5.0, 7.4)
            add((xe, y, xe + w, min(y + d, yb)) if east else (xe - w, y, xe, min(y + d, yb)))
            y += d + R.choice([0.0, 0.0, 0.0, 0.0, 0.3])
    row_y(STAIRS[0], STAIRS[1], STAIRS[3], False); row_y(STAIRS[2], STAIRS[1], STAIRS[3], True)
    row_x(BECO[1], BECO[0], BECO[2], False); row_x(BECO[3], BECO2[2], BECO[2], True)
    row_y(BECO2[0], BECO2[1], BECO2[3], False); row_y(BECO2[2], BECO[3], BECO2[3] + 3.0, True)
    row_x(STREET[3], -134.0, 134.0, True); row_x(STREET[1], -112.0, 112.0, False)
    row_y(STREET2[0], -66.0, STREET2[3], False); row_y(STREET2[2], -66.0, STREET2[3], True)
    def free(r):
        if any(overlap(r, c, 0.0) for c in CORRIDORS): return False
        return not any(overlap(r, q, -0.02) for q in reserved)
    # hill + south rows on a jittered grid
    for gy, yr, xr in ((7.2, (-1.5, 74.0), 134.0), (7.0, (-26.0, -10.5), 112.0), (8.0, (-66.0, -26.0), 112.0)):
        y = yr[0]
        while y < yr[1]:
            depth = R.uniform(5.0, 7.4) if y > -10 else R.uniform(5.0, 7.0)
            x = -xr + R.uniform(0, 3)
            while x < xr:
                w = R.uniform(3.8, 6.6)
                gap = R.choice([0.0, 0.0, 0.0, 0.35, 0.7, 1.1])
                add((x, y + R.uniform(0, 0.5), x + w, y + depth))
                x += w + gap
            y += depth + R.choice([0.0, 0.0, 0.4, 0.9])
    return rects

# ---------------------------------------------------------------- house builder
WIN_TYPES = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (3, 3), (0, 0), (1, 0)]
LIT = {(0, 1), (1, 1), (2, 1), (3, 3)}
DOORS = [(0, 2), (2, 2), (3, 2), (0, 2)]

def atlas4(i, j):
    return (i / 4 + 0.004, 1 - (j + 1) / 4 + 0.004, (i + 1) / 4 - 0.004, 1 - j / 4 - 0.004)

def add_window(face, c, w, h, kind):
    u = atlas4(*kind)
    wall_quad('Windows', face, c, w, h, u, WHITE, off=0.025)

def wall_openings(face, x0, y0, x1, y1, z0, z1, floor_i, lit_bias, is_ground, door_ok, rect_meta, fine=True, door_at=None):
    """windows/doors on one wall of a floor. face direction tells along which axis the wall runs."""
    along_x = face in ('+y', '-y')
    a0, a1 = (x0, x1) if along_x else (y0, y1)
    L = a1 - a0
    fixed = x0 if face == '-x' else x1 if face == '+x' else y0 if face == '-y' else y1
    n = max(0, int(L / 2.3))
    if n == 0: return
    slots = [a0 + L * (k + 0.5) / n + R.uniform(-0.25, 0.25) * (L / n - 1.3) for k in range(n)]
    door_slot = -1
    if is_ground and door_ok:
        door_slot = R.randrange(n) if door_at is None else min(range(n), key=lambda k: abs(slots[k] - door_at))
        if door_at is not None: slots[door_slot] = min(max(door_at, a0 + 0.7), a1 - 0.7)
    for k, s in enumerate(slots):
        if k == door_slot:
            dz = z0 + 1.06
            kind = R.choice(DOORS)
            p = (s, fixed, dz) if along_x else (fixed, s, dz)
            wall_quad('Windows', face, p, 0.95, 2.12, atlas4(*kind), WHITE, off=0.025)
            continue
        if R.random() < 0.22: continue
        kind = R.choice(WIN_TYPES)
        if kind in LIT and R.random() > lit_bias: kind = (0, 0)
        ww, wh = (1.2, 1.05) if kind != (3, 0) else (0.8, 0.5)
        cz = z0 + (1.55 if kind != (3, 0) else 2.0)
        p = (s, fixed, cz) if along_x else (fixed, s, cz)
        add_window(face, p, ww * R.uniform(0.9, 1.1), wh, kind)
        if not fine: continue
        # sill
        sz = cz - wh / 2 - 0.05
        if along_x:
            yy = fixed
            dy = 0.09 if face == '+y' else -0.09
            box('Concrete', s - ww / 2 - 0.06, min(yy, yy + dy), sz - 0.05, s + ww / 2 + 0.06, max(yy, yy + dy), sz, WHITE, cell=4, faces=('Y' if face == '+y' else 'y') + 'Z')
        else:
            xx = fixed
            dx = 0.09 if face == '+x' else -0.09
            box('Concrete', min(xx, xx + dx), s - ww / 2 - 0.06, sz - 0.05, max(xx, xx + dx), s + ww / 2 + 0.06, sz, WHITE, cell=4, faces=('X' if face == '+x' else 'x') + 'Z')
        # AC unit now and then
        if not is_ground and R.random() < 0.08:
            acz = cz + 0.95
            if along_x:
                dy = 0.32 if face == '+y' else -0.32
                box('Plastic', s + 0.7, min(fixed, fixed + dy), acz, s + 1.5, max(fixed, fixed + dy), acz + 0.52, hexcol('#e4e4df'), cell=4)
            else:
                dx = 0.32 if face == '+x' else -0.32
                box('Plastic', min(fixed, fixed + dx), s + 0.7, acz, max(fixed, fixed + dx), s + 1.5, acz + 0.52, hexcol('#e4e4df'), cell=4)

def roof_props(x0, y0, x1, y1, top, fine):
    # water tank
    if R.random() < 0.6:
        cx = R.uniform(x0 + 0.9, x1 - 0.9); cy = R.uniform(y0 + 0.9, y1 - 0.9)
        r = R.uniform(0.46, 0.6)
        box('Concrete', cx - r - 0.1, cy - r - 0.1, top, cx + r + 0.1, cy + r + 0.1, top + 0.32, WHITE, cell=3)
        cylinder('Tank', cx, cy, top + 0.32, top + 1.22, r, hexcol('#2f6fd0', 0.08), sides=12)
        cylinder('Tank', cx, cy, top + 1.22, top + 1.3, r * 0.92, hexcol('#2a62bd'), sides=12)
    # rebar spikes at corners (vergalhões)
    if R.random() < (0.55 if fine else 0.18):
        for (cx, cy) in ((x0 + 0.12, y0 + 0.12), (x1 - 0.12, y0 + 0.12), (x0 + 0.12, y1 - 0.12), (x1 - 0.12, y1 - 0.12)):
            for k in range(2):
                hgt = R.uniform(0.5, 1.3)
                ox, oy = R.uniform(-0.06, 0.06), R.uniform(-0.06, 0.06)
                tube('Rebar', [(cx + ox, cy + oy, top), (cx + ox + R.uniform(-0.05, 0.05), cy + oy, top + hgt)], 0.012, WHITE, sides=3)
    # parapet / half wall under construction
    if R.random() < 0.5:
        side = R.choice('nsew'); hh = R.uniform(0.4, 1.1)
        if side == 'n': box('Brick', x0, y1 - 0.15, top, x1, y1, top + hh, WHITE, cell=1.0 if fine else 2.5)
        if side == 's': box('Brick', x0, y0, top, x1, y0 + 0.15, top + hh, WHITE, cell=1.0 if fine else 2.5)
        if side == 'w': box('Brick', x0, y0, top, x0 + 0.15, y1, top + hh, WHITE, cell=1.0 if fine else 2.5)
        if side == 'e': box('Brick', x1 - 0.15, y0, top, x1, y1, top + hh, WHITE, cell=1.0 if fine else 2.5)
    # satellite dish
    if R.random() < 0.3:
        cx = R.choice((x0 + 0.4, x1 - 0.4)); cy = R.choice((y0 + 0.4, y1 - 0.4))
        tube('Metal', [(cx, cy, top), (cx, cy, top + 1.0)], 0.025, WHITE, sides=4)
        g = geo('Plastic'); c = Vector((cx, cy - 0.05, top + 1.15)); col = hexcol('#d9d9d4')
        rad = 0.42
        for i in range(10):
            a0 = 2 * math.pi * i / 10; a1 = 2 * math.pi * (i + 1) / 10
            p0 = c + Vector((math.cos(a0) * rad, -0.12, math.sin(a0) * rad)); p1 = c + Vector((math.cos(a1) * rad, -0.12, math.sin(a1) * rad))
            g.tri(c, p1, p0, [(0.5, 0.5), (1, 1), (0, 1)], col)
            g.tri(c, p0, p1, [(0.5, 0.5), (0, 1), (1, 1)], col)

def build_house(r, meta):
    x0, y0, x1, y1 = r
    base, adj, door_face, door_at = adj_base(r)
    if meta.get('shop'): base, adj, door_face, door_at = 0.15, 'street', '-y', None
    if meta.get('laje'): base, adj, door_face, door_at = LAJE_BASE, 'beco2', '+x', LAJE_HOUSE[1] + 1.0
    fine = near_tour(r)
    cell = 1.1 if fine else 3.4
    lowest = min(ground(x0, y0), ground(x1, y0), ground(x0, y1), ground(x1, y1), base) - 0.4
    back_ground = max(ground(x0, y1), ground(x1, y1))
    n = meta.get('floors') or R.choices([1, 2, 3, 4], [10, 34, 40, 16])[0]
    FH = 2.8 if (meta.get('shop') or meta.get('laje')) else R.uniform(2.65, 3.0)
    if not meta.get("laje"):
        while base + n * FH < back_ground + 2.0: n += 1
    if y0 < -10.5: n = min(n, 3)
    # keep the view from the laje open: houses downhill of it stay below its parapet
    if not meta and -44.0 < (x0 + x1) / 2 < -6.0 and y1 <= LAJE_HOUSE[1] + 0.1 and y0 > 9.0:
        while n > 1 and base + n * FH > LAJE_TOP - 1.3: n -= 1
    # the beco's clotheslines are strung from upper windows: that stretch keeps 3 floors at least
    if adj == 'beco' and x1 > -9.8 and x0 < -3.2: n = max(n, 3)
    lit_bias = 0.28
    z = base
    fx0, fy0, fx1, fy1 = x0, y0, x1, y1
    prev_fy0 = y0
    for f in range(n):
        za = lowest if f == 0 else z
        zb = z + FH - 0.14
        # material per floor
        if f == 0:
            m = 'Plaster' if R.random() < 0.62 else 'Brick'
        else:
            m = 'Brick' if R.random() < 0.62 else 'Plaster'
        if R.random() < 0.15 and m == 'Plaster': m = 'PlasterOld'
        col = hexcol(R.choice(PLASTER), 0.06) if m != 'Brick' else hexcol('#ffffff', 0.10)
        # cantilever (puxadinho) on upper floors toward the downhill side
        if f > 0 and R.random() < 0.28 and not meta.get('laje') and not meta.get('shop'):
            fy0 = y0 - R.uniform(0.3, 0.8)
            for c in CORRIDORS:
                if fy0 < c[3] and fy0 > c[1] and fx1 > c[0] and fx0 < c[2]: fy0 = y0
        else:
            fy0 = y0
        # upper floors sometimes sit a little off to one side
        fx0, fx1 = x0, x1
        if f > 0 and R.random() < 0.25 and not meta.get('laje') and not meta.get('shop'):
            sh = R.uniform(-0.45, 0.45)
            cand = (x0 + sh, fy0, x1 + sh, fy1)
            if not any(overlap(cand, c) for c in CORRIDORS + [SHOP, LAJE_HOUSE]): fx0, fx1 = x0 + sh, x1 + sh
        faces = 'xXyY'
        if meta.get('shop') and f == 0:
            # shop: walls on 3 sides, an open front with an interior
            box(m, fx0, fy0, za, fx1, fy1, zb, col, cell=cell, faces='xXY')
            op0, op1 = fx0 + 0.6, fx1 - 0.6
            box(m, fx0, fy0, za, op0, fy0 + 0.2, zb, col, cell=cell, faces='yxX')
            box(m, op1, fy0, za, fx1, fy0 + 0.2, zb, col, cell=cell, faces='yxX')
            box(m, op0, fy0, base + 2.75, op1, fy0 + 0.2, zb, col, cell=cell, faces='yz')
            # interior: back wall with shelves, side walls dark, floor, ceiling light
            wall_quad('Windows', '-y', ((op0 + op1) / 2, fy0 + 3.6, base + 1.35), op1 - op0, 2.7, atlas4(2, 3), WHITE, off=0.0)
            box('Concrete', op0, fy0 + 0.2, base - 0.05, op1, fy0 + 3.6, base, hexcol('#7d7a74'), cell=1.0, faces='Z')
            box('Plaster', op0, fy0 + 0.2, base + 2.75, op1, fy0 + 3.6, base + 2.8, hexcol('#2a2622'), cell=1.0, faces='z')
            box('Plaster', op0 - 0.02, fy0 + 0.2, base, op0, fy0 + 3.6, base + 2.75, hexcol('#3b332c'), cell=1.0, faces='X')
            box('Plaster', op1, fy0 + 0.2, base, op1 + 0.02, fy0 + 3.6, base + 2.75, hexcol('#3b332c'), cell=1.0, faces='x')
            box('Glow', op0 + 0.4, fy0 + 1.0, base + 2.72, op1 - 0.4, fy0 + 1.12, base + 2.75, WHITE, cell=8, faces='z')
            # rolled-up steel door
            box('Metal', op0 - 0.1, fy0 - 0.28, base + 2.75, op1 + 0.1, fy0 + 0.02, base + 3.05, hexcol('#8d9296'), cell=2)
            # sign board (emissive) above the opening
            wall_quad('Sign', '-y', ((op0 + op1) / 2, fy0 - 0.115, base + 3.5), min(5.4, op1 - op0 + 0.6), 1.26, px2uv(0, 910, 1024, 1150), WHITE, off=0.0)
            box('Metal', op0 - 0.2, fy0 - 0.1, base + 2.85, op1 + 0.2, fy0, base + 4.15, hexcol('#151515'), cell=2, faces='yZz')
            DATA['lamps'].append({'p': T(((op0 + op1) / 2, fy0 + 1.0, base + 2.6)), 's': 2.2, 'c': '#ffd9a0'})
        else:
            box(m, fx0, fy0, za, fx1, fy1, zb, col, cell=cell, faces=faces)
            for face, (ax0, ay0, ax1, ay1) in (('-y', (fx0, fy0, fx1, fy0)), ('+y', (fx0, fy1, fx1, fy1)), ('-x', (fx0, fy0, fx0, fy1)), ('+x', (fx1, fy0, fx1, fy1))):
                wall_openings(face, ax0, ay0, ax1, ay1, z, zb, f, lit_bias, f == 0, face == door_face, meta, fine, door_at)
            if m == 'Brick':   # exposed concrete frame: corner columns over the brick infill
                for (cx, cy, fc) in (((fx0, fy0, 'xy'), (fx1, fy0, 'Xy'), (fx0, fy1, 'xY'), (fx1, fy1, 'XY')) if fine else ((fx0, fy0, 'xy'), (fx1, fy0, 'Xy'))):
                    px0 = cx - 0.04 if cx == fx0 else cx - 0.2; px1 = cx + 0.2 if cx == fx0 else cx + 0.04
                    py0 = cy - 0.04 if cy == fy0 else cy - 0.2; py1 = cy + 0.2 if cy == fy0 else cy + 0.04
                    box('Concrete', px0, py0, za, px1, py1, zb, hexcol('#d8d4cc', 0.05), cell=3.0 if fine else 9.0, faces=fc)
        # slab: an edge band between floors; the roof slab also gets its top
        ov = 0.08
        roof = (f == n - 1)
        box('Concrete', fx0 - ov, fy0 - ov, zb, fx1 + ov, fy1 + ov, zb + 0.14, WHITE, cell=cell if roof else 99.0, faces='xXyYZ' if roof else 'xXyY')
        if not roof and (fy0 < y0 - 0.01):   # cantilever: its underside shows
            box('Concrete', fx0 - ov, fy0 - ov, zb - 0.001, fx1 + ov, y0, zb, WHITE, cell=3.0, faces='z')
        if f > 0 and prev_fy0 < fy0 - 0.01:   # ledge left by the cantilever below: show its top
            box('Concrete', fx0 - ov, prev_fy0 - ov, z - 0.14, fx1 + ov, fy0, z, WHITE, cell=3.0, faces='Z')
        prev_fy0 = fy0
        z += FH
    top = z
    HOUSES.append({'r': (fx0, fy0, fx1, fy1), 'top': top, 'base': base, 'n': n, 'meta': meta})
    if meta.get('laje'):
        return top
    # roof: laje props or fibre-cement roof
    if R.random() < 0.34:
        h0, h1 = top + 0.35, top + 0.95
        g = geo('Fibro'); col = hexcol('#b8b3a6', 0.08)
        # single pitch, falling to the south
        o = Vector((x0 - 0.3, y0 - 0.35, h0)); eu = Vector((x1 - x0 + 0.6, 0, 0)); ev = Vector((0, y1 - y0 + 0.7, h1 - h0))
        g.grid(o, eu, ev, nseg(x1 - x0, 2.0), nseg(y1 - y0, 2.0), lambda p, a, b: (p.x / 1.2, (p.y + p.z * 0.4) / 1.2), col)
        g.grid(o + ev, -ev, eu, nseg(y1 - y0, 2.0), nseg(x1 - x0, 2.0), lambda p, a, b: (p.x / 1.2, (p.y + p.z * 0.4) / 1.2), col)
        for (px, py) in ((x0, y0), (x1, y0)):
            box('Brick', px - 0.1, py - 0.1, top, px + 0.1, py + 0.1, h0, WHITE, cell=1)
        box('Brick', x0, y1 - 0.12, top, x1, y1, h1, WHITE, cell=cell)
    else:
        roof_props(x0, y0, x1, y1, top, fine)
    return top

# ---------------------------------------------------------------- build everything
rects = place_houses()
print('houses', len(rects))
for r, meta in rects:
    build_house(r, meta)

# street, sidewalks, curbs
box('Asphalt', -140, -9.0, -0.4, 140, -3.0, 0.0, WHITE, scale=4.0, cell=1.5, faces='Z')
box('Sidewalk', -140, -3.0, -0.4, 140, -1.5, 0.15, WHITE, scale=1.6, cell=1.5, faces='yZ')
box('Sidewalk', -140, -10.5, -0.4, 140, -9.0, 0.15, WHITE, scale=1.6, cell=1.5, faces='YZ')
# cross street running downhill to the south (follows the ground)
def surface(name, x0, y0, x1, y1, zf, cell, scale, col):
    g = geo(name)
    nx, ny = nseg(x1 - x0, cell), nseg(y1 - y0, cell)
    b = len(g.v)
    for j in range(ny + 1):
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx; y = y0 + (y1 - y0) * j / ny
            g.v.append((x, y, zf(x, y))); g.uv.append((x / scale, y / scale)); g.col.append(col)
    for j in range(ny):
        for i in range(nx):
            a = b + j * (nx + 1) + i
            g.f.append((a, a + 1, a + nx + 2, a + nx + 1))
surface('Asphalt', 10.5, -90.0, 16.0, -9.0, lambda x, y: ground(x, y), 1.5, 4.0, WHITE)
surface('Sidewalk', 9.0, -90.0, 10.5, -10.5, lambda x, y: ground(x, y) + 0.15, 1.5, 1.6, WHITE)
surface('Sidewalk', 16.0, -90.0, 17.5, -10.5, lambda x, y: ground(x, y) + 0.15, 1.5, 1.6, WHITE)
# yellow curb paint at the stair foot and a few street marks
box('Paint', -1.6, -3.05, 0.0, 1.6, -2.95, 0.16, hexcol('#f2e600'), cell=1, faces='yZ')
for x in range(-60, 61, 6):
    box('Paint', x, -6.08, 0.0, x + 2.8, -5.92, 0.004, hexcol('#e9e3c9'), cell=3, faces='Z')

# stairs: steps + side curbs + handrail
y = STAIRS[1]
while y < STAIRS[3]:
    zt = stairs_z(y + 0.01)
    if LAND_Y0 <= y < LAND_Y1:
        box('Concrete', STAIRS[0], y, zt - 0.6, STAIRS[2], LAND_Y1, zt, WHITE, scale=1.5, cell=0.7, faces='yZ')
        y = LAND_Y1; continue
    run = 0.42
    box('Concrete', STAIRS[0], y, zt - 0.6, STAIRS[2], y + run, zt + 0.18, WHITE, scale=1.5, cell=0.7, faces='yZxX')
    y += run
rail = []
y = STAIRS[1] + 0.4
while y < STAIRS[3] - 0.3:
    rail.append((0.0, y, stairs_z(y) + 1.1)); y += 1.2
tube('Rail', rail, 0.03, hexcol('#f2e600'), sides=6)
for p in rail[::3]:
    tube('Rail', [(0.0, p[1], p[2] - 1.0), (0.0, p[1], p[2])], 0.025, hexcol('#f2e600'), sides=6)

# beco floor + drain, beco2 steps, external stair to the laje
box('Concrete', BECO[0], BECO[1], LAND_Z - 0.6, BECO[2], BECO[3], LAND_Z + 0.18, WHITE, scale=1.5, cell=0.6, faces='Z')
box('Concrete', BECO[0], 13.95, LAND_Z + 0.18, BECO[2], 14.05, LAND_Z + 0.185, hexcol('#5c5a55'), cell=2, faces='Z')
y = B2_Y0
while y < B2_Y1:
    zt = beco2_z(y + 0.01) + 0.18
    box('Concrete', BECO2[0], y, zt - 0.6, BECO2[2], y + 0.44, zt, WHITE, scale=1.5, cell=0.6, faces='yZ')
    y += 0.44
ES0 = B2_Y1
es_rise = LAJE_TOP - (beco2_z(B2_Y1) + 0.18)
es_steps = int(es_rise / 0.2) + 1
es_run = (LAJE_HOUSE[3] - 1.4 - ES0) / es_steps
for k in range(es_steps):
    yk = ES0 + k * es_run; zk = beco2_z(B2_Y1) + 0.18 + (k + 1) * es_rise / es_steps
    box('Concrete', BECO2[0] + 0.05, yk, zk - 0.25, BECO2[2] - 0.1, yk + es_run + 0.02, zk, WHITE, scale=1.5, cell=0.6, faces='xXyZz')
ES_TOP_Y = ES0 + es_steps * es_run
box('Concrete', BECO2[0] + 0.05, ES_TOP_Y, LAJE_TOP - 0.25, BECO2[2] - 0.1, LAJE_HOUSE[3], LAJE_TOP, WHITE, cell=0.6, faces='xXyYZz')
tube('Rail', [(BECO2[2] - 0.12, ES0, beco2_z(B2_Y1) + 1.2), (BECO2[2] - 0.12, ES_TOP_Y, LAJE_TOP + 1.0), (BECO2[2] - 0.12, LAJE_HOUSE[3], LAJE_TOP + 1.0)], 0.025, hexcol('#1d1d1d'), sides=5)

# laje rooftop dressing
lx0, ly0, lx1, ly1 = LAJE_HOUSE
LT = LAJE_TOP
box('Plaster', lx0, ly0, LT, lx1, ly0 + 0.15, LT + 0.5, hexcol('#efe9dc'), cell=0.8, faces='xXyYZ')   # low front curb (painted)
wall_quad('Decals', '+y', (lx1 - 2.4, ly0 + 0.15, LT + 0.25), 2.3, 0.456, px2uv(8, 660, 1016, 860), WHITE, off=0.015)
box('Brick', lx0, ly0, LT, lx0 + 0.15, ly1, LT + 0.9, WHITE, cell=0.8)
box('Brick', lx0, ly1 - 0.15, LT, lx1 - 1.9, ly1, LT + 1.6, WHITE, cell=0.8)      # back wall (half built)
# water tank with painted band "A NOVA ORDEM NA AMÉRICA LATINA" on a block wall
box('Plaster', lx0 + 0.6, ly1 - 1.6, LT, lx0 + 4.2, ly1 - 0.15, LT + 1.4, hexcol('#f2f0ea'), cell=0.6)
cylinder('Tank', lx0 + 2.4, ly1 - 0.9, LT + 1.4, LT + 2.4, 0.64, hexcol('#2f6fd0'), sides=18)
# plastic chairs + table
for (cx, cy) in ((lx0 + 1.2, ly0 + 1.4), (lx0 + 2.2, ly0 + 1.1)):
    box('Plastic', cx - 0.25, cy - 0.25, LT + 0.42, cx + 0.25, cy + 0.25, LT + 0.47, hexcol('#f4f4f0'), cell=2)
    box('Plastic', cx - 0.25, cy + 0.2, LT + 0.47, cx + 0.25, cy + 0.25, LT + 0.95, hexcol('#f4f4f0'), cell=2)
    for (ox, oy) in ((-0.22, -0.22), (0.22, -0.22), (-0.22, 0.22), (0.22, 0.22)):
        box('Plastic', cx + ox - 0.02, cy + oy - 0.02, LT, cx + ox + 0.02, cy + oy + 0.02, LT + 0.42, hexcol('#f4f4f0'), cell=2)
# churrasqueira (brick barbecue)
box('Brick', lx1 - 1.6, ly1 - 1.1, LT, lx1 - 0.4, ly1 - 0.2, LT + 1.0, WHITE, cell=0.5)
box('Brick', lx1 - 1.3, ly1 - 0.9, LT + 1.0, lx1 - 0.7, ly1 - 0.4, LT + 2.1, WHITE, cell=0.5)

# ---------------------------------------------------------------- poles, wires, lamps
POLES = []
def pole(x, y, z0, h=8.8):
    box('Concrete', x - 0.14, y - 0.14, z0 - 0.5, x + 0.14, y + 0.14, z0 + h, hexcol('#c9c6bf'), cell=2.0, faces='xXyYZ')
    box('Concrete', x - 0.9, y - 0.08, z0 + h - 0.6, x + 0.9, y + 0.08, z0 + h - 0.45, hexcol('#c9c6bf'), cell=2.0)
    POLES.append((x, y, z0 + h - 0.5))
    return (x, y, z0 + h - 0.5)
for x in range(-66, 67, 16):
    pole(x + 0.5, -2.25, 0.15)
    # street lamp arm + head
    tube('Metal', [(x + 0.5, -2.25, 7.6), (x + 0.5, -3.9, 8.0)], 0.04, WHITE, sides=5)
    box('Metal', x + 0.3, -4.3, 7.85, x + 0.7, -3.7, 8.02, hexcol('#3a3a3a'), cell=2)
    DATA['lamps'].append({'p': T((x + 0.5, -4.0, 7.8)), 's': 3.2, 'c': '#ffb15c'})
sp = []
for yy in (3.0, 15.0, 27.0, 39.0):
    sp.append(pole(1.25, yy, stairs_z(yy), 7.4))
    DATA['lamps'].append({'p': T((0.85, yy, stairs_z(yy) + 4.2)), 's': 1.8, 'c': '#ffcf86'})
    box('Metal', 0.75, yy - 0.15, stairs_z(yy) + 4.25, 1.25, yy + 0.15, stairs_z(yy) + 4.4, hexcol('#2a2a2a'), cell=2)
# wires along the street and up the stairs
for k in range(len(POLES)):
    a = POLES[k]
    for b in POLES[k + 1:k + 2]:
        if abs(a[1] - b[1]) < 1 and abs(a[0] - b[0]) < 20:
            for dz in (0.0, -0.35, -0.7, -1.05):
                tube('Wire', catenary((a[0], a[1] + R.uniform(-0.3, 0.3), a[2] + dz), (b[0], b[1] + R.uniform(-0.3, 0.3), b[2] + dz), R.uniform(0.35, 0.9), 12), 0.013, WHITE, sides=4)
for k in range(len(sp) - 1):
    a, b = sp[k], sp[k + 1]
    for dz in (0.0, -0.4, -0.8):
        tube('Wire', catenary((a[0], a[1], a[2] + dz), (b[0], b[1], b[2] + dz), R.uniform(0.4, 0.8), 12), 0.013, WHITE, sides=4)
tube('Wire', catenary(POLES[4], sp[0], 0.8, 14), 0.013, WHITE, sides=4)
# "gatos": wires from poles to nearby houses
for (px, py, pz) in POLES + sp:
    near = [h for h in HOUSES if abs((h['r'][0] + h['r'][2]) / 2 - px) < 16 and abs((h['r'][1] + h['r'][3]) / 2 - py) < 14]
    R.shuffle(near)
    for h in near[:5]:
        x0, y0, x1, y1 = h['r']
        tx = min(max(px, x0), x1); ty = min(max(py, y0), y1)
        tz = min(h['top'] - 0.6, pz + R.uniform(-2.0, 1.0))
        tube('Wire', catenary((px, py, pz - R.uniform(0, 1.0)), (tx, ty, tz), R.uniform(0.3, 1.2), 10), 0.011, WHITE, sides=4)
# wires criss-crossing the beco and stairs (between houses)
for k in range(14):
    xx = R.uniform(-19, -2)
    tube('Wire', catenary((xx, BECO[1] - 0.1, LAND_Z + R.uniform(3.6, 5.2)), (xx + R.uniform(-3, 3), BECO[3] + 0.1, LAND_Z + R.uniform(3.6, 5.2)), R.uniform(0.1, 0.4), 6), 0.011, WHITE, sides=4)
for k in range(18):
    yy = R.uniform(0, 44)
    z0 = stairs_z(yy) + R.uniform(3.4, 5.5)
    tube('Wire', catenary((STAIRS[0] - 0.1, yy, z0), (STAIRS[2] + 0.1, yy + R.uniform(-2, 2), z0 + R.uniform(-0.6, 0.6)), R.uniform(0.15, 0.5), 6), 0.011, WHITE, sides=4)

# ---------------------------------------------------------------- brand art: mural, throw-up, tags, posters
SHOP_H = next(h for h in HOUSES if h['meta'].get('shop'))
sx0, sy0, sx1, sy1 = SHOP_H['r']
# big onça mural on the shop house's upper floors, facing the street
wall_quad('Decals', '-y', ((sx0 + sx1) / 2, sy0, 0.15 + 2.8 + 2.75), (sx1 - sx0) - 0.5, ((sx1 - sx0) - 0.5) * 0.625, px2uv(0, 0, 1024, 640), WHITE, off=0.03)
# throw-up on the east wall of the shop at the stair entrance (faces +x toward the stairs)
wall_quad('Decals', '+x', (sx1, (sy0 + sy1) / 2 - 0.4, 1.6), 3.6, 1.35, px2uv(1024, 0, 2048, 384), WHITE, off=0.03)
# pixação up high on houses along the street
for h in HOUSES:
    x0, y0, x1, y1 = h['r']
    if abs(y0 - STREET[3]) < 0.1 and h['n'] >= 2 and R.random() < 0.5 and not h['meta'].get('shop'):
        row = R.choice([(1040, 390, 1660, 610), (1030, 610, 1740, 815), (1050, 830, 1560, 1020)])
        # in the band between the top floor's windows (they end 2.08 m up) and the slab: never over a window
        asp = (row[3] - row[1]) / (row[2] - row[0])
        w = min(x1 - x0 - 0.6, 3.4, 0.55 / asp)
        wall_quad('Decals', '-y', ((x0 + x1) / 2, y0, h['base'] + 2.8 * (h['n'] - 1) + 2.40), w, w * asp, px2uv(*row), WHITE, off=0.035)
# tags at stairs level
tags = [(1060, 1060, 1560, 1215), (1090, 1250, 1660, 1355), (1110, 1390, 1800, 1505)]
for k, yy in enumerate((19.0, 24.5, 31.0, 36.0)):
    t = tags[k % 3]; w = 1.6
    face = '+x' if k % 2 == 0 else '-x'
    xx = STAIRS[0] if face == '+x' else STAIRS[2]
    wall_quad('Decals', face, (xx, yy, stairs_z(yy) + 2.1), w, w * (t[3] - t[1]) / (t[2] - t[0]), px2uv(*t), WHITE, off=0.03, rot=R.uniform(-0.06, 0.06))
# BECO sign at the landing and SOBE arrow
wall_quad('Decals', '+x', (STAIRS[0], 12.0, LAND_Z + 2.3), 0.8, 0.41, px2uv(800, 1200, 1014, 1310), WHITE, off=0.03)
wall_quad('Decals', '-y', (-6.0, BECO[3], LAND_Z + 2.6), 1.1, 0.56, px2uv(300, 1180, 560, 1340), WHITE, off=0.03)
wall_quad('Decals', '-x', (STAIRS[2], 6.5, stairs_z(6.5) + 2.6), 0.5, 0.33, px2uv(10, 1180, 240, 1330), WHITE, off=0.03)

def poster_uv(c, r):
    return (c * 0.25 + 0.002, 1 - (r + 1) * 768 / 2048 + 0.002, (c + 1) * 0.25 - 0.002, 1 - r * 768 / 2048 - 0.002)
# lambe-lambe wall at stop 2 (east wall of the stairs, facing -x i.e. toward the camera standing on the stairs)
PST = [((0, 0), 'SITE_33'), ((1, 0), 'SITE_12'), ((2, 1), 'nova-ordem'), ((2, 0), 'SITE_22'), ((3, 0), 'SITE_25'), ((0, 1), 'SITE_23'), ((3, 1), 'mais-55'), ((1, 1), 'SITE_9')]
LAMBE_Y = [4.6, 5.45, 6.3, 7.15, 8.0, 8.85, 9.7, 10.55]
for k, ((c, r), pid) in enumerate(PST):
    yy = LAMBE_Y[k]
    zc = stairs_z(yy) + (1.75 if k % 2 == 0 else 1.62) + R.uniform(-0.05, 0.08)
    wall_quad('Posters', '-x', (STAIRS[2], yy, zc), 0.8, 1.2, poster_uv(c, r), WHITE, off=0.03 + k * 0.002, rot=R.uniform(-0.035, 0.035))
    DATA['hotspots'].append({'id': 'poster-' + pid, 'kind': 'poster', 'ref': pid, 'stop': 1, 'p': T((STAIRS[2] - 0.08, yy, zc + 0.2))})
# stickers on the stair pole and walls
for k in range(8):
    yy = R.uniform(3.6, 11.5)
    wall_quad('Posters', '-x', (STAIRS[2], yy, stairs_z(yy) + R.uniform(0.6, 0.95)), 0.22, 0.22, (k * 0.125, 0.0, (k + 1) * 0.125, 0.125), WHITE, off=0.04, rot=R.uniform(-0.3, 0.3))
for k in range(6):
    yy = R.uniform(3.6, 11.5)
    wall_quad('Posters', '+x', (STAIRS[0], yy, stairs_z(yy) + R.uniform(1.0, 2.4)), 0.22, 0.22, (((k + 3) % 8) * 0.125, 0.0, (((k + 3) % 8) + 1) * 0.125, 0.125), WHITE, off=0.04, rot=R.uniform(-0.3, 0.3))
# more posters on the west wall facing the camera's back (seen when turning)
for k, ((c, r), pid) in enumerate(PST[:4]):
    yy = 5.0 + k * 1.3
    wall_quad('Posters', '+x', (STAIRS[0], yy, stairs_z(yy) + 1.7), 0.7, 1.05, poster_uv(c, r), WHITE, off=0.03, rot=R.uniform(-0.04, 0.04))

# ---------------------------------------------------------------- garments
GA = json.load(open(os.path.join(SRC, 'garments.json')))
def garment_uv(gid):
    c, r = GA[gid][0], GA[gid][1]
    return (c * 0.25 + 0.002, 1 - (r + 1) * 0.25 + 0.002, (c + 1) * 0.25 - 0.002, 1 - r * 0.25 - 0.002)
def hang(gid, face, c, size, stop, back=None, segs=6):
    # front side + back side (back uses its own cell or mirrors the front)
    wall_quad('Garments', face, c, size, size, garment_uv(gid), WHITE, off=0.0, segs=segs)
    opp = {'+x': '-x', '-x': '+x', '+y': '-y', '-y': '+y'}[face]
    bu = garment_uv(back or gid)
    if not back: bu = (bu[2], bu[1], bu[0], bu[3])
    wall_quad('Garments', opp, c, size, size, bu, WHITE if back else (0.5, 0.5, 0.5, 1.0), off=0.0, segs=segs)
    DATA['hotspots'].append({'id': gid, 'kind': 'garment', 'stop': stop, 'p': T((c[0], c[1], c[2] + size * 0.1))})
def pin(x, y, z):
    box('Plastic', x - 0.012, y - 0.02, z - 0.05, x + 0.012, y + 0.02, z + 0.03, hexcol(R.choice(['#f2ff00', '#e8343c', '#1f4fd1', '#2fa84f'])), cell=4)

# stop 0 · rack (arara) on the sidewalk in front of the shop
rx0, rx1, ry, rz = sx0 + 0.9, sx0 + 5.3, sy0 - 0.75, 0.15 + 1.82
tube('Metal', [(rx0, ry, 0.15), (rx0, ry, rz), (rx1, ry, rz), (rx1, ry, 0.15)], 0.025, hexcol('#cfcfcf'), sides=6)
tube('Metal', [(rx0 - 0.25, ry, 0.17), (rx0 + 0.25, ry, 0.17)], 0.02, hexcol('#cfcfcf'), sides=5)
tube('Metal', [(rx1 - 0.25, ry, 0.17), (rx1 + 0.25, ry, 0.17)], 0.02, hexcol('#cfcfcf'), sides=5)
for k, gid in enumerate(['tee-onca-degrade', 'tee-azul', 'tee-amarela', 'tee-onca-preta']):
    gx = rx0 + 0.6 + k * 1.07
    tube('Metal', [(gx - 0.2, ry, rz - 0.12), (gx, ry, rz - 0.04), (gx + 0.2, ry, rz - 0.12), (gx - 0.2, ry, rz - 0.12)], 0.006, hexcol('#222222'), sides=3)
    tube('Metal', [(gx, ry, rz - 0.04), (gx, ry, rz + 0.03)], 0.006, hexcol('#222222'), sides=3)
    hang(gid, '-y', (gx, ry - 0.01 * k, rz - 0.52), 0.86, 0)
DATA['hotspots'].append({'id': 'mural-onca', 'kind': 'brand', 'stop': 0, 'p': T(((sx0 + sx1) / 2, sy0 - 0.1, 0.15 + 2.8 + 2.75))})

# stop 2 · clotheslines across the beco, strung from windows on three floors:
# the nearer the line, the lower it hangs, so from the stop every piece shows above the one in front
lines = [(-4.6, 2.55), (-6.5, 4.2), (-8.4, 6.45)]
items = [[('regata-frente', 'regata-costas'), ('tee-55', None)], [('shorts', None), ('meias', None)], [('tee-guadalupe', None), ('tee-costas', None)]]
for li, (xx, hgt) in enumerate(lines):
    lz = LAND_Z + 0.18 + hgt
    tube('Wire', catenary((xx, BECO[1] + 0.02, lz), (xx - 0.3, BECO[3] - 0.02, lz), 0.12, 8), 0.008, hexcol('#e6e6e6'), sides=4)
    for k, (gid, back) in enumerate(items[li]):
        yy = BECO[1] + 0.55 + k * 0.9
        size = 0.82 if gid not in ('meias',) else 0.55
        zz = lz - 0.04 - size / 2
        hang(gid, '+x', (xx - 0.15 * (yy - BECO[1]) / 1.6, yy, zz), size, 2, back=back)
        pin(xx - 0.15 * (yy - BECO[1]) / 1.6, yy - size * 0.3, lz - 0.05); pin(xx - 0.15 * (yy - BECO[1]) / 1.6, yy + size * 0.3, lz - 0.05)
# a bulb hanging in the beco
DATA['lamps'].append({'p': T((-8.2, 14.0, LAND_Z + 3.3)), 's': 1.4, 'c': '#ffd08a'})
tube('Wire', [(-8.2, 14.0, LAND_Z + 4.4), (-8.2, 14.0, LAND_Z + 3.35)], 0.008, WHITE, sides=3)
box('Glow', -8.25, 13.95, LAND_Z + 3.22, -8.15, 14.05, LAND_Z + 3.34, WHITE, cell=4)

# stop 3 · rack on the laje
rx0, rx1, ry, rz = lx0 + 3.3, lx0 + 7.5, ly0 + 1.7, LT + 1.8
tube('Metal', [(rx0, ry, LT), (rx0, ry, rz), (rx1, ry, rz), (rx1, ry, LT)], 0.025, hexcol('#cfcfcf'), sides=6)
tube('Metal', [(rx0, ry - 0.25, LT + 0.02), (rx0, ry + 0.25, LT + 0.02)], 0.02, hexcol('#cfcfcf'), sides=5)
tube('Metal', [(rx1, ry - 0.25, LT + 0.02), (rx1, ry + 0.25, LT + 0.02)], 0.02, hexcol('#cfcfcf'), sides=5)
for k, gid in enumerate(['tee-mapa', 'tee-mapa-branca', 'tee-palhaco', 'tee-foto']):
    gx = rx0 + 0.6 + k * 1.0
    tube('Metal', [(gx - 0.2, ry, rz - 0.12), (gx, ry, rz - 0.04), (gx + 0.2, ry, rz - 0.12), (gx - 0.2, ry, rz - 0.12)], 0.006, hexcol('#222222'), sides=3)
    hang(gid, '+y', (gx, ry, rz - 0.52), 0.86, 3)
DATA['hotspots'].append({'id': 'nova-ordem', 'kind': 'brand', 'stop': 3, 'p': T((lx1 - 2.4, ly0 + 0.2, LT + 0.62))})

# ---------------------------------------------------------------- terrain, trees, distant city, kites
g = geo('Ground')
X0, X1, Y0, Y1, step = -150.0, 150.0, -80.0, 110.0, 2.5
nx, ny = int((X1 - X0) / step), int((Y1 - Y0) / step)
base = len(g.v)
for j in range(ny + 1):
    for i in range(nx + 1):
        x = X0 + i * step; y = Y0 + j * step
        z = ground(x, y) - 0.06
        if STAIRS[0] - 0.5 < x < STAIRS[2] + 0.5 and STAIRS[1] < y < STAIRS[3]: z = min(z, stairs_z(y) - 0.3)
        if BECO[0] - 0.5 < x < BECO[2] + 0.5 and BECO[1] - 0.5 < y < BECO[3] + 0.5: z = min(z, LAND_Z - 0.3)
        if BECO2[0] - 0.5 < x < BECO2[2] + 0.5 and BECO2[1] < y < BECO2[3]: z = min(z, beco2_z(y) - 0.3)
        if STREET[1] - 0.5 < y < STREET[3] + 0.4: z = min(z, -0.05)
        if STREET2[0] - 0.5 < x < STREET2[2] + 0.5 and y < STREET2[3]: z = min(z, ground(x, y) - 0.12)
        tint = '#6f7f45' if y > 64 else '#8a7454'
        g.v.append((x, y, z)); g.uv.append((x / 3.0, y / 3.0)); g.col.append(hexcol(tint, 0.18))
for j in range(ny):
    for i in range(nx):
        a = base + j * (nx + 1) + i
        g.f.append((a, a + 1, a + nx + 2, a + nx + 1))

def tree(x, y, s=1.0):
    z = ground(x, y)
    cylinder('Trunk', x, y, z - 0.3, z + 2.6 * s, 0.14 * s, hexcol('#5a4430'), sides=6, cap=False)
    gl = geo('Leaves')
    for k in range(R.randint(5, 8)):
        c = Vector((x + R.uniform(-1.3, 1.3) * s, y + R.uniform(-1.3, 1.3) * s, z + (2.4 + R.uniform(0.0, 2.2)) * s)); rad = R.uniform(0.8, 1.5) * s
        col = hexcol(R.choice(['#2f4f22', '#3b5f27', '#27451d', '#4a6b2c', '#56732f']), 0.12)
        # jittered low-poly blob: two rings + poles, shared vertices
        b0 = len(gl.v); rings = []
        for ri, (zf, rf) in enumerate(((-0.35, 0.85), (0.3, 0.8))):
            ring = []
            for a in range(7):
                t = 2 * math.pi * (a + 0.5 * ri) / 7
                p = c + Vector((math.cos(t) * rad * rf * R.uniform(0.8, 1.2), math.sin(t) * rad * rf * R.uniform(0.8, 1.2), zf * rad + R.uniform(-0.15, 0.15) * rad))
                ring.append(len(gl.v)); gl.v.append((p.x, p.y, p.z)); gl.uv.append((a / 7, ri)); gl.col.append(col)
            rings.append(ring)
        top = len(gl.v); p = c + Vector((R.uniform(-0.2, 0.2) * rad, R.uniform(-0.2, 0.2) * rad, rad * 0.95)); gl.v.append((p.x, p.y, p.z)); gl.uv.append((0.5, 1)); gl.col.append(col)
        bot = len(gl.v); p = c - Vector((0, 0, rad * 0.75)); gl.v.append((p.x, p.y, p.z)); gl.uv.append((0.5, 0)); gl.col.append(col)
        r0, r1 = rings
        for a in range(7):
            a2 = (a + 1) % 7
            gl.f.append((r0[a], r0[a2], r1[a]))
            gl.f.append((r0[a2], r1[a2], r1[a]))
            gl.f.append((r1[a], r1[a2], top))
            gl.f.append((r0[a2], r0[a], bot))
for k in range(140):
    x = R.uniform(-140, 140); y = R.uniform(68, 108)
    tree(x, y, R.uniform(1.0, 1.8))
for k in range(26):
    x = R.uniform(-130, 130); y = R.uniform(-1, 66)
    r0 = (x - 1.6, y - 1.6, x + 1.6, y + 1.6)
    if any(overlap(r0, h['r']) for h in HOUSES) or any(overlap(r0, c) for c in CORRIDORS): continue
    tree(x, y, R.uniform(0.7, 1.1))
# distant hills (ridge) behind the favela
gh = geo('Hills')
for k in range(3):
    pts = []
    yb = 150 + k * 90
    for i in range(41):
        x = -600 + i * 30
        pts.append((x, yb + R.uniform(-20, 20), 40 + k * 30 + 25 * math.sin(i * 0.5 + k) + R.uniform(0, 15)))
    for i in range(40):
        a, b = pts[i], pts[i + 1]
        gh.quad((a[0], a[1], -20), (b[0], b[1], -20), (b[0], b[1], b[2]), (a[0], a[1], a[2]), [(0, 0), (1, 0), (1, 1), (0, 1)], hexcol(['#53664a', '#6e7f6a', '#8d9a8f'][k]))
# distant city to the south (for the laje view)
gc = geo('City')
for k in range(520):
    x = R.uniform(-900, 900); y = R.uniform(-950, -330)
    w = R.uniform(18, 40); d = R.uniform(16, 34); h = R.uniform(12, 38) if R.random() < 0.8 else R.uniform(45, 110)
    z0 = -14.5
    col = hexcol(R.choice(['#c7c2b8', '#b0aea8', '#9aa0a3', '#d8d2c4']), 0.08)
    for (o, eu, ev, sc) in (
        (Vector((x, y, z0)), Vector((w, 0, 0)), Vector((0, 0, h)), 'x'),
        (Vector((x + w, y, z0)), Vector((0, d, 0)), Vector((0, 0, h)), 'y'),
        (Vector((x, y + d, z0)), Vector((0, -d, 0)), Vector((0, 0, h)), 'y'),
        (Vector((x + w, y + d, z0)), Vector((-w, 0, 0)), Vector((0, 0, h)), 'x')):
        gc.grid(o, eu, ev, 1, 1, lambda p, a, b: (0.0, 0.0), col)
    gc.grid(Vector((x, y, z0 + h)), Vector((w, 0, 0)), Vector((0, d, 0)), 1, 1, lambda p, a, b: (0.0, 0.0), col)
# the plain the city stands on, from the foot of the hill to the horizon
gp = geo('Hills')
gp.grid(Vector((-1400.0, -1300.0, -13.6)), Vector((2800.0, 0, 0)), Vector((0, 1222.0, 0)), 8, 6, lambda p, a, b: (0.0, 0.0), hexcol('#7d7d74'))

# kites
for k in range(7):
    kx = R.uniform(-60, 50); ky = R.uniform(-10, 60); kz = ground(kx, max(ky, -1)) + R.uniform(28, 42)
    DATA['kites'].append({'p': T((kx, ky, kz)), 'c': k % 4})

# ---------------------------------------------------------------- camera stops & paths (Blender coords)
L = LAND_Z
STOPS = [
    # close to the rack on wide screens; a phone steps back so the four tees still fit across
    {'id': 'rua', 'cam': (-9.6, -6.0, 1.62), 'look': (-7.6, -2.3, 1.95), 'cam_p': (-11.6, -6.5, 1.62), 'look_p': (-6.3, -2.1, 2.7)},
    {'id': 'escadaria', 'cam': (-0.75, 4.0, stairs_z(4.0) + 1.62), 'look': (1.5, 9.6, stairs_z(9.6) + 1.05)},
    {'id': 'beco', 'cam': (-2.1, 14.0, L + 0.18 + 1.62), 'look': (-12.0, 14.0, L + 0.18 + 4.82)},
    {'id': 'laje', 'cam': (-23.9, 41.6, LT + 1.66), 'look': (-25.2, 22.0, LT - 1.4), 'cam_p': (-24.0, 43.2, LT + 1.7), 'look_p': (-24.6, 22.0, LT - 2.4)},
]
for s in STOPS:
    st = {'id': s['id'], 'cam': T(s['cam']), 'look': T(s['look'])}
    if 'cam_p' in s: st['camP'] = T(s['cam_p']); st['lookP'] = T(s['look_p'])   # tall screens
    DATA['stops'].append(st)
def P(x, y, z): return T((x, y, z))
DATA['paths'] = [
    # rua -> escadaria
    [P(-9.6, -6.0, 1.62), P(-6.2, -5.7, 1.62), P(-3.0, -5.0, 1.62), P(-0.4, -2.6, 1.78), P(-0.5, 0.6, stairs_z(0.6) + 1.62), P(-0.75, 4.0, stairs_z(4.0) + 1.62)],
    # escadaria -> beco
    [P(-0.75, 4.0, stairs_z(4.0) + 1.62), P(-0.6, 7.5, stairs_z(7.5) + 1.62), P(-0.4, 10.8, stairs_z(10.8) + 1.62), P(-0.3, 13.2, L + 0.18 + 1.62), P(-0.8, 14.0, L + 0.18 + 1.62), P(-2.1, 14.0, L + 0.18 + 1.62)],
    # beco -> laje
    [P(-2.1, 14.0, L + 0.18 + 1.62), P(-8.0, 14.0, L + 0.18 + 1.62), P(-14.0, 14.0, L + 0.18 + 1.62), P(-18.6, 14.0, L + 0.18 + 1.62), P(-19.5, 16.0, beco2_z(16.0) + 0.18 + 1.62),
     P(-19.5, 24.0, beco2_z(24.0) + 0.18 + 1.62), P(-19.5, 32.0, beco2_z(32.0) + 0.18 + 1.62), P(-19.5, 35.6, beco2_z(35.6) + 0.18 + 1.62),
     P(-19.5, (35.6 + ES_TOP_Y) / 2, (beco2_z(35.6) + LT) / 2 + 1.62), P(-19.6, ES_TOP_Y + 0.4, LT + 1.66), P(-21.4, 42.8, LT + 1.66), P(-23.9, 41.6, LT + 1.66)],
]
OV = {'cam': (13.6, -26.0, 8.6), 'look': (-4.0, 14.0, 9.5), 'cam2': (16.2, -22.0, 10.6), 'look2': (-9.0, 16.0, 8.5)}
DATA['overview'] = {k: T(v) for k, v in OV.items()}
SUN = Vector((-0.66, -0.56, 0.24)).normalized()   # direction TO the sun (west-southwest, low)
DATA['sun'] = T(SUN)
DATA['laje_top'] = round(LT, 3)

# ---------------------------------------------------------------- materials
def img(name, noncolor=False):
    p = os.path.join(SRC, name)
    im = bpy.data.images.load(p, check_existing=True)
    if noncolor: im.colorspace_settings.name = 'Non-Color'
    return im

def make_mat(name, color=None, normal=None, rough=0.85, metal=0.0, emission=None, estrength=1.0, alpha=False, base=(1, 1, 1, 1), nscale=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree; nodes = nt.nodes; links = nt.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Base Color'].default_value = base
    if color:
        t = nodes.new('ShaderNodeTexImage'); t.image = img(color); t.name = 'BASE'
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha:
            links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
            m.surface_render_method = 'DITHERED'
    if normal:
        t = nodes.new('ShaderNodeTexImage'); t.image = img(normal, True)
        nm = nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nscale
        links.new(t.outputs['Color'], nm.inputs['Color']); links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emission:
        t = nodes.new('ShaderNodeTexImage'); t.image = img(emission)
        links.new(t.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = estrength
    elif estrength and base and emission is None and name in ('Glow',):
        bsdf.inputs['Emission Color'].default_value = base
        bsdf.inputs['Emission Strength'].default_value = estrength
    return m

MATS = {
    'Brick': make_mat('Brick', 'Bricks088_Color.jpg', 'Bricks088_Normal.jpg', 0.9, nscale=1.2),
    'Plaster': make_mat('Plaster', 'PaintedPlaster015_Color.jpg', 'PaintedPlaster015_Normal.jpg', 0.92),
    'PlasterOld': make_mat('PlasterOld', 'PaintedPlaster016_Color.jpg', 'PaintedPlaster015_Normal.jpg', 0.92),
    'Concrete': make_mat('Concrete', 'Concrete036_Color.jpg', 'Concrete036_Normal.jpg', 0.9),
    'Sidewalk': make_mat('Sidewalk', 'Concrete034_Color.jpg', 'Concrete034_Normal.jpg', 0.9),
    'Asphalt': make_mat('Asphalt', 'Road008B_Color.jpg', 'Road008B_Normal.jpg', 0.95),
    'Ground': make_mat('Ground', 'Asphalt031_Color.jpg', None, 1.0, base=(1, 1, 1, 1)),
    'Fibro': make_mat('Fibro', 'CorrugatedSteel005_Color.jpg', 'CorrugatedSteel005_Normal.jpg', 0.8),
    'Metal': make_mat('Metal', None, None, 0.55, 0.5, base=(0.32, 0.33, 0.34, 1)),
    'Rebar': make_mat('Rebar', None, None, 0.6, 0.3, base=(0.12, 0.06, 0.03, 1)),
    'Wire': make_mat('Wire', None, None, 0.55, 0.0, base=(0.015, 0.015, 0.015, 1)),
    'Rail': make_mat('Rail', None, None, 0.45, 0.2),
    'Paint': make_mat('Paint', None, None, 0.7),
    'Plastic': make_mat('Plastic', None, None, 0.5),
    'Tank': make_mat('Tank', None, None, 0.4),
    'Trunk': make_mat('Trunk', None, None, 0.9),
    'Leaves': make_mat('Leaves', None, None, 0.8),
    'Hills': make_mat('Hills', None, None, 1.0),
    'Windows': make_mat('Windows', 'windows.png', None, 0.35, emission='windows_e.png', estrength=2.2),
    'City': make_mat('City', None, None, 0.9),
    'Decals': make_mat('Decals', 'decals.png', None, 0.85, alpha=True),
    'Posters': make_mat('Posters', 'posters.png', None, 0.9, alpha=True),
    'Garments': make_mat('Garments', 'garments.png', None, 0.95, alpha=True),
    'Sign': make_mat('Sign', 'decals.png', None, 0.6, emission='decals.png', estrength=2.0),
    'Glow': make_mat('Glow', None, None, 0.5, base=(1.0, 0.78, 0.45, 1), estrength=8.0),
}

# ---------------------------------------------------------------- build meshes
OBJS = {}
NO_BAKE = {'Windows', 'Decals', 'Posters', 'Garments', 'Sign', 'Glow', 'City', 'Hills', 'Wire', 'Rebar', 'Leaves', 'Trunk'}
for name, g in G.items():
    if not g.f: continue
    me = bpy.data.meshes.new(name)
    me.from_pydata(g.v, [], g.f)
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    lv = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', lv)
    uv = np.array(g.uv, dtype=np.float32)[lv]
    uvl.data.foreach_set('uv', uv.ravel())
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.array(g.col, dtype=np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(MATS[name])
    OBJS[name] = ob
    print('mesh', name, len(g.v), 'verts', len(g.f), 'faces')

# ---------------------------------------------------------------- AO bake into vertex colours (Cycles / GPU)
scene.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type in ('OPTIX',)
    scene.cycles.device = 'GPU'
except Exception as e:
    print('GPU setup failed', e)

if not NOBAKE:
    world = bpy.data.worlds.new('W'); scene.world = world
    world.light_settings.distance = 3.2
    scene.cycles.samples = 48
    scene.render.bake.target = 'VERTEX_COLORS'
    bake_objs = [o for n, o in OBJS.items() if n not in NO_BAKE]
    for o in bake_objs:
        me = o.data
        ao = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = ao
    bpy.ops.object.select_all(action='DESELECT')
    for o in bake_objs: o.select_set(True)
    bpy.context.view_layer.objects.active = bake_objs[0]
    import time; t0 = time.time()
    bpy.ops.object.bake(type='AO')
    print('AO bake', round(time.time() - t0, 1), 's')
    for o in bake_objs:
        me = o.data
        n = len(me.vertices)
        a = np.empty(n * 4, dtype=np.float32); me.color_attributes['AO'].data.foreach_get('color', a)
        c = np.empty(n * 4, dtype=np.float32); me.color_attributes['Col'].data.foreach_get('color', c)
        a = a.reshape(-1, 4); c = c.reshape(-1, 4)
        occ = np.clip(a[:, 0], 0, 1)
        occ = 0.18 + 0.82 * np.power(occ, 1.15)
        c[:, :3] *= occ[:, None]
        me.color_attributes['Col'].data.foreach_set('color', c.ravel())
        me.color_attributes.remove(me.color_attributes['AO'])
        me.color_attributes.active_color = me.color_attributes['Col']

# ---------------------------------------------------------------- export
for name, o in OBJS.items():
    me = o.data
    c = np.empty(len(me.vertices) * 4, dtype=np.float32); me.color_attributes['Col'].data.foreach_get('color', c)
    if c.min() > 0.995: me.color_attributes.remove(me.color_attributes['Col'])
# halve the normal maps of the big flat surfaces (asphalt, sidewalk, roofs)
for im in bpy.data.images:
    if any(k in im.name for k in ('Road008B_Normal', 'Concrete034_Normal', 'CorrugatedSteel005_Normal', 'Asphalt031_Color')) and im.size[0] > 512:
        im.scale(im.size[0] // 2, im.size[1] // 2)
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format='GLB', export_image_format='WEBP', export_image_quality=78,
    export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=True, export_normals=True,
    export_materials='EXPORT', export_cameras=False, export_lights=False, export_apply=False,
    export_meshopt_compression_enable=('meshopt' in ARGS), export_yup=True)
with open(OUT_JSON, 'w') as f:
    json.dump(DATA, f, separators=(',', ':'))
print('GLB', os.path.getsize(OUT_GLB) // 1024, 'KB')
print('LAND_Z', LAND_Z, 'LAJE_TOP', LT)

# ---------------------------------------------------------------- optional poster renders (Cycles)
if RENDER:
    # use the baked vertex colours in Cycles: multiply base colour by the colour attribute
    for name, m in MATS.items():
        if name not in OBJS or 'Col' not in OBJS[name].data.color_attributes: continue
        nt = m.node_tree; bsdf = nt.nodes.get('Principled BSDF')
        ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
        base = nt.nodes.get('BASE')
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
        if base is not None:
            nt.links.new(base.outputs['Color'], mix.inputs['A'])
        else:
            mix.inputs['A'].default_value = bsdf.inputs['Base Color'].default_value
        nt.links.new(ca.outputs['Color'], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    world = bpy.data.worlds.new('Sky'); scene.world = world; world.use_nodes = True
    wn = world.node_tree.nodes; sky = wn.new('ShaderNodeTexSky')
    try: sky.sky_type = 'NISHITA'
    except Exception: pass
    el = math.asin(SUN.z); az = math.atan2(SUN.x, SUN.y)
    try:
        sky.sun_elevation = el; sky.sun_rotation = -az + math.pi; sky.sun_intensity = 0.6; sky.air_density = 2.0; sky.dust_density = 3.0
    except Exception as e: print('sky', e)
    world.node_tree.links.new(sky.outputs['Color'], wn['Background'].inputs['Color'])
    wn['Background'].inputs['Strength'].default_value = 0.35
    sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 4.2; sun.color = (1.0, 0.78, 0.55); sun.angle = math.radians(1.2)
    so = bpy.data.objects.new('Sun', sun); scene.collection.objects.link(so)
    so.rotation_euler = (-SUN).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('Cam'); cam.lens = 30; co = bpy.data.objects.new('Cam', cam); scene.collection.objects.link(co); scene.camera = co
    scene.cycles.samples = 24 if 'quick' in ARGS else 96; scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
    def shoot(campos, look, path, w, h, lens=30):
        cam.lens = lens
        co.location = Vector(campos); d = Vector(look) - Vector(campos); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scene.render.resolution_x = w; scene.render.resolution_y = h; scene.render.resolution_percentage = 50 if 'quick' in ARGS else 100
        scene.render.filepath = path; scene.render.image_settings.file_format = 'PNG'
        bpy.ops.render.render(write_still=True); print('render', path)
    shoot(OV['cam'], OV['look'], os.path.join(HERE, 'render_overview.png'), 1920, 1080, 26)
    shoot(OV['cam'], OV['look'], os.path.join(HERE, 'render_overview_m.png'), 1080, 1920, 20)
    if 'stops' in ARGS:
        for s in STOPS:
            shoot(s['cam'], s['look'], os.path.join(HERE, 'render_%s.png' % s['id']), 1600, 900, 22)
