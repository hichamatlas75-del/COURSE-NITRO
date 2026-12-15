/**
 * CIRCUIT 03 — NEVADA DESERT
 * Canyon road at golden hour: red-rock mesas from a real heightfield, a viaduct over a dry river gorge,
 * a rock tunnel through a hill, guardrails, rocks / saguaros / shrubs, fictional route signs, 4 stunt ramps.
 */

import * as THREE from 'three';
import { RaceTrack } from './TrackBuilder.js';
import { seeded, scatter, buildRocks, buildCacti, buildShrubs, buildGantries } from './TrackDecor.js';

function canyon(x, z) {
  const ridge = Math.abs(Math.sin(x * 0.0105 + Math.sin(z * 0.006) * 1.6)) * Math.abs(Math.cos(z * 0.0088 - x * 0.002));
  let h = Math.min(30, ridge * 46) + 3 * Math.sin(x * 0.041 + z * 0.023);
  // terraced mesa tops
  if (h > 18) h = 18 + (h - 18) * 0.25;
  // dry river gorge crossing the east side
  const gz = z - 150 - Math.sin(x * 0.01) * 20;
  if (x > 250) h = Math.min(h, -26 + Math.min(1, Math.abs(gz) / 38) ** 2 * 40);
  return h - 0.5;
}

export function buildNevadaDesert(assetManager, sceneManager, physicsWorld) {
  sceneManager.setEnvironment({ key: 'nevada', hdr: 'assets/env/env_nevada_1k.hdr', sky: 'assets/env/sky_nevada_{res}.jpg', exposure: 1.0, envIntensity: 0.9, envRotation: -0.4 });
  sceneManager.setAtmosphere({
    fogColor: '#d9a27a',
    fogDensity: 0.00095,
    sunColor: '#ffc58a',
    sunIntensity: 2.6,
    sunDirection: new THREE.Vector3(-0.7, 0.42, 0.45),
    hemiSky: '#ffb985',
    hemiGround: '#6e3a22',
    hemiIntensity: 0.5,
    bloom: { strength: 0.3, radius: 0.4, threshold: 1.5 }
  });

  const track = new RaceTrack({
    id: 'nevada-desert',
    name: 'NEVADA DESERT',
    points: [
      [0, 0, 0], [20, 2, 160], [110, 6, 280], [260, 7, 300], [390, 5, 230], [420, 4, 80], [360, 1, -60],
      [430, 3, -200], [330, 8, -330], [160, 6, -320], [60, 3, -220], [-30, 1, -100]
    ],
    roadHalf: 8.5,
    shoulder: 2.4,
    lanes: 2,
    centerDouble: true,
    roadTone: [86, 80, 76],
    edgeColor: '#f2f2f2',
    lineColor: '#ffcc00',
    barrier: 'guardrail',
    reflectorColor: '#ff9a40',
    tunnels: [[0.66, 0.72]],
    tunnelTint: '#b98c6c',
    tunnelOuter: 0x8a5034,
    tunnelLight: '#ffcf8f',
    kerbCurvature: 0.011,
    ramps: [
      { t: 0.12, lateral: 0, type: 'flat', length: 16, width: 7, height: 3.0 },
      { t: 0.27, lateral: 3, type: 'barrel', length: 17, width: 6.5, height: 3.3 },
      { t: 0.52, lateral: -3, type: 'flat', length: 16, width: 6.5, height: 3.2 },
      { t: 0.85, lateral: 0, type: 'barrel', length: 17, width: 7, height: 3.2 }
    ],
    pickups: 10,
    terrain: { colors: ['#b5643c', '#d08a5a', '#8c4a2c'], height: canyon, tile: 22, roughness: 0.96, margin: 600, resolution: 160, blend: 60, tunnelHill: true, noiseScale: 5 }
  }, { sceneManager, physicsWorld });

  const g = track.group;
  const rand = seeded(5150);
  const dens = track.decorDensity;
  const H = (x, z) => (track.terrainHeight ? track.terrainHeight(x, z) : canyon(x, z));

  const rocks = [], cacti = [], shrubs = [];
  for (const c of scatter(track, { every: 14, min: 6, max: 200, rand, count: 3 })) {
    if (rand() > 0.4 + dens * 0.6) continue;
    const near = track.projectPoint({ x: c.x, y: 0, z: c.z });
    if (near.distance < track.wallHalfWidth + 4) continue;
    const y = H(c.x, c.z);
    const roll = rand();
    if (roll < 0.35) rocks.push({ x: c.x, y: y - 0.3, z: c.z, s: near.distance < 40 ? 0.6 + rand() * 1.2 : 1.5 + rand() * 5 });
    else if (roll < 0.55) cacti.push({ x: c.x, y: y - 0.1, z: c.z, yaw: rand() * 6.28, s: 0.7 + rand() * 0.6 });
    else shrubs.push({ x: c.x, y: y - 0.1, z: c.z, yaw: rand() * 6.28, s: 0.5 + rand() * 0.9 });
  }
  track.stats.instances += buildRocks(g, rocks, { color: 0xa0603c, rand });
  track.stats.instances += buildCacti(g, cacti);
  track.stats.instances += buildShrubs(g, shrubs);

  buildGantries(track, g, [
    { t: 0.05, bg: '#0b5d2e', boards: [{ text: 'NV-61 NORTH', sub: 'SILVER FLATS 12' }] },
    { t: 0.58, bg: '#0b5d2e', boards: [{ text: 'RED MESA', sub: 'TUNNEL 1 km' }] }
  ]);

  return track;
}
