/**
 * Movimiento de la página después de Proyectos: titulares que cargan letra a letra, bloques que aparecen
 * y «Cómo trabajamos» paso a paso. El contenido es visible por defecto: si GSAP no carga o se pidió
 * movimiento reducido, no cambia nada.
 */
const raiz = document.documentElement;
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
/** En pantallas muy bajas los pasos no caben a la vez: queda la lista normal. */
const cabe = matchMedia('(min-height: 620px)');
/** La misma condición que en Process.astro: al girar el teléfono a horizontal vuelve la lista. */
const deFrente = matchMedia('(orientation: portrait), (min-height: 501px)');

const TITULARES = '#como-trabajamos h2, #nosotros h2, #preguntas h2, #calculadora h2';
const BLOQUES = '#nosotros figure, #nosotros .intro, #nosotros dl > div, #preguntas details, #calculadora .cabeza .lead, #calculadora .cta';
/** Sin desplazamiento: dentro hay una barra fija y un resumen sticky que un transform rompería. */
const SOLO_OPACIDAD = '#calc';

const proceso = document.querySelector<HTMLElement>('[data-proceso]');

// La escena de pasos cambia el alto de la página: se decide antes de esperar a GSAP
if (proceso && !quieto.matches && cabe.matches) raiz.classList.add('por-pasos');

async function run() {
  if (quieto.matches) return;
  const [{ gsap }, { ScrollTrigger }, { SplitText }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('gsap/SplitText')]);
  gsap.registerPlugin(ScrollTrigger, SplitText);

  const letras = (el: HTMLElement, opciones: gsap.TweenVars = {}) => {
    const s = SplitText.create(el, { type: 'words,chars' });
    // Al terminar se deshace la división: el texto vuelve a ser el original, con su kerning
    return gsap.fromTo(s.chars, { opacity: 0, yPercent: 38 }, { opacity: 1, yPercent: 0, duration: 0.7, ease: 'power3.out', stagger: 0.028, onComplete: () => s.revert(), ...opciones });
  };

  // --- Entradas: solo se oculta lo que aún no se ha visto ---
  const pendientes = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getBoundingClientRect().top > innerHeight);
  const titulares = new Set(pendientes(TITULARES));
  const planos = new Set(pendientes(SOLO_OPACIDAD));
  const bloques = pendientes(BLOQUES);
  const ocultos = new Set([...titulares, ...planos, ...bloques]);
  gsap.set([...ocultos], { opacity: 0 });
  const io = new IntersectionObserver((vistas) => {
    const entran = vistas.filter((v) => v.isIntersecting).map((v) => v.target as HTMLElement);
    entran.forEach((e) => { io.unobserve(e); ocultos.delete(e); });
    // Lo que se saltó con un scroll rápido o un ancla queda visible, sin animación
    ocultos.forEach((e) => {
      if (e.getBoundingClientRect().bottom > 0) return;
      io.unobserve(e);
      ocultos.delete(e);
      gsap.set(e, { clearProps: 'opacity' });
    });
    entran.filter((e) => titulares.has(e)).forEach((e) => { gsap.set(e, { clearProps: 'opacity' }); letras(e); });
    const resto = entran.filter((e) => !titulares.has(e));
    const suben = resto.filter((e) => !planos.has(e));
    if (suben.length) gsap.fromTo(suben, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power2.out', stagger: 0.09, clearProps: 'opacity,transform' });
    const quedan = resto.filter((e) => planos.has(e));
    if (quedan.length) gsap.to(quedan, { opacity: 1, duration: 1, ease: 'power1.out', clearProps: 'opacity' });
  }, { rootMargin: '0px 0px -14% 0px' });
  ocultos.forEach((e) => io.observe(e));

  // --- Cómo trabajamos: el scroll activa los pasos y avanza la línea, en ambos sentidos ---
  if (!proceso) return;
  const lista = proceso.querySelector<HTMLElement>('.pasos')!;
  const pasos = [...proceso.querySelectorAll<HTMLElement>('[data-paso]')];
  const visuales = [...proceso.querySelectorAll<SVGGElement>('[data-visual]')];
  const escena = raiz.classList.contains('por-pasos');
  const divididos = new Map<number, SplitText>();
  let actual = -1;

  const activar = (n: number) => {
    if (n === actual) return;
    const avanza = n > actual;
    actual = n;
    pasos.forEach((p, i) => {
      p.classList.toggle('activo', i === n);
      p.classList.toggle('visto', i <= n);
    });
    visuales.forEach((v, i) => v.classList.toggle('ver', i === n));
    if (n < 0) return;
    gsap.fromTo(visuales[n].children, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power1.out', stagger: 0.07, clearProps: 'opacity', overwrite: true });
    // Al retroceder el paso ya se leyó: en escritorio no se repite la entrada
    if (!escena || !deFrente.matches || (!avanza && innerWidth >= 1024)) return;
    if (!divididos.has(n)) divididos.set(n, SplitText.create(pasos[n].querySelector('h3')!, { type: 'words,chars' }));
    gsap.fromTo(divididos.get(n)!.chars, { opacity: 0, yPercent: 45 }, { opacity: 1, yPercent: 0, duration: 0.55, ease: 'power3.out', stagger: 0.016, overwrite: true });
    gsap.fromTo(pasos[n].querySelector('p'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, delay: 0.22, ease: 'power2.out', overwrite: true });
  };

  const seguir = (s: { progress: number }) => {
    lista.style.setProperty('--avance', s.progress.toFixed(4));
    activar(Math.min(Math.floor(s.progress * pasos.length), pasos.length - 1));
  };
  if (escena) {
    const nav = () => document.getElementById('nav')?.offsetHeight ?? 64;
    const seccion = proceso.parentElement!;
    pasos.forEach((p) => p.classList.remove('activo', 'visto'));
    // El primer paso entra cuando la sección ya se ve; los demás, mientras la escena está fija
    ScrollTrigger.create({ trigger: seccion, start: 'top 45%', onEnter: () => activar(Math.max(actual, 0)), onLeaveBack: () => activar(-1) });
    ScrollTrigger.create({ trigger: seccion, start: () => (deFrente.matches ? `top ${nav()}px` : 'top 55%'), end: () => (deFrente.matches ? 'bottom bottom' : 'bottom 55%'), invalidateOnRefresh: true, onUpdate: seguir, onRefresh: (s) => { if (s.progress > 0) seguir(s); } });
  } else {
    ScrollTrigger.create({ trigger: lista, start: 'top 55%', end: 'bottom 55%', onUpdate: seguir });
  }
}

run().catch(() => {
  // Sin GSAP la página queda completa y estática
  raiz.classList.remove('por-pasos');
});
