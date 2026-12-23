// Auditoría móvil/escritorio sobre la compilación de producción, sin datos reales:
// la API (/api/**), WhatsApp, redes y Cloudflare se interceptan con respuestas simuladas.
//
// Preparación (el asesor solo existe si PUBLIC_API_URL está definida al compilar):
//   PUBLIC_API_URL=http://api.mock.test npx astro build && npx astro preview --background --port 4399
// Uso:
//   node tools/mobile-audit.mjs <url> [--browsers=chromium,webkit] [--shots=<dir>] [--only=<grupo,...>] [--sizes=<320,1440,...> (solo projects)]
// Grupos: pages, mundo, proceso, menu, keyboard, projects, calc, advisor, hosting, faq, contact, motion, layers
import { chromium, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:4399').replace(/\/$/, '');
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const browsers = opt('browsers', 'chromium').split(',');
const shots = opt('shots', '');
const only = opt('only', '').split(',').filter(Boolean);
const want = (g) => !only.length || only.includes(g);
if (shots) mkdirSync(shots, { recursive: true });

const VIEWPORTS = [
  { name: '320', width: 320, height: 568 },
  { name: '360', width: 360, height: 740 },
  { name: '390', width: 390, height: 844 },
  { name: '430', width: 430, height: 932 },
  { name: '768', width: 768, height: 1024 },
  { name: 'horizontal', width: 844, height: 390 },
  { name: '1440', width: 1440, height: 900 },
];
const vp = (n) => VIEWPORTS.find((v) => v.name === n);

let fails = 0;
let passes = 0;
const notes = [];
const ok = (name, cond, extra = '') => {
  if (cond) passes++;
  else fails++;
  console.log(cond ? 'PASS' : 'FAIL', name, extra ? `— ${extra}` : '');
};
const info = (msg) => { notes.push(msg); console.log('INFO', msg); };

// --- API simulada -------------------------------------------------------------
const session = { session_id: 'sim-1', token: 'tok', remaining_messages: 9, profile: { size: '', size_label: '', size_confirmed: false, complexity: '', complexity_label: '' }, messages: [] };
async function mockNetwork(ctx, { advisor = 'ok' } = {}) {
  const calls = [];
  await ctx.route(/\/api\//, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    calls.push(`${req.method()} ${u.pathname}`);
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname.startsWith('/api/commercial/config')) return json(503, { message: 'sin config (simulado)' });
    if (u.pathname.startsWith('/api/commercial/quotes')) return json(201, { ok: true });
    if (u.pathname.startsWith('/api/panel')) return json(401, { code: 'not_authenticated', message: 'No autenticado' });
    if (u.pathname === '/api/ai/sessions' && req.method() === 'POST') {
      if (advisor === 'error') return json(500, { code: 'error', message: 'Error simulado del servidor.' });
      if (advisor === 'network') return route.abort('internetdisconnected');
      return json(201, session);
    }
    if (/\/api\/ai\/sessions\/[^/]+\/messages$/.test(u.pathname)) {
      const ev = (e) => `data: ${JSON.stringify(e)}\n\n`;
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev({ type: 'delta', text: 'Respuesta simulada del asesor.' }) + ev({ type: 'done', remaining_messages: 8 }) });
    }
    if (/\/api\/ai\/sessions\/[^/]+$/.test(u.pathname)) return json(404, { message: 'no existe' });
    return json(404, { message: 'no simulado' });
  });
  // Nada sale a terceros: WhatsApp responde una página vacía para poder leer la URL del popup.
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>wa simulado</p>' }));
  await ctx.route(/^https:\/\/(www\.)?(instagram\.com|tiktok\.com|roofs-beta\.vercel\.app|nfc\.angsidex\.com|www\.venecambio\.lat|challenges\.cloudflare\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>externo simulado</p>' }));
  return calls;
}

// Errores de consola, pageerror y respuestas fallidas (las simuladas a propósito se excluyen)
function watch(page, { allow404 = false } = {}) {
  const errs = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource/.test(t) && /(api|wa\.me|cloudflare)/.test(m.location()?.url ?? '')) return;
    if (/Failed to load resource: the server responded with a status of (401|404|500|503)/.test(t) || /GPU stall/.test(t)) return; // respuestas simuladas de la API
    errs.push(`console: ${t}`);
  });
  page.on('response', (r) => {
    const u = r.url();
    if (!u.startsWith(base) || r.status() < 400) return;
    if (allow404 && r.status() === 404 && r.request().resourceType() === 'document') return;
    errs.push(`HTTP ${r.status()} ${u}`);
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (u.startsWith(base)) errs.push(`requestfailed ${u} ${r.failure()?.errorText}`);
  });
  return errs;
}

async function newCtx(b, v, extra = {}) {
  const mobile = v.width < 1024 && v.name !== '768';
  const ctx = await b.newContext({
    viewport: { width: v.width, height: v.height },
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: v.width < 1024,
    isMobile: mobile && b.browserType().name() !== 'firefox',
    ...extra,
  });
  return ctx;
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const settle = (page, ms = 350) => page.waitForTimeout(ms);
const center = (page, sel) => page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center', behavior: 'instant' }), sel);

/** ¿El centro del elemento lo alcanza un toque (no lo tapa otra capa)? */
const hittable = (page, sel) =>
  page.evaluate((s) => {
    const el = typeof s === 'string' ? document.querySelector(s) : s;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const hit = document.elementFromPoint(x, y);
    return !!hit && (hit === el || el.contains(hit));
  }, sel);

// --- Comprobaciones genéricas de una página ------------------------------------
async function genericChecks(page, label) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    const clipsX = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== 'visible') return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('dialog:not([open]), [hidden], .sr-only, .adv, #mobile-menu, script, style')) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if ((b.right > vw + 1 || b.left < -1) && !clipsX(el)) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} [${Math.round(b.left)}–${Math.round(b.right)}]`);
    }
    // Objetivos táctiles: < 24 px es fallo (WCAG 2.5.8); se excluyen enlaces dentro de texto corrido
    const small = [];
    const tight = [];
    for (const el of document.querySelectorAll('a[href], button, summary, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=switch]')) {
      if (el.closest('dialog:not([open]), [hidden], .adv, #mobile-menu, .adv-trap') || el.classList.contains('sr-only')) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && /\S/.test(el.parentElement?.textContent?.replace(el.textContent ?? '', '') ?? '');
      if (inline) continue;
      const id = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}" ${Math.round(b.width)}×${Math.round(b.height)}`;
      if (b.width < 24 || b.height < 24) small.push(id);
      else if (b.width < 44 || b.height < 44) tight.push(id);
    }
    const meta = document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? '';
    return { overflow: out.slice(0, 8), overflowCount: out.length, small, tight: tight.length, tightList: tight.slice(0, 12), meta, docW: document.documentElement.scrollWidth, vw };
  });
  ok(`${label}: sin contenido desbordado en horizontal`, r.overflowCount === 0, r.overflow.join(', '));
  ok(`${label}: objetivos táctiles ≥ 24 px`, r.small.length === 0, r.small.slice(0, 8).join(' | '));
  if (r.tight) info(`${label}: ${r.tight} objetivos entre 24 y 44 px (${r.tightList.join(' | ')})`);
  ok(`${label}: zoom permitido`, !/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(r.meta), r.meta);
}

