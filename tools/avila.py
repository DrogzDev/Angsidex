"""Genera src/config/avila.ts: el perfil real del Ávila visto desde Chacao (Caracas) y ANGSIDEX en Anton (la letra de los titulares), como trazos SVG.

Uso:  uvx --from "fonttools[woff]" --with uharfbuzz --with numpy --with pillow python tools/avila.py [carpeta_de_teselas]
Relieve: Terrain Tiles en AWS (Mapzen; datos SRTM de la NASA/USGS). Se descargan la primera vez.
El horizonte se calcula rayo a rayo, con la misma escala en horizontal y en vertical: la montaña no está exagerada.
"""
import math, sys, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
import uharfbuzz as hb

RAIZ = Path(__file__).resolve().parent.parent
MIRADOR = (10.4930, -66.8535)            # Chacao
HOTEL = (10.54205556, -66.87441667)      # Hotel Humboldt
RUMBOS = (-72.0, 83.5)                   # de oeste a este, en grados desde el norte
ANCHO, SUELO, ALTO = 1440, 262, 480      # px del dibujo; SUELO = altura desde abajo a la que está el horizonte plano (0°)
ESTIRA, JUNTO = 1.12, 8                  # letras: ancho extra (como el titular del hero) y espacio entre ellas (milésimas)
MARGEN = 5
COTA = 1150                              # metros: hasta aquí se considera ciudad y primeras lomas (la Cota Mil pasa a 1000)

# ---------- relieve
Z, R = 13, 6371000
N = 2 ** Z
fila = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
x0, x1, y0, y1 = int((-67.12 + 180) / 360 * N), int((-66.62 + 180) / 360 * N), int(fila(10.68)), int(fila(10.42))
carpeta = Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.gettempdir()) / 't'
carpeta.mkdir(parents=True, exist_ok=True)
def tesela(xy):
    f = carpeta / f'{xy[0]}_{xy[1]}.png'
    if not f.exists():
        urllib.request.urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{xy[0]}/{xy[1]}.png', f)
    a = np.asarray(Image.open(f).convert('RGB'), np.float32)
    return xy, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
