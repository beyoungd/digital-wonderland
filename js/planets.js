// 八大行星：真实纹理 + 分层渲染（地球三层、土星环、动态木星）
import * as THREE from 'three';
import { loadTexture, radialTex } from './textures.js';
import { PLANETS, QUALITY, SUN_R } from './config.js';

const TEX_DIR = 'assets/planets/';

// —— 大气边缘辉光：背面壳层菲涅尔散射 ——
export function atmosphereGlow(radius, color, strength = 0.5, power = 3.5) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uStrength: { value: strength },
      uPower: { value: power },
    },
    vertexShader: /* glsl */`
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), uPower);
        gl_FragColor = vec4(uColor * f * uStrength, f * uStrength);
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), mat);
}

// —— 地球：白昼 + 法线 + 海洋高光 + 夜光（按日照方向遮罩） ——
function buildEarth(cfg, tiltGroup) {
  const r = cfg.r;
  const dayTex = loadTexture(`${TEX_DIR}earth/2k_earth_daymap.jpg`, 'earth');
  const nightTex = loadTexture(`${TEX_DIR}earth/2k_earth_nightmap.jpg`, 'night');
  const normalTex = loadTexture(`${TEX_DIR}earth/2k_earth_normal_map.jpg`, 'normal', { srgb: false });
  const specTex = loadTexture(`${TEX_DIR}earth/2k_earth_specular_map.jpg`, 'specular', { srgb: false });

  const surfaceMat = new THREE.MeshPhongMaterial({
    map: dayTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    specularMap: specTex,
    specular: new THREE.Color(0x6d8fb8),
    shininess: 16,
    emissive: new THREE.Color(0xfff2c8),
    emissiveMap: nightTex,
    emissiveIntensity: 1.0,
  });
  // 夜光层：只在背阳面显示
  surfaceMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: new THREE.Vector3(1, 0, 0) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldNormal;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWorldNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldNormal;\nuniform vec3 uSunDir;')
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        {
          float nd = dot(normalize(vWorldNormal), normalize(uSunDir));
          float night = smoothstep(0.10, -0.10, nd);
          totalEmissiveRadiance *= night * 2.2;
        }`);
    surfaceMat.userData.shader = shader;
  };
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(r, QUALITY.sphereW, QUALITY.sphereH), surfaceMat);
  tiltGroup.add(surface);

  // 云层：独立球体、独立转速
  const cloudTex = loadTexture(`${TEX_DIR}earth/2k_earth_clouds.jpg`, 'clouds');
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.012, QUALITY.sphereW, QUALITY.sphereH),
    new THREE.MeshPhongMaterial({
      color: 0xffffff, alphaMap: cloudTex,
      transparent: true, opacity: 0.95, depthWrite: false,
    }));
  clouds.rotation.z = 0.05;
  tiltGroup.add(clouds);

  // 大气层辉光
  const atmo = atmosphereGlow(r * 1.03, 0x5a9fff, 0.55, 3.2);
  tiltGroup.add(atmo);

  return {
    surface, surfaceMat,
    update(t, rootPos) {
      clouds.rotation.y = t * cfg.rot * 1.22 + 1.3; // 云层独立缓慢旋转
      const sh = surfaceMat.userData.shader;
      if (sh) sh.uniforms.uSunDir.value.copy(rootPos).multiplyScalar(-1).normalize();
    },
  };
}

