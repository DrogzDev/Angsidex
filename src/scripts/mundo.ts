/**
 * Une el scroll con la escena 3D de la portada.
 * Progreso 0 = arriba del todo; 1 = la sección Proyectos está por llegar al menú y el cristal ya coincide con el marco HTML.
 */
import type { Escena } from './escena';

const raiz = document.documentElement;
const mundo = document.querySelector<HTMLElement>('[data-mundo]');
const marco = document.querySelector<HTMLElement>('[data-marco]');
/**
 * En pantallas táctiles el scroll va por delante del dibujo: un modelo que persigue a la página tiembla y se queda atrás.
 * Ahí el canvas vive dentro de .tramo y lo mueve el navegador; aquí solo se decide cuánto se ha transformado.
 */
const movil = matchMedia('(max-width: 1023px)');
const hueco = document.querySelector<HTMLElement>('[data-hueco]');

const capa = document.querySelector<HTMLElement>('.capa');
const tramo = document.querySelector<HTMLElement>('[data-tramo]');
/** Coloca el canvas donde toca en cada formato. La altura de .tramo es fija por CSS: mudarlo no mueve la página. */
function ubicar() {
  if (!mundo || !capa || !tramo) return;
  if (movil.matches) tramo.append(capa);
  else mundo.prepend(capa);
}
if (raiz.classList.contains('con-3d')) ubicar();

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
    canvas.style.visibility = si ? '' : 'hidden';
    relevo();
  };
  /** El marco HTML y sus textos esperan ocultos al cristal: siempre hay un solo cuadro a la vista. */
  const relevo = () => {
    // En el teléfono el cristal despega con el proyecto que se estaba viendo; en escritorio, siempre con el primero
    const img = proyectos.querySelector<HTMLImageElement>(movil.matches ? '.activo .marco img' : '.marco img');
    if (enVuelo && img) escena?.llevar(img);
    raiz.classList.toggle('en-vuelo', enVuelo);
    if (!enVuelo || movil.matches) textos.forEach((e) => e.style.removeProperty('opacity'));
  };

  const s = await crearEscena({
    canvas, hueco, marco, captura: mundo.dataset.captura!, base: () => (movil.matches ? tramo!.getBoundingClientRect().bottom : null),
    alPintar(p) {
      const ve = suave(p, 0.32, 0.4) * (1 - suave(p, 0.44, 0.51));
      rotulo.style.opacity = ve.toFixed(3);
      rotulo.style.visibility = ve > 0 ? 'visible' : 'hidden';
      rotulo.style.transform = `translateY(${((1 - suave(p, 0.31, 0.43)) * 40 - suave(p, 0.44, 0.54) * 60).toFixed(1)}px)`;
      // Los datos secundarios del hero se apagan antes de que el logo pase por encima
      const [d, h] = innerWidth < innerHeight * 0.9 ? [0.2, 0.29] : [0.05, 0.15];
      const o = movil.matches ? '' : (1 - suave(p, d, h)).toFixed(3);
      secundarios.forEach((e) => { e.style.opacity = o; });
      if (enVuelo && !movil.matches) { const o = suave(p, 0.87, 0.97).toFixed(3); textos.forEach((e) => { e.style.opacity = o; }); }
      // Relevo: el cristal ya está exactamente sobre el marco, así que se muestra el HTML y se deja de dibujar
      if (bruto === 1 && p >= (movil.matches ? 0.99 : 1)) { volar(false); s.pausar(true); }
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

  const menu = () => parseFloat(getComputedStyle(raiz).getPropertyValue('--nav-h')) || 64;
  // En móvil empieza cuando el escenario está por fijarse y termina cuando se suelta: desde ahí el canvas y Proyectos suben juntos.
  const inicio = () => (movil.matches ? Math.max(tramo!.getBoundingClientRect().top + scrollY - 64 - innerHeight * 0.25, 0) : 0);
  // En escritorio aterriza un poco antes del menú: subir unos píxeles para usar las flechas no reactiva el cristal
  const fin = () => (movil.matches ? tramo!.getBoundingClientRect().bottom + scrollY - capa!.offsetHeight - menu() : proyectos.getBoundingClientRect().top + scrollY - menu() - innerHeight * 0.15);
  const mover = (g: ScrollTrigger) => {
    // Los últimos 2 px cuentan como llegada: el scroll del navegador no siempre cae en el píxel exacto
    bruto = g.end - scrollY <= 2 ? 1 : g.progress;
    s.ir(bruto);
    if (bruto < 1) { volar(true); s.pausar(false); }
  };
  const gatillo: ScrollTrigger | undefined = ScrollTrigger.create({ start: inicio, end: () => Math.max(fin(), 1), invalidateOnRefresh: true, onUpdate: mover, onRefresh: mover });
  movil.addEventListener('change', () => { ubicar(); relevo(); ScrollTrigger.refresh(); });
  mover(gatillo);
  s.saltar(bruto);
  if (bruto === 1) { canvas.style.visibility = 'hidden'; }
  raiz.classList.add('escena-lista');
  // Al cambiar de proyecto se prepara su captura, cuando el barrido ya terminó
  proyectos.addEventListener('proyecto', () => setTimeout(() => {
    const img = proyectos.querySelector<HTMLImageElement>('.activo .marco img');
    if (movil.matches && !enVuelo && !vencida && img) s.precargar(img);
  }, 700));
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