async function checkPage(b, v, path, label, { allow404 = false } = {}) {
  const ctx = await newCtx(b, v);
  await mockNetwork(ctx);
  const page = await ctx.newPage();
  const errs = watch(page, { allow404 });
  const res = await page.goto(base + path, { waitUntil: 'networkidle' });
  await settle(page, 900);
  if (path === '/admin/') await page.locator('#login').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await genericChecks(page, `${label} ${v.name}`);
  if (path === '/admin/') ok(`${label} ${v.name}: pantalla de entrada visible`, await page.locator('#login-form').isVisible());
  if (allow404) ok(`${label} ${v.name}: responde 404 con la página propia`, res.status() === 404 && (await page.locator('h1').innerText()).includes('No encontramos'));
  // Recorre la página completa para que GSAP/lazy carguen y detecta contenido invisible
  if (path === '/') {
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      scrollTo(0, document.body.scrollHeight);
    });
    await settle(page, 2500); // las entradas de GSAP duran ~0,5 s más el escalonado
    const hidden = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main p, main a, main button, main img')]
      .filter((e) => !e.closest('[hidden], [inert], [data-rotulo], [data-secundario], .por-pasos .paso:not(.activo), dialog, .sr-only') && e.getBoundingClientRect().height > 0)
      .filter((e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (+getComputedStyle(n).opacity < 0.05) return true; return false; })
      .map((e) => e.tagName + ':' + (e.textContent || e.getAttribute('alt') || '').trim().slice(0, 30)));
    ok(`${label} ${v.name}: nada queda invisible tras recorrer la página`, hidden.length === 0, hidden.slice(0, 6).join(' | '));
  }
  await shot(page, `${b.browserType().name()}-${label}-${v.name}`);
  ok(`${label} ${v.name}: sin errores de consola/red`, errs.length === 0, errs.slice(0, 5).join(' | '));
  await ctx.close();
}

