// 宇宙背景：分层星点（大小/亮度/闪烁差异）+ 极克制星云
import * as THREE from 'three';
import { radialTex } from './textures.js';

export function buildBackground(scene, quality) {
  const N = quality.starCount;

  // —— 星点：自定义 Shader，尺寸随距离衰减、相位各异的轻微闪烁 ——
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const speed = new Float32Array(N);

  let s = 20261231;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;

  for (let i = 0; i < N; i++) {
    // 不均匀分布：大量远景 + 少量近景亮星
    const far = rand() < 0.82;
    const r = far ? 1100 + rand() * 700 : 620 + rand() * 480;
    const th = rand() * Math.PI * 2;
    const ph = Math.acos(2 * rand() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph);
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);

    // 色温分布：多数白偏蓝，少量暖橙、冷蓝
    const t = rand();
    let cr, cg, cb;
    if (t < 0.62) { cr = 0.85 + rand() * 0.15; cg = 0.88 + rand() * 0.12; cb = 1; }
    else if (t < 0.82) { cr = 1; cg = 0.82 + rand() * 0.1; cb = 0.6 + rand() * 0.2; }
    else { cr = 0.65 + rand() * 0.15; cg = 0.75 + rand() * 0.15; cb = 1; }
    // 亮度幂律分布：少数亮星
    const bright = Math.pow(rand(), 2.2) * 0.85 + 0.15;
    col[i * 3] = cr * bright; col[i * 3 + 1] = cg * bright; col[i * 3 + 2] = cb * bright;

    size[i] = (far ? 1.0 + rand() * 1.6 : 1.6 + rand() * 2.6);
    phase[i] = rand() * Math.PI * 2;
    // 只有部分星星闪烁，且很慢很轻
    speed[i] = rand() < 0.3 ? 0.4 + rand() * 1.2 : 0;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: quality.pixelRatio },
    },
    vertexShader: /* glsl */`
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float twinkle = aSpeed > 0.0
          ? 0.82 + 0.18 * sin(uTime * aSpeed + aPhase)
          : 1.0;
        vColor *= twinkle;
        float dist = -mv.z;
        gl_PointSize = clamp(aSize * uPixelRatio * (900.0 / dist), 0.7, 6.0) ;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float alpha = smoothstep(1.0, 0.15, d);
        gl_FragColor = vec4(vColor, alpha);
      }`,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(g, mat);
  stars.renderOrder = -10;
  scene.add(stars);

  // —— 星云：3 团极低透明度的程序化彩色雾，仅作纵深暗示 ——
  const NEBULAS = [
    { hue: [[0, 'rgba(70,60,160,0.55)'], [0.45, 'rgba(40,50,120,0.22)'], [1, 'rgba(20,25,60,0)']], p: [-800, 260, -900], sc: 700, op: 0.10 },
    { hue: [[0, 'rgba(50,110,140,0.5)'], [0.5, 'rgba(30,70,100,0.18)'], [1, 'rgba(15,30,50,0)']], p: [950, -180, 750], sc: 620, op: 0.09 },
    { hue: [[0, 'rgba(140,70,110,0.45)'], [0.5, 'rgba(80,45,80,0.15)'], [1, 'rgba(30,20,40,0)']], p: [-250, 520, 1000], sc: 560, op: 0.08 },
  ];
  for (const nb of NEBULAS) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: radialTex(nb.hue, 512),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: nb.op,
    }));
    sp.position.set(...nb.p);
    sp.scale.setScalar(nb.sc);
    sp.renderOrder = -9;
    scene.add(sp);
  }

  return {
    update(t) { mat.uniforms.uTime.value = t; },
  };
}
