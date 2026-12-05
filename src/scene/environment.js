import * as THREE from 'three';
import { makeCanvas, toTexture, glowTexture, ACCENT } from './kit.js';

const CHUNK = 360; // length of one repeating scenery chunk (m)
const ROAD_W = 13;
const TILE = 12; // road texture tile length (m)

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roadTexture() {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#111419';
  ctx.fillRect(0, 0, S, S);
  const r = rng(7);
  for (let i = 0; i < 26000; i++) {
    const v = 12 + r() * 30;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.25 + r() * 0.4})`;
    ctx.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 1.5);
  }
  // Worn wheel tracks down each lane
  const px = S / ROAD_W;
  for (const lane of [-3.6, 0, 3.6]) {
    for (const o of [-0.9, 0.9]) {
      const y = S / 2 + (lane + o) * px;
      const g = ctx.createLinearGradient(0, y - 30, 0, y + 30);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 30, S, 60);
    }
  }
  ctx.fillStyle = 'rgba(232,236,240,0.9)';
  for (const z of [-1.8, 1.8]) ctx.fillRect(0, S / 2 + z * px - 6, S * (3 / TILE), 12); // lane dashes
  for (const z of [-5.4, 5.4]) ctx.fillRect(0, S / 2 + z * px - 6, S, 12); // edge lines
  const t = toTexture(c, true);
  t.anisotropy = 16;
  return t;
}

function gridTexture() {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#070a11';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(120,170,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, S, S);
  const t = toTexture(c, true);
  t.anisotropy = 16;
  return t;
}

function windowTexture() {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 512);
  const r = rng(21);
  for (let y = 0; y < 42; y++) {
    for (let x = 0; x < 14; x++) {
      if (r() > 0.3) continue;
      ctx.fillStyle = r() > 0.35 ? `rgba(255,206,140,${0.35 + r() * 0.65})` : `rgba(150,200,255,${0.3 + r() * 0.6})`;
      ctx.fillRect(x * 18 + 6, y * 12 + 6, 9, 5);
    }
  }
  return toTexture(c);
}

function containerTexture() {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fillRect(x, 0, 3, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, 256, 3);
  ctx.fillRect(0, 61, 256, 3);
  return toTexture(c);
}

function signTexture(line1, line2) {
  const [c, ctx] = makeCanvas(512, 216);
  ctx.fillStyle = '#0d3b2c';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 216, 18);
  ctx.fill();
  ctx.strokeStyle = '#e9f0ee';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(10, 10, 492, 196, 12);
  ctx.stroke();
  ctx.fillStyle = '#f2f6f4';
  ctx.textBaseline = 'middle';
  ctx.font = '700 62px "Sora Variable", system-ui, sans-serif';
  ctx.fillText(line1, 34, 76);
  ctx.font = '500 44px "Sora Variable", system-ui, sans-serif';
  ctx.fillStyle = '#c8f542';
  ctx.fillText(line2, 34, 150);
  return toTexture(c);
}

function instanced(geo, mat, transforms, colors) {
  const im = new THREE.InstancedMesh(geo, mat, transforms.length);
  const o = new THREE.Object3D();
  transforms.forEach((t, i) => {
    o.position.set(t.x, t.y, t.z);
    o.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    o.rotation.set(0, t.ry ?? 0, 0);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    if (colors) im.setColorAt(i, colors[i]);
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.frustumCulled = false;
  return im;
}

function buildChunk(seed, shared, withGantry) {
  const r = rng(seed);
  const g = new THREE.Group();
  const half = CHUNK / 2;

  // Skyline
  const towers = [];
  const tint = [];
  for (let i = 0; i < 90; i++) {
    const side = r() > 0.5 ? 1 : -1;
    const far = r();
    const h = 14 + r() * 22 + far * 70;
    towers.push({
      x: -half + r() * CHUNK, y: h / 2, z: side * (62 + far * 170),
      sx: 12 + r() * 16, sy: h, sz: 12 + r() * 16,
    });
    tint.push(new THREE.Color().setHSL(0.61, 0.3, 0.015 + r() * 0.02));
  }
  g.add(instanced(shared.unitBox, shared.towerMat, towers, tint));

  // Container yards beside the carriageway
  const palette = [ACCENT, 0x2f6fb5, 0xb23a36, 0xdfe4e8, 0x2d8a62, 0xd9822b, 0x39424e];
  const boxes = [];
  const boxTint = [];
  for (let c = 0; c < 9; c++) {
    const side = r() > 0.5 ? 1 : -1;
    const x0 = -half + 20 + r() * (CHUNK - 60);
    const rows = 1 + Math.floor(r() * 2);
    const cols = 1 + Math.floor(r() * 3);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const stack = 1 + Math.floor(r() * 3);
        for (let s = 0; s < stack; s++) {
          boxes.push({ x: x0 + col * 12.7, y: 1.3 + s * 2.6, z: side * (17 + row * 2.9) });
          boxTint.push(new THREE.Color(palette[Math.floor(r() * palette.length)]));
        }
      }
    }
  }
  g.add(instanced(shared.containerGeo, shared.containerMat, boxes, boxTint));

  // Street lamps, their light pools and guard-rail posts
  const poles = [];
  const arms = [];
  const heads = [];
  const pools = [];
  for (let x = -half + 20; x < half; x += 40) {
    for (const side of [-1, 1]) {
      poles.push({ x, y: 4.5, z: side * 7.7 });
      arms.push({ x, y: 8.95, z: side * 6.5 });
      heads.push({ x, y: 8.86, z: side * 5.3 });
      pools.push({ x, y: 0.03, z: side * 3.4 });
    }
  }
  g.add(instanced(shared.poleGeo, shared.metalMat, poles));
  g.add(instanced(shared.armGeo, shared.metalMat, arms));
  g.add(instanced(shared.headGeo, shared.lampMat, heads));
  g.add(instanced(shared.poolGeo, shared.poolMat, pools));

  const posts = [];
  for (let x = -half; x < half; x += 4) for (const side of [-1, 1]) posts.push({ x, y: 0.4, z: side * 7.02 });
  g.add(instanced(shared.postGeo, shared.metalMat, posts));

  if (withGantry) {
    const gantry = new THREE.Group();
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 8, 0.3), shared.metalMat);
      leg.position.set(0, 4, side * 7.9);
      gantry.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.6, 16.1), shared.metalMat);
    beam.position.y = 7.9;
    gantry.add(beam);
    const signs = [['NORTH HUB', '↑  4 km'], ['AIR CARGO', '↗  12 km']];
    signs.forEach(([a, b], i) => {
      const map = signTexture(a, b);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.4, 2.28),
        new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.55, roughness: 0.6 }),
      );
      sign.position.set(-0.2, 7.5, i === 0 ? -3.1 : 3.1);
      sign.rotation.y = -Math.PI / 2; // face oncoming traffic
      gantry.add(sign);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.28), shared.metalMat);
      back.position.copy(sign.position).setX(0.19);
      back.rotation.y = Math.PI / 2;
      gantry.add(back);
    });
    gantry.position.x = 70;
    g.add(gantry);
  }
  return g;
}

export function createEnvironment(scene, maxAniso) {
  // Sky dome with a dusk glow low on the horizon behind the convoy
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x03050b) },
        horizon: { value: new THREE.Color(0x10203c) },
        glow: { value: new THREE.Color(0xff7a3c) },
        glowDir: { value: new THREE.Vector3(-0.78, 0, -0.62).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; uniform vec3 glowDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(horizon, top, pow(smoothstep(-0.02, 0.55, d.y), 0.55));
          float g = max(dot(normalize(vec3(d.x, 0.0, d.z)), glowDir), 0.0);
          col += glow * pow(g, 3.0) * exp(-abs(d.y) * 16.0) * 0.55;
          col += vec3(0.55, 0.22, 0.5) * pow(g, 2.0) * exp(-abs(d.y - 0.06) * 8.0) * 0.07;
          col = mix(col, horizon * 0.45, smoothstep(0.0, -0.08, d.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sky);

  const starPos = [];
  const r = rng(3);
  for (let i = 0; i < 700; i++) {
    const a = r() * Math.PI * 2;
    const y = 0.08 + r() * 0.92;
    const rad = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * rad * 520, y * 520, Math.sin(a) * rad * 520);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.7, fog: false, depthWrite: false,
  })));

  // Road and ground
  const roadMap = roadTexture();
  roadMap.anisotropy = maxAniso;
  roadMap.repeat.set((CHUNK * 2) / TILE, 1);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(CHUNK * 2, ROAD_W),
    new THREE.MeshStandardMaterial({ map: roadMap, roughness: 0.78, metalness: 0.05 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  scene.add(road);

  const gridMap = gridTexture();
  gridMap.anisotropy = maxAniso;
  gridMap.repeat.set(100, 100);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshLambertMaterial({ map: gridMap }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  scene.add(ground);

  const metalMat = new THREE.MeshStandardMaterial({ color: 0x59626e, metalness: 0.7, roughness: 0.5 });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(CHUNK * 2, 0.3, 0.06), metalMat);
    rail.position.set(0, 0.68, side * 6.95);
    scene.add(rail);
  }

  const win = windowTexture();
  const shared = {
    metalMat,
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    towerMat: new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.85, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: 0.85,
    }),
    containerGeo: new THREE.BoxGeometry(12.19, 2.59, 2.44),
    containerMat: new THREE.MeshStandardMaterial({ map: containerTexture(), roughness: 0.6, metalness: 0.2 }),
    poleGeo: new THREE.CylinderGeometry(0.08, 0.12, 9, 10),
    armGeo: new THREE.BoxGeometry(0.1, 0.1, 2.5),
    headGeo: new THREE.BoxGeometry(0.9, 0.07, 0.34),
    postGeo: new THREE.BoxGeometry(0.1, 0.8, 0.1),
    lampMat: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 7 }),
    poolGeo: new THREE.PlaneGeometry(22, 12).rotateX(-Math.PI / 2),
    poolMat: new THREE.MeshBasicMaterial({
      map: glowTexture({ inner: 'rgba(255,214,160,1)' }),
      blending: THREE.AdditiveBlending, transparent: true, opacity: 0.13, depthWrite: false,
    }),
  };

  const chunks = [buildChunk(11, shared, true), buildChunk(29, shared, false)];
  chunks.forEach((c) => scene.add(c));

  return {
    update(distance) {
      roadMap.offset.x = (distance / TILE) % 1;
      gridMap.offset.x = (distance / 10) % 1;
      chunks.forEach((c, i) => {
        // Two chunks leapfrog each other so scenery always covers ±CHUNK/2 around the convoy.
        const span = CHUNK * 2;
        const x = ((i * CHUNK - distance) % span + span) % span;
        c.position.x = x - CHUNK;
      });
    },
  };
}
