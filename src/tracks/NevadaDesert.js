/**
 * CIRCUIT 03: NEVADA DESERT
 * Red-rock canyon mesas, winding desert curves, canyon bridges & dramatic airborne jumps.
 */

import * as THREE from 'three';
import { PlayableTrack } from './TrackManager.js';

export function buildNevadaDesert(assetManager, sceneManager) {
  sceneManager.setAtmosphere({
    bgColor: '#d96e3b',
    fogColor: '#c97445',
    fogDensity: 0.0015,
    sunColor: '#ffd4a3',
    sunIntensity: 2.5,
    hemiSky: '#ffbe8a',
    hemiGround: '#6b321c',
    rimColor: '#ff4d00'
  });

  // Winding canyon circuit with elevation undulations
  const controlPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(10, 1, 130),
    new THREE.Vector3(110, 5, 225),
    new THREE.Vector3(235, 7, 195),
    new THREE.Vector3(295, 3, 90),
    new THREE.Vector3(245, 0, -25),
    new THREE.Vector3(315, 2, -135),
    new THREE.Vector3(195, 4, -225),
    new THREE.Vector3(65, 2, -180),
    new THREE.Vector3(-25, 0, -90)
  ];

  const track = new PlayableTrack({
    id: 'nevada-desert',
    name: 'NEVADA DESERT',
    controlPoints,
    roadWidth: 25,
    variant: 'nevada',
    assetManager
  });

  // Red canyon desert floor
  const desertFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ color: 0xa44a2a, roughness: 0.95 })
  );
  desertFloor.rotation.x = -Math.PI / 2;
  desertFloor.position.set(140, -0.5, 0);
  desertFloor.receiveShadow = true;
  track.group.add(desertFloor);

  // Red-rock canyon mesas & boulders
  const rockMat1 = new THREE.MeshStandardMaterial({ color: 0x8f3a1e, roughness: 0.92, flatShading: true });
  const rockMat2 = new THREE.MeshStandardMaterial({ color: 0xb2512c, roughness: 0.88, flatShading: true });

  for (let i = 0; i < track.samples.length; i += 8) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      const dist = 29 + ((i * 17) % 32);
      const height = 18 + ((i * 13 + (side > 0 ? 9 : 3)) % 44);
      const radius = 10 + ((i * 7) % 14);
      const pos = s.point.clone().addScaledVector(s.right, side * dist);

      const mesa = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.72, radius * 1.15, height, 7),
        (i + side) % 2 === 0 ? rockMat1 : rockMat2
      );
      mesa.position.set(pos.x, height * 0.5 - 1.0, pos.z);
      mesa.rotation.y = i * 0.7;
      track.group.add(mesa);
    }
  }

  // Steel truss canyon bridge over elevated section (samples 45..72)
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x5c2c1c, metalness: 0.55, roughness: 0.5 });
  for (let i = 46; i <= 74; i += 4) {
    const s = track.samples[i % track.samples.length];
    const frame = new THREE.Group();
    frame.position.copy(s.point);
    frame.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 10.5, 0.9), trussMat);
      col.position.set(side * (track.roadWidth * 0.5 + 0.8), 5.2, 0);
      frame.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(track.roadWidth + 2.4, 0.8, 0.9), trussMat);
    beam.position.set(0, 10.2, 0);
    frame.add(beam);
    track.group.add(frame);
  }

  return track;
}