// --- Menú móvil -----------------------------------------------------------------
async function menuChecks(b) {
  for (const v of VIEWPORTS.filter((x) => x.width < 1024)) {
    const ctx = await newCtx(b, v);
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const L = `menú ${v.name}`;
    await page.click('#burger');
    await settle(page);
    const m = await page.evaluate(() => {
      const menu = document.getElementById('mobile-menu');
      const r = menu.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, h: r.height, vh: innerHeight, focus: menu.contains(document.activeElement), lock: getComputedStyle(document.documentElement).overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden' };
    });
    ok(`${L}: ocupa del header al borde inferior`, Math.abs(m.bottom - m.vh) <= 1 && m.h >= m.vh - 70, JSON.stringify(m));
    ok(`${L}: foco en el primer enlace y scroll de fondo bloqueado`, m.focus && m.lock);
    // Último enlace alcanzable desplazando el menú (no el documento)
    await page.mouse.move(v.width / 2, Math.min(v.height - 20, m.top + 40));
    await page.mouse.wheel(0, 2000);
    await settle(page, 250);
    const lastHit = await hittable(page, '#mobile-menu .btn');
    ok(`${L}: último enlace («Calcular mi presupuesto») alcanzable con scroll`, lastHit);
    const labels = await page.$$eval('#mobile-menu a', (as) => as.map((a) => [a.textContent.trim(), a.getAttribute('href')]));
    ok(`${L}: incluye «Proyectos» → #proyectos y existe el destino`, labels.some(([t, h]) => t === 'Proyectos' && h === '#proyectos') && (await page.locator('#proyectos').count()) === 1, JSON.stringify(labels.map((l) => l[0])));
    await shot(page, `${b.browserType().name()}-menu-${v.name}`);
    // Tab no sale al contenido de fondo
    let escaped = '';
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      const where = await page.evaluate(() => {
        const a = document.activeElement;
        return a && (a.closest('#nav') || a === document.body) ? '' : (a?.outerHTML ?? '').slice(0, 60);
      });
      if (where) { escaped = where; break; }
    }
    ok(`${L}: el foco de teclado no sale del menú abierto`, !escaped, escaped);
    // Escape cierra y devuelve el foco al botón
    await page.keyboard.press('Escape');
    const esc = await page.evaluate(() => ({ hidden: document.getElementById('mobile-menu').hidden, focus: document.activeElement?.id, lock: document.documentElement.classList.contains('nav-lock') || document.body.style.overflow === 'hidden' }));
    ok(`${L}: Escape cierra, desbloquea y devuelve el foco al botón`, esc.hidden && esc.focus === 'burger' && !esc.lock, JSON.stringify(esc));
    // Navegar por un ancla cierra el menú y lleva a la sección
    await page.click('#burger');
    await settle(page, 200);
    await page.locator('#mobile-menu a[href="#como-trabajamos"]').click();
    await settle(page, 2500); // scroll suave
    const nav = await page.evaluate(() => ({
      hidden: document.getElementById('mobile-menu').hidden,
      top: Math.round(document.getElementById('como-trabajamos').getBoundingClientRect().top),
      atEnd: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2,
      inert: document.querySelector('main').inert,
      overflow: getComputedStyle(document.documentElement).overflow + '/' + getComputedStyle(document.body).overflow,
    }));
    ok(`${L}: ancla cierra el menú, libera el fondo y llega a la sección`, nav.hidden && !nav.inert && nav.top >= 0 && (nav.top <= 84 || nav.atEnd) && !/hidden/.test(nav.overflow), JSON.stringify(nav));
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // Rotación y cambio de breakpoint con el menú abierto
  const ctx = await newCtx(b, vp('390'));
  await mockNetwork(ctx);
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.click('#burger');
  await page.setViewportSize({ width: 844, height: 390 });
  await settle(page);
  await page.mouse.move(400, 200);
  await page.mouse.wheel(0, 2000);
  await settle(page, 250);
  ok('menú: tras rotar a horizontal sigue cubriendo la pantalla y se alcanza el final', (await page.evaluate(() => Math.round(document.getElementById('mobile-menu').getBoundingClientRect().bottom))) === 390 && (await hittable(page, '#mobile-menu .btn')));
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  const st = await page.evaluate(() => ({ hidden: document.getElementById('mobile-menu').hidden, exp: document.getElementById('burger').getAttribute('aria-expanded'), lock: document.documentElement.classList.contains('nav-lock') || document.body.style.overflow === 'hidden', inert: document.querySelector('main').inert }));
  ok('menú: al pasar a escritorio se cierra y libera el fondo', st.hidden && st.exp === 'false' && !st.lock && !st.inert, JSON.stringify(st));
  const fits = await page.evaluate(() => {
    const l = document.querySelector('.links').getBoundingClientRect();
    const c = document.querySelector('.nav .acciones').getBoundingClientRect();
    const g = document.querySelector('.logo').getBoundingClientRect();
    return l.left > g.right && l.right < c.left;
  });
  ok('menú escritorio 1440: enlaces sin solaparse con logo ni CTA', fits);
  for (const w of [1024, 1100, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    await settle(page, 150);
    const f = await page.evaluate(() => {
      const l = document.querySelector('.links').getBoundingClientRect();
      const c = document.querySelector('.nav .acciones').getBoundingClientRect();
      const g = document.querySelector('.logo').getBoundingClientRect();
      const wrapped = new Set([...document.querySelectorAll('.links a')].map((a) => Math.round(a.getBoundingClientRect().top))).size > 1;
      return { ok: l.left >= g.right && l.right <= c.left && !wrapped, l: [Math.round(l.left), Math.round(l.right)], logo: Math.round(g.right), cta: Math.round(c.left) };
    });
    ok(`menú escritorio ${w}: los enlaces caben en una línea`, f.ok, JSON.stringify(f));
  }
  await ctx.close();
}

// --- Teclado (escritorio) ---------------------------------------------------------
async function keyboardChecks(b) {
  const ctx = await newCtx(b, vp('1440'));
  await mockNetwork(ctx);
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  const skip = await page.evaluate(() => {
    const a = document.activeElement;
    const r = a.getBoundingClientRect();
    return { text: a.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) };
  });
  ok('teclado: el primer Tab enfoca «Saltar al contenido» y es visible', skip.text === 'Saltar al contenido' && skip.w > 40 && skip.h > 16, JSON.stringify(skip));
  await shot(page, `${b.browserType().name()}-skip-link`);
  await page.keyboard.press('Enter');
  await settle(page, 300);
  await page.keyboard.press('Tab');
  ok('teclado: tras saltar, el siguiente Tab está dentro de <main>', await page.evaluate(() => !!document.activeElement?.closest('main')));
  // Indicador de foco visible en una muestra de controles
  const noRing = await page.evaluate(() => {
    const out = [];
    for (const el of [...document.querySelectorAll('main a[href], main button, main summary')].slice(0, 80)) {
      if (el.closest('[hidden], dialog') || el.getBoundingClientRect().width === 0) continue;
      el.focus({ focusVisible: true });
      if (document.activeElement !== el) continue;
      const cs = getComputedStyle(el);
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' || (!!el.closest('.fila') && getComputedStyle(el.closest('.fila')).outlineStyle !== 'none');
      if (!ring) out.push((el.getAttribute('aria-label') || el.textContent).trim().slice(0, 24));
    }
    return out;
  });
  ok('teclado: los controles muestran indicador de foco', noRing.length === 0, noRing.slice(0, 6).join(' | '));
  await ctx.close();
}

