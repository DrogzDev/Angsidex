"""Modela el isotipo oficial de Angsidex y anima la secuencia de la portada.

Uso:  flatpak run org.blender.Blender -b --factory-startup -P blender/logo.py
Lee   public/brand/isotipo_light_transparente_2048.svg
Crea  blender/logo.blend y public/media/modelo/logo.glb

MetalBody  cuerpo del logo, extruido y biselado hacia adentro (la silueta es la del SVG).
BlueGlass  la pieza azul «>». Su shape key "Pantalla" la endereza hasta un rectángulo 16:10.
Foco       punto al que mira la cámara; CamEscritorio y CamMovil orbitan a su alrededor.
Los fotogramas F también están en src/scripts/escena/index.ts.
"""
import math, re
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

RAIZ = Path(__file__).resolve().parent.parent
SVG = RAIZ / 'public/brand/isotipo_light_transparente_2048.svg'
CENTRO, ESCALA = (341.5, 309.5), 100     # centro del isotipo y unidades del SVG por unidad de escena
FONDO = 0.92                             # grosor de las piezas
PANTALLA = (2.88, 1.8)                   # parte plana de la pantalla, 16:10
F = dict(hero=1, suelta=41, separa=91, entra=145, aterriza=185, fin=201)

# ---------- contornos (sentido horario en el SVG, y hacia abajo)
def trazos():
    todos = re.findall(r'<path([^>]*)/>', SVG.read_text())
    visibles = [t for t in todos if 'opacity="0"' not in t]
    assert len(visibles) == 2, 'El isotipo debe tener dos piezas visibles'
    return [re.search(r' d="([^"]+)"', t).group(1) for t in visibles]

def vertices(d):
    """Vértices del trazo; las curvas Q se muestrean."""
    pts, i = [], 0
    t = re.findall(r'[MLQZ]|-?[\d.]+', d)
    while i < len(t):
        c = t[i]; i += 1
        if c in 'ML': pts.append((float(t[i]), float(t[i + 1]))); i += 2
        elif c == 'Q':
            a, b, p = pts[-1], (float(t[i]), float(t[i + 1])), (float(t[i + 2]), float(t[i + 3])); i += 4
            for k in range(1, 15):
                u = k / 14
                pts.append(tuple((1 - u) ** 2 * a[j] + 2 * u * (1 - u) * b[j] + u * u * p[j] for j in (0, 1)))
    return [Vector(((x - CENTRO[0]) / ESCALA, (CENTRO[1] - y) / ESCALA)) for x, y in pts]

def esquina(a, p, b, r, n):
    """Redondea la esquina p con n+1 puntos. Si a-p-b es recto, los reparte sobre la recta."""
    u, v = (a - p).normalized(), (b - p).normalized()
    ang = u.angle(v)
    if ang > math.pi - 0.02:
        return [p + u * r * (1 - 2 * k / n) if k * 2 <= n else p + v * r * (2 * k / n - 1) for k in range(n + 1)]
    corte = min(r / math.tan(ang / 2), (a - p).length * .48, (b - p).length * .48)
    r = corte * math.tan(ang / 2)
    c = p + (u + v).normalized() * (r / math.sin(ang / 2))
    ini, fin = p + u * corte - c, p + v * corte - c
    giro = ini.angle_signed(fin)
    return [c + Vector((ini.x * math.cos(-giro * k / n) - ini.y * math.sin(-giro * k / n), ini.x * math.sin(-giro * k / n) + ini.y * math.cos(-giro * k / n))) for k in range(n + 1)]

def normales(c):
    """Normal exterior de cada punto (contorno horario visto de frente)."""
    s = []
    for i, p in enumerate(c):
        t = (p - c[i - 1]).normalized() + (c[(i + 1) % len(c)] - p).normalized()
        t.normalize(); s.append(Vector((-t.y, t.x)))
    return s

def anillos(c, bisel, pasos, fondo):
    """Perfil del canto: de la cara de atrás a la de adelante, con el bisel metido hacia adentro."""
    n, perfil = normales(c), []
    for k in range(pasos + 1):
        a = k / pasos * math.pi / 2
        perfil.append((bisel * (1 - math.sin(a)), -fondo / 2 + bisel * (1 - math.cos(a))))
    perfil += [(d, -z) for d, z in reversed(perfil)]
    # Blender: x a la derecha, z hacia arriba y el frente hacia -y
    return [[Vector((p.x - q.x * d, -z, p.y - q.y * d)) for p, q in zip(c, n)] for d, z in perfil]

