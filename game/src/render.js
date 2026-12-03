// Canvas renderer: neon night city, wet asphalt, glowing cars, particles and minimap.
// Camera follows the player and rotates so the player always points up.

import { clamp, mulberry32 } from './rng.js';

export class Renderer {
  constructor(canvas, minimapCanvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = minimapCanvas;
    this.mapCtx = minimapCanvas.getContext('2d');
    this.particles = [];
    this.camZoom = 0.62;
    this.buildings = [];
    this.rain = [];
    const rng = mulberry32(1337);
    for (let i = 0; i < 160; i++) {
      this.rain.push({ x: rng() * 2400, y: rng() * 1700, s: 0.5 + rng() });
    }
  }

  // City blocks: deterministic per track, placed away from the road.
  buildCity(track) {
    const rng = mulberry32(track.def.name.length * 7919 + 42);
    this.buildings = [];
    const b = track.bounds;
    for (let gx = b.minX + 60; gx < b.maxX; gx += 170) {
      for (let gy = b.minY + 60; gy < b.maxY; gy += 170) {
        const cx = gx + 85, cy = gy + 85;
        const near = track.nearest(cx, cy, 0);
        if (Math.abs(near.lateral) < track.halfWidth + 130) continue;
        const w = 90 + rng() * 60, h = 90 + rng() * 60;
        const hue = [190, 280, 320, 45, 160][Math.floor(rng() * 5)];
        const windows = [];
        const cols = Math.floor(w / 22), rows = Math.floor(h / 26);
        for (let i = 0; i < cols * rows; i++) {
          if (rng() < 0.42) windows.push(i);
        }
        this.buildings.push({ x: cx - w / 2, y: cy - h / 2, w, h, hue, windows, cols, rows, glow: 0.5 + rng() * 0.5 });
      }
    }
  }

  addParticles(x, y, n, color, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: life * (0.5 + Math.random() * 0.5), maxLife: life,
        color, size: 2 + Math.random() * 3.5,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.2, dt); p.vy *= Math.pow(0.2, dt);
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  render(state, dt) {
    const { track, cars, player, camera, time } = state;
    const ctx = this.ctx;
    const W = this.cv.width, H = this.cv.height;
    ctx.save();
    ctx.fillStyle = '#070418';
    ctx.fillRect(0, 0, W, H);

    // Camera: centre on the player, rotate so the player points up, zoom out with speed.
    const targetZoom = 0.62 - clamp(Math.abs(player.speed) / 1400, 0, 0.22);
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dt * 2);
    ctx.translate(W / 2, H / 2);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.rotate(-(player.angle + Math.PI / 2));
    ctx.translate(-camera.x, -camera.y);

