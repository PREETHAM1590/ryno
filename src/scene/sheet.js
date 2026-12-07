// Development contact sheet: /sheet.html?sheet=truck[&bay=1][&lights=1][&empty=1][&cargo=3][&night=1]
// shows one model from four angles so it can be checked without the page around it.
// Only the requested model is imported, so a model that is mid-edit cannot break the others.
import * as THREE from 'three';
import { M, setInk } from './kit.js';
import { createStudio } from './studio.js';
import { BRAND } from '../brand.js';

const MODELS = {
  bike: () => import('./vehicles/bike.js').then((m) => m.buildBike()),
  trike: () => import('./vehicles/trike.js').then((m) => m.buildTrike()),
  mini: () => import('./vehicles/mini.js').then((m) => m.buildMini()),
  truck: () => import('./vehicles/truck.js').then((m) => m.buildTruck()),
  helper: () => import('./helper.js').then((m) => m.buildHelper()),
};

export async function initSheet(canvas, params) {
  const studio = createStudio(canvas);
  const { renderer, scene } = studio;
  const v = await MODELS[params.get('sheet')]();
  scene.add(v.group);
  setInk(BRAND.accent);
  if (params.has('paint')) M.paint.color.set(`#${params.get('paint')}`);
  if (params.has('night')) studio.setNight?.(1);
  v.setBay?.(params.has('bay') ? 1 : 0);
  v.setCarry?.(params.has('carry') ? 1 : 0);
  const shown = params.has('empty') ? 0 : Number(params.get('cargo') ?? Infinity);
  v.cargo?.forEach((c, i) => { c.visible = i < shown; });
  if (params.has('lights')) {
    M.lens.emissiveIntensity = 2.6;
    M.tail.emissiveIntensity = 1.5;
    v.flares?.forEach((f) => { f.material.opacity = 0.9; });
  }
  const yaws = (params.get('yaw') ?? '0.6,2.5,1.5708,0.02').split(',').map(Number);
  const pitch = Number(params.get('pitch') ?? 0.16);
  const zoom = Number(params.get('zoom') ?? 1);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);
  const cols = yaws.length > 1 ? 2 : 1;
  const rows = Math.ceil(yaws.length / cols);

  function draw() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    const d = (v.size.length * 1.5 + v.size.height * 0.8 + 2.2) / zoom;
    const mid = new THREE.Vector3(0, v.size.height * 0.46, 0);
    yaws.forEach((yaw, i) => {
      const x = (i % cols) * (w / cols);
      const y = (rows - 1 - Math.floor(i / cols)) * (h / rows);
      renderer.setViewport(x, y, w / cols, h / rows);
      renderer.setScissor(x, y, w / cols, h / rows);
      camera.aspect = (w / cols) / (h / rows);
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