// --- Proyectos --------------------------------------------------------------------
async function projectChecks(b) {
  for (const n of opt('sizes', '320,390,768,1440').split(',')) {
    const v = vp(n);
    const ctx = await newCtx(b, v);
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await center(page, '#proyectos');
    
    await settle(page, 800);
    const L = `proyectos ${n}`;
    // Sin locator.click(): Playwright desplaza la página al pulsar, y aquí el scroll también cambia de proyecto
    const pulsar = (sel) => page.evaluate((s) => document.querySelector(`#proyectos ${s}`).click(), sel);
    const ficha = () => page.evaluate(() => {
      const li = document.querySelector('#proyectos .proyecto.activo');
      const img = li.querySelector('img');
      const r = img.getBoundingClientRect();
      return {
        name: li.querySelector('h3').textContent.trim(), visit: li.querySelector('.visitar')?.getAttribute('href') ?? null,
        similar: li.querySelector('[data-service]')?.dataset.service ?? [...li.querySelectorAll('a')].some((a) => a.href.startsWith('https://wa.me/')),
        img: img.complete && img.naturalWidth > 0 && r.width > 100, alt: img.alt, cuenta: document.querySelector('[data-actual]').textContent,
        activos: document.querySelectorAll('#proyectos .proyecto.activo').length, inertes: document.querySelectorAll('#proyectos .proyecto[inert]').length,
      };
    });
    const esperado = ['Venecambio', 'Angsidex NFC', 'BluePeak Roof Systems', 'AngHealth'];
    // Pasan solos cada 3 s y el botón los detiene
    const antes = (await ficha()).name;
    await page.waitForFunction((x) => document.querySelector('#proyectos .activo h3').textContent.trim() !== x, antes, { timeout: 5000 }).catch(() => {});
    ok(`${L}: el siguiente proyecto entra solo`, (await ficha()).name !== antes);
    await pulsar('[data-pausa]');
    const detenido = (await ficha()).name;
    await page.waitForTimeout(3600);
    ok(`${L}: la pausa detiene el pase`, (await ficha()).name === detenido);
    while ((await ficha()).name !== esperado[0]) { await pulsar('[data-prev]'); await settle(page, 700); }
    for (let i = 0; i < esperado.length; i++) {
      if (i) { await pulsar('[data-next]'); await settle(page, 900); }
      const c = await ficha();
      ok(`${L}: ficha ${i + 1} es «${esperado[i]}», con captura, contador y una sola activa`, c.name === esperado[i] && c.img && !!c.alt && c.cuenta === `0${i + 1}` && c.activos === 1 && c.inertes === esperado.length - 1, JSON.stringify(c));
      ok(`${L}: «${c.name}» ofrece algo similar`, !!c.similar);
      if (c.visit) {
        const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 5000 }).catch(() => null), page.locator('#proyectos .activo .visitar').click()]);
        ok(`${L}: «Visitar sitio» abre ${c.visit}`, popup?.url() === c.visit, popup?.url());
        await popup?.close();
      }
    }
    await pulsar('[data-prev]');
    await settle(page, 900);
    ok(`${L}: «anterior» retrocede`, (await ficha()).name === esperado.at(-2));
    // Gesto con el dedo
    await page.evaluate(() => {
      const l = document.querySelector('[data-lista]');
      const o = { pointerId: 7, isPrimary: true, pointerType: 'touch', bubbles: true, clientY: 300 };
      l.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: 250 }));
      l.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: 100 }));
    });
    await settle(page, 900);
    ok(`${L}: deslizar a la izquierda avanza`, (await ficha()).name === esperado.at(-1));
    if (shots) await page.locator('#proyectos').screenshot({ path: `${shots}/${b.browserType().name()}-proyectos-${n}.png` });
    // «Quiero algo similar» preselecciona y no borra lo elegido
    await page.evaluate(() => document.querySelector('[data-hosting="vps-basico"]').click());
    await page.locator('#proyectos .activo [data-service]').first().click();
    const q = await page.evaluate(() => [document.querySelector('[data-base][aria-checked=true]')?.dataset.base, document.querySelector('[data-hosting][aria-checked=true]')?.dataset.hosting]);
    ok(`${L}: «Quiero algo similar» elige sistema y conserva el hosting`, q.join() === 'sistema,vps-basico', q.join());
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
}

// --- Cotizador ------------------------------------------------------------------------
async function calcChecks(b) {
  for (const n of ['320', '390', 'horizontal', '768', '1440']) {
    const v = vp(n);
    const ctx = await newCtx(b, v, { permissions: ['clipboard-read', 'clipboard-write'] });
    const calls = await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const L = `cotizador ${n}`;
    await center(page, '#calc .bases');
    await page.locator('[data-base="tienda"]').click();
    ok(`${L}: seleccionar base marca aria-checked`, (await page.locator('[data-base="tienda"]').getAttribute('aria-checked')) === 'true');
    await page.locator('[data-tab="ventas"]').click().catch(() => {});
    await page.locator('[data-module="whatsapp"]').click().catch(() => {});
    await page.locator('[data-module="crm"]').click().catch(() => {});
    if (await page.locator('#dep-confirm').isVisible().catch(() => false)) await page.locator('#dep-confirm').click();
    await center(page, '#calc .hosts');
    await page.locator('[data-hosting]').nth(1).click();
    await page.locator('#maint').click();
    await center(page, '#calc .steps section:nth-of-type(2)');
    await settle(page, 400);
    const bar = await page.evaluate(() => {
      const bar = document.getElementById('mbar');
      const r = bar.getBoundingClientRect();
      const bub = document.querySelector('.adv-bubble')?.getBoundingClientRect();
      return { hidden: bar.hidden, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, bubble: bub ? Math.round(bub.bottom) : null };
    });
    if (v.width < 1024) {
      ok(`${L}: barra fija visible en móvil y pegada abajo`, !bar.hidden && bar.bottom === bar.vh, JSON.stringify(bar));
      ok(`${L}: la burbuja del asesor queda por encima de la barra`, bar.bubble === null || bar.bubble <= bar.top, JSON.stringify(bar));
      ok(`${L}: el botón de la barra se puede pulsar`, await hittable(page, '#bar-go'));
      await page.locator('#bar-toggle').click();
      const det = await page.evaluate(() => { const p = document.getElementById('bar-panel'); const r = p.getBoundingClientRect(); return { vis: !p.hidden, top: r.top, txt: p.innerText.replace(/\n/g, ' ') }; });
      ok(`${L}: el resumen inferior se despliega con líneas, pagos y mensual`, det.vis && det.top >= 0 && /Tienda online/.test(det.txt) && /Para arrancar/.test(det.txt) && /Mensual/.test(det.txt), JSON.stringify(det));
      await shot(page, `${b.browserType().name()}-cotizador-desplegado-${n}`);
      await page.keyboard.press('Escape');
      ok(`${L}: Escape cierra el desplegable`, (await page.locator('#bar-panel').isHidden()) && !(await page.locator('#mbar').isHidden()));
      // Texto ampliado al 200 % (WCAG 1.4.4) solo en la barra: la burbuja no debe taparla
      await page.addStyleTag({ content: '.bar-tot b{font-size:34px!important}.bar-tot span{font-size:21px!important}#bar-go{font-size:25px!important;min-height:56px!important}' });
      await settle(page, 300);
      const big = await page.evaluate(() => {
        const r = document.getElementById('mbar').getBoundingClientRect();
        const bub = document.querySelector('.adv-bubble')?.getBoundingClientRect();
        return { barTop: Math.round(r.top), barH: Math.round(r.height), bubble: bub ? Math.round(bub.bottom) : null };
      });
      ok(`${L}: con texto al 200 % la burbuja no tapa la barra`, big.bubble === null || big.bubble <= big.barTop, JSON.stringify(big));
      await shot(page, `${b.browserType().name()}-cotizador-barra-${n}`);
      await page.locator('#bar-go').click();
      await settle(page, 900);
      ok(`${L}: «Ver resumen» lleva al resumen y oculta la barra`, (await page.evaluate(() => { const r = document.getElementById('quote-summary').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })) && (await page.locator('#mbar').isHidden()));
    } else ok(`${L}: sin barra fija en escritorio`, bar.hidden);
    // Modalidad de pago (si hay planes habilitados)
    await page.locator('#pay-box').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const modes = page.locator('#pay-box [data-mode]:not([hidden]):not([disabled])');
    const nModes = await modes.count();
    if (nModes > 1) {
      const before = await page.locator('#out-dev').innerText();
      await modes.nth(1).scrollIntoViewIfNeeded();
      await modes.nth(1).click();
      await settle(page, 300);
      ok(`${L}: cambiar la modalidad de pago la marca y actualiza el resumen`, (await modes.nth(1).getAttribute('aria-checked')) === 'true' && ((await page.locator('#out-dev').innerText()) !== before || (await page.locator('#pay-detail').innerText()).length > 0));
      await modes.nth(0).click();
      await settle(page, 200);
      ok(`${L}: volver a la primera modalidad la marca de nuevo`, (await modes.nth(0).getAttribute('aria-checked')) === 'true' && (await modes.nth(1).getAttribute('aria-checked')) === 'false');
    } else info(`${L}: sin modalidades de pago alternativas (config comercial simulada no disponible)`);
    // Acciones del resumen: visibles y sin capas encima
    for (const sel of ['#btn-copy', '#btn-send', '#btn-share']) {
      if (!(await page.locator(sel).isVisible())) continue;
      await center(page, sel);
      await settle(page, 200);
      ok(`${L}: ${sel} no queda tapado por capas fijas`, await hittable(page, sel));
    }
    // Copiar
    await center(page, '#btn-copy');
    await page.locator('#btn-copy').click();
    await settle(page, 300);
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message));
    ok(`${L}: copiar deja el presupuesto en el portapapeles`, /Tienda|tienda/.test(clip) && /USD/.test(clip), clip.slice(0, 60));
    // WhatsApp (popup simulado)
    const send = page.locator('#btn-send');
    if (await send.isEnabled()) {
      await center(page, '#btn-send');
      const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 6000 }).catch(() => null), send.click()]);
      const wa = popup?.url() ?? '';
      ok(`${L}: WhatsApp abre wa.me con el presupuesto`, /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(wa) && /text=/.test(wa), wa.slice(0, 80));
      await popup?.close();
    } else info(`${L}: «Enviar por WhatsApp» deshabilitado (faltan pasos obligatorios)`);
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    if (n === '390') info(`cotizador: llamadas a la API simulada → ${[...new Set(calls)].join(', ')}`);
    await ctx.close();
  }
}

