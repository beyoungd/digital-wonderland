// 太阳：Shader 程序化动态表面 + 多层日冕 + 克制日珥
import * as THREE from 'three';
import { loadTexture, radialTex } from './textures.js';
import { SUN_R, QUALITY } from './config.js';

const SUN_VERT = /* glsl */`
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

// 表面：真实纹理为底 + fBm 动态细节 + 临边昏暗 + HDR 输出供 Bloom
const SUN_FRAG = /* glsl */`
  uniform sampler2D map;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.55; }
    return v;
  }

  void main() {
    // 两层不同尺度、不同速度流动的颗粒噪声
    float n1 = fbm(vUv * vec2(20.0, 10.0) + vec2(uTime * 0.018, uTime * 0.007));
    float n2 = fbm(vUv * vec2(44.0, 22.0) - vec2(uTime * 0.011, 0.0));
    // 噪声轻微扭曲 UV，让表面缓慢"沸腾"
    vec2 uv = vUv + (n1 - 0.5) * 0.012;
    vec3 base = texture2D(map, uv).rgb;

    float gran = 0.78 + 0.48 * (n1 * 0.55 + n2 * 0.45);

    // 临边昏暗（limb darkening）
    float mu = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    float limb = 0.45 + 0.55 * pow(mu, 0.35);
    // 边缘微微偏橙红
    vec3 rimTint = mix(vec3(1.0, 0.45, 0.12) * 0.3, vec3(0.0), pow(mu, 0.7));

    vec3 col = base * gran * limb + rimTint;
    col *= 1.12; // HDR 抬升，配合 Bloom 阈值只让太阳泛光
    gl_FragColor = vec4(col, 1.0);
  }`;

// 日冕壳层：背面球体，菲涅尔边缘光，被太阳本体深度遮挡形成环状
const CORONA_FRAG = /* glsl */`
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uPower;
  uniform float uStrength;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float f = 1.0 - abs(dot(normalize(vNormal), normalize(vViewDir)));
    float glow = pow(f, uPower) * uStrength;
    glow *= smoothstep(1.0, 0.72, f); // 轮廓线外渐隐，避免硬边界
    // 极缓慢的日冕呼吸
    glow *= 0.92 + 0.08 * sin(uTime * 0.35);
    vec3 col = mix(uColorA, uColorB, f);
    gl_FragColor = vec4(col * glow, glow);
  }`;

export function buildSun(scene) {
  const group = new THREE.Group();
  const tex = loadTexture('assets/planets/sun/2k_sun.jpg', 'sun');

  const surfaceMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uTime: { value: 0 } },
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
  });
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(SUN_R, QUALITY.sunW, QUALITY.sunH), surfaceMat);
  group.add(surface);

  // —— 三层日冕 ——
  const coronaShell = (r, colorA, colorB, power, strength) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) },
        uTime: { value: 0 },
        uPower: { value: power },
        uStrength: { value: strength },
      },
      vertexShader: SUN_VERT,
      fragmentShader: CORONA_FRAG,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), mat);
    group.add(m);
    return mat;
  };
  const coronas = [
    coronaShell(SUN_R * 1.09, 0xfff3c8, 0xffb347, 3.2, 0.9),   // 近核高亮
    coronaShell(SUN_R * 1.35, 0xffc25e, 0xff7a1a, 4.0, 0.35),  // 中层日冕
  ];

  // —— Sprite 光晕（大范围散射） ——
  const glowInner = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTex([[0, 'rgba(255,244,214,1)'], [0.25, 'rgba(255,214,120,0.45)'],
      [0.6, 'rgba(255,150,50,0.12)'], [1, 'rgba(255,120,30,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  glowInner.scale.setScalar(SUN_R * 2.9);
  group.add(glowInner);

  const glowOuter = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTex([[0, 'rgba(255,220,160,0.38)'], [0.4, 'rgba(255,160,60,0.08)'],
      [1, 'rgba(255,120,30,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    opacity: 0.3,
  }));
  glowOuter.scale.setScalar(SUN_R * 4.5);
  group.add(glowOuter);

  // —— 克制的日珥：边缘几个缓慢明灭的小亮点 ——
  const promTex = radialTex([[0, 'rgba(255,120,40,0.9)'], [0.4, 'rgba(255,80,20,0.35)'],
    [1, 'rgba(255,60,10,0)']], 128);
  const prominences = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: promTex, blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true, opacity: 0,
    }));
    sp.position.set(Math.cos(a) * SUN_R * 1.04, Math.sin(a) * SUN_R * 0.55, Math.sin(a * 1.7) * SUN_R * 0.5);
    sp.scale.setScalar(SUN_R * (0.5 + (i % 3) * 0.22));
    sp.userData.phase = i * 1.37;
    group.add(sp);
    prominences.push(sp);
  }

  scene.add(group);

  return {
    group,
    update(t, camPos) {
      surfaceMat.uniforms.uTime.value = t;
      for (const c of coronas) c.uniforms.uTime.value = t;
      // 光晕随相机距离渐隐：远景有氛围，近景不成雾
      const dist = camPos ? camPos.length() : 100;
      const fadeIn = THREE.MathUtils.smoothstep(dist, SUN_R * 2.0, SUN_R * 6.0);
      glowInner.material.opacity = fadeIn;
      glowOuter.material.opacity = 0.3 * fadeIn;
      glowInner.scale.setScalar(SUN_R * 2.9 * (1 + Math.sin(t * 0.5) * 0.03));
      glowOuter.scale.setScalar(SUN_R * 4.5 * (1 + Math.sin(t * 0.32 + 1.2) * 0.025));
      surface.rotation.y = t * 0.02; // 表面缓慢自转
      for (const p of prominences) {
        const v = Math.sin(t * 0.23 + p.userData.phase);
        p.material.opacity = Math.max(0, v - 0.55) * 0.9 * fadeIn; // 大部分时间是暗的
      }
    },
  };
}
