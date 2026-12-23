// Capturas de la portada y de la transición 3D.
// Uso: node tools/capturas.mjs <carpeta> [url] [--t=0,25,50,75,100] [--tam=1440x900,390x844] [--subir] [--pagina] [--reducido]
//   --t       puntos de la transición, en %          --subir   los recorre también de abajo hacia arriba
//   --pagina  además, la página completa por tramos  --reducido movimiento reducido
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const [dir, url = 'http://localhost:4399/'] = args.filter((a) => !a.startsWith('--'));
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const con = (k) => args.includes(`--${k}`);
mkdirSync(dir, { recursive: true });
const puntos = opt('t', '0,25,50,75,100').split(',').filter(Boolean).map(Number);
const tam = opt('tam', '1920x1080,1440x900,1366x768,768x1024,390x844,375x812').split(',').map((s) => s.split('x').map(Number));

const b = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
await Promise.all(tam.map(async ([w, h]) => {
  const p = await b.newPage({ viewport: { width: w, height: h }, reducedMotion: con('reducido') ? 'reduce' : 'no-preference' });
  const n = `${w}x${h}`;
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/ERR_NAME_NOT_RESOLVED|GPU stall/.test(m.text()) && console.log(n, m.type(), m.text().slice(0, 300)));
  p.on('pageerror', (e) => console.log(n, 'pageerror', e.message));
  await p.goto(url);
  if (!con('reducido')) await p.waitForSelector('html.escena-lista', { timeout: 25000, state: 'attached' }).catch(() => console.log(n, 'sin escena'));
  await p.waitForTimeout(1500);
  const ir = async (x) => {
    await p.evaluate((q) => {
      const nav = document.getElementById('nav').offsetHeight;
      const fin = document.getElementById('proyectos').getBoundingClientRect().top + scrollY - nav;
      scrollTo({ top: Math.ceil(fin * q), behavior: 'instant' });
    }, x / 100);
    await p.waitForTimeout(1500);
  };
  for (const x of puntos) { await ir(x); await p.screenshot({ path: `${dir}/${n}-t${String(x).padStart(3, '0')}.png` }); }
  if (con('subir')) for (const x of [...puntos].reverse()) { await ir(x); await p.screenshot({ path: `${dir}/${n}-s${String(x).padStart(3, '0')}.png` }); }
  if (con('pagina')) {
    const total = await p.evaluate(() => document.documentElement.scrollHeight);
    let y = await p.evaluate(() => document.getElementById('como-trabajamos').offsetTop);
    for (let i = 0; y < total; i++, y += h - 80) {
      await p.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y);
      await p.waitForTimeout(350);
      await p.screenshot({ path: `${dir}/${n}-p${String(i).padStart(2, '0')}.png` });
    }
  }
  console.log(n, 'desborde horizontal', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await p.close();
}));
await b.close();
