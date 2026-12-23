// Mide LCP, CLS, FPS del recorrido 3D, peso y desfase del relevo cristal → HTML. Uso: node tools/medir.mjs [url]
// Son datos de laboratorio de esta máquina; INP real y teléfonos físicos se miden aparte.
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:4399/';
const b = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
for (const [n, w, h, dpr] of [['escritorio', 1440, 900, 1], ['móvil', 390, 844, 3]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: dpr > 1, hasTouch: dpr > 1 });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  if (dpr > 1) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8 * 1.0, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const peso = {};
  const tipos = {};
  cdp.on('Network.responseReceived', (e) => { tipos[e.requestId] = e.type; });
  cdp.on('Network.loadingFinished', (e) => { const t = tipos[e.requestId] ?? '?'; peso[t] = (peso[t] ?? 0) + e.encodedDataLength; });
  await p.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, el: '', largas: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { __m.lcp = e.startTime; __m.el = e.element?.tagName + '.' + (e.element?.className ?? ''); } }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __m.largas += e.duration - 50; }).observe({ type: 'longtask', buffered: true });
  });
  await p.goto(url);
  await p.waitForSelector('html.escena-lista', { state: 'attached', timeout: 30000 });
  const listo = await p.evaluate(() => performance.now());
  await p.waitForTimeout(1500);
  const carga = await p.evaluate(() => ({ ...__m, gpu: (() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g?.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; })() }));
  const fps = await p.evaluate(async () => {
    const fin = document.getElementById('proyectos').offsetTop + document.querySelector('[data-mundo]').offsetTop;
    const t0 = performance.now(); const d = []; let a = t0;
    while (a - t0 < 5000) { const t = await new Promise(requestAnimationFrame); d.push(t - a); a = t; scrollTo({ top: fin * Math.min((t - t0) / 5000, 1), behavior: 'instant' }); }
    d.shift(); d.sort((x, y) => x - y);
    return { fps: Math.round(1000 / (d.reduce((x, y) => x + y) / d.length)), p95ms: +d[Math.floor(d.length * .95)].toFixed(1), clsTotal: +__m.cls.toFixed(4) };
  });
  // Relevo: 3 px antes de llegar (WebGL) frente a la llegada (HTML), corregido el scroll
  const fin = await p.evaluate(() => Math.ceil(document.getElementById('proyectos').getBoundingClientRect().top + scrollY - document.getElementById('nav').offsetHeight));
  const foto = async (y) => {
    await p.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y);
    await p.waitForTimeout(1800);
    const est = await p.evaluate(() => ({ y: scrollY, v: document.documentElement.classList.contains('en-vuelo'), r: document.querySelector('[data-marco]').getBoundingClientRect().toJSON() }));
    const { data, info } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const azul = (x, y2) => { const i = (y2 * info.width + x) * 3; return data[i + 2] - data[i] > 110; };
    const cy = Math.round((est.r.top + est.r.height * .92) * dpr), cx = Math.round((est.r.left + est.r.width * .1) * dpr);
    let iz = Math.round((est.r.left - est.r.width * .03) * dpr); while (iz < info.width && !azul(iz, cy)) iz++;
    let ar = Math.round((est.r.top - est.r.width * .03) * dpr); while (ar < info.height && !azul(cx, ar)) ar++;
    let de = Math.min(info.width - 1, Math.round((est.r.right + est.r.width * .03) * dpr)); while (de > 0 && !azul(de, cy)) de--;
    return { ...est, iz: iz / dpr, de: de / dpr, ar: ar / dpr + est.y };
  };
  const A = await foto(fin - 4), B = await foto(fin);
  console.log(n, JSON.stringify({ LCP: Math.round(carga.lcp), elemento: carga.el, CLScarga: +carga.cls.toFixed(4), bloqueo: Math.round(carga.largas), escenaListaMs: Math.round(listo), gpu: carga.gpu, ...fps, KB: Object.fromEntries(Object.entries(peso).map(([k, v]) => [k, Math.round(v / 1024)])) }));
  console.log(n, 'relevo (px)', JSON.stringify({ webgl: A.v, html: !B.v, izquierda: +(B.iz - A.iz).toFixed(2), derecha: +(B.de - A.de).toFixed(2), arriba: +(B.ar - A.ar).toFixed(2) }));
  await ctx.close();
}
await b.close();