// --- Asesor -------------------------------------------------------------------------
async function fillLead(page) {
  await page.fill('#adv-name', 'Prueba Simulada');
  await page.fill('#adv-business', 'Negocio de prueba');
  await page.fill('#adv-email', 'prueba@example.com');
  await page.fill('#adv-sector', 'Pruebas');
  await page.fill('#adv-need', 'Necesito una página para probar el flujo sin datos reales.');
}
async function advisorChecks(b) {
  if (!(await (async () => { const c = await b.newContext(); const p = await c.newPage(); await p.goto(base + '/'); const n = await p.locator('.adv-bubble').count(); await c.close(); return n; })())) {
    info('asesor: no renderizado (compila con PUBLIC_API_URL para auditarlo)');
    return;
  }
  for (const n of ['320', '390', 'horizontal', '1440']) {
    const v = vp(n);
    for (const mode of ['error', 'network', 'ok']) {
      if (n !== '390' && mode !== 'ok') continue;
      const ctx = await newCtx(b, v);
      await mockNetwork(ctx, { advisor: mode });
      const page = await ctx.newPage();
      const errs = watch(page);
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      const L = `asesor ${n} (${mode})`;
      const bubble = page.locator('.adv-bubble');
      await bubble.focus();
      await page.keyboard.press('Enter');
      await page.locator('#advisor .adv-panel').waitFor({ state: 'visible' });
      await settle(page, 500);
      const st = await page.evaluate(() => {
        const p = document.querySelector('#advisor .adv-panel').getBoundingClientRect();
        const x = document.querySelector('.adv-x').getBoundingClientRect();
        return { inPanel: !!document.activeElement?.closest('#advisor'), focus: document.activeElement?.id, top: Math.round(p.top), bottom: Math.round(p.bottom), vh: innerHeight, closeVisible: x.top >= 0 && x.bottom <= innerHeight };
      });
      ok(`${L}: abre con teclado, foco dentro y «Cerrar» visible`, st.inPanel && st.closeVisible && st.bottom <= st.vh + 1 && st.top >= 0, JSON.stringify(st));
      if (mode === 'ok' && n === '390') await shot(page, `${b.browserType().name()}-asesor-${n}`);
      // Trampa de foco
      let out = '';
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab');
        if (!(await page.evaluate(() => !!document.activeElement?.closest('#advisor')))) { out = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 60)); break; }
      }
      ok(`${L}: el foco no sale del panel`, !out, out);
      // El botón de envío es alcanzable con scroll dentro del formulario
      await page.locator('#adv-start').scrollIntoViewIfNeeded();
      ok(`${L}: «Empezar conversación» alcanzable`, await hittable(page, '#adv-start'));
      if (mode !== 'ok' || n === '390') {
        await fillLead(page);
        await page.locator('#adv-start').click();
        if (mode === 'ok') {
          const chat = await page.locator('#adv-chat').waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
          ok(`${L}: inicia la conversación simulada`, chat);
          if (chat) {
            await page.fill('#adv-input', 'Hola, es una prueba');
            await page.keyboard.press('Enter');
            await page.locator('.adv-msg.assistant', { hasText: 'Respuesta simulada' }).waitFor({ timeout: 6000 }).catch(() => {});
            ok(`${L}: recibe la respuesta simulada por streaming`, (await page.locator('.adv-msg.assistant', { hasText: 'Respuesta simulada' }).count()) === 1);
            const comp = await page.evaluate(() => { const r = document.getElementById('adv-composer').getBoundingClientRect(); return { bottom: Math.round(r.bottom), vh: innerHeight }; });
            ok(`${L}: el campo de mensaje queda dentro de la pantalla`, comp.bottom <= comp.vh, JSON.stringify(comp));
            await shot(page, `${b.browserType().name()}-asesor-chat-${n}`);
          }
        } else {
          const msg = page.locator('#adv-form-error');
          await msg.waitFor({ state: 'visible', timeout: 6000 }).catch(() => {});
          const txt = (await msg.innerText().catch(() => '')).trim();
          ok(`${L}: muestra el error de la API y permite reintentar`, txt.length > 0 && (await page.locator('#adv-start').isEnabled()), txt);
          if (shots) await page.locator('#adv-start').scrollIntoViewIfNeeded();
          await shot(page, `${b.browserType().name()}-asesor-${mode}-${n}`);
        }
      }
      // Escape cierra y devuelve el foco a la burbuja
      await page.keyboard.press('Escape');
      await settle(page, 450);
      const closed = await page.evaluate(() => ({ hidden: document.getElementById('advisor').hidden, focus: document.activeElement?.className, lock: document.documentElement.classList.contains('adv-lock') }));
      ok(`${L}: Escape cierra, libera el fondo y devuelve el foco`, closed.hidden && /adv-bubble/.test(closed.focus ?? '') && !closed.lock, JSON.stringify(closed));
      const unexpected = errs.filter((e) => !(mode !== 'ok' && /Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e)));
      ok(`${L}: sin errores de consola/red`, unexpected.length === 0, unexpected.join(' | '));
      await ctx.close();
    }
  }
  info('asesor: el teclado virtual (iOS/Android) no se puede emular en headless; queda pendiente en dispositivo real');
}

