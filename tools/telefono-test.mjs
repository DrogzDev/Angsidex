// Encaje en teléfonos con la barra del navegador visible: nada se corta, se tapa ni se sale por los lados.
// Uso: node tools/telefono-test.mjs <url> [carpeta de capturas]
import { chromium } from 'playwright';
const [url, dir] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'] });
let mal = 0;
const ok = (n, c, x = '') => { if (!c) mal++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const probar = async ([width, height]) => {
  const L = `${width}x${height}`;
  const c = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
  const p = await c.newPage();
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(1800);
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
  const caja = (id) => p.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return [r.top + scrollY, r.height]; }, id);
  const [py, ph] = await caja('proyectos');
  console.log(L, await p.evaluate(() => document.documentElement.className), Math.round(ph));
  await p.evaluate((y) => scrollTo(0, y), py - 63);
  await p.waitForFunction(() => !document.documentElement.classList.contains('en-vuelo'), null, { timeout: 8000 }).catch(() => {});
  // La «A» forma parte de la página: antes de fijarse se mueve lo mismo que ella, y se posa en el marco de Proyectos
  const cap = () => p.evaluate(() => { const r = document.querySelector('.capa').getBoundingClientRect(); return { y: scrollY, top: r.top, hero: document.querySelector('.facts').getBoundingClientRect().bottom, dentro: !!document.querySelector('.capa').closest('[data-tramo]') }; });
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
  const c0 = await cap();
  await p.evaluate(() => scrollTo(0, 120));
  const c1 = await cap(); // sin esperar: lo mueve el navegador, no un cálculo posterior
  ok(`${L}: la «A» sube con la página`, c0.dentro && Math.abs(c0.top - c1.top - 120) < 1.5, JSON.stringify([c0, c1]));
  ok(`${L}: la «A» no pisa el texto de la portada`, c0.top >= c0.hero - 1, `${c0.hero}/${c0.top}`);
  // Un solo cuadro: mientras el cristal está a la vista el marco HTML está oculto, y al revés
  const cuadros = () => p.evaluate(() => { const l = getComputedStyle(document.querySelector('[data-lienzo]')), m = getComputedStyle(document.querySelector('.activo .marco')); const t = [...document.querySelectorAll('#proyectos .cabeza, #proyectos .activo .texto')].map((e) => +getComputedStyle(e).opacity); return { cristal: l.visibility === 'visible', marco: +m.opacity > 0, textos: Math.max(...t), y: scrollY }; });
  const fin = await p.evaluate(() => { const c = document.querySelector('.capa'); return document.querySelector('[data-tramo]').getBoundingClientRect().bottom + scrollY - c.offsetHeight - 64; });
  const malos = [];
  const mirar = async (y, espera) => { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(espera); const q = await cuadros(); if (q.cristal === q.marco) malos.push(q); return q; };
  for (let k = 0; k <= 10; k++) await mirar(fin - height * (1 - k / 10), 90);
  for (let k = 0; k < 8; k++) await mirar(fin + 10 + k * 20, 60);
  await mirar(fin - height, 400); // subida de golpe
  for (let k = 0; k < 12; k++) await mirar(fin + 40, 40); // y llegada de golpe
  ok(`${L}: nunca hay dos cuadros ni ninguno`, malos.length === 0, JSON.stringify(malos));
  // El cristal posado coincide con el marco: se compara la misma pantalla justo antes y después del relevo
  await mirar(fin - 4, 1500);
  if (dir) await p.screenshot({ path: `${dir}/r-${L}-antes.png` });
  const antes = await cuadros();
  await mirar(fin + 1, 1200);
  if (dir) await p.screenshot({ path: `${dir}/r-${L}-despues.png` });
  const luego = await cuadros();
  ok(`${L}: el cristal entrega al marco al posarse`, antes.cristal && antes.textos === 0 && luego.marco && luego.textos === 1, JSON.stringify([antes, luego]));
  // Al volver a subir despega con el proyecto que se veía
  await p.evaluate(() => document.querySelector('[data-next]').click());
  await p.waitForTimeout(900);
  const n = await p.evaluate(() => document.querySelector('[data-actual]').textContent);
  await mirar(fin - 4, 700);
  if (dir) await p.screenshot({ path: `${dir}/r-${L}-vuelta.png` });
  ok(`${L}: al subir no cambia de proyecto`, n === await p.evaluate(() => document.querySelector('[data-actual]').textContent), n);
  // Gesto real con el dedo por toda la sección, bajando y subiendo: ni cambia de proyecto ni salta
  const cdp = await c.newCDPSession(p);
  await p.evaluate((y) => scrollTo(0, y), py - height);
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const m = (window.__m = { n: new Set(), alto: new Set(), y: [], sec: new Set(), vuelo: false, sigue: true });
    const f = () => { const s = document.querySelector('#proyectos').getBoundingClientRect(); m.n.add(document.querySelector('[data-actual]').textContent); m.alto.add(document.documentElement.scrollHeight); m.y.push(scrollY); m.sec.add(Math.round(s.top + scrollY)); m.vuelo ||= document.documentElement.classList.contains('en-vuelo'); if (m.sigue) requestAnimationFrame(f); };
    f();
  });
  const dedo = async (d) => {
    const largo = height * 0.6;
    for (let falta = Math.abs(d); falta > 0; falta -= largo) {
      const y0 = d < 0 ? height * 0.85 : height * 0.25;
      const toque = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: width / 2, y }] });
      await toque('touchStart', y0);
      for (let k = 1; k <= 16; k++) { await toque('touchMove', y0 + Math.sign(d) * largo * (k / 16)); await p.waitForTimeout(12); }
      await toque('touchEnd');
      await p.waitForTimeout(60);
    }
    // Hasta que la inercia termina: si no, el siguiente tramo empieza a medirse con la página aún en marcha
    const resto = await p.evaluate(() => new Promise((r) => { const y0 = scrollY; let y = y0, q = 0; const f = () => { q = scrollY === y ? q + 1 : 0; y = scrollY; if (q > 12) r(Math.round(y - y0)); else requestAnimationFrame(f); }; f(); }));
    if (resto) console.log(`INFO ${L}: inercia de ${resto} px tras soltar`);
  };
  await dedo(-(height + ph));
  const g = await p.evaluate(() => { const m = window.__m; const y = m.y; let atras = 0; for (let i = 1; i < y.length; i++) if (y[i] < y[i - 1] - 1) atras++; const r = { n: [...m.n], alto: m.alto.size, sec: m.sec.size, atras, vuelo: m.vuelo, avance: Math.round(y.at(-1) - y[0]) }; m.y = [y.at(-1)]; return r; });
  ok(`${L}: al bajar con el dedo no cambia de proyecto`, g.n.length === 1, g.n.join());
  ok(`${L}: al bajar no hay saltos`, g.atras === 0 && g.alto === 1 && g.sec === 1 && g.avance > height, JSON.stringify(g));
  await dedo(height + ph);
  const h = await p.evaluate(() => { const m = window.__m; m.sigue = false; const y = m.y; let salto = 0; const donde = []; for (let i = 1; i < y.length; i++) if (y[i] > y[i - 1] + 1) { salto++; donde.push([i, Math.round(y[i - 1]), Math.round(y[i]), y.length]); } return { n: [...m.n], salto, donde, alto: m.alto.size }; });
  ok(`${L}: al subir tampoco`, h.n.length === 1 && h.salto === 0 && h.alto === 1, JSON.stringify(h));
  await p.evaluate((y) => scrollTo(0, y), py - 63);
  ok(`${L}: quieto, pasa solo`, await p.waitForFunction(() => document.querySelector('[data-actual]').textContent !== '01', null, { timeout: 5000 }).then(() => true, () => false));
  await p.evaluate(() => document.querySelector('[data-pausa]').click());
  const entera = height >= 660 && width < height;
  for (let i = 0; i < 4; i++) {
    await p.waitForTimeout(750);
    const m = await p.evaluate(() => { const q = (s) => document.querySelector('#proyectos ' + s).getBoundingClientRect(); const f = q('.activo figure'), t = q('.activo .texto'), a = q('.activo .acciones'), n = q('[data-next]'), k = q('.cabeza'), mk = q('.activo .marco');
      return { n: document.querySelector('[data-actual]').textContent, arriba: k.top, abajo: innerHeight - a.bottom, hueco: t.top - f.bottom, lado: Math.max(t.right, a.right, n.right) - innerWidth, flecha: Math.abs(n.top + n.height / 2 - mk.top - mk.height / 2) }; });
    if (entera) ok(`${L}: proyecto ${m.n} entero en pantalla`, m.arriba >= 64 && m.abajo >= 0 && m.hueco >= 0, JSON.stringify(m));
    ok(`${L}: proyecto ${m.n} no se sale por los lados y la flecha va centrada`, m.lado <= 0 && m.flecha < 5);
    if (dir) await p.screenshot({ path: `${dir}/t-${L}-a${i}.png` });
    await p.evaluate(() => document.querySelector('[data-next]').click());
  }
  const [cy, ch] = await caja('como-trabajamos');
  const pasos = await p.evaluate(() => document.documentElement.classList.contains('por-pasos'));
  ok(`${L}: Cómo trabajamos va por pasos`, pasos || width > height);
  if (pasos && height > width) for (let i = 0; i < 5; i++) {
    await p.evaluate((y) => scrollTo(0, y), cy - 64 + (ch - height + 64) * (0.1 + i * 0.2));
    await p.waitForTimeout(1100);
    const m = await p.evaluate(() => { const q = (s) => document.querySelector('#como-trabajamos ' + s).getBoundingClientRect(); const x = document.querySelector('.wa-bubble').getBoundingClientRect(), t = q('.paso.activo p'), h = q('h2'), v = q('.visual'), s = q('.paso.activo');
      return { n: document.querySelector('.paso.activo .num').textContent, arriba: h.top, abajo: innerHeight - t.bottom, tapa: t.bottom > x.top && t.right > x.left, aire: s.top - v.bottom }; });
    ok(`${L}: paso ${m.n} entero y sin tapar`, m.n === `0${i + 1}` && m.arriba >= 64 && m.abajo >= 0 && !m.tapa && m.aire >= 0, JSON.stringify(m));
    if (dir) await p.screenshot({ path: `${dir}/t-${L}-b${i}.png` });
  }
  const ancho = await p.evaluate(() => { scrollTo(200, scrollY); return [document.documentElement.scrollWidth - innerWidth, scrollX, visualViewport.scale]; });
  ok(`${L}: la página no se mueve de lado`, ancho[0] <= 0 && ancho[1] === 0, ancho.join());
  await c.close();
};
const T = [[390, 664], [360, 600], [375, 553], [412, 780], [320, 568], [844, 340]];
await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < T.length; i += 3) await probar(T[i]); }));
await b.close();
process.exit(mal ? 1 : 0);
