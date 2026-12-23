// Escena fija de Proyectos: que quepa, se quede quieta con el scroll, pase sola y se lleve bien con el cristal 3D.
// Uso: node tools/proyectos-test.mjs <url> [carpeta de capturas]
import { chromium } from 'playwright';
const [url, dir] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'] });
let mal = 0;
const ok = (n, c, x = '') => { if (!c) mal++; console.log(c ? 'PASS' : 'FAIL', n, x); };
await Promise.all([[2548, 1254], [1366, 650], [390, 760], [320, 568]].map(async ([width, height]) => {
  const L = `${width}x${height}`;
  const p = await b.newPage({ viewport: { width, height } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  const est = () => p.evaluate(() => {
    const q = (s) => document.querySelector('#proyectos ' + s).getBoundingClientRect();
    const e = q('[data-escenario]'), c = q('.cabeza'), v = q('.vitrina'), m = q('.activo .marco'), f = q('[data-next]');
    return { fija: document.documentElement.classList.contains('proyectos-fijos'), vuelo: document.documentElement.classList.contains('en-vuelo'), con3d: document.documentElement.classList.contains('con-3d'),
      n: document.querySelector('#proyectos [data-actual]').textContent, arriba: Math.round(c.top), abajo: Math.round(innerHeight - v.bottom), top: Math.round(e.top),
      marco: `${Math.round(m.width)}x${Math.round(m.height)}`, desvio: Math.round(f.top + f.height / 2 - m.top - m.height / 2), ancho: document.documentElement.scrollWidth - innerWidth, y: scrollY };
  });
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; location.hash = '#proyectos'; });
  await p.waitForFunction(() => !document.documentElement.classList.contains('en-vuelo'), null, { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(500);
  const a = await est();
  console.log(L, JSON.stringify(a));
  ok(`${L}: el ancla deja el cristal aterrizado`, !a.vuelo);
  ok(`${L}: flecha centrada en la captura`, Math.abs(a.desvio) <= 2, a.desvio);
  ok(`${L}: sin desborde horizontal`, a.ancho <= 0, a.ancho);
  if (dir) await p.screenshot({ path: `${dir}/p-${L}.png` });
  const tocables = await p.evaluate(() => ['prev', 'next', 'pausa'].map((k) => { const e = document.querySelector(`#proyectos [data-${k}]`); const r = e.getBoundingClientRect(); return r.width >= 44 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
  ok(`${L}: flechas y pausa se pueden pulsar`, tocables.every(Boolean), tocables.join());
  if (a.fija) {
    ok(`${L}: cabe entera bajo el menú`, a.arriba >= 64 && a.abajo >= 0, `${a.arriba}/${a.abajo}`);
    await p.evaluate((h) => scrollBy(0, h), height * 0.8);
    await p.waitForTimeout(250);
    const c = await est();
    ok(`${L}: se queda fija al bajar`, c.top === a.top, `${a.top}→${c.top}`);
    ok(`${L}: el scroll pasa de proyecto`, c.n !== a.n, `${a.n}→${c.n}`);
  }
  const x = (await est()).n;
  await p.waitForTimeout(3500);
  const y = (await est()).n;
  ok(`${L}: pasa solo`, x !== y, `${x}→${y}`);
  if (dir) await p.screenshot({ path: `${dir}/p-${L}-b.png` });
  await p.evaluate(() => scrollTo(0, document.querySelector('#proyectos').getBoundingClientRect().top + scrollY - 400));
  await p.waitForTimeout(600);
  const z = await est();
  if (z.con3d && width >= 1024) ok(`${L}: al volver al cristal está el primero y sin flechas`, z.vuelo && z.n === '01', JSON.stringify([z.vuelo, z.n]));
  await p.waitForTimeout(3300);
  if (z.con3d && width >= 1024) ok(`${L}: en vuelo no avanza`, (await est()).n === '01');
  ok(`${L}: sin errores`, !errs.length, errs.join('|'));
  await p.close();
}));
await b.close();
process.exit(mal ? 1 : 0);
