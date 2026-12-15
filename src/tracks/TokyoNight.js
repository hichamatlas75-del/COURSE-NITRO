/**
 * CIRCUIT 01 — TOKYO NIGHT
 * Elevated urban expressway at night: wet 4-lane asphalt with puddle reflections, concrete parapets with
 * steel rails, sodium/LED lamps, an underground tunnel section, sign gantries, dense lit towers with neon
 * blade signs (fictional names), a distant skyline ring, 3 stunt ramps (one barrel-roll).
 */

import * as THREE from 'three';
import { RaceTrack } from './TrackBuilder.js';
import { seeded, Occupancy, roadClear, scatter, buildTowers, buildLamps, buildGantries, buildNeonSigns, towerTiers, buildTowerDressing } from './TrackDecor.js';

export function buildTokyoNight(assetManager, sceneManager, physicsWorld) {
  // night sky with the city's light pollution glowing on the horizon
  sceneManager.setEnvironment({
    key: 'tokyo', hdr: 'assets/env/env_tokyo_1k.hdr', exposure: 1.15, envIntensity: 0.5, envRotation: 1.2,
    gradient: [[0, '#03040c'], [0.3, '#0a0d26'], [0.44, '#241a4a'], [0.5, '#5a2c5c'], [0.52, '#2a1830'], [1, '#07060c']]
  });
  sceneManager.setAtmosphere({
    fogColor: '#1c1838',
    fogDensity: 0.0017,
    sunColor: '#a9c0ff',
    sunIntensity: 0.9,
    sunDirection: new THREE.Vector3(-0.4, 0.8, 0.3),
    hemiSky: '#4a5cb0',
    hemiGround: '#2a1430',
    hemiIntensity: 0.75,
    bloom: { strength: 0.7, radius: 0.5, threshold: 0.88 }
  });

  const track = new RaceTrack({
    id: 'tokyo-night',
    name: 'TOKYO NIGHT',
    points: [
      [0, 12, 0], [0, 12, 260], [30, 13, 420], [130, 15, 520], [290, 15, 540], [430, 13, 470], [480, 10, 340],
      [440, 6, 220], [520, 2, 110], [600, 0, -20], [560, 0, -170], [420, 0, -230], [260, 3, -200],
      [150, 8, -260], [40, 11, -220], [-40, 12, -110]
    ],
    roadHalf: 9.5,
    shoulder: 2.2,
    lanes: 3,
    roadTone: [70, 72, 80],
    wet: true,
    edgeColor: '#f4f4f4',
    lineColor: '#f4f4f4',
    barrier: 'expressway',
    barrierTint: '#8e9096',
    reflectorColor: '#00d0ff',
    tunnels: [[0.565, 0.665]],
    tunnelTint: '#d9d4c6',
    tunnelLight: '#ffe2b0',
    groundY: -1.2,
    kerbCurvature: 0.009,
    ramps: [
      { t: 0.05, lateral: -4.5, type: 'flat', length: 16, width: 6.5, height: 2.8 },
      { t: 0.49, lateral: 4.2, type: 'barrel', length: 17, width: 6.5, height: 3.2 },
      { t: 0.73, lateral: 0, type: 'flat', length: 16, width: 7.5, height: 3.0 }
    ],
    pickups: 10,
    terrain: { colors: ['#15171c', '#22252c', '#2d3038'], height: () => -1.2, tile: 18, roughness: 0.55, margin: 520, resolution: 90 }
  }, { sceneManager, physicsWorld });

  const g = track.group;
  const rand = seeded(2024);
  const dens = track.decorDensity;
  const occ = new Occupancy(8);

  // Lit towers flanking the expressway
  const towers = [];
  for (const c of scatter(track, { every: 22, min: 24, max: 190, rand, count: 3 })) {
    if (rand() > 0.55 + dens * 0.45) continue;
    const w = 12 + rand() * 20, d = 12 + rand() * 20;
    const near = track.projectPoint({ x: c.x, y: 0, z: c.z });
    const r = Math.max(w, d) * 0.75;
    if (near.distance < track.wallHalfWidth + 6 + r || !occ.free(c.x, c.z, r)) continue;
    occ.take(c.x, c.z, r);
    const h = 18 + rand() * 50 + Math.min(1, near.distance / 160) * rand() * 90;
    towers.push({ x: c.x, y: -1.2, z: c.z, yaw: c.yaw, w, d, h, dist: near.distance, near });
  }
  // setbacks + lit podiums turn plain boxes into stepped skyscrapers
  const tiers = towerTiers(towers, rand);
  track.stats.instances += buildTowers(track, g, towers.concat(tiers.filter((t) => !t.podium)), {
    palettes: [['#ffd9a0', '#fff1d6'], ['#9fd8ff', '#d6f0ff'], ['#ffd9a0', '#ff9ec8', '#9fd8ff']],
    emissiveIntensity: 1.5,
    litRatio: 0.5
  });
  track.stats.instances += buildTowers(track, g, tiers.filter((t) => t.podium), {
    palettes: [['#ffe2b0', '#ffffff', '#ffb36b']], emissiveIntensity: 1.6, litRatio: 0.85, rows: 4, cols: 8, tileW: 4, tileH: 4.5, castShadow: false
  });
  track.stats.instances += buildTowerDressing(track, g, towers, rand);

  // Distant skyline ring (silhouettes with lit windows; no shadows)
  const center = new THREE.Vector3();
  track.samples.forEach((s) => center.add(s.point));
  center.divideScalar(track.samples.length);
  const sky = [];
  const ringN = Math.round(70 * (0.5 + dens * 0.5));
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2 + rand() * 0.05;
    const R = 820 + rand() * 260;
    sky.push({ x: center.x + Math.cos(a) * R, y: -1.2, z: center.z + Math.sin(a) * R, yaw: -a, w: 40 + rand() * 50, d: 40 + rand() * 40, h: 70 + rand() * 200 });
  }
  const skyTiers = towerTiers(sky, rand).filter((t) => !t.podium);
  track.stats.instances += buildTowers(track, g, sky.concat(skyTiers), { palettes: [['#ffcf8a', '#bfe3ff']], emissiveIntensity: 1.2, litRatio: 0.35, castShadow: false, tileW: 6, tileH: 4.5 });
  track.stats.instances += buildTowerDressing(track, g, sky, rand, { ledRatio: 0.3 });

  // Neon blade signs on the towers' road-facing faces
  const signs = [];
  for (const t of towers) {
    if (t.dist > 90 || rand() > 0.7) continue;
    const dx = t.near.point.x - t.x, dz = t.near.point.z - t.z;
    const L = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx / L, dz / L);
    const face = Math.min(t.w, t.d) / 2 + 0.4;
    const vertical = rand() < 0.6;
    const y = Math.min(t.h - 6, track.samples[t.near.index].point.y + 4 + rand() * 18);
    signs.push({ x: t.x + (dx / L) * face, y: Math.max(4, y), z: t.z + (dz / L) * face, yaw, w: vertical ? 2.6 : 11, h: vertical ? 10 : 2.8, vertical });
  }
  const texts = [
    { text: 'カラオケ', color: '#ff2a8a', vertical: true },
    { text: 'ラーメン', color: '#ffb020', vertical: true },
    { text: 'ホテル', color: '#24d6ff', vertical: true },
    { text: 'KAIRO 24', color: '#24d6ff' },
    { text: 'NEON ARCADE', color: '#ff2a8a' },
    { text: 'AKARI', color: '#9b5cff' },
    { text: 'ネオン', color: '#3cff9a', vertical: true },
    { text: 'TAKO BAR', color: '#ff6a00' }
  ];
  buildNeonSigns(track, g, signs.filter((s) => s.vertical), texts.filter((t) => t.vertical));
  buildNeonSigns(track, g, signs.filter((s) => !s.vertical), texts.filter((t) => !t.vertical));

  // Expressway lighting and signage
  track.stats.instances += buildLamps(track, g, { every: 38, height: 9.5, color: '#d6ecff', intensity: 3.5, alternate: true });
  buildGantries(track, g, [
    { t: 0.06, boards: [{ text: 'SHIN-KAIRO', sub: '1.5 km' }, { text: 'MINATO BAY', sub: 'EXIT 7' }] },
    { t: 0.36, boards: [{ text: 'AKARI JCT', sub: '800 m' }] },
    { t: 0.74, boards: [{ text: 'ROYAL PARK', sub: '2 km' }, { text: 'C-1 LOOP', sub: '→' }] }
  ]);

  return track;
}