// --- Modal de Hosting -------------------------------------------------------------------
async function hostingChecks(b) {
  for (const n of ['320', '360', 'horizontal', '768', '1440']) {
    const v = vp(n);
    const ctx = await newCtx(b, v);
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(base + '/hosting/', { waitUntil: 'networkidle' });
    const L = `hosting ${n}`;
    await center(page, '[data-open-xeon]');
    await page.locator('[data-open-xeon]').click();
    await page.locator('#xeon-dialog').waitFor({ state: 'visible' });
    await settle(page, 300);
    // Desplaza como lo haría el usuario (rueda sobre el panel de datos), no con scrollTop
    const info2 = await page.locator('#xeon-dialog .xdlg-info').boundingBox();
    await page.mouse.move(info2.x + info2.width / 2, Math.min(info2.y + info2.height / 2, v.height / 2));
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 600); await settle(page, 80); }
    await settle(page, 300);
    const buy = '#xeon-dialog .xdlg-info .btn';
    const r = await page.evaluate((s) => {
      const btn = document.querySelector(s).getBoundingClientRect();
      const last = [...document.querySelectorAll('#xeon-dialog .specs dd')].pop().getBoundingClientRect();
      return { btnBottom: Math.round(btn.bottom), lastSpecBottom: Math.round(last.bottom), vh: innerHeight };
    }, buy);
    ok(`${L}: se llega a la última especificación y a «Quiero el equipo»`, (await hittable(page, buy)) && r.lastSpecBottom <= r.vh, JSON.stringify(r));
    ok(`${L}: «Cerrar» sigue visible tras desplazar`, await hittable(page, '#xeon-dialog .xdlg-close'));
    await shot(page, `${b.browserType().name()}-hosting-${n}`);
    await page.locator('#xeon-dialog .xdlg-close').click();
    await settle(page, 200);
    ok(`${L}: cierra y devuelve el foco al botón que lo abrió`, (await page.locator('#xeon-dialog').isHidden()) && (await page.evaluate(() => document.activeElement?.hasAttribute('data-open-xeon'))));
    // Escape también cierra
    await page.locator('[data-open-xeon]').click();
    await page.keyboard.press('Escape');
    ok(`${L}: Escape cierra`, await page.locator('#xeon-dialog').isHidden());
    if (n === '320' || n === '1440') {
      await page.evaluate(() => localStorage.setItem('angside.quote.v1', 'b=corporativa'));
      await page.locator('a[href*="?hosting=vps-superior"]').first().click();
      await page.waitForSelector('#calc');
      await settle(page, 900);
      const q = await page.evaluate(() => [document.querySelector('[data-base][aria-checked=true]')?.dataset.base, document.querySelector('[data-hosting][aria-checked=true]')?.dataset.hosting, location.search, location.hash]);
      ok(`${L}: elegir un plan lo lleva a la calculadora sin perder lo elegido`, q.join() === 'corporativa,vps-superior,,#calculadora', q.join());
      await page.goto('about:blank');
      await page.goto(base + '/#hosting');
      ok(`${L}: el enlace viejo /#hosting lleva a la página`, await page.waitForURL(/\/hosting\/?$/, { timeout: 4000 }).then(() => true, () => false));
    }
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
}

