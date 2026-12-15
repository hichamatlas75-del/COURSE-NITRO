/**
 * CIRCUIT 02 — DUBAI HIGHWAY
 * Wide 4-lane desert-city highway in hard afternoon sun: elevated viaduct on piers, two interchange
 * overpasses, glass-curtain-wall towers and supertall spires downtown, palm-lined shoulders, guardrails,
 * fictional destination gantries, sand dunes beyond the city, 4 stunt ramps.
 */

import * as THREE from 'three';
import { RaceTrack } from './TrackBuilder.js';
import { seeded, Occupancy, scatter, buildTowers, buildLamps, buildGantries, buildPalms, buildOverpass } from './TrackDecor.js';

const CX = 330, CZ = 240;
function dunes(x, z) {
  const d = Math.hypot(x - CX, z - CZ);
  const k = Math.min(1, Math.max(0, (d - 560) / 260));
  const h = 5.5 * Math.sin(x * 0.012 + z * 0.004) + 3.5 * Math.sin(z * 0.019 - x * 0.007 + 1.3) + 2 * Math.sin((x + z) * 0.031);
  return -0.5 + k * (h + 7);
}

export function buildDubaiHighway(assetManager, sceneManager, physicsWorld) {
  sceneManager.setEnvironment({ key: 'dubai', hdr: 'assets/env/env_dubai_1k.hdr', sky: 'assets/env/sky_dubai_{res}.jpg', exposure: 0.95, envIntensity: 1.0, envRotation: 0.6 });
  sceneManager.setAtmosphere({
    fogColor: '#c9c2b4',
    fogDensity: 0.00085,
    sunColor: '#fff1d8',
    sunIntensity: 3.0,
    sunDirection: new THREE.Vector3(0.55, 0.75, -0.35),
    hemiSky: '#9cc6ff',
    hemiGround: '#a98a62',
    hemiIntensity: 0.55,
    bloom: { strength: 0.25, radius: 0.35, threshold: 1.6 }
  });

  const track = new RaceTrack({
    id: 'dubai-highway',
    name: 'DUBAI HIGHWAY',
    points: [
      [0, 0, 0], [0, 0, 300], [40, 2, 480], [170, 7, 600], [360, 11, 640], [540, 11, 600], [660, 7, 480],
      [700, 2, 300], [680, 0, 120], [600, 0, -40], [460, 0, -120], [300, 2, -130], [160, 4, -190], [40, 2, -140]
    ],
    roadHalf: 11,
    shoulder: 2.6,
    lanes: 4,
    roadTone: [112, 108, 104],
    edgeColor: '#ffd200',
    lineColor: '#f6f6f6',
    barrier: 'guardrail',
    reflectorColor: '#ffb000',
    groundY: -0.5,
    kerbCurvature: 0.01,
    ramps: [
      { t: 0.1, lateral: 5, type: 'flat', length: 16, width: 7, height: 3.0 },
      { t: 0.33, lateral: -5, type: 'barrel', length: 17, width: 7, height: 3.3 },
      { t: 0.62, lateral: 0, type: 'flat', length: 17, width: 8, height: 3.2 },
      { t: 0.77, lateral: 5, type: 'barrel', length: 16, width: 7, height: 3.1 }
    ],
    dustColor: 0xd9c29a,
    pickups: 12,
    terrain: { colors: ['#c9a06a', '#dcb987', '#b48a58'], height: dunes, tile: 20, roughness: 0.92, margin: 650, resolution: 140, blend: 35 }
  }, { sceneManager, physicsWorld });

  const g = track.group;
  const rand = seeded(971);
  const dens = track.decorDensity;
  const occ = new Occupancy(8);

  // Downtown: glass towers concentrated around the city centre + a few supertalls
  const towers = [];
  for (const c of scatter(track, { every: 30, min: 34, max: 260, rand, count: 2 })) {
    const dc = Math.hypot(c.x - CX, c.z - CZ);
    if (dc > 520 || rand() > 0.5 + dens * 0.5) continue;
    const w = 18 + rand() * 22, d = 18 + rand() * 22;
    const r = Math.max(w, d) * 0.75;
    const near = track.projectPoint({ x: c.x, y: 0, z: c.z });
    if (near.distance < track.wallHalfWidth + 10 + r || !occ.free(c.x, c.z, r)) continue;
    occ.take(c.x, c.z, r);
    const tall = rand() < 0.08;
    const h = tall ? 220 + rand() * 180 : 35 + rand() * 120 * (1 - dc / 700);
    towers.push({ x: c.x, y: -0.5, z: c.z, yaw: c.yaw + (rand() - 0.5) * 0.6, w: tall ? w * 1.2 : w, d: tall ? d * 1.2 : d, h });
  }
  track.stats.instances += buildTowers(track, g, towers, {
    palettes: [['#ffe8b8'], ['#d8ecff'], ['#fff4dc', '#cfe4ff']],
    glass: true,
    emissiveIntensity: 0.25,
    litRatio: 0.25,
    metalness: 0.9,
    roughness: 0.12,
    cols: 6,
    rows: 20,
    tileW: 3.5,
    tileH: 4
  });
  // Spires on the supertalls
  const spires = towers.filter((t) => t.h > 200);
  for (const t of spires) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(Math.min(t.w, t.d) * 0.18, t.h * 0.35, 10), new THREE.MeshStandardMaterial({ color: 0xc8d2dc, metalness: 0.95, roughness: 0.15 }));
    sp.position.set(t.x, t.h + t.h * 0.17 - 0.5, t.z);
    g.add(sp);
  }

  // Palm-lined shoulders (skip on the viaduct)
  const palms = [];
  const N = track.samples.length;
  const step = Math.max(1, Math.round(22 / (track.length / N)));
  for (let i = 0; i < N; i += step) {
    const s = track.samples[i];
    if (s.elevated || rand() > 0.35 + dens * 0.65) continue;
    for (const side of [-1, 1]) {
      const off = side * (track.wallHalfWidth + 4 + rand() * 3);
      palms.push({ x: s.point.x + s.right.x * off, y: s.point.y - 0.4, z: s.point.z + s.right.z * off, yaw: rand() * 6.28, s: 0.85 + rand() * 0.35 });
    }
  }
  track.stats.instances += buildPalms(g, palms);

  track.stats.instances += buildLamps(track, g, { every: 42, height: 11, color: '#fff0d0', intensity: 1.2, alternate: false, arm: 2.6 });
  buildGantries(track, g, [
    { t: 0.04, bg: '#0a4a8a', boards: [{ text: 'DOWNTOWN', sub: '3 km' }, { text: 'AL NOOR MARINA', sub: 'EXIT 21' }] },
    { t: 0.45, bg: '#0a4a8a', boards: [{ text: 'DESERT GATE', sub: '1.2 km' }] },
    { t: 0.78, bg: '#0a4a8a', boards: [{ text: 'ROYAL CIRCUIT', sub: '→' }, { text: 'PORT SALAM', sub: 'EXIT 14' }] }
  ]);
  buildOverpass(track, g, { t: 0.2, height: 9.5, width: 16, span: 220, angle: Math.PI / 2.3, color: '#cbbfa8' });
  buildOverpass(track, g, { t: 0.7, height: 10.5, width: 14, span: 200, angle: Math.PI / 1.8, color: '#cbbfa8' });

  return track;
}
