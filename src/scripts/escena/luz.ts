import * as THREE from 'three';

/** Estudio para los reflejos: cúpula gris, ventanas suaves y franjas oscuras que dibujan los cantos del metal. */
export function entorno(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  const panel = (c: number, w: number, h: number, p: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c, c * 1.02), side: THREE.DoubleSide }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.36, 0.38, 0.41), side: THREE.BackSide })));
  panel(3.6, 9, 7, [-6, 9, 9]);
  panel(1.45, 5, 16, [8, 3, 12]);
  panel(0.7, 6, 12, [0, 2, 16]);
  panel(1.1, 24, 24, [0, -13, 0]);
  panel(2.2, 4, 18, [-15, 0, -3]);
  panel(0.05, 5, 22, [-13, -1, 7]);
  panel(0.07, 7, 7, [4, -7, 13]);
  panel(0.1, 5, 20, [15, 0, 0]);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.035).texture;
  p.dispose();
  s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
  return t;
}
