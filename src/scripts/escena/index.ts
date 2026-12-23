import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { entorno } from './luz';
import { crearAluminio, crearCristal } from './materiales';
import { crearSombra } from './sombra';

/** Fotogramas de blender/logo.py (24 fps): el recorrido va del 1 al 201. */
const FPS = 24;
const FIN = 201;
/** Distancia a la que se mide el encuadre: la de las cámaras de Blender al empezar y al aterrizar. */
const D0 = 14;
/** Medidas del modelo en unidades de escena (blender/logo.py). */
const PANTALLA = { w: 2.88, h: 1.8 };
const SUELO = -2.62;
const { clamp, lerp, smoothstep, damp, degToRad } = THREE.MathUtils;

interface Opciones {
  canvas: HTMLCanvasElement;
  /** Hueco del hero donde se encuadra el logo. */
  hueco: HTMLElement;
  /** Marco HTML del primer proyecto, donde aterriza el cristal. */
  marco: HTMLElement;
  captura: string;
  /**
   * Teléfono y tableta: borde inferior (en la ventana) del tramo donde el canvas deja de estar fijo y sigue con la página.
   * El destino del cristal se mide desde ahí, así que no cambia con el scroll. null en escritorio: el canvas está fijo y sigue al marco.
   */
  base: () => number | null;
  /** Se llama en cada cuadro con el progreso suavizado. */
  alPintar: (p: number) => void;
  /** El dispositivo no da la talla ni con la resolución mínima. */
  alRendirse: () => void;
}

