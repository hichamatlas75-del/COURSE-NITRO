/**
 * ASPHALT ROYAL — Pooled 3D Particle Manager
 * Respects graphics quality maxParticles limit for smooth 60fps mobile & desktop performance.
 */

import * as THREE from 'three';

export class ParticleManager {
  constructor(parentGroup, maxParticles = 160) {
    this.parentGroup = parentGroup;
    this.maxParticles = maxParticles;
    this.particles = [];
    this.geometry = new THREE.SphereGeometry(0.24, 6, 6);
    this.group = new THREE.Group();
    if (this.parentGroup) this.parentGroup.add(this.group);
  }

  setMaxParticles(limit) {
    this.maxParticles = Math.max(20, limit);
  }

  spawn({ position, velocity, color = 0xff7a00, size = 1.0, life = 0.45, additive = true }) {
    if (this.particles.length >= this.maxParticles) {
      const oldest = this.particles.shift();
      this.group.remove(oldest.mesh);
      oldest.mesh.material.dispose();
    }

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false
    });

    const mesh = new THREE.Mesh(this.geometry, mat);
    mesh.position.copy(position);
    mesh.scale.setScalar(size);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      velocity: velocity.clone(),
      life,
      maxLife: life,
      size
    });
  }

  spawnCollisionSparks(point, count = 12) {
    for (let i = 0; i < count; i++) {
      this.spawn({
        position: point,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          3 + Math.random() * 9,
          (Math.random() - 0.5) * 18
        ),
        color: Math.random() > 0.4 ? 0xffaa00 : 0xffffff,
        size: 0.45 + Math.random() * 0.4,
        life: 0.35 + Math.random() * 0.25,
        additive: true
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(0.95);
      const ratio = p.life / p.maxLife;
      p.mesh.material.opacity = ratio * 0.85;
      p.mesh.scale.setScalar(p.size * (0.5 + (1 - ratio) * 1.1));
    }
  }

  clear() {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles = [];
  }
}
