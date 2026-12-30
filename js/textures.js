// 纹理加载：失败时回退程序化 Canvas 纹理，保证不白屏
import * as THREE from 'three';

export const texLoader = new THREE.TextureLoader();

// —— 程序化兜底纹理 ——
function fallbackCanvas(kind) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  const COLORS = {
    mercury: ['#9c8e82', '#6f6357'], venus: ['#e3c07c', '#cfa25a'],
    earth: ['#1a4f9c', '#3f9e57'], mars: ['#c1591f', '#8e3d12'],
    jupiter: ['#d8b48a', '#a8764e'], saturn: ['#e3d3a8', '#c9b078'],
    uranus: ['#9fe3e8', '#8ad4dc'], neptune: ['#3f66d4', '#2a45a0'],
    sun: ['#ffb63e', '#ff9524'], clouds: ['#ffffff', '#888888'],
    night: ['#000000', '#000000'], normal: ['#8080ff', '#8080ff'],
    specular: ['#222222', '#222222'], ring: ['#d8c9a0', '#00000000'],
  };
  const [a, b] = COLORS[kind] || ['#888', '#555'];
  ctx.fillStyle = a; ctx.fillRect(0, 0, 256, 128);
  let s = 7;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  if (kind === 'ring') {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, 'rgba(216,201,160,.8)');
    g.addColorStop(0.6, 'rgba(180,160,120,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
  } else {
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = b; ctx.globalAlpha = 0.1 + rand() * 0.3;
      ctx.beginPath(); ctx.arc(rand() * 256, rand() * 128, 2 + rand() * 14, 0, 7); ctx.fill();
    }
  }
  return cv;
}

const cache = new Map();

// 立即返回兜底纹理，加载完成后原地替换，绝不阻塞渲染
export function loadTexture(url, kind = 'sun', { srgb = true } = {}) {
  const key = url + kind;
  if (cache.has(key)) return cache.get(key);
  const tex = new THREE.CanvasTexture(fallbackCanvas(kind));
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  texLoader.load(url,
    (loaded) => {
      loaded.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      loaded.anisotropy = 4;
      tex.image = loaded.image;
      tex.colorSpace = loaded.colorSpace;
      tex.dispose();        // 兜底纹理与真实纹理尺寸不同，强制释放旧显存重新分配
      tex.needsUpdate = true;
    },
    undefined,
    () => console.warn('[textures] 加载失败，使用兜底纹理:', url));
  return tex;
}

// Canvas 工具：径向渐变贴图（光晕/星云用）
export function radialTex(stops, size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(cv);
}
