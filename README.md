# Angsidex — sitio web

Astro + TypeScript estricto + Tailwind CSS v4 (`@tailwindcss/vite`) + GSAP + Three.js (solo en la portada). Sitio 100 % estático.

```bash
npm install
npm run dev        # desarrollo
npm run build      # genera dist/ (Cloudflare Pages o Nginx)
npm test           # pruebas del cotizador, proyectos y servicios
npm run check      # astro check (TypeScript)
```

## Dónde editar

| Qué | Archivo |
|---|---|
| Precios, módulos, dependencias, hosting, mantenimiento | `src/data/pricing.ts` |
| Lógica del cotizador (cálculo, URL compartible, resumen) | `src/lib/quote-engine.ts` |
| Enlace y mensajes de WhatsApp por sección | `src/lib/whatsapp.ts` |
| Contactos y dominio | `src/config/site.ts` (o variables `PUBLIC_*`) |
| Servicios de la portada (el precio sale solo de `pricing.ts`) | `src/data/services.ts` |
| Página `/hosting` y oferta del Xeon | `src/data/hosting.ts` |
| Preguntas frecuentes (también el JSON-LD) | `src/data/faq.ts` |
| Testimonios (vacío = no se muestra) | `src/data/testimonials.ts` |
| Proyectos: orden, textos, enlaces y borradores (`status: 'draft'`) | `src/data/projects.ts` |

Un enlace a la calculadora puede traer algo elegido: `/?servicio=tienda#calculadora`, `/?hosting=vps-basico#calculadora` (ids de `pricing.ts`).
Se suma a lo que la persona ya tenía, sin borrarlo.

## Logo 3D y transición de la portada

El hero, el tramo intermedio y Proyectos comparten un solo canvas (`src/components/sections/Mundo.astro`). El primer proyecto publicado es
el que aparece dentro del cristal.

| Qué | Dónde |
|---|---|
| Geometría, separación de piezas y cámaras | `blender/logo.py` (lee el SVG oficial de `public/brand/`) |
| Materiales, luz, sombra | `src/scripts/escena/` |
| Relación con el scroll, rótulo y relevo a HTML | `src/scripts/mundo.ts` |
| Largo del recorrido | `.tramo` en `Mundo.astro` |

```bash
# Tras editar logo.py (genera blender/logo.blend y public/media/modelo/logo.glb)
flatpak run org.blender.Blender -b --factory-startup -P $PWD/blender/logo.py
# Con la web compilada y servida en el puerto 4399:
node tools/imagenes-logo.mjs            # imagen de respaldo del hero e imagen para compartir
node tools/capturas.mjs <carpeta>       # seis tamaños × 0/25/50/75/100 % de la transición
node tools/medir.mjs                    # LCP, CLS, FPS y desfase del relevo
node tools/mobile-audit.mjs http://localhost:4399
```

Con movimiento reducido, ahorro de datos, sin WebGL 2 o si el modelo falla, se muestra `public/media/modelo/logo.webp` y el tramo se cierra.
Las letras del pie con el Ávila salen de `tools/avila.py` → `src/config/avila.ts`.

## Pendientes de información (no inventados)

Mientras estén vacíos, los enlaces se muestran como "Próximamente" y el botón de WhatsApp avisa que no está configurado
(el usuario aún puede usar **Copiar presupuesto**).

- `PUBLIC_WHATSAPP` (formato internacional sin `+`, ej. `58412XXXXXXX`), `PUBLIC_INSTAGRAM`, `PUBLIC_TIKTOK`, `PUBLIC_EMAIL`
  (variables de entorno en el build o directamente en `src/config/site.ts`).
- Dominio definitivo: `site.url` en `src/config/site.ts` y `site` en `astro.config.mjs` (canonical, sitemap, Open Graph, `robots.txt`).
- Foto del equipo o del estudio para `About.astro` (hoy es un recorte de la foto del equipo Xeon).
- Proyectos en borrador: cada uno anota en `missing` lo que falta. AngHealth no tiene todavía dirección de demo.
- Especificaciones verificadas del Xeon Lab (solo se indica "plataforma Xeon" y "16 GB RAM").
- Datos estructurados `Organization` (JSON-LD): añadir cuando haya datos verificables.
- Los precios son propuestas iniciales; confirmar tarifas finales.
- Reparto del pago del desarrollo: hoy 50 % para arrancar y 50 % al entregar (`paymentSplit` en `src/data/pricing.ts`).
- Planes de Cachicamo (`billingPlans`): precios y características copiados de su oferta pública; verificar con el proveedor y actualizar si cambian.
- Textos de condiciones (`projectTerms`: licencia de uso permanente para el cliente con código fuente propiedad de Angside, formalización por escrito, marco legal venezolano): revisarlos con asesoría legal antes de publicar.

## Asistente de IA (Angside AI Advisor)

Botón "Consultar con IA" en el cotizador → formulario previo + Turnstile → chat con OpenRouter. Requiere el backend Django de
`backend/` (ver `backend/README.md`). Se activa con `PUBLIC_API_URL` y `PUBLIC_TURNSTILE_SITEKEY` (ver `.env.example`);
sin ellas, el asistente no aparece. Tras tocar `src/data/pricing.ts` ejecuta `npm run export:contract`.
Pruebas E2E: `node tools/advisor-test.mjs <url> <carpeta>`.

## Notas

- No se publican clientes, cifras ni testimonios sin confirmar.
- "Facturación comercial interna" no implica homologación fiscal (SENIAT); WhatsApp está sujeto a reglas y costos de Meta.
- `tools/` contiene scripts de Playwright para capturas y la prueba E2E del cotizador
  (`node tools/calc-test.mjs http://localhost:4321/` con el sitio en marcha).
"# Angsidex" 
