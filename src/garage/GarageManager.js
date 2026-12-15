/**
 * ASPHALT ROYAL — Interactive 3D Showroom & Garage Manager
 * Renders an illuminated dark-carbon automotive showroom with neon turntable ring,
 * showcase lighting, ambient particles, live car switching, paint updates & upgrade preview.
 */

import * as THREE from 'three';
import { Vehicle } from '../vehicles/Vehicle.js';

export class GarageManager {
  constructor({ sceneManager, assetManager, saveManager, cameraManager }) {
    this.sceneManager = sceneManager;
    this.assetManager = assetManager;
    this.saveManager = saveManager;
    this.cameraManager = cameraManager;

    this.showcaseVehicle = null;
    this.ambientParticles = null;
    this.turntableRing = null;
    this.activeCarId = null;
  }

  enterShowroom(carId = null, cameraMode = 'MENU_ORBIT') {
    this._disposeShowcase();
    this.sceneManager.clearWorld();
    this.sceneManager.setEnvironment({ key: 'studio', exposure: 1.0, envIntensity: 1.0, background: '#07090f' });
    this.sceneManager.setAtmosphere({
      fogColor: '#080b14',
      fogDensity: 0.018,
      sunColor: '#ffffff',
      sunIntensity: 2.3,
      hemiSky: '#88b8ff',
      hemiGround: '#1a0c12',
      hemiIntensity: 0.3,
      bloom: { strength: 0.35, radius: 0.4, threshold: 1.1 }
    });

    const group = new THREE.Group();

    // Architectural showroom: layered reflective floor, central turntable, perimeter walls and ceiling light rigs.
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 96),
      new THREE.MeshStandardMaterial({ color: 0x090d15, roughness: 0.19, metalness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.035;
    floor.receiveShadow = true;
    group.add(floor);

    // Subtle floor inlays make the room read as a designed automotive studio, not an empty plane.
    const inlayMat = new THREE.MeshBasicMaterial({ color: 0x273346, transparent: true, opacity: 0.42 });
    for (let i = -5; i <= 5; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 34), inlayMat);
      line.position.set(i * 2.8, 0.008, -1.5);
      group.add(line);
    }
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(8.8, 8.84, 128),
      new THREE.MeshBasicMaterial({ color: 0x34465d, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.012;
    group.add(floorRing);

    // Raised multi-layer turntable.
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x141b27, roughness: 0.24, metalness: 0.82 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.55, 0.28, 96), plinthMat);
    plinth.position.y = 0.14;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    group.add(plinth);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.12, 4.12, 0.045, 96), new THREE.MeshStandardMaterial({ color: 0x252d3b, roughness: 0.2, metalness: 0.88 }));
    deck.position.y = 0.305;
    group.add(deck);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.18, 0.045, 12, 128), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.34;
    group.add(ring);
    this.turntableRing = ring;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(6.15, 0.022, 8, 128), new THREE.MeshBasicMaterial({ color: 0xff8a32, transparent: true, opacity: 0.85 }));
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.025;
    group.add(outerRing);

    // Deep charcoal architectural backdrop with illuminated vertical fins.
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x101722, roughness: 0.48, metalness: 0.62 });
    const wallGlow = new THREE.MeshBasicMaterial({ color: 0x24364d });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 22;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(5.3, 10.5, 0.55), wallMat);
      panel.position.set(Math.sin(a) * r, 5.15, Math.cos(a) * r);
      panel.rotation.y = a;
      group.add(panel);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 8.6, 0.07), wallGlow);
      fin.position.set(Math.sin(a) * (r - 0.32), 5.1, Math.cos(a) * (r - 0.32));
      fin.rotation.y = a;
      group.add(fin);
    }

    // Overhead concentric light frames and suspended LED bars.
    const ceilingMat = new THREE.MeshBasicMaterial({ color: 0x52647c, transparent: true, opacity: 0.72 });
    for (const [radius, y, tube] of [[8.2, 9.4, 0.035], [12.8, 10.1, 0.025], [17.5, 10.7, 0.02]]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 128), ceilingMat);
      frame.rotation.x = Math.PI / 2;
      frame.position.y = y;
      group.add(frame);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 12), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6438 : 0xb9d9ff }));
      bar.position.set(Math.cos(a) * 10, 9.15, Math.sin(a) * 10);
      bar.rotation.y = -a;
      group.add(bar);
    }

    // Focused studio lighting. Local lights illuminate the car body and create controlled highlights.
    const key = new THREE.SpotLight(0xfff1df, 145, 30, Math.PI / 4, 0.55, 1.4);
    key.position.set(-5.5, 11, 7.5); key.target.position.set(0, 0.6, 0); key.castShadow = true;
    group.add(key, key.target);
    const rim = new THREE.SpotLight(0x5ca9ff, 115, 28, Math.PI / 3, 0.65, 1.2);
    rim.position.set(6, 8, -7); rim.target.position.set(0, 0.8, 0);
    group.add(rim, rim.target);
    const warm = new THREE.PointLight(0xff552d, 24, 15);
    warm.position.set(0, 3.2, 8);
    group.add(warm);

    // Discreet atmospheric particles.
    const count = 110;
    const posArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 15;
      posArr[i * 3] = Math.cos(a) * r;
      posArr[i * 3 + 1] = 0.5 + Math.random() * 7.5;
      posArr[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xffa15a, size: 0.045, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ambientParticles = new THREE.Points(pGeo, pMat);
    group.add(this.ambientParticles);

    this.sceneManager.worldGroup.add(group);
    this.showroomGroup = group;

    const targetCarId = carId || this.saveManager.data.selectedCarId;
    this.displayCar(targetCarId);
    this.cameraManager.setMode(cameraMode, new THREE.Vector3(0, 0.85, 0));
    this.cameraManager.targetOrbitDistance = cameraMode === 'GARAGE_ORBIT' ? 7.8 : 8.4;
  }

  displayCar(carId) {
    this._disposeShowcase();

    const cars = this.assetManager.carsData.cars;
    const carConfig = cars.find((c) => c.id === carId) || cars[0];
    const custom = this.saveManager.getCarCustomization(carConfig.id, carConfig.defaultColor);

    this.activeCarId = carConfig.id;
    this.showcaseVehicle = new Vehicle({
      id: carConfig.id,
      name: carConfig.name,
      carConfig,
      customization: custom,
      isPlayer: true,
      detail: this.sceneManager.preset.carDetail === 'hi' ? 'hi' : 'lod'
    });
    this.showcaseVehicle.setPose(0, 0.34, 0, 0.32);
    this.showroomGroup.add(this.showcaseVehicle.root);
    return this.showcaseVehicle;
  }

  _disposeShowcase() {
    if (!this.showcaseVehicle) return;
    if (this.showcaseVehicle.root.parent) this.showcaseVehicle.root.parent.remove(this.showcaseVehicle.root);
    this.showcaseVehicle.dispose();
    this.showcaseVehicle = null;
  }

  setPaintColor(hexColor) {
    if (!this.activeCarId) return;
    this.saveManager.setCarColor(this.activeCarId, hexColor);
    if (this.showcaseVehicle) {
      this.showcaseVehicle.setPaintColor(hexColor);
    }
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.05);
    if (this.ambientParticles) {
      this.ambientParticles.rotation.y += clampedDt * 0.08;
    }
    if (this.showcaseVehicle) {
      this.showcaseVehicle.syncVisuals(clampedDt);
    }
    this.cameraManager.update(clampedDt, null);
  }
}