// --- FAQ y contacto -------------------------------------------------------------------------
async function faqContactChecks(b) {
  const ctx = await newCtx(b, vp('390'));
  await mockNetwork(ctx);
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  if (want('faq')) {
    const first = page.locator('#preguntas details').first();
    await first.locator('summary').focus();
    await page.keyboard.press('Enter');
    ok('faq: Enter abre la pregunta', await first.evaluate((d) => d.open));
    await page.keyboard.press('Space');
    ok('faq: Espacio la cierra', !(await first.evaluate((d) => d.open)));
    await first.locator('summary').click();
    ok('faq: toque abre la respuesta y es visible', await first.locator('p').isVisible());
  }
  if (want('contact')) {
    const links = await page.$$eval('#contacto a[href]', (as) => as.map((a) => ({ t: a.textContent.trim().replace(/\s+/g, ' ').slice(0, 30), h: a.href, target: a.target })));
    ok('contacto: enlaces con destino real (sin href vacío ni "#")', links.length > 0 && links.every((l) => /^(https:|mailto:|tel:)/.test(l.h) || /#calculadora$|\/(privacidad|hosting)\/?$|\/#inicio$/.test(l.h)), JSON.stringify(links));
    const ext = links.filter((l) => l.h.startsWith('https:'));
    ok('contacto: los externos abren en pestaña nueva', ext.every((l) => l.target === '_blank'));
    ok('contacto: WhatsApp apunta a wa.me', links.some((l) => /^https:\/\/wa\.me\/\d+/.test(l.h)));
    // Al final de la página la burbuja no tapa los enlaces del pie
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await settle(page, 500);
    const covered = [];
    for (const el of await page.$$('footer a, #contacto a')) {
      await el.evaluate((e) => e.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
      if (!(await hittable(page, el))) covered.push(await el.evaluate((e) => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24)));
    }
    ok('contacto/pie: ningún enlace queda bajo la burbuja u otra capa fija', covered.length === 0, covered.join(' | '));
    await shot(page, `${b.browserType().name()}-pie-390`);
  }
  await ctx.close();
}

// --- Movimiento reducido y fallo de JS --------------------------------------------------------
async function motionChecks(b) {
  {
    const ctx = await newCtx(b, vp('390'), { reducedMotion: 'reduce' });
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await settle(page, 150);
    const r = await page.evaluate(() => {
      const mundo = document.getElementById('inicio').getBoundingClientRect(); const pr = document.getElementById('proyectos').getBoundingClientRect();
      const img = document.querySelector('[data-respaldo]');
      return { con3d: document.documentElement.classList.contains('con-3d'), hueco: Math.round(pr.top - mundo.bottom), img: img.getBoundingClientRect().width > 0, smooth: getComputedStyle(document.documentElement).scrollBehavior, titulo: getComputedStyle(document.querySelector('h1')).opacity };
    });
    ok('movimiento reducido: imagen fija, sin 3D, sin tramo vacío y sin scroll suave', !r.con3d && r.img && r.hueco < 60 && r.titulo === '1' && r.smooth === 'auto', JSON.stringify(r));
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, vp('390'));
    await mockNetwork(ctx);
    await ctx.route(/\/_astro\/.*\.js(\?.*)?$/, (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' });
    await settle(page, 8200);
    const r = await page.evaluate(() => ({ titulo: getComputedStyle(document.querySelector('h1')).opacity, activo: getComputedStyle(document.querySelector('.proyecto.activo figure')).opacity, img: document.querySelector('[data-respaldo]').getBoundingClientRect().width }));
    ok('JS de módulos bloqueado: título, imagen de respaldo y proyecto visibles', r.titulo === '1' && r.activo === '1' && r.img > 0, JSON.stringify(r));
    await shot(page, `${b.browserType().name()}-sin-js-390`);
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, vp('390'), { javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' });
    const n = await page.locator('#proyectos .proyecto figure img').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0).length);
    ok('sin JavaScript: hero y los cuatro proyectos visibles', (await page.locator('h1').isVisible()) && (await page.locator('[data-respaldo]').isVisible()) && n === 4, String(n));
    await ctx.close();
  }
}

// --- Capas fijas sobre controles interactivos ------------------------------------------------
async function layerChecks(b) {
  for (const n of ['320', '390', 'horizontal']) {
    const ctx = await newCtx(b, vp(n));
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.locator('[data-base="web"], [data-base]').first().click();
    const covered = await page.evaluate(async () => {
      const out = [];
      const els = [...document.querySelectorAll('main a[href], main button, main summary, footer a')].filter((e) => !e.closest('[hidden], dialog') && e.getBoundingClientRect().width > 0);
      for (const el of els) {
        el.scrollIntoView({ block: 'end', behavior: 'instant' });
        await new Promise((r) => requestAnimationFrame(() => r()));
        const r = el.getBoundingClientRect();
        // Fondo de la pantalla: el caso en que una capa fija (barra, burbuja) puede tapar
        const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.right - 4, r.bottom - 4]];
        const blocked = pts.every(([x, y]) => { const h = document.elementFromPoint(Math.min(x, innerWidth - 1), Math.min(y, innerHeight - 1)); return h && !(h === el || el.contains(h)); });
        if (blocked) {
          const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const fixed = h?.closest('.adv-bubble, #mbar, .nav');
          if (fixed) out.push(`${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 22)} ← ${fixed.className || fixed.id}`);
        }
      }
      return out;
    });
    // Que una capa fija tape un control cuando está pegado al borde inferior es normal si el usuario puede desplazar un poco más.
    // Se informa; solo es fallo si el control es el último de la página (no se puede desplazar más).
    if (covered.length) info(`capas ${n}: controles tapados al quedar pegados al borde inferior (se liberan al desplazar): ${covered.slice(0, 8).join(' | ')}`);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await settle(page, 400);
    const lastCovered = await page.evaluate(() => [...document.querySelectorAll('footer a')].filter((el) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && !(h === el || el.contains(h)); }).map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
    ok(`capas ${n}: al final de la página ningún enlace del pie queda tapado`, lastCovered.length === 0, lastCovered.join(' | '));
    await ctx.close();
  }
}