export async function crearEscena({ canvas, hueco, marco, captura, base, alPintar, alRendirse }: Opciones) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  const [gltf, foto] = await Promise.all([
    new GLTFLoader().loadAsync('/media/modelo/logo.glb'),
    new THREE.TextureLoader().loadAsync(captura),
  ]);
  const preparar = <T extends THREE.Texture>(x: T) => {
    x.flipY = false; // las UV del GLB van de arriba hacia abajo
    x.colorSpace = THREE.SRGBColorSpace;
    x.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return x;
  };
  preparar(foto);
  const fotos = new Map<string, THREE.Texture>([[new URL(captura, location.href).href, foto]]);
  /** La captura de otro proyecto, a partir de la imagen que la página ya descargó. */
  const fotoDe = (img: HTMLImageElement) => {
    let x = fotos.get(img.src);
    if (!x && img.complete && img.naturalWidth) {
      x = preparar(new THREE.Texture(img));
      x.needsUpdate = true;
      renderer.initTexture(x);
      fotos.set(img.src, x);
    }
    return x;
  };

  const escena = new THREE.Scene();
  escena.environment = entorno(renderer);
  escena.add(gltf.scene);
  const nodo = (n: string) => {
    const o = gltf.scene.getObjectByName(n);
    if (!o) throw new Error(`Falta "${n}" en logo.glb`);
    return o;
  };
  const cuerpo = nodo('Cuerpo');
  const cristal = nodo('Cristal');
  const metal = nodo('MetalBody') as THREE.Mesh;
  const azul = nodo('BlueGlass') as THREE.Mesh;
  const camaras = { ancho: nodo('CamEscritorio'), alto: nodo('CamMovil') };

  // Cada movimiento tiene su grupo: conjunto (reposo y cursor) > nodo de Blender (scroll) > entrada y hover
  const conjunto = new THREE.Group();
  gltf.scene.add(conjunto);
  conjunto.add(cuerpo, cristal);
  const sueltoMetal = new THREE.Group();
  const sueltoAzul = new THREE.Group();
  sueltoMetal.add(metal);
  sueltoAzul.add(azul);
  cuerpo.add(sueltoMetal);
  cristal.add(sueltoAzul);

  metal.material = crearAluminio();
  const mat = crearCristal();
  mat.uniforms.uCaptura.value = foto;
  // La malla con las caras interiores comparte geometría y shape key con la de afuera
  const azulDentro = azul.clone();
  azulDentro.morphTargetInfluences = azul.morphTargetInfluences;
  azulDentro.material = mat.dentro;
  azulDentro.renderOrder = 1;
  azul.material = mat.fuera;
  azul.renderOrder = 2;
  sueltoAzul.add(azulDentro);
  const sombra = crearSombra();
  sombra.malla.position.y = SUELO;
  escena.add(sombra.malla);
  const clave = new THREE.DirectionalLight('#ffffff', 1.5);
  clave.position.set(-5, 8, 7);
  escena.add(clave);

  const mezcla = new THREE.AnimationMixer(gltf.scene);
  for (const c of gltf.animations) mezcla.clipAction(c).play();
  const duracion = Math.max(...gltf.animations.map((c) => c.duration));

  const camara = new THREE.PerspectiveCamera(20, 1, 0.5, 80);
  camara.matrixAutoUpdate = true;
  let W = 1;
  let H = 1;
  let tope = matchMedia('(max-width: 800px)').matches ? 1.75 : 1.6;
  function medir() {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, tope));
    renderer.setSize(W, H, false);
  }
  medir();
  const observador = new ResizeObserver(() => { medir(); if (!activo) pintar(0); });
  observador.observe(canvas);

  let objetivo = 0;
  let p = 0;
  let t = 0;
  let entrada = 1;
  let encima = 0;
  let incX = 0;
  let incY = 0;
  const cursor = { x: 0, y: 0, hay: false };
  const vFoco = new THREE.Vector3();
  const v = new THREE.Vector3();

  /** Deja `foco` en el píxel (cx, cy) del canvas y hace que una unidad a la distancia D0 mida `s` píxeles. */
  function encuadrar(cx: number, cy: number, s: number) {
    const n = camara.near;
    const f = camara.far;
    const e = camara.projectionMatrix.elements;
    e.fill(0);
    e[0] = (2 * s * D0) / W;
    e[5] = (2 * s * D0) / H;
    e[8] = -((cx / W) * 2 - 1);
    e[9] = -(1 - (cy / H) * 2);
    e[10] = -(f + n) / (f - n);
    e[11] = -1;
    e[14] = (-2 * f * n) / (f - n);
    camara.projectionMatrixInverse.copy(camara.projectionMatrix).invert();
  }

  const mezclar = (a: number, b: number, desde: number, hasta: number) => lerp(a, b, smoothstep(p, desde, hasta));

  function pintar(dt: number) {
    t += dt;
    const suelo = base();
    p = damp(p, objetivo, suelo === null ? 8 : 12, dt);
    if (Math.abs(p - objetivo) < 0.0004) p = objetivo;
    const vertical = W / H < 0.9;

    mezcla.setTime(clamp((p * (FIN - 1)) / FPS, 0, duracion - 0.001));

    // Encuadre en píxeles: hueco del hero → escenario → pantalla completa → marco del proyecto
    const c = canvas.getBoundingClientRect();
    const a = hueco.getBoundingClientRect();
    const m = marco.getBoundingClientRect();
    const sigue = suelo === null;
    /** Dónde está el canvas cuando el cristal se posa. */
    const reposo = suelo === null ? c.top : suelo - H;
    let cx = a.left + a.width / 2 - c.left;
    let cy = a.top + a.height * 0.45 - c.top;
    let s = Math.min(a.width / 6.1, a.height / 5.7);
    if (!sigue) {
      // El logo entra pegado al borde de arriba del canvas, justo debajo de los datos del hero
      s = Math.min((W * 0.94) / 6.1, (H * (vertical ? 0.5 : 0.86)) / 5.7);
      cx = W / 2;
      cy = s * 5.7 * 0.47;
    }
    cx = mezclar(cx, W * (vertical ? 0.5 : 0.63), 0.12, 0.4);
    cy = mezclar(cy, H * (vertical ? 0.62 : 0.54), sigue ? (vertical ? 0.2 : 0.07) : 0.1, vertical ? 0.46 : 0.36);
    s = mezclar(s, (H * (vertical ? 0.28 : 0.44)) / PANTALLA.h, 0.16, 0.45);
    cx = mezclar(cx, W * 0.5, 0.44, 0.66);
    cy = mezclar(cy, H * 0.53, 0.44, 0.66);
    s = mezclar(s, Math.min((W * 0.9) / PANTALLA.w, (H * 0.66) / PANTALLA.h), 0.45, 0.7);
    cx = mezclar(cx, m.left + m.width / 2 - c.left, 0.72, 0.94);
    cy = mezclar(cy, m.top + m.height / 2 - reposo, 0.72, 0.94);
    s = mezclar(s, m.width / PANTALLA.w, 0.72, 0.92);

    // Reposo y cursor: se apagan al avanzar para no pelear con el scroll
    const libre = 1 - smoothstep(p, 0.03, 0.26);
    const flota = 1 - smoothstep(p, 0.5, 0.8);
    const max = degToRad(8);
    incY = damp(incY, cursor.hay ? clamp((cursor.x - cx) / (W * 0.5), -1, 1) * max : 0, 5, dt);
    incX = damp(incX, cursor.hay ? clamp((cursor.y - cy) / (H * 0.5), -1, 1) * max * 0.7 : 0, 5, dt);
    conjunto.rotation.set((incX + Math.sin(t * 0.6) * 0.012) * libre, (incY + Math.sin(t * 0.45) * 0.045) * libre, 0);
    conjunto.position.y = Math.sin(t * 0.95) * 0.055 * flota;

    // Entrada: las dos piezas llegan separadas y encajan
    if (entrada > 0) entrada = Math.max(entrada - dt / 1.05, 0);
    const abre = entrada * entrada * entrada * (p < 0.2 ? 1 : 0);
    sueltoMetal.position.set(-0.55 * abre, 0.3 * abre, -0.3 * abre);
    // En vertical el metal sale por arriba, para no quedar detrás del titular
    if (vertical) sueltoMetal.position.y += 4.2 * smoothstep(p, 0.24, 0.42);
    sueltoAzul.position.set(1.15 * abre + encima * 0.16, -0.25 * abre - encima * 0.05, 0.9 * abre + encima * 0.24);
    sueltoAzul.rotation.y = -0.5 * abre;

    gltf.scene.updateMatrixWorld(true);
    const cam = vertical ? camaras.alto : camaras.ancho;
    cam.getWorldPosition(camara.position);
    cam.getWorldQuaternion(camara.quaternion);
    camara.updateMatrixWorld(true);
    encuadrar(cx, cy, s);

    // Hover del cristal: distancia en píxeles a su centro
    let cerca = false;
    if (cursor.hay && libre > 0.3) {
      cristal.getWorldPosition(v).project(camara);
      const dx = ((v.x + 1) / 2) * W - cursor.x;
      const dy = ((1 - v.y) / 2) * H - cursor.y;
      cerca = Math.hypot(dx / (s * 0.75), dy / (s * 1.05)) < 1;
    }
    encima = damp(encima, cerca ? 1 : 0, 6, dt);

    mat.uniforms.uBrillo.value = encima;
    mat.uniforms.uRevela.value = smoothstep(p, 0.5, 0.74);
    mat.uniforms.uTinte.value = 1 - smoothstep(p, 0.72, 0.93);
    metal.visible = p < 0.72;

    // Sombras
    cuerpo.getWorldPosition(vFoco);
    const alto = conjunto.position.y;
    const caben = 1 - smoothstep(p, 0.55, 0.75);
    sombra.malla.visible = caben > 0;
    sombra.u.uMetal.value.set(vFoco.x - 0.45 - abre * 0.5, vFoco.z, 1.75, 0.12);
    sombra.u.uFMetal.value = (1 - alto * 1.6) * (1 - smoothstep(p, 0.2, 0.42)) * (1 - abre * 0.4);
    cristal.getWorldPosition(v);
    sombra.u.uAzul.value.set(v.x - 0.25 + sueltoAzul.position.x, v.z + sueltoAzul.position.z, 0.42 + smoothstep(p, 0.4, 0.65) * 1, 0.1);
    sombra.u.uFAzul.value = (0.85 + encima * 0.35 - alto * 1.6) * caben;

    renderer.render(escena, camara);
    alPintar(p);
  }

  // Rendimiento: si los cuadros llegan lentos de forma sostenida se baja la resolución y, si no alcanza, se abandona
  let suma = 0;
  let cuenta = 0;
  let lentas = 0;
  function vigilar(ms: number) {
    if (ms > 250) return; // pestaña que vuelve
    suma += ms;
    if (++cuenta < 50) return;
    const media = suma / cuenta;
    suma = cuenta = 0;
    if (media < 30) { lentas = 0; return; }
    lentas++;
    if (tope > 1) { tope = tope > 1.3 ? 1.25 : 1; medir(); }
    else if (media > 60 && lentas > 3) alRendirse();
  }

  let activo = 0;
  let reloj = 0;
  let pausada = true;
  const bucle = (ahora: number) => {
    activo = requestAnimationFrame(bucle);
    const ms = ahora - reloj;
    reloj = ahora;
    vigilar(ms);
    pintar(Math.min(ms / 1000, 0.05));
  };
  const parar = () => { cancelAnimationFrame(activo); activo = 0; };
  const revisar = () => {
    if (pausada || document.hidden) parar();
    else if (!activo) { reloj = performance.now(); activo = requestAnimationFrame(bucle); }
  };
  document.addEventListener('visibilitychange', revisar);
  await renderer.compileAsync(escena, camara);
  renderer.initTexture(foto);

  return {
    ir(x: number) { objetivo = x; },
    /** Coloca la escena sin transición (carga a mitad de página). */
    saltar(x: number) { objetivo = p = x; if (x > 0.1) entrada = 0; },
    /** Deja lista la captura de un proyecto antes de necesitarla. */
    precargar(img: HTMLImageElement) { fotoDe(img); },
    /** El cristal lleva esta captura; se dibuja ya, para relevar al marco HTML en el mismo cuadro. */
    llevar(img: HTMLImageElement) { mat.uniforms.uCaptura.value = fotoDe(img) ?? foto; pintar(0); },
    pausar(si: boolean) { pausada = si; revisar(); },
    activa: () => activo !== 0,
    mover(x: number, y: number) { cursor.x = x; cursor.y = y; cursor.hay = true; },
    salir() { cursor.hay = false; },
    destruir() {
      parar();
      observador.disconnect();
      document.removeEventListener('visibilitychange', revisar);
      escena.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
      escena.environment?.dispose();
      fotos.forEach((x) => x.dispose());
      renderer.dispose();
    },
  };
}
export type Escena = Awaited<ReturnType<typeof crearEscena>>;