    this.drawCity(ctx, track, camera);
    this.drawRoad(ctx, track);
    this.drawStartLine(ctx, track);
    for (const car of cars) this.drawCar(ctx, car, time);
    this.drawParticles(ctx);
    this.drawRain(ctx, camera, time);
    ctx.restore();
    this.drawMinimap(track, cars, player);
  }

  drawCity(ctx, track, camera) {
    const b = track.bounds;
    // Ground: dark blue-black city floor with a faint grid of streets.
    ctx.fillStyle = '#0a0618';
    ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    ctx.strokeStyle = 'rgba(80, 60, 160, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = b.minX; x <= b.maxX; x += 170) { ctx.moveTo(x, b.minY); ctx.lineTo(x, b.maxY); }
    for (let y = b.minY; y <= b.maxY; y += 170) { ctx.moveTo(b.minX, y); ctx.lineTo(b.maxX, y); }
    ctx.stroke();
    // Buildings: dark slabs with lit neon windows.
    for (const bd of this.buildings) {
      if (bd.x > camera.x + 1400 || bd.x + bd.w < camera.x - 1400) continue;
      if (bd.y > camera.y + 1000 || bd.y + bd.h < camera.y - 1000) continue;
      ctx.fillStyle = '#0d0a24';
      ctx.fillRect(bd.x, bd.y, bd.w, bd.h);
      ctx.strokeStyle = `hsla(${bd.hue}, 90%, 60%, ${0.25 * bd.glow})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(bd.x, bd.y, bd.w, bd.h);
      ctx.fillStyle = `hsla(${bd.hue}, 100%, 72%, ${0.75 * bd.glow})`;
      for (const wi of bd.windows) {
        const col = wi % bd.cols, row = Math.floor(wi / bd.cols);
        ctx.fillRect(bd.x + 8 + col * 22, bd.y + 8 + row * 26, 10, 13);
      }
    }
  }

  drawRoad(ctx, track) {
    const pts = track.points;
    // Outer neon glow edge.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.lineWidth = track.halfWidth * 2 + 16;
    ctx.stroke();
    // Wet asphalt.
    ctx.strokeStyle = '#171226';
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    // Neon edge lines (magenta outside, cyan inside).
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
    ctx.lineWidth = track.halfWidth * 2 - 8;
    ctx.stroke();
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = '#171226';
    ctx.lineWidth = track.halfWidth * 2 - 16;
    ctx.stroke();
    // Centre dashes.
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 212, 0, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawStartLine(ctx, track) {
    const p = track.pointAt(0);
    const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
    const hw = track.halfWidth - 4;
    const sq = 11;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    for (let r = -hw; r < hw; r += sq) {
      for (let c = 0; c < 2; c++) {
        const even = (Math.floor(r / sq) + c) % 2 === 0;
        ctx.fillStyle = even ? '#f8fafc' : '#0f172a';
        ctx.fillRect(r, c * sq - sq, sq, sq);
      }
    }
    ctx.restore();
  }

  drawCar(ctx, car, time) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const w = 46, h = 24;
    // Headlight beams + underglow.
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = car.def.color;
    ctx.shadowColor = car.def.color;
    ctx.shadowBlur = 26;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    const grad = ctx.createLinearGradient(0, -h, 0, h);
    grad.addColorStop(0, '#ffe9a8');
    grad.addColorStop(0.35, '#fff8d0');
    grad.addColorStop(1, '#fff8d0');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(w / 2 + 52, -9);
    ctx.lineTo(w / 2 + 52, 9);
    ctx.lineTo(w / 2, 4);
    ctx.lineTo(w / 2, -4);
    ctx.closePath();
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Body: rounded wedge with a distinct silhouette per car.
    ctx.fillStyle = car.def.dark;
    ctx.strokeStyle = car.def.color;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = car.def.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2 - 8, -h / 2);
    ctx.lineTo(-w / 2 + 6, -h / 2);
    ctx.lineTo(-w / 2, -h / 2 + 5);
    ctx.lineTo(-w / 2, h / 2 - 5);
    ctx.lineTo(-w / 2 + 6, h / 2);
    ctx.lineTo(w / 2 - 8, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Cabin + roof stripe.
    ctx.fillStyle = 'rgba(10, 10, 30, 0.9)';
    ctx.fillRect(-6, -h / 2 + 4, 16, h - 8);
    ctx.fillStyle = car.def.color;
    ctx.fillRect(-w / 2 + 2, -3, 10, 6);
    // Headlights / taillights.
    ctx.fillStyle = '#fffbe8';
    ctx.fillRect(w / 2 - 3, -h / 2 + 2, 3, 5);
    ctx.fillRect(w / 2 - 3, h / 2 - 7, 3, 5);
    ctx.fillStyle = '#ff2244';
    ctx.fillRect(-w / 2, -h / 2 + 2, 3, 5);
    ctx.fillRect(-w / 2, h / 2 - 7, 3, 5);
    // Nitro flame.
    if (car.nitroActive) {
      const f = 14 + Math.sin(time * 40) * 6;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -7);
      ctx.lineTo(-w / 2 - f, 0);
      ctx.lineTo(-w / 2, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fdba74';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -4);
      ctx.lineTo(-w / 2 - f * 0.6, 0);
      ctx.lineTo(-w / 2, 4);
      ctx.closePath();
      ctx.fill();
    }
    // Drift smoke puffs at the rear wheels.
    if (car.smoke > 0.15) {
      ctx.globalAlpha = car.smoke * 0.5;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(-w / 2 - 4, -h / 2, 7, 0, Math.PI * 2);
      ctx.arc(-w / 2 - 8, h / 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Name tag above the car (small, off the road line).
    ctx.save();
    ctx.translate(car.x, car.y - 34);
    ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(5,3,18,0.7)';
    const tw = ctx.measureText(car.def.name).width + 10;
    ctx.fillRect(-tw / 2, -11, tw, 16);
    ctx.fillStyle = car.def.color;
    ctx.fillText(car.def.name, 0, 2);
    ctx.restore();
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawRain(ctx, camera, time) {
    ctx.strokeStyle = 'rgba(160, 200, 255, 0.13)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const r of this.rain) {
      const rx = camera.x + ((r.x - camera.x + time * 60 * r.s) % 2400 + 2400) % 2400 - 1200;
      const ry = camera.y + ((r.y - camera.y + time * 260 * r.s) % 1700 + 1700) % 1700 - 850;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 3, ry + 12);
    }
    ctx.stroke();
  }

  drawMinimap(track, cars, player) {
    const ctx = this.mapCtx;
    const W = this.map.width, H = this.map.height;
    ctx.clearRect(0, 0, W, H);
    const b = track.bounds;
    const sx = (W - 16) / (b.maxX - b.minX);
    const sy = (H - 16) / (b.maxY - b.minY);
    const s = Math.min(sx, sy);
    const ox = (W - (b.maxX - b.minX) * s) / 2;
    const oy = (H - (b.maxY - b.minY) * s) / 2;
    const px = (x) => ox + (x - b.minX) * s;
    const py = (y) => oy + (y - b.minY) * s;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.points.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y))));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,229,255,0.75)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#171226';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const car of cars) {
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), car === player ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === player) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
}
