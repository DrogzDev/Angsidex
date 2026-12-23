import * as THREE from 'three';

const RUIDO = /* glsl */ `
  float azar(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float veta(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + 1.), f.x), f.y);
  }`;

/** Aluminio cepillado: vetas horizontales muy finas que mueven la rugosidad y, apenas, la normal. */
export function crearAluminio() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#d6d9de', metalness: 1, roughness: 0.27, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocal;${RUIDO}`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        vec2 pv = vec2(vLocal.x * 1.6 + vLocal.z * 1.6, vLocal.y * 60.);
        // Si la veta es más fina que un píxel se apaga, para que no titile
        float nitida = 1. - smoothstep(.35, 1.1, fwidth(pv.y));
        float cep = (veta(pv) * .6 + veta(pv * vec2(2.3, 2.1)) * .4 - .5) * nitida;
        roughnessFactor = clamp(roughnessFactor + cep * .14, .08, 1.);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(0., cep * .11, 0.));')
      .replace('#include <color_fragment>', '#include <color_fragment>')
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1. + cep * .12;\n#include <opaque_fragment>');
  };
  return m;
}

export interface UniformesCristal {
  uCaptura: { value: THREE.Texture | null };
  /** 0 = solo cristal, 1 = la captura cubre toda la cara. */
  uRevela: { value: number };
  /** Tinte azul sobre la captura mientras el cristal se acerca. */
  uTinte: { value: number };
  uBrillo: { value: number };
}

/**
 * Cristal azul sin pase de transmisión: primero se dibujan las caras interiores y encima las de afuera,
 * translúcidas. La cara frontal puede mostrar la captura del proyecto.
 */
export function crearCristal() {
  const uniforms: UniformesCristal = { uCaptura: { value: null }, uRevela: { value: 0 }, uTinte: { value: 1 }, uBrillo: { value: 0 } };
  const hacer = (dentro: boolean) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: '#0a4bea', metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: dentro ? 0.5 : 0.85,
      transparent: true, side: dentro ? THREE.BackSide : THREE.FrontSide, depthWrite: !dentro,
    });
    m.customProgramCacheKey = () => (dentro ? 'cristal-dentro' : 'cristal-fuera');
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; varying vec3 vNLocal; varying vec2 vCara;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>')
        .replace('#include <defaultnormal_vertex>', 'vNLocal = objectNormal;\n#include <defaultnormal_vertex>')
        .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvLocal = transformed; vCara = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec3 vLocal; varying vec3 vNLocal; varying vec2 vCara;
          uniform sampler2D uCaptura; uniform float uRevela, uTinte, uBrillo;`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          vec3 vista = normalize(vViewPosition);
          float borde = pow(1. - abs(dot(normal, vista)), 2.2);
          float nz = abs(vNLocal.z);
          // Los biseles concentran la luz: son las líneas claras que dibujan el volumen
          float bisel = smoothstep(.12, .5, nz) * (1. - smoothstep(.8, .985, nz)) * (1. - uRevela * .6);
          vec3 hondo = vec3(.001, .026, .36), claro = vec3(.006, .15, .98), hielo = vec3(.06, .42, 1.);
          ${dentro ? /* glsl */ `
            // Caras interiores: la luz entra por abajo a la derecha y se acumula en los cantos
            float baja = smoothstep(.9, -.9, vLocal.y);
            vec3 c = mix(hondo, claro, (.12 + .7 * baja) * (nz > .98 ? .55 : 1.)) + hielo * (borde * .4 + bisel * .9);
            outgoingLight = c * 1.1 + outgoingLight * .25;
            diffuseColor.a = 1. - uRevela;
          ` : /* glsl */ `
            float cara = smoothstep(.93, .995, vNLocal.z) * step(0., vLocal.z);
            float luz = smoothstep(1., -1., vLocal.y * .9 - vLocal.x * .35);
            vec3 c = mix(hondo, claro, .3 + .62 * luz) + hielo * (borde * (.6 + uBrillo * .7) + bisel * .5) + claro * uBrillo * .22;
            float alfa = mix(.86, .5, cara) + bisel * .1 ;
            outgoingLight = c * mix(.82, .8, cara) + outgoingLight * mix(.42, .3, cara);
            // Pantalla: la captura aparece desde el centro
            vec2 q = vCara;
            float lejos = length((q - .5) * vec2(1.25, 1.));
            float ve = smoothstep(0., 1., uRevela * 1.7 - lejos * .8) * cara;
            vec3 foto = texture2D(uCaptura, (q - .5) / 1.016 + .5).rgb;
            vec2 al = min(q, 1. - q) * vec2(1.6, 1.);
            float pozo = 1. - smoothstep(0., .3, min(al.x, al.y));
            vec3 azulada = mix(foto * vec3(.3, .52, 1.), claro * .7, pozo * .75) + outgoingLight * .12;
            outgoingLight = mix(outgoingLight, mix(foto, azulada, uTinte), ve);
            diffuseColor.a = mix(alfa, 1., max(ve, uRevela));
          `}
          #include <opaque_fragment>`);
    };
    return m;
  };
  return { dentro: hacer(true), fuera: hacer(false), uniforms };
}