// —— 木星：真实云带 + 微弱时域扰动 ——
function jupiterMaterial() {
  const tex = loadTexture(`${TEX_DIR}jupiter/2k_jupiter.jpg`, 'jupiter');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <map_fragment>', /* glsl */`
        {
          vec2 wuv = vMapUv + vec2(sin(vMapUv.y * 30.0 + uTime * 0.15) * 0.0022, 0.0);
          vec4 sampledDiffuseColor = texture2D(map, wuv);
          diffuseColor *= sampledDiffuseColor;
        }`);
    mat.userData.shader = shader;
  };
  return mat;
}

// —— 土星环：径向 UV 重映射 + 解析行星投影 ——
function buildSaturnRing(planetR) {
  const INNER = planetR * 1.24, OUTER = planetR * 2.32;
  const geo = new THREE.RingGeometry(INNER, OUTER, 160, 1);
  // 默认 RingGeometry UV 是平面的，改为径向：u = 归一化半径
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i);
    const rad = Math.sqrt(x * x + y * y);
    uvAttr.setXY(i, (rad - INNER) / (OUTER - INNER), 0.5);
  }
  const ringTex = loadTexture(`${TEX_DIR}saturn/2k_saturn_ring_alpha.png`, 'ring');

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: ringTex },
      uPlanetPos: { value: new THREE.Vector3() },
      uPlanetR: { value: planetR * 1.015 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map;
      uniform vec3 uPlanetPos;
      uniform float uPlanetR;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec4 tex = texture2D(map, vUv);
        // 相位角：环片元相对行星中心的方向与日照方向的余弦，背面自然变暗
        vec3 local = normalize(vWorldPos - uPlanetPos);
        vec3 sunDir = -normalize(uPlanetPos);
        float phase = max(dot(local, sunDir), 0.0);
        // 解析阴影：太阳在原点，判断 太阳→片元 光线是否被行星球体挡住
        vec3 rd = normalize(vWorldPos);
        float tFrag = length(vWorldPos);
        vec3 oc = -uPlanetPos;
        float b = dot(oc, rd);
        float c = dot(oc, oc) - uPlanetR * uPlanetR;
        float disc = b * b - c;
        float shadow = 1.0;
        if (disc > 0.0) {
          float t1 = -b - sqrt(disc);
          if (t1 > 0.0 && t1 < tFrag) {
            // 简易半影过渡
            float pen = smoothstep(0.0, uPlanetR * 0.35, tFrag - t1);
            shadow = 0.08 + 0.25 * pen;
          }
        }
        vec3 col = tex.rgb * (0.25 + 0.75 * pow(phase, 0.7)) * mix(0.12, 1.0, shadow);
        gl_FragColor = vec4(col, tex.a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = Math.PI / 2;
  return { ring, mat };
}

// —— 通用行星构建 ——
export function buildPlanets(scene) {
  const planets = [];

  for (const cfg of PLANETS) {
    const root = new THREE.Group();       // 轨道位置
    const tilt = new THREE.Group();       // 自转轴倾角
    tilt.rotation.z = cfg.tilt;
    root.add(tilt);
    scene.add(root);

    let surface, extra = null;

    if (cfg.key === 'earth') {
      extra = buildEarth(cfg, tilt);
      surface = extra.surface;
    } else if (cfg.key === 'jupiter') {
      const mat = jupiterMaterial();
      surface = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.r, QUALITY.sphereW, QUALITY.sphereH), mat);
      tilt.add(surface);
      extra = {
        update(t) {
          const sh = mat.userData.shader;
          if (sh) sh.uniforms.uTime.value = t;
        },
      };
    } else if (cfg.key === 'venus') {
      // 浓厚云层表面 + 淡黄色薄雾边缘（表面纹理自转即云层缓慢运动）
      const tex = loadTexture(`${TEX_DIR}venus/2k_venus_atmosphere.jpg`, 'venus');
      surface = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.r, QUALITY.sphereW, QUALITY.sphereH),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 }));
      tilt.add(surface);
      const haze = atmosphereGlow(cfg.r * 1.05, cfg.haze || 0xffe9bf, 0.35, 4.2);
      tilt.add(haze);
    } else {
      const tex = loadTexture(`${TEX_DIR}${cfg.key}/2k_${cfg.key}.jpg`, cfg.key);
      const matOpt = { map: tex, roughness: 0.92, metalness: 0.01 };
      if (cfg.bump) {
        matOpt.bumpMap = tex;
        matOpt.bumpScale = 0.03 * cfg.bump;
      }
      surface = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.r, QUALITY.sphereW, QUALITY.sphereH),
        new THREE.MeshStandardMaterial(matOpt));
      tilt.add(surface);

      if (cfg.ring) {
        const { ring, mat } = buildSaturnRing(cfg.r);
        tilt.add(ring);
        extra = {
          update(t, rootPos) {
            mat.uniforms.uPlanetPos.value.copy(rootPos);
          },
        };
      }
      if (cfg.haze) {
        tilt.add(atmosphereGlow(cfg.r * 1.05, cfg.haze, 0.3, 4.2));
      }
    }

    planets.push({
      cfg, root, tilt, surface, extra,
      update(t) {
        const a = cfg.ph + t * cfg.w;
        root.position.set(Math.cos(a) * cfg.d, 0, Math.sin(a) * cfg.d);
        surface.rotation.y = t * cfg.rot;
        if (extra) extra.update(t, root.position);
      },
    });
  }

  // —— 轨道线：简洁低亮度 ——
  for (const p of planets) {
    const pts = [];
    for (let i = 0; i <= 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * p.cfg.d, 0, Math.sin(a) * p.cfg.d));
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: 0x3a5a8a, transparent: true, opacity: 0.16, depthWrite: false,
      }));
    scene.add(line);
  }

  // —— 小行星带 ——
  {
    const N = QUALITY.asteroidCount;
    const pos = new Float32Array(N * 3);
    let s = 31415;
    const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const a = rand() * Math.PI * 2;
      const r = 16.4 + rand() * 2.1;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rand() - 0.5) * 0.7;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({
      color: 0x9a8f80, size: 0.12, transparent: true, opacity: 0.5,
      map: radialTex([[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']], 32),
      depthWrite: false,
    })));
  }

  return planets;
}