def caras_de_lado(m, n):
    return [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(m - 1) for i in range(n)]

def objeto(nombre, vs, fs, padre, planas):
    malla = bpy.data.meshes.new(nombre); malla.from_pydata(vs, [], fs); malla.validate()
    o = bpy.data.objects.new(nombre, malla); bpy.context.collection.objects.link(o); o.parent = padre
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    for p in malla.polygons: p.use_smooth = True
    # Filo entre el canto y las dos caras planas
    borde = set()
    for i in planas: borde |= {tuple(sorted(e)) for e in malla.polygons[i].edge_keys}
    veces = {}
    for i in planas:
        for e in malla.polygons[i].edge_keys: veces[tuple(sorted(e))] = veces.get(tuple(sorted(e)), 0) + 1
    for e in malla.edges:
        if veces.get(tuple(sorted(e.vertices))) == 1: e.use_edge_sharp = True
    malla.materials.append(bpy.data.materials.new(nombre))
    return o

def vacio(nombre):
    o = bpy.data.objects.new(nombre, None); bpy.context.collection.objects.link(o); return o

bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
escena.frame_start, escena.frame_end, escena.render.fps = F['hero'], F['fin'], 24
cuerpo_svg, azul_svg = map(vertices, trazos())

# ---------- cuerpo de aluminio
def redondear(v, r, n):
    c = []
    for i, p in enumerate(v):
        a, b = v[i - 1], v[(i + 1) % len(v)]
        if (a - p).angle(b - p) > math.radians(165): c.append(p)      # puntos de las curvas del SVG
        else: c += esquina(a, p, b, r, n)
    return c
c = redondear(cuerpo_svg, .10, 6)
an = anillos(c, .075, 5, FONDO)
n, m = len(c), len(an)
fs = caras_de_lado(m, n) + [tuple(range(n)), tuple(range((m - 1) * n, m * n))]
cuerpo = vacio('Cuerpo')
objeto('MetalBody', [v for r in an for v in r], fs, cuerpo, [len(fs) - 2, len(fs) - 1])

# ---------- pieza azul: «>» y, con la misma topología, la pantalla
assert len(azul_svg) == 6, 'La pieza azul debe tener seis vértices'
medio = (azul_svg[2] + azul_svg[5]) / 2                                # entre la punta y la muesca
chevron = [p - medio for p in azul_svg]
B_PANT = .05
w, h = PANTALLA[0] / 2 + B_PANT, PANTALLA[1] / 2 + B_PANT
panel = [Vector(p) for p in ((-w, h), (w, h), (w, 0), (w, -h), (-w, -h), (-w, 0))]
ARCO, TRAMO = 6, 5
def contorno(v, r):
    """Empieza arriba al centro y sigue por la derecha: el punto i y el n-i quedan enfrentados."""
    arcos = [esquina(v[i - 1], v[i], v[(i + 1) % 6], r[i], ARCO) for i in range(6)]
    c = [(v[0] + v[1]) / 2]
    def tramo(a, b): return [a.lerp(b, k / TRAMO) for k in range(1, TRAMO)]
    c += arcos[1] + tramo(arcos[1][-1], arcos[2][0]) + arcos[2] + tramo(arcos[2][-1], arcos[3][0]) + arcos[3]
    c += [(v[3] + v[4]) / 2]
    c += arcos[4] + tramo(arcos[4][-1], arcos[5][0]) + arcos[5] + tramo(arcos[5][-1], arcos[0][0]) + arcos[0]
    return c