relieve = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
with ThreadPoolExecutor(12) as grupo:
    for (x, y), a in grupo.map(tesela, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
        relieve[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a
def altura(lat, lon):
    lat, lon = np.asarray(lat, float), np.asarray(lon, float)
    x = ((lon + 180) / 360 * N - x0) * 256 - .5
    y = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * N - y0) * 256 - .5
    i, j = x.astype(int), y.astype(int)
    u, v = x - i, y - j
    return relieve[j, i] * (1 - u) * (1 - v) + relieve[j, i + 1] * u * (1 - v) + relieve[j + 1, i] * (1 - u) * v + relieve[j + 1, i + 1] * u * v

# ---------- lo que se ve desde el mirador
K = ANCHO / (RUMBOS[1] - RUMBOS[0])      # px por grado
rumbos = np.linspace(*RUMBOS, ANCHO + 1)
d = np.arange(400, 24000, 15.)[None]
a = np.radians(rumbos)[:, None]
h = altura(MIRADOR[0] + np.degrees(d * np.cos(a) / R), MIRADOR[1] + np.degrees(d * np.sin(a) / (R * math.cos(math.radians(MIRADOR[0])))))
angulo = np.degrees(np.arctan2(h - altura(*MIRADOR) - 15 - d * d / (2 * R * 1.15), d))
cresta = angulo.max(1)
# El pie: donde la ciudad termina y empieza el cerro
pie = np.where(h < COTA, angulo, -9).max(1)
suave = lambda v, n: np.convolve(np.pad(v, n, 'edge'), np.hanning(2 * n + 1) / np.hanning(2 * n + 1).sum(), 'valid')
cresta, pie = suave(cresta, 2), suave(pie, 9)
Y = lambda g: ALTO - SUELO - np.asarray(g) * K

def simple(p, tol):
    """Douglas-Peucker: quita los puntos que no cambian la forma."""
    p = np.asarray(p, float); deja = np.zeros(len(p), bool); deja[[0, -1]] = True; pila = [(0, len(p) - 1)]
    while pila:
        i, j = pila.pop()
        if j - i < 2: continue
        u = p[j] - p[i]; w = p[i + 1:j] - p[i]
        e = np.abs(u[0] * w[:, 1] - u[1] * w[:, 0]) / max(np.hypot(*u), 1e-9); k = int(e.argmax())
        if e[k] > tol: k += i + 1; deja[k] = True; pila += [(i, k), (k, j)]
    return p[deja]
num = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')
linea = lambda p: 'M' + 'L'.join(f'{num(x)} {num(y)}' for x, y in p)

# Filas: donde una loma tapa a lo que tiene detrás. Se unen de columna a columna
activas, filas = [], []
for c in range(0, ANCHO + 1, 2):
    e = angulo[c]; tope = np.maximum.accumulate(e); ve = np.nonzero(e >= tope - 1e-6)[0]
    salto = np.nonzero(np.diff(d[0, ve]) > 260)[0]
    puntos = [e[ve[s]] for s in salto if pie[c] + .5 < e[ve[s]] < cresta[c] - .35]
    nuevas = []
    for l in activas:
        q = min(puntos, key=lambda g: abs(g - l[-1][1]), default=None)
        if q is not None and abs(q - l[-1][1]) < .3: l.append((c, q)); puntos.remove(q); nuevas.append(l)
        else: filas.append(l)
    activas = nuevas + [[(c, g)] for g in puntos]
filas = [l for l in filas + activas if l[-1][0] - l[0][0] > 44]
filas = [simple([(x, float(Y(g))) for x, g in l], .5) for l in filas]

# ---------- hotel
dx = math.radians(HOTEL[1] - MIRADOR[1]) * math.cos(math.radians(MIRADOR[0])); dy = math.radians(HOTEL[0] - MIRADOR[0])
xh = (math.degrees(math.atan2(dx, dy)) - RUMBOS[0]) * K
yh = float(Y(np.interp(xh, np.arange(ANCHO + 1), cresta)))

# ---------- letras
fuente = TTFont(RAIZ / 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2')
fuente.flavor = None
tmp = Path(tempfile.gettempdir()) / 'anton-avila.ttf'; fuente.save(tmp)
cara = hb.Face(hb.Blob.from_file_path(str(tmp))); buf = hb.Buffer(); buf.add_str('ANGSIDEX'); buf.guess_segment_properties(); hb.shape(hb.Font(cara), buf)
glifos, orden, upm = fuente.getGlyphSet(), fuente.getGlyphOrder(), fuente['head'].unitsPerEm
x, sitio = 0, []
for i, p in zip(buf.glyph_infos, buf.glyph_positions):
    sitio.append((orden[i.codepoint], x)); x += p.x_advance + JUNTO * upm / 1000
cajas = []
for g, x in sitio:
    b = BoundsPen(glifos); glifos[g].draw(TransformPen(b, (1, 0, 0, 1, x, 0))); cajas.append(b.bounds)
k = (ANCHO - 2 * MARGEN) / (cajas[-1][2] - cajas[0][0])
letras = []
for g, x in sitio:
    s = SVGPathPen(glifos, ntos=lambda v: num(v)); glifos[g].draw(TransformPen(s, (k, 0, 0, -k / ESTIRA, (x - cajas[0][0]) * k + MARGEN, ALTO))); letras.append(s.getCommands())
alto_letra = cajas[1][3] * k / ESTIRA

xs = np.arange(ANCHO + 1)
perfil = simple(np.c_[xs, Y(cresta)], .28)
base = simple(np.c_[xs, Y(np.minimum(pie, cresta))], .4)
print(f'letras: {alto_letra:.0f} px de alto (tope en y={ALTO - alto_letra:.0f}); pie entre y={Y(pie).min():.0f} y {Y(pie).max():.0f}; cresta y={Y(cresta).min():.0f}; hotel ({xh:.0f}, {yh:.0f}); {len(perfil)} puntos, {len(filas)} filas')
salida = f"""// Generado por tools/avila.py. No se edita a mano.
// Perfil del Ávila visto desde Chacao: relieve real (Terrain Tiles en AWS, datos SRTM de NASA/USGS), sin exagerar la altura.
export const lienzo = {{ ancho: {ANCHO}, alto: {ALTO} }};
/** Línea del horizonte, de oeste (La Pastora) a este (Naiguatá). */
export const cresta = '{linea(perfil)}';
/** El pie del cerro: donde termina la ciudad. Tapa el borde superior de las letras. */
export const pie = '{linea(base)}';
/** Lomas que se ven delante de la cresta. */
export const filas = [
{chr(10).join(f"  '{linea(f)}'," for f in filas)}
];
/** Posición real del Hotel Humboldt sobre la cresta. */
export const hotel = {{ x: {xh:.1f}, y: {yh:.1f} }};
/** ANGSIDEX en Anton, una letra por trazo. */
export const letras = [
{chr(10).join(f"  '{l}'," for l in letras)}
];
"""
(RAIZ / 'src/config/avila.ts').write_text(salida)
