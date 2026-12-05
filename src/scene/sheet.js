// Development contact sheet: /?sheet=truck[&bay=1][&lights=1][&empty=1] shows one vehicle
// from four angles so the models can be checked without the page around them.
import * as THREE from 'three';
import { M, setInk } from './kit.js';
import { BUILDERS, createStudio } from './index.js';
import { BRAND } from '../brand.js';

export function initSheet(canvas, params) {
  const { renderer, scene } = createStudio(canvas);
  const v = BUILDERS[params.get('sheet')]();
  scene.add(v.group);
  setInk(BRAND.accent);
  v.setBay(params.has('bay') ? 1 : 0);
  if (params.has('empty')) v.cargo.forEach((c) => { c.visible = false; });
  if (params.has('lights')) {
    M.lens.emissiveIntensity = 2.6;
    M.tail.emissiveIntensity = 1.5;
    v.flares.forEach((f) => { f.material.opacity = 0.9; });
  }
  const yaws = (params.get('yaw') ?? '0.6,2.5,1.5708,0.02').split(',').map(Number);
  const pitch = Number(params.get('pitch') ?? 0.16);
  const zoom = Number(params.get('zoom') ?? 1);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

  function draw() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    const d = (v.size.length * 1.5 + v.size.height * 0.8 + 2.2) / zoom;
    const mid = new THREE.Vector3(0, v.size.height * 0.46, 0);
    yaws.forEach((yaw, i) => {
      const x = (i % 2) * (w / 2);
      const y = i < 2 ? h / 2 : 0;
      renderer.setViewport(x, y, w / 2, h / 2);
      renderer.setScissor(x, y, w / 2, h / 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.set(Math.cos(pitch) * Math.cos(yaw) * d, mid.y + Math.sin(pitch) * d, Math.cos(pitch) * Math.sin(yaw) * d);
      camera.lookAt(mid);
      renderer.render(scene, camera);
    });
  }
  draw();
  window.addEventListener('resize', draw);
  setTimeout(draw, 300);
}