// --- Hero 3D y transición -------------------------------------------------------------------------
async function worldChecks(b) {
  for (const n of ['390', '1440']) {
    const ctx = await newCtx(b, vp(n));
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    // Cuenta los dibujos para saber si el render se detiene
    await page.addInitScript(() => {
      window.__draws = 0;
      const P = WebGL2RenderingContext.prototype;
      for (const k of ['drawElements', 'drawArrays']) { const f = P[k]; P[k] = function (...a) { window.__draws++; return f.apply(this, a); }; }
    });
    await page.goto(base + '/');
    const L = `mundo ${n}`;
    ok(`${L}: la escena arranca`, await page.waitForSelector('html.escena-lista', { state: 'attached', timeout: 30000 }).then(() => true, () => false));
    ok(`${L}: un solo canvas`, (await page.locator('canvas').count()) === 1);
    const fin = await page.evaluate(() => document.getElementById('proyectos').getBoundingClientRect().top + scrollY - document.getElementById('nav').offsetHeight);
    const ir = async (y) => { await page.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y); await settle(page, 1600); };
    const est = () => page.evaluate(async () => {
      const d = window.__draws; await new Promise((r) => setTimeout(r, 500));
      return { dibuja: window.__draws > d, vuelo: document.documentElement.classList.contains('en-vuelo'), fig: getComputedStyle(document.querySelector('.activo figure')).opacity };
    });
    await ir(fin * 0.6);
    let e = await est();
    const mov = n === '390'; // en el teléfono el cristal se disuelve y la ficha nunca se oculta
    ok(`${L}: a mitad de camino el cristal se dibuja${mov ? '' : ' y la ficha espera'}`, e.dibuja && (mov ? !e.vuelo && e.fig === '1' : e.vuelo && e.fig === '0'), JSON.stringify(e));
    await ir(Math.ceil(fin));
    e = await est();
    ok(`${L}: al llegar queda el HTML y el render se detiene`, !e.vuelo && e.fig === '1' && !e.dibuja, JSON.stringify(e));
    await ir(await page.evaluate(() => document.getElementById('calculadora').offsetTop));
    e = await est();
    ok(`${L}: más abajo no se dibuja nada`, !e.dibuja && !e.vuelo, JSON.stringify(e));
    await ir(fin * 0.6);
    ok(`${L}: es reversible`, (await est()).dibuja);
    await ir(0);
    e = await est();
    ok(`${L}: arriba el hero vuelve y el logo sigue vivo`, e.dibuja && await page.evaluate(() => getComputedStyle(document.querySelector('.facts')).opacity === '1'), JSON.stringify(e));
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // El modelo no carga: queda la imagen y nada se pierde
  const ctx = await newCtx(b, vp('390'));
  await mockNetwork(ctx);
  await ctx.route(/logo\.glb/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(base + '/');
  await settle(page, 4000);
  const r = await page.evaluate(() => ({ img: document.querySelector('[data-respaldo]').getBoundingClientRect().width, con3d: document.documentElement.classList.contains('con-3d'), fig: getComputedStyle(document.querySelector('.activo figure')).opacity }));
  ok('mundo: si el modelo falla queda la imagen de respaldo', r.img > 0 && !r.con3d && r.fig === '1', JSON.stringify(r));
  await ctx.close();
}

// --- Cómo trabajamos, paso a paso ---------------------------------------------------------------
async function processChecks(b) {
  for (const n of ['320', '390', '768', '1440']) {
    const ctx = await newCtx(b, vp(n));
    await mockNetwork(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const L = `proceso ${n}`;
    const fijo = await page.evaluate(() => document.documentElement.classList.contains('por-pasos'));
    ok(`${L}: escena por pasos solo si la pantalla da la altura`, fijo === vp(n).height >= 540);
    if (fijo) {
      const vistos = [];
      for (const i of [0, 1, 2, 3, 4, 1]) {
        await page.evaluate((k) => {
          const s = document.getElementById('como-trabajamos');
          const nav = document.getElementById('nav').offsetHeight;
          const a = s.getBoundingClientRect().top + scrollY - nav;
          scrollTo({ top: a + (s.offsetHeight - (innerHeight - nav)) * ((k + 0.5) / 5), behavior: 'instant' });
        }, i);
        await settle(page, 1300);
        vistos.push(await page.evaluate(() => {
          const li = document.querySelector('.paso.activo');
          const p = li.querySelector('p');
          const r = p.getBoundingClientRect();
          const v = document.querySelector('.visual').getBoundingClientRect();
          return { n: +li.querySelector('.num').textContent, legible: getComputedStyle(p).opacity === '1' && getComputedStyle(li.lastElementChild).opacity === '1' && r.top > 60 && r.bottom <= innerHeight, dibujo: v.top > 60 && v.bottom <= innerHeight };
        }));
        await shot(page, `${b.browserType().name()}-proceso-${n}-${vistos.length}`);
      }
      ok(`${L}: los cinco pasos entran a su turno, se leen completos y se puede retroceder`, vistos.map((v) => v.n).join() === '1,2,3,4,5,2' && vistos.every((v) => v.legible && v.dibujo), JSON.stringify(vistos));
      if (n === '390') {
        await page.setViewportSize({ width: 844, height: 390 });
        await settle(page, 700);
        const t = await page.evaluate(() => [...document.querySelectorAll('.paso > div')].map((d) => [getComputedStyle(d).opacity, Math.round(d.getBoundingClientRect().top)]));
        ok(`${L}: al girar a horizontal vuelve la lista completa`, t.every(([o]) => o === '1') && new Set(t.map(([, y]) => y)).size === 5, JSON.stringify(t));
      }
    }
    ok(`${L}: sin errores de consola/red`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
}

// --- Ejecución ---------------------------------------------------------------------------------
for (const name of browsers) {
  const type = { chromium, webkit }[name];
  let b;
  try {
    b = await type.launch(name === 'chromium' ? { args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] } : {});
  } catch (e) {
    info(`${name}: no se pudo iniciar (${e.message.split('\n').find((l) => /missing|install|Executable/i.test(l))?.replace(/[║╔╗╚╝═]/g, '').trim() ?? 'error'}) — pendiente`);
    continue;
  }
  console.log(`\n=== ${name} ${b.version()} ===`);
  if (want('pages')) {
    for (const v of VIEWPORTS) {
      await checkPage(b, v, '/', 'inicio');
      if (['320', '390', '1440'].includes(v.name)) {
        await checkPage(b, v, '/privacidad/', 'privacidad');
        await checkPage(b, v, '/hosting/', 'hosting');
        await checkPage(b, v, '/no-existe', '404', { allow404: true });
        await checkPage(b, v, '/admin/', 'admin');
      }
    }
  }
  if (want('mundo')) await worldChecks(b);
  if (want('proceso')) await processChecks(b);
  if (want('menu')) await menuChecks(b);
  if (want('keyboard')) await keyboardChecks(b);
  if (want('projects')) await projectChecks(b);
  if (want('calc')) await calcChecks(b);
  if (want('advisor')) await advisorChecks(b);
  if (want('hosting')) await hostingChecks(b);
  if (want('faq') || want('contact')) await faqContactChecks(b);
  if (want('motion')) await motionChecks(b);
  if (want('layers')) await layerChecks(b);
  await b.close();
}

console.log(`\n${passes} PASS, ${fails} FAIL${notes.length ? `, ${notes.length} INFO` : ''}`);
process.exit(fails ? 1 : 0);
