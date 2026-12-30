// 全局配置：画质分级 + 行星参数
export const IS_MOBILE =
  /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ||
  Math.min(innerWidth, innerHeight) < 640;

export const QUALITY = IS_MOBILE ? {
  pixelRatio: Math.min(devicePixelRatio, 1.5),
  starCount: 3200,
  sphereW: 40, sphereH: 28,
  sunW: 48, sunH: 32,
  asteroidCount: 450,
  bloom: true,
} : {
  pixelRatio: Math.min(devicePixelRatio, 2),
  starCount: 6500,
  sphereW: 56, sphereH: 40,
  sunW: 72, sunH: 48,
  asteroidCount: 1000,
  bloom: true,
};

export const SUN_R = 4.5;

// r: 半径  d: 轨道半径  w: 公转角速度  ph: 初始相位
// rot: 自转速度  tilt: 自转轴倾角(rad)  tex: 纹理目录名
export const PLANETS = [
  { key: 'mercury', name: '水星', en: 'Mercury', r: 0.45, d: 7.5,  w: 0.35,  ph: 0.6, rot: 0.35, tilt: 0.0001,
    bump: 0.6 },
  { key: 'venus',   name: '金星', en: 'Venus',   r: 0.85, d: 9.8,  w: 0.26,  ph: 2.8, rot: -0.12, tilt: 0.045,
    haze: 0xffe9bf },
  { key: 'earth',   name: '地球', en: 'Earth',   r: 0.95, d: 12.3, w: 0.2,   ph: 4.5, rot: 0.8,  tilt: 0.41,
    layers: true },
  { key: 'mars',    name: '火星', en: 'Mars',    r: 0.6,  d: 14.8, w: 0.16,  ph: 1.2, rot: 0.78, tilt: 0.44,
    bump: 0.5 },
  { key: 'jupiter', name: '木星', en: 'Jupiter', r: 2.3,  d: 19.5, w: 0.09,  ph: 3.6, rot: 1.9,  tilt: 0.055,
    wobble: true },
  { key: 'saturn',  name: '土星', en: 'Saturn',  r: 1.9,  d: 23,   w: 0.065, ph: 5.4, rot: 1.8,  tilt: 0.466,
    ring: true },
  { key: 'uranus',  name: '天王星', en: 'Uranus', r: 1.4,  d: 25.8, w: 0.045, ph: 0.2, rot: 1.3,  tilt: 1.706 },
  { key: 'neptune', name: '海王星', en: 'Neptune', r: 1.35, d: 28.3, w: 0.035, ph: 2.2, rot: 1.4,  tilt: 0.494,
    haze: 0x4a70e0 },
];
