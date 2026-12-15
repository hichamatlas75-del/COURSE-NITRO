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

    // Reflective dark showroom floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(32, 64),
      new THREE.MeshStandardMaterial({
        color: 0x0d1018,
        roughness: 0.25,
        metalness: 0.65
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Elevated turntable plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.1, 0.22, 48),
      new THREE.MeshStandardMaterial({
        color: 0x161a24,
        roughness: 0.3,
        metalness: 0.78
      })
    );
    plinth.position.y = 0.11;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Glowing racing-red neon ring around turntable
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.92, 0.055, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    group.add(ring);
    this.turntableRing = ring;

    // Secondary outer orange ring
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.8, 0.03, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0xff7a00 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.05;
    group.add(outerRing);

    // Showroom studio light pillars
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x121620, metalness: 0.7, roughness: 0.35 });
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const dist = 12.5;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9.5, 0.9), pillarMat);
      pillar.position.set(Math.cos(a) * dist, 4.75, Math.sin(a) * dist);
      pillar.lookAt(0, 4.75, 0);
      group.add(pillar);

      const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 7.5, 0.16), stripMat);
      lightStrip.position.set(Math.cos(a) * (dist - 0.5), 4.6, Math.sin(a) * (dist - 0.5));
      group.add(lightStrip);
    }

    // Floating cinematic ember/dust particles
    const count = 90;
    const posArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      posArr[i * 3] = (Math.random() - 0.5) * 18;
      posArr[i * 3 + 1] = 0.4 + Math.random() * 6.5;
      posArr[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xff8c2b,
      size: 0.09,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending
    });
    this.ambientParticles = new THREE.Points(pGeo, pMat);
    group.add(this.ambientParticles);

    this.sceneManager.worldGroup.add(group);
    this.showroomGroup = group;

    const targetCarId = carId || this.saveManager.data.selectedCarId;
    this.displayCar(targetCarId);
    this.cameraManager.setMode(cameraMode, new THREE.Vector3(0, 0.9, 0));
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
    this.showcaseVehicle.setPose(0, 0.22, 0, 0.45);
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
