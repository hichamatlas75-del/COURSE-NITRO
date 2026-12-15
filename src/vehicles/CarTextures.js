/**
 * ASPHALT ROYAL — Procedural automotive textures (canvas, generated once and shared):
 * body panel gaps, carbon weave, tyre tread / sidewall normal maps, drilled brake discs, grille mesh, badges.
 */

import * as THREE from 'three';

const cache = new Map();

function canvasTex(key, w, h, draw, { srgb = true, repeat = false } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  cache.set(key, tex);
  return tex;
}

/** Height-to-normal conversion so we can paint bumps in grayscale. */
function heightToNormal(ctx, w, h, strength = 2.5) {
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = ctx.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
      const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

/**
 * Body detail map multiplied with the paint colour: dark panel gaps for doors, hood, engine cover, fuel flap.
 * `seams` = { doors: [vFront, vRear], hood: v, deck: v, sideBand: [u0,u1] } in loft UV space.
 */
export function getPanelGapTexture(key, seams) {
  return canvasTex(`panel-${key}`, 1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(10,10,12,0.9)';
    ctx.lineWidth = 3;
    const sideBands = [[0.02, 0.2], [0.55, 0.73]]; // right / left flank in loft u
    // Door shut lines (vertical) + sill line
    for (const [u0, u1] of sideBands) {
      for (const v of seams.doors) {
        ctx.beginPath();
        ctx.moveTo(u0 * w, (1 - v) * h);
        ctx.lineTo(u1 * w, (1 - v) * h);
        ctx.stroke();
      }
      // Door handle recess
      const hv = seams.doors[1] + (seams.doors[0] - seams.doors[1]) * 0.18;
      ctx.fillStyle = 'rgba(20,20,24,0.85)';
      ctx.fillRect(((u0 + u1) / 2 + (u0 < 0.5 ? 0.04 : -0.04)) * w - 6, (1 - hv) * h - 18, 12, 36);
    }
    // Hood and rear deck seams across the top band
    ctx.lineWidth = 3;
    for (const v of [seams.hood, seams.deck]) {
      if (v === undefined) continue;
      ctx.beginPath();
      ctx.moveTo(0.27 * w, (1 - v) * h);
      ctx.lineTo(0.48 * w, (1 - v) * h);
      ctx.stroke();
    }
    // Front bumper split
    if (seams.bumper) {
      ctx.beginPath();
      ctx.moveTo(0, (1 - seams.bumper) * h);
      ctx.lineTo(w, (1 - seams.bumper) * h);
      ctx.stroke();
    }
  });
}

export function getCarbonTexture() {
  return canvasTex('carbon', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#101216';
    ctx.fillRect(0, 0, w, h);
    const s = 16;
    for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
        const odd = ((x + y) / s) % 2 === 0;
        const g = ctx.createLinearGradient(x, y, odd ? x + s : x, odd ? y : y + s);
        g.addColorStop(0, '#16191f');
        g.addColorStop(0.5, '#2a2f38');
        g.addColorStop(1, '#14171c');
        ctx.fillStyle = g;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      }
    }
  }, { repeat: true });
}

export function getTreadNormalMap() {
  return canvasTex('tread-n', 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#888';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#222';
    // 4 circumferential grooves + angled sipes (u = around the tyre, v = across)
    for (const v of [0.2, 0.4, 0.6, 0.8]) ctx.fillRect(0, v * h - 3, w, 6);
    for (let x = 0; x < w; x += 18) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.rotate(0.35);
      ctx.fillRect(0, 0, 3, h * 0.42);
      ctx.restore();
      ctx.fillRect(x + 9, h * 0.62, 3, h * 0.38);
    }
    heightToNormal(ctx, w, h, 3);
  }, { srgb: false, repeat: true });
}

export function getSidewallTexture() {
  return canvasTex('sidewall', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.fillStyle = '#d9dde3';
    ctx.font = 'bold 30px Arial';
    ctx.textAlign = 'center';
    const text = 'ROYAL CORSA  ·  275/35 R20  ·  ';
    const r = w * 0.4;
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < text.length; i++) {
        const a = (i / text.length) * Math.PI + k * Math.PI;
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0, -r);
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
      }
    }
  });
}

export function getDiscTexture() {
  return canvasTex('disc', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b9097';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    for (let r = 40; r < 128; r += 3) {
      ctx.strokeStyle = `rgba(${90 + (r % 7) * 6},${92 + (r % 5) * 6},${98 + (r % 3) * 6},0.6)`;
      ctx.beginPath();
      ctx.arc(cx, cx, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#2b2e33';
    for (let ring = 0; ring < 3; ring++) {
      const rr = 62 + ring * 18;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + ring * 0.12;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#3a3e45';
    ctx.beginPath();
    ctx.arc(cx, cx, 38, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function getGrilleTexture() {
  return canvasTex('grille', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#050506';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3c4048';
    ctx.lineWidth = 2;
    const r = 7;
    for (let y = 0, row = 0; y < h + r; y += r * 1.5, row++) {
      for (let x = row % 2 ? r * 0.87 : 0; x < w + r; x += r * 1.74) {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const px = x + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  }, { repeat: true });
}

/** Fictional brand badge, one per marque. */
export function getBadgeTexture(text, color = '#e62429') {
  return canvasTex(`badge-${text}-${color}`, 256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0b0c0f';
    ctx.beginPath();
    ctx.moveTo(20, 10);
    ctx.lineTo(w - 20, 10);
    ctx.lineTo(w / 2, h - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c9ced6';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 44px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, 62);
  });
}

export function getLightLensTexture() {
  return canvasTex('lens', 256, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d0f13');
    g.addColorStop(1, '#22262d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const x = 30 + i * 46;
      const rg = ctx.createRadialGradient(x, h / 2, 2, x, h / 2, 20);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.35, '#cfe8ff');
      rg.addColorStop(1, 'rgba(40,50,60,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, h / 2, 20, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}
