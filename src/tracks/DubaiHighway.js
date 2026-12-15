/**
 * CIRCUIT 02: DUBAI HIGHWAY
 * Futuristic golden skyline, sweeping high-speed straights, illuminated highway tunnels & desert vista.
 */

import * as THREE from 'three';
import { PlayableTrack } from './TrackManager.js';

export function buildDubaiHighway(assetManager, sceneManager) {
  sceneManager.setAtmosphere({
    bgColor: '#e59a5c',
    fogColor: '#d9955e',
    fogDensity: 0.0013,
    sunColor: '#fff0cc',
    sunIntensity: 2.6,
    hemiSky: '#88c4ff',
    hemiGround: '#8a5a32',
    rimColor: '#ffaa00'
  });

  const controlPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 195),
    new THREE.Vector3(75, 3, 330),
    new THREE.Vector3(240, 4, 345),
    new THREE.Vector3(385, 0, 260),
    new THREE.Vector3(410, 0, 95),
    new THREE.Vector3(315, 2, -60),
    new THREE.Vector3(175, 0, -140),
    new THREE.Vector3(25, 0, -110)
  ];

  const track = new PlayableTrack({
    id: 'dubai-highway',
    name: 'DUBAI HIGHWAY',
    controlPoints,
    roadWidth: 28,
    variant: 'dubai',
    assetManager
  });

  // Golden desert sand ground
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ color: 0xc9965b, roughness: 0.92, metalness: 0.05 })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(195, -0.45, 100);
  sand.receiveShadow = true;
  track.group.add(sand);

  // Futuristic Glass & Gold Towers
  const towerTex = assetManager.getBuildingWindowTexture('#ffaa00');
  const glassTowerMat = new THREE.MeshStandardMaterial({
    map: towerTex,
    color: 0x89b4d8,
    roughness: 0.22,
    metalness: 0.78
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.25,
    metalness: 0.9
  });

  for (let i = 0; i < track.samples.length; i += 9) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      const dist = 34 + ((i * 11) % 30);
      const height = 45 + ((i * 23) % 95);
      const radius = 8 + ((i * 5) % 8);
      const pos = s.point.clone().addScaledVector(s.right, side * dist);

      // Tapered futuristic spire tower
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.45, radius, height, 6),
        glassTowerMat
      );
      tower.position.set(pos.x, height * 0.5 - 0.5, pos.z);
      track.group.add(tower);

      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 0.46, 16, 6),
        goldAccentMat
      );
      spire.position.set(pos.x, height + 7.5, pos.z);
      track.group.add(spire);
    }
  }

  // Futuristic Illuminated Highway Tunnel Section (samples 70..108)
  const tunnelMat = new THREE.MeshStandardMaterial({
    color: 0x1b2230,
    roughness: 0.4,
    metalness: 0.65,
    side: THREE.DoubleSide
  });
  const tunnelStripMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

  for (let i = 70; i <= 112; i += 3) {
    const s = track.samples[i % track.samples.length];
    const rib = new THREE.Group();
    rib.position.copy(s.point);
    rib.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    const archGeo = new THREE.TorusGeometry(track.roadWidth * 0.54, 0.85, 8, 18, Math.PI);
    const archMesh = new THREE.Mesh(archGeo, tunnelMat);
    archMesh.position.y = 0.2;
    rib.add(archMesh);

    if (i % 6 === 0) {
      const lightGeo = new THREE.TorusGeometry(track.roadWidth * 0.51, 0.16, 6, 16, Math.PI);
      const lightMesh = new THREE.Mesh(lightGeo, tunnelStripMat);
      lightMesh.position.y = 0.2;
      rib.add(lightMesh);
    }
    track.group.add(rib);
  }

  return track;
}
