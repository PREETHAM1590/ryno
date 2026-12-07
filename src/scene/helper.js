import * as THREE from 'three';
import { mesh, box, cyl, sphere, limb, carton, bake } from './kit.js';
import { BRAND } from '../brand.js';

const mat = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
const H = {
  skin: mat('#b0714b', 0.62),
  hair: mat('#18130f', 0.9),
  shirt: mat(BRAND.accent, 0.78),
  trim: mat('#fff6ea', 0.8),
  trousers: mat('#262a31', 0.86),
  shoe: mat('#101113', 0.6),
  sole: mat('#e9e6df', 0.7),
};

/** A loading helper, 1.72 m tall, facing +x and carrying a carton at chest height. */
export function buildHelper() {
  const g = new THREE.Group();

  for (const s of [-1, 1]) {
    const z = s * 0.105;
    // Feet a little apart and turned out, weight slightly on one leg so he does not stand like a post.
    g.add(box(0.27, 0.035, 0.11, H.sole, 0.05, 0.018, z * 1.05, 0.015));
    g.add(box(0.26, 0.085, 0.105, H.shoe, 0.045, 0.075, z * 1.05, 0.04));
    g.add(limb([0.0, 0.12, z * 1.05], [s > 0 ? 0.03 : -0.02, 0.5, z], 0.062, H.trousers));
    g.add(limb([s > 0 ? 0.03 : -0.02, 0.5, z], [0.0, 0.88, z * 0.92], 0.078, H.trousers));
  }
  g.add(sphere(0.17, H.trousers, 0, 0.93, 0, [0.78, 0.62, 1.05]));
  g.add(box(0.2, 0.04, 0.33, H.shoe, 0, 1.0, 0, 0.018)); // belt

  // Torso: two overlapping capsules give a chest wider than the waist.
  const waist = mesh(new THREE.CapsuleGeometry(0.135, 0.2, 6, 18), H.shirt, 0, 1.14, 0);
  waist.scale.set(0.8, 1, 1.12);
  const chest = mesh(new THREE.CapsuleGeometry(0.15, 0.12, 6, 18), H.shirt, 0.005, 1.32, 0);
  chest.scale.set(0.84, 1, 1.3);
  g.add(waist, chest);
  g.add(box(0.012, 0.05, 0.16, H.trim, 0.128, 1.36, 0, 0.005)); // chest print

  g.add(cyl(0.048, 0.1, H.skin, 0, 1.5, 0, 'y', 14));
  g.add(sphere(0.108, H.skin, 0.012, 1.62, 0, [0.95, 1.1, 0.9]));
  g.add(sphere(0.022, H.skin, 0.006, 1.62, 0.099, [0.7, 1.2, 0.5]), sphere(0.022, H.skin, 0.006, 1.62, -0.099, [0.7, 1.2, 0.5]));
  g.add(sphere(0.107, H.hair, -0.012, 1.635, 0, [0.95, 1.02, 0.93]));
  // Cap with a peak
  const dome = mesh(new THREE.SphereGeometry(0.115, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), H.shirt, 0.01, 1.668, 0);
  dome.scale.set(1, 0.72, 0.96);
  g.add(dome);
  g.add(box(0.13, 0.014, 0.17, H.shirt, 0.135, 1.672, 0, 0.006));

  for (const s of [-1, 1]) {
    const shoulder = [0.0, 1.4, s * 0.215];
    const elbow = [0.1, 1.15, s * 0.255];
    const hand = [0.33, 1.1, s * 0.16];
    g.add(sphere(0.072, H.shirt, ...shoulder));
    g.add(limb(shoulder, [0.06, 1.25, s * 0.24], 0.058, H.shirt)); // short sleeve
    g.add(limb([0.06, 1.25, s * 0.24], elbow, 0.046, H.skin));
    g.add(limb(elbow, hand, 0.041, H.skin));
    g.add(sphere(0.05, H.skin, hand[0] + 0.02, hand[1], hand[2], [1.15, 0.9, 0.6]));
  }

  const held = carton(0.42, 0.3, 0.38);
  held.position.set(0.33, 1.135, 0);
  g.add(held);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  bake(g);
  return { group: g, size: { length: 0.8, width: 0.6, height: 1.74 } };
}

