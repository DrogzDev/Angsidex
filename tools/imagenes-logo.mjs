// Genera, a partir de la escena 3D real, la imagen de respaldo del hero y la imagen para compartir (Open Graph).
// Úsalo si cambia blender/logo.py, los materiales o el titular. Requiere la web compilada y servida:
//   npm run build && npx astro preview --port 4399
//   node tools/imagenes-logo.mjs [url]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:4399/';
const b = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
await p.goto(url);
await p.waitForSelector('html.escena-lista', { state: 'attached', timeout: 25000 });
await p.waitForTimeout(2500);
await p.addStyleTag({ content: 'html,body{background:none!important} body *{visibility:hidden!important} canvas{visibility:visible!important}' });
const png = await p.screenshot({ omitBackground: true });
const r = await p.locator('[data-hueco]').boundingBox();
// Mismo encuadre que el hueco del hero: la imagen y el 3D caen en el mismo sitio
const caja = { left: Math.round(r.x * 2), top: Math.round(Math.max(0, r.y) * 2) };
caja.width = Math.min(3200 - caja.left, Math.round(r.width * 2));
caja.height = Math.min(1800 - caja.top, Math.round(r.height * 2));
const logo = await sharp(png).extract(caja).resize({ width: 1000 }).toBuffer();
const info = await sharp(logo).webp({ quality: 82, alphaQuality: 90 }).toFile('public/media/modelo/logo.webp');
console.log(`logo.webp ${info.width}x${info.height} ${Math.round(info.size / 1024)} KB (actualiza width/height en Hero.astro si cambian)`);

const og = await b.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto(url);
await og.evaluate(async (src) => {
  document.documentElement.className = '';
  document.body.innerHTML = `
    <div style="position:fixed;inset:0;background:#f0f0f0;overflow:hidden">
      <img src="${src}" style="position:absolute;right:-20px;top:20px;width:680px;mask-image:linear-gradient(90deg,transparent,#000 18%)">
      <h1 class="display" style="position:absolute;left:64px;top:92px;font-size:128px;transform:scaleX(1.08);transform-origin:left">Soluciones<br>digitales<br><span class="accent">a medida</span></h1>
      <p style="position:absolute;left:66px;bottom:52px;margin:0;font-size:25px;font-weight:600">angsidex.com</p>
    </div>`;
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode()));
}, `data:image/png;base64,${logo.toString('base64')}`);
await sharp(await og.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile('public/media/compartir.jpg');
console.log('compartir.jpg 1200x630');
await b.close();
