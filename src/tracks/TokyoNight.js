/**
 * CIRCUIT 01: TOKYO NIGHT
 * Midnight neon metropolis, illuminated skyscrapers, glowing streetlamp arches & wet reflective asphalt.
 */

import * as THREE from 'three';
import { PlayableTrack } from './TrackManager.js';

export function buildTokyoNight(assetManager, sceneManager) {
  sceneManager.setAtmosphere({
    bgColor: '#070916',
    fogColor: '#0c1028',
    fogDensity: 0.0021,
    sunColor: '#a6c8ff',
    sunIntensity: 1.5,
    hemiSky: '#294085',
    hemiGround: '#1a0a24',
    rimColor: '#ff2a6d'
  });

  // High-speed Tokyo expressway loop
  const controlPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 140),
    new THREE.Vector3(65, 2, 245),
    new THREE.Vector3(195, 5, 275),
    new THREE.Vector3(315, 2, 210),
    new THREE.Vector3(345, 0, 85),
    new THREE.Vector3(285, 0, -45),
    new THREE.Vector3(195, 4, -125),
    new THREE.Vector3(85, 2, -145),
    new THREE.Vector3(-25, 0, -95)
  ];

  const track = new PlayableTrack({
    id: 'tokyo-night',
    name: 'TOKYO NIGHT',
    controlPoints,
    roadWidth: 26,
    variant: 'tokyo',
    assetManager
  });

  // Dark city ground plane
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 0.85 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(160, -0.45, 65);
  track.group.add(ground);

  // Neon Tokyo Skyscrapers flanking the expressway
  const buildingTexCyan = assetManager.getBuildingWindowTexture('#05d9e8');
  const buildingTexPink = assetManager.getBuildingWindowTexture('#ff2a6d');
  const bMat1 = new THREE.MeshStandardMaterial({ map: buildingTexCyan, roughness: 0.35, metalness: 0.5 });
  const bMat2 = new THREE.MeshStandardMaterial({ map: buildingTexPink, roughness: 0.35, metalness: 0.5 });
  const neonColors = [0xff2a6d, 0x05d9e8, 0xff6b00, 0xb537f2];

  for (let i = 0; i < track.samples.length; i += 7) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      const dist = 28 + ((i * 13) % 24);
      const height = 28 + ((i * 19 + (side > 0 ? 17 : 5)) % 72);
      const width = 14 + ((i * 7) % 12);
      const depth = 14 + ((i * 11) % 12);

      const pos = s.point.clone().addScaledVector(s.right, side * dist);
      const bMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        (i + (side > 0 ? 1 : 0)) % 2 === 0 ? bMat1 : bMat2
      );
      bMesh.position.set(pos.x, height * 0.5 - 0.5, pos.z);
      bMesh.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
      track.group.add(bMesh);

      // Glowing neon billboard band
      if (i % 14 === 0) {
        const neonColor = neonColors[(i + (side > 0 ? 2 : 0)) % neonColors.length];
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.6, 2.2, depth + 0.6),
          new THREE.MeshBasicMaterial({ color: neonColor })
        );
        sign.position.set(pos.x, Math.min(height - 3, 16 + (i % 12)), pos.z);
        sign.rotation.y = bMesh.rotation.y;
        track.group.add(sign);
      }
    }
  }

  // Overhead neon streetlamp arches along road
  const archMat = new THREE.MeshStandardMaterial({ color: 0x161b2a, metalness: 0.7, roughness: 0.3 });
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0x05d9e8 });
  for (let i = 8; i < track.samples.length; i += 18) {
    const s = track.samples[i];
    const arch = new THREE.Group();
    arch.position.copy(s.point);
    arch.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 9.5, 0.45), archMat);
      post.position.set(side * (track.roadWidth * 0.5 + 0.7), 4.75, 0);
      arch.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(track.roadWidth + 1.8, 0.38, 0.45), lightBarMat);
    bar.position.set(0, 9.4, 0);
    arch.add(bar);
    track.group.add(arch);
  }

  return track;
}
