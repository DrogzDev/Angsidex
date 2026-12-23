import * as THREE from 'three';

/** Suelo invisible: una sombra gris bajo el metal y luz azul bajo el cristal. */
export function crearSombra() {
  const u = {
    uMetal: { value: new THREE.Vector4(0, 0, 2, 0.4) }, // x, z, medio ancho, medio fondo
    uAzul: { value: new THREE.Vector4(2, 0, 0.6, 0.4) },
    uFMetal: { value: 1 },
    uFAzul: { value: 1 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      varying vec2 vP; uniform vec4 uMetal, uAzul; uniform float uFMetal, uFAzul;
      float mancha(vec4 e, float aire){ vec2 d = max(abs(vP - e.xy) - e.zw, 0.) / aire; return exp(-dot(d, d)); }
      void main(){
        float g = (mancha(uMetal, .5) * .2 + mancha(uMetal, 1.05) * .13) * uFMetal;
        float a = (mancha(uAzul, .4) * .42 + mancha(uAzul, 1.15) * .3) * uFAzul;
        float t = g + a * (1. - g);
        if (t < .003) discard;
        vec3 c = mix(vec3(.17, .19, .23), vec3(.04, .3, 1.), a / max(g + a, .001));
        // Ruido de medio nivel: evita bandas en el difuminado
        t += (fract(sin(dot(gl_FragCoord.xy, vec2(12.98, 78.23))) * 43758.5) - .5) / 255.;
        gl_FragColor = vec4(c, t);
      }`,
  });
  const malla = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), m);
  malla.rotation.x = -Math.PI / 2;
  malla.renderOrder = -1;
  return { malla, u };
}
