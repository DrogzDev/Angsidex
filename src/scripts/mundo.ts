/**
 * Une el scroll con la escena 3D de la portada.
 * Progreso 0 = arriba del todo; 1 = la sección Proyectos está por llegar al menú y el cristal ya coincide con el marco HTML.
 */
import type { Escena } from './escena';

const raiz = document.documentElement;
const mundo = document.querySelector<HTMLElement>('[data-mundo]');
const marco = document.querySelector<HTMLElement>('[data-marco]');
const hueco = document.querySelector<HTMLElement>('[data-hueco]');

/** Vuelve a la página sin 3D sin mover lo que se está leyendo. */
function sin3d() {
  const ref = document.querySelector<HTMLElement>('#proyectos');
  const antes = ref?.getBoundingClientRect().top ?? 0;
  raiz.classList.remove('con-3d', 'en-vuelo');
  document.querySelectorAll<HTMLElement>('#proyectos [data-texto], [data-secundario]').forEach((e) => e.style.removeProperty('opacity'));
  const salto = (ref?.getBoundingClientRect().top ?? 0) - antes;
  if (antes <= innerHeight && scrollY > 0) scrollBy({ top: salto, behavior: 'instant' });
}

async function iniciar(mundo: HTMLElement, marco: HTMLElement, hueco: HTMLElement) {
  const canvas = mundo.querySelector<HTMLCanvasElement>('[data-lienzo]')!;
  const rotulo = mundo.querySelector<HTMLElement>('[data-rotulo]')!;
  const proyectos = mundo.querySelector<HTMLElement>('#proyectos')!;
  const textos = [...proyectos.querySelectorAll<HTMLElement>('[data-texto]')];
  const secundarios = [...mundo.querySelectorAll<HTMLElement>('[data-secundario]')];
  const tope = (v: number) => Math.min(Math.max(v, 0), 1);
  const suave = (v: number, a: number, b: number) => { const x = tope((v - a) / (b - a)); return x * x * (3 - 2 * x); };

  let escena: Escena | null = null;
  let vencida = false;
  const [{ crearEscena }, { gsap }, { ScrollTrigger }] = await Promise.all([import('./escena'), import('gsap'), import('gsap/ScrollTrigger')]);
  gsap.registerPlugin(ScrollTrigger);

  let bruto = 0;
  let enVuelo = false;
  const volar = (si: boolean) => {
    if (si === enVuelo) return;
    enVuelo = si;
    raiz.classList.toggle('en-vuelo', si);
    canvas.style.visibility = si ? '' : 'hidden';
    if (!si) textos.forEach((e) => e.style.removeProperty('opacity'));
  };

  const s = await crearEscena({
    canvas, hueco, marco, captura: mundo.dataset.captura!,
    alPintar(p) {
      const ve = suave(p, 0.32, 0.4) * (1 - suave(p, 0.44, 0.51));
      rotulo.style.opacity = ve.toFixed(3);
      rotulo.style.visibility = ve > 0 ? 'visible' : 'hidden';
      rotulo.style.transform = `translateY(${((1 - suave(p, 0.31, 0.43)) * 40 - suave(p, 0.44, 0.54) * 60).toFixed(1)}px)`;
      // Los datos secundarios del hero se apagan antes de que el logo pase por encima
      const [d, h] = innerWidth < innerHeight * 0.9 ? [0.2, 0.29] : [0.05, 0.15];
      const o = (1 - suave(p, d, h)).toFixed(3);
      secundarios.forEach((e) => { e.style.opacity = o; });
      if (enVuelo) { const o = suave(p, 0.87, 0.97).toFixed(3); textos.forEach((e) => { e.style.opacity = o; }); }
      // Relevo: el cristal ya está exactamente sobre el marco, así que se muestra el HTML y se deja de dibujar
      if (p === 1 && bruto === 1) { volar(false); s.pausar(true); }
    },
    alRendirse() {
      if (scrollY > 40) return; // a mitad del recorrido no se cambia la altura de la página
      vencida = true;
      gatillo?.kill();
      s.destruir();
      sin3d();
    },
  });
  escena = s;

  // Aterriza antes de que la sección toque el menú (en móvil, en cuanto la captura se ve entera): subir unos píxeles para usar las flechas no reactiva el cristal
  const fin = () => proyectos.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(raiz).getPropertyValue('--nav-h')) || 64) - innerHeight * (innerWidth < 1024 ? 0.35 : 0.15);
  const mover = (g: ScrollTrigger) => {
    // Los últimos 2 px cuentan como llegada: el scroll del navegador no siempre cae en el píxel exacto
    bruto = g.end - scrollY <= 2 ? 1 : g.progress;
    s.ir(bruto);
    if (bruto < 1) { volar(true); s.pausar(false); }
  };
  const gatillo: ScrollTrigger | undefined = ScrollTrigger.create({ start: 0, end: () => Math.max(fin(), 1), invalidateOnRefresh: true, onUpdate: mover, onRefresh: mover });
  mover(gatillo);
  s.saltar(bruto);
  if (bruto === 1) { canvas.style.visibility = 'hidden'; }
  raiz.classList.add('escena-lista');
  if (vencida) return;

  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') escena?.mover(e.clientX, e.clientY); }, { passive: true });
    document.addEventListener('mouseleave', () => escena?.salir());
  }
  // Para las pruebas (tools/capturas.mjs)
  Object.assign(canvas, { escenaActiva: () => s.activa() });
}

if (raiz.classList.contains('con-3d')) {
  raiz.dataset.mundo = '1'; // avisa al respaldo de BaseLayout.astro
  if (!mundo || !marco || !hueco || !mundo.dataset.captura) sin3d();
  else {
    // Después del primer pintado: el texto y los botones nunca esperan al modelo
    const arrancar = () => iniciar(mundo, marco, hueco).catch((e) => { console.warn('Sin escena 3D:', e); sin3d(); });
    requestAnimationFrame(() => setTimeout(arrancar, 60));
  }
}
