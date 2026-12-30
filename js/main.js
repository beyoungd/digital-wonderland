// 主入口：渲染管线、光照、交互、动画循环
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { QUALITY, IS_MOBILE, SUN_R } from './config.js';
import { buildBackground } from './stars.js';
import { buildSun } from './sun.js';
import { buildPlanets } from './planets.js';

// —— 加载进度 ——
const loaderEl = document.getElementById('loader');
const loaderBar = document.getElementById('loaderBar');
const loaderText = document.getElementById('loaderText');
THREE.DefaultLoadingManager.onProgress = (_u, done, total) => {
  loaderBar.style.width = `${Math.round((done / Math.max(total, 1)) * 100)}%`;
};
function hideLoader() {
  loaderEl.classList.add('done');
  setTimeout(() => loaderEl.remove(), 1400);
}
setTimeout(hideLoader, 9000); // 兜底：纹理再慢也不卡死页面

// —— 渲染器 ——
const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('c'), antialias: true,
});
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(QUALITY.pixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 5000);
camera.position.set(28, 40, 50);

// —— 后处理：克制的 Bloom，只让太阳/辉光泛光 ——
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight),
  QUALITY.bloom ? 0.55 : 0, 0.55, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// —— 交互 ——
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = SUN_R * 1.6;
controls.maxDistance = 500;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.3;

// —— 光照：太阳为绝对主光源，行星靠它照明 ——
scene.add(new THREE.AmbientLight(0x36455c, 0.55));
const sunLight = new THREE.PointLight(0xfff3e2, 1.6, 0, 0);
scene.add(sunLight);

// —— 场景内容 ——
const bg = buildBackground(scene, QUALITY);
const sun = buildSun(scene);
const planets = buildPlanets(scene);

// —— 行星标签 ——
const labels = planets.map(({ cfg, root }) => {
  const div = document.createElement('div');
  div.className = 'label';
  div.textContent = cfg.name;
  document.body.appendChild(div);
  return { div, cfg, root };
});
const _v = new THREE.Vector3();
function updateLabels() {
  for (const { div, cfg, root } of labels) {
    _v.copy(root.position); _v.y += cfg.r + 0.6;
    _v.project(camera);
    const visible = _v.z < 1;
    div.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth}px`;
    div.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight}px`;
    div.style.opacity = visible ? '1' : '0';
  }
}

// —— 截图调试钩子 ——
let followTarget = null;
window.__setView = (name) => {
  followTarget = null;
  controls.autoRotate = false;
  const views = {
    overview: { pos: [28, 40, 50], tgt: [0, 0, 0] },
    sun: { pos: [SUN_R * 2.6, SUN_R * 0.7, SUN_R * 2.2], tgt: [0, 0, 0] },
  };
  if (views[name]) {
    camera.position.set(...views[name].pos);
    controls.target.set(...views[name].tgt);
  } else {
    const p = planets.find((x) => x.cfg.key === name);
    if (p) followTarget = p;
  }
};
window.__planets = planets;

const _side = new THREE.Vector3();
function updateFollow() {
  if (!followTarget) return;
  const p = followTarget;
  // 有环的行星要按环外径取景，避免贴脸
  const r = Math.max(p.cfg.ring ? p.cfg.r * 2.4 : p.cfg.r, 0.5);
  const dir = _v.copy(p.root.position).normalize(); // 太阳→行星
  _side.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  // 相机放在朝阳侧偏上，保证看到的是受光面
  camera.position.copy(p.root.position)
    .addScaledVector(dir, -r * 2.8)
    .addScaledVector(_side, r * 0.9)
    .add(new THREE.Vector3(0, r * 1.35, 0));
  controls.target.copy(p.root.position);
}

// —— 动画循环 ——
const clock = new THREE.Clock();
let firstFrame = true;
const TIME_SCALE = 2.2; // 展示用时间倍率，非真实比例

function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime() * TIME_SCALE;
  sun.update(t, camera.position);
  bg.update(t);
  for (const p of planets) p.update(t);
  updateFollow();
  updateLabels();
  controls.update();
  composer.render();
  if (firstFrame) {
    firstFrame = false;
    window.__ready = true;
    setTimeout(hideLoader, 600);
  }
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
