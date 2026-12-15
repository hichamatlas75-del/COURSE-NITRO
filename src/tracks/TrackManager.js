/**
 * ASPHALT ROYAL — Base 3D Track Builder & Track Manager
 * Constructs playable closed-loop 3D spline circuits with textured road ribbons, guardrails,
 * start/finish arches, stunt ramps, nitro pickups, checkpoints, and environment scenery.
 */

import * as THREE from 'three';
import { buildTokyoNight } from './TokyoNight.js';
import { buildDubaiHighway } from './DubaiHighway.js';
import { buildNevadaDesert } from './NevadaDesert.js';

export class PlayableTrack {
  constructor({ id, name, controlPoints, roadWidth = 26, variant = 'tokyo', assetManager }) {
    this.id = id;
    this.name = name;
    this.roadWidth = roadWidth;
    this.variant = variant;
    this.assetManager = assetManager;

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
    this.samplesCount = 320;
    this.samples = [];
    this.ramps = [];
    this.nitroPickups = [];
    this.checkpoints = [];
    this.group = new THREE.Group();

    this._precomputeSamples();
    this._buildRoadRibbon();
    this._buildStartFinishGantry();
    this._buildCheckpoints(12);
    this._buildRamps();
    this._buildNitroPickups();
  }

  _precomputeSamples() {
    this.samples = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.samplesCount; i++) {
      const t = i / this.samplesCount;
      const point = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(up, tangent).normalize();
      this.samples.push({ t, point, tangent, right });
    }
  }

  getSampleAt(t) {
    const wrapped = ((t % 1) + 1) % 1;
    const point = this.curve.getPointAt(wrapped);
    const tangent = this.curve.getTangentAt(wrapped).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent).normalize();
    return { t: wrapped, point, tangent, right };
  }

  /**
   * Projects any world XZ point onto the closest track spline sample for fast guardrail,
   * elevation, AI navigation, and race progress calculations.
   */
  projectPoint(pos) {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i].point;
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    const s = this.samples[bestIdx];
    const dx = pos.x - s.point.x;
    const dz = pos.z - s.point.z;
    const lateralOffset = dx * s.right.x + dz * s.right.z;

    return {
      t: s.t,
      point: s.point,
      tangent: s.tangent,
      right: s.right,
      lateralOffset,
      distance: Math.sqrt(bestDistSq)
    };
  }

  getStartGridPose(slotIndex) {
    // Place grid slots slightly behind start line (t = 0.985 .. 0.96)
    const row = Math.floor(slotIndex / 2);
    const col = slotIndex % 2 === 0 ? -1 : 1;
    const t = ((1 - 0.008 - row * 0.011) % 1 + 1) % 1;
    const s = this.getSampleAt(t);
    const lateral = col * 3.8;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    return {
      x: s.point.x + s.right.x * lateral,
      y: s.point.y + 0.55,
      z: s.point.z + s.right.z * lateral,
      yaw
    };
  }

  getMinimapPoints() {
    const pts = [];
    for (let i = 0; i < this.samples.length; i += 4) {
      pts.push({ x: this.samples[i].point.x, z: this.samples[i].point.z });
    }
    return pts;
  }

  _buildRoadRibbon() {
    const segs = this.samplesCount;
    const halfW = this.roadWidth * 0.5;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const wallPositionsL = [];
    const wallPositionsR = [];
    const wallIndices = [];
    const wallHeight = 1.35;

    for (let i = 0; i <= segs; i++) {
      const s = this.samples[i % segs];
      const leftPt = s.point.clone().addScaledVector(s.right, -halfW);
      const rightPt = s.point.clone().addScaledVector(s.right, halfW);

      positions.push(leftPt.x, leftPt.y, leftPt.z, rightPt.x, rightPt.y, rightPt.z);
      normals.push(0, 1, 0, 0, 1, 0);
      const vCoord = i * 0.35;
      uvs.push(0, vCoord, 1, vCoord);

      // Left & Right guardrails
      wallPositionsL.push(
        leftPt.x, leftPt.y, leftPt.z,
        leftPt.x, leftPt.y + wallHeight, leftPt.z
      );
      wallPositionsR.push(
        rightPt.x, rightPt.y, rightPt.z,
        rightPt.x, rightPt.y + wallHeight, rightPt.z
      );

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
        wallIndices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);

    const asphaltTex = this.assetManager.getAsphaltTexture(this.variant);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: this.variant === 'tokyo' ? 0.30 : this.variant === 'dubai' ? 0.58 : 0.75,
      metalness: this.variant === 'tokyo' ? 0.35 : 0.12
    });

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // Guardrails
    const railColor = this.variant === 'tokyo' ? 0x05d9e8 : this.variant === 'dubai' ? 0xffaa00 : 0xcc5522;
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      emissive: railColor,
      emissiveIntensity: this.variant === 'tokyo' ? 0.45 : 0.18,
      roughness: 0.4,
      metalness: 0.6,
      side: THREE.DoubleSide
    });

    for (const wallPos of [wallPositionsL, wallPositionsR]) {
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
      wGeo.setIndex(wallIndices);
      wGeo.computeVertexNormals();
      const wMesh = new THREE.Mesh(wGeo, wallMat);
      this.group.add(wMesh);
    }
  }

  _buildStartFinishGantry() {
    const s = this.getSampleAt(0);
    const gantry = new THREE.Group();
    gantry.position.copy(s.point);
    gantry.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    // Checkered road strip
    const stripGeo = new THREE.PlaneGeometry(this.roadWidth - 1, 4.2);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshStandardMaterial({
      map: this.assetManager.getCheckeredTexture(),
      roughness: 0.4
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.y = 0.05;
    gantry.add(strip);

    // Overhead racing arch
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x181c26, metalness: 0.7, roughness: 0.3 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xe62429,
      emissive: 0xff3b30,
      emissiveIntensity: 1.8
    });

    const halfW = this.roadWidth * 0.5 + 0.8;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11, 1.8), pillarMat);
      pillar.position.set(side * halfW, 5.5, 0);
      gantry.add(pillar);
    }

    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(this.roadWidth + 3.2, 2.2, 2.0), pillarMat);
    crossBar.position.set(0, 10.6, 0);
    gantry.add(crossBar);

    const neonBar = new THREE.Mesh(new THREE.BoxGeometry(this.roadWidth + 1.5, 0.45, 2.2), glowMat);
    neonBar.position.set(0, 9.7, 0);
    gantry.add(neonBar);

    this.group.add(gantry);
  }

  _buildCheckpoints(count) {
    this.checkpoints = [];
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / count;
      const s = this.getSampleAt(t % 1);
      this.checkpoints.push({
        index: i,
        t: t % 1,
        position: s.point.clone()
      });
    }
  }

  _buildRamps() {
    const rampSpecs = [
      { t: 0.16, lateral: -4.2, type: 'flat', length: 14, width: 6.5, height: 2.8 },
      { t: 0.38, lateral: 4.5, type: 'barrel', length: 15, width: 6.2, height: 3.1 },
      { t: 0.62, lateral: 0, type: 'flat', length: 16, width: 7.5, height: 3.2 },
      { t: 0.83, lateral: -4.0, type: 'barrel', length: 14, width: 6.4, height: 2.9 }
    ];

    const rampTex = this.assetManager.getRampChevronTexture();
    const rampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.42,
      metalness: 0.35,
      emissive: 0xff4500,
      emissiveIntensity: 0.18
    });

    for (const spec of rampSpecs) {
      const s = this.getSampleAt(spec.t);
      const pos = s.point.clone().addScaledVector(s.right, spec.lateral);

      // Wedge ramp mesh
      const shape = new THREE.Shape();
      shape.moveTo(-spec.length * 0.5, 0);
      shape.lineTo(spec.length * 0.5, 0);
      shape.lineTo(spec.length * 0.5, spec.height);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, { depth: spec.width, bevelEnabled: false });
      geo.center();
      geo.rotateY(-Math.PI / 2);

      const mesh = new THREE.Mesh(geo, rampMat);
      mesh.position.set(pos.x, pos.y + spec.height * 0.5, pos.z);
      mesh.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
      if (spec.type === 'barrel') {
        // Subtle banked roll lip visual cue for barrel roll ramps
        mesh.rotation.z = 0.16;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.ramps.push({
        position: pos,
        forward: s.tangent.clone(),
        right: s.right.clone(),
        length: spec.length,
        width: spec.width,
        height: spec.height,
        type: spec.type
      });
    }
  }

  _buildNitroPickups() {
    const pickupMat = new THREE.MeshStandardMaterial({
      color: 0xffa600,
      emissive: 0xff6b00,
      emissiveIntensity: 1.6,
      metalness: 0.6,
      roughness: 0.2
    });
    const pickupGeo = new THREE.OctahedronGeometry(0.95, 0);

    for (let i = 0; i < 10; i++) {
      const t = (i + 0.5) / 10;
      const s = this.getSampleAt(t);
      const lateral = (i % 3 - 1) * 5.2;
      const pos = s.point.clone().addScaledVector(s.right, lateral);
      pos.y += 1.25;

      const mesh = new THREE.Mesh(pickupGeo, pickupMat);
      mesh.position.copy(pos);
      this.group.add(mesh);

      this.nitroPickups.push({
        position: pos,
        mesh,
        amount: 32,
        cooldown: 0
      });
    }
  }

  update(dt) {
    for (const p of this.nitroPickups) {
      if (p.cooldown > 0) {
        p.cooldown -= dt;
        if (p.cooldown <= 0 && p.mesh) {
          p.mesh.visible = true;
        }
      }
      if (p.mesh && p.mesh.visible) {
        p.mesh.rotation.y += dt * 2.6;
        p.mesh.position.y = p.position.y + Math.sin(performance.now() * 0.004 + p.position.x) * 0.25;
      }
    }
  }
}

export class TrackManager {
  constructor(assetManager) {
    this.assetManager = assetManager;
    this.currentTrack = null;
  }

  loadTrack(trackId, sceneManager) {
    sceneManager.clearWorld();

    if (trackId === 'dubai-highway') {
      this.currentTrack = buildDubaiHighway(this.assetManager, sceneManager);
    } else if (trackId === 'nevada-desert') {
      this.currentTrack = buildNevadaDesert(this.assetManager, sceneManager);
    } else {
      this.currentTrack = buildTokyoNight(this.assetManager, sceneManager);
    }

    sceneManager.worldGroup.add(this.currentTrack.group);
    return this.currentTrack;
  }

  update(dt) {
    if (this.currentTrack) {
      this.currentTrack.update(dt);
    }
  }
}