c1 = contorno(chevron, [.07, .07, .09, .07, .07, .05])
c2 = contorno(panel, [.13, .13, .2, .13, .13, .2])
an1, an2 = anillos(c1, .06, 5, FONDO * .8), anillos(c2, B_PANT, 5, .34)
n, m = len(c1), len(an1)
lado = caras_de_lado(m, n)
def tapa(base):
    q = [(base, base + 1, base + n - 1)]
    q += [(base + i, base + i + 1, base + n - i - 1, base + n - i) for i in range(1, n // 2 - 1)]
    return q + [(base + n // 2 - 1, base + n // 2, base + n // 2 + 1)]
fs = lado + tapa(0) + tapa((m - 1) * n)
cristal = vacio('Cristal')
azul = objeto('BlueGlass', [v for r in an1 for v in r], fs, cristal, range(len(lado), len(fs)))
azul.shape_key_add(name='Basis')
llave = azul.shape_key_add(name='Pantalla')
plano = [v for r in an2 for v in r]
for i, v in enumerate(plano): llave.data[i].co = v
uv = azul.data.uv_layers.new(name='UV')
for l in azul.data.loops:
    v = plano[l.vertex_index]
    uv.data[l.index].uv = (v.x / PANTALLA[0] + .5, v.z / PANTALLA[1] + .5)

# ---------- animación: poses clave y curvas suaves
foco = vacio('Foco')
SITIO = Vector((medio.x, 0, medio.y))
suave = lambda t: t * t * (3 - 2 * t)
def curva(claves, f):
    ks = sorted(claves)
    if f <= ks[0]: return claves[ks[0]]
    for a, b in zip(ks, ks[1:]):
        if f <= b:
            t = suave((f - a) / (b - a)); return tuple(x + (y - x) * t for x, y in zip(claves[a], claves[b]))
    return claves[ks[-1]]
h_, s_, p_, e_, a_ = F['hero'], F['suelta'], F['separa'], F['entra'], F['aterriza']
# posición (x, y, z) y giro (x, y, z) en grados
CRISTAL = {h_: (0, 0, 0, 0, 0, 0), s_ - 14: (0, 0, 0, 0, 0, 0), p_: (-.35, -1.7, -.35, 4, -9, -6), e_: (0, -2.6, .1, 0, 0, 0)}
CUERPO = {h_: (0, 0, 0, 0, 0, 0), s_ - 14: (0, 0, 0, 0, 0, 0), p_ - 6: (3.7, 2.6, 1.05, -4, 10, 8), e_ - 16: (9, 5, 4.2, -10, 18, 24)}
ABRE = {p_ - 12: (0,), e_ - 8: (1,)}
MIRA = {h_: (0,), s_ - 10: (0,), p_: (.72,), e_ - 22: (1,)}           # 0 = centro del logo, 1 = cara del cristal
# acimut (- = desde la izquierda), elevación y distancia
CAMARAS = {
    'CamEscritorio': {h_: (-29, 9, 14), s_: (-22, 9, 14), p_: (-31, 15, 13), e_ - 22: (-23, 13, 11.5), e_ + 6: (-9, 5, 12.5), a_: (0, 0, 14)},
    'CamMovil': {h_: (-25, 8, 14), s_: (-20, 8, 14), p_: (-24, 14, 13.4), e_ - 22: (-15, 10, 12.5), e_ + 6: (-6, 4, 13), a_: (0, 0, 14)},
}
camaras = {}
for nombre in CAMARAS:
    o = bpy.data.objects.new(nombre, bpy.data.cameras.new(nombre)); bpy.context.collection.objects.link(o)
    o.rotation_mode = 'QUATERNION'; o.data.lens = 50; camaras[nombre] = o
for o in (cuerpo, cristal): o.rotation_mode = 'QUATERNION'
escena.camera = camaras['CamEscritorio']
def pose(o, v, base):
    o.location = base + Vector(v[:3])
    q = Matrix.Rotation(math.radians(v[5]), 4, 'Z') @ Matrix.Rotation(math.radians(v[3]), 4, 'X') @ Matrix.Rotation(math.radians(v[4]), 4, 'Y')
    o.rotation_quaternion = q.to_quaternion()
for f in range(F['hero'], F['fin'] + 1, 4):
    pose(cristal, curva(CRISTAL, f), SITIO); pose(cuerpo, curva(CUERPO, f), Vector())
    abre = curva(ABRE, f)[0]; llave.value = abre; llave.keyframe_insert('value', frame=f)
    frente = -(FONDO * .4 * (1 - abre) + .17 * abre)
    foco.location = (cristal.location + Vector((0, frente, 0))) * curva(MIRA, f)[0]
    foco.keyframe_insert('location', frame=f)
    for o in (cuerpo, cristal):
        o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
    for nombre, o in camaras.items():
        az, el, d = curva(CAMARAS[nombre], f); az, el = math.radians(az), math.radians(el)
        o.location = foco.location + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d
        o.rotation_quaternion = (foco.location - o.location).to_track_quat('-Z', 'Y')
        o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
escena.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(RAIZ / 'blender/logo.blend'))
bpy.ops.export_scene.gltf(filepath=str(RAIZ / 'public/media/modelo/logo.glb'), export_format='GLB', export_cameras=True,
    export_animation_mode='SCENE', export_materials='PLACEHOLDER', export_morph=True, export_morph_normal=True,
    export_force_sampling=True, export_frame_step=4, export_yup=True, export_optimize_animation_size=True)
print('OK', [(o.name, len(o.data.vertices)) for o in bpy.data.objects if o.type == 'MESH'])
