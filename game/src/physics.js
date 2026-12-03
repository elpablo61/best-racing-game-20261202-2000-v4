// Car physics: arcade handling with drift, nitro, rubber-band AI and lap tracking.
// Every car is measured by total distance travelled along the track centreline,
// which is what decides laps and live positions.

import { clamp, wrapAngle } from './rng.js';
import { HANDLING, TOTAL_LAPS } from './config.js';

export class Car {
  constructor(def, slot, track) {
    this.def = def;
    this.spec = HANDLING[def.profile];
    this.track = track;
    const pose = track.startPose(slot, slot % 2 === 0 ? -26 : 26);
    this.x = pose.x; this.y = pose.y; this.angle = pose.angle;
    this.speed = 0;
    this.dist = pose.dist; // unwrapped distance along track (may be negative at the grid)
    this.startDist = pose.dist; // grid slot: laps are measured from here, not from the line
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.bestLap = null;
    this.lapStart = 0;
    this.lastLapMs = null;
    this.nearestIndex = 0;
    this.nitro = 1; // 0..1 meter
    this.nitroActive = false;
    this.drifting = false;
    this.offTrack = false;
    this.scrape = 0;
    this.smoke = 0;
    this.aiOffset = (slot % 2 === 0 ? -1 : 1) * (14 + (slot * 7) % 22);
    this.aiSkill = 0.94 + ((slot * 37) % 10) / 100; // 0.94..1.03 spread across the field
    this.wrongWay = false;
    this.raceTime = 0;
  }

  reset(track) {
    this.track = track;
    const slot = this.gridSlot;
    const pose = track.startPose(slot, slot % 2 === 0 ? -26 : 26);
    this.x = pose.x; this.y = pose.y; this.angle = pose.angle;
    this.speed = 0; this.dist = pose.dist; this.startDist = pose.dist; this.lap = 1;
    this.finished = false; this.finishTime = null; this.bestLap = null;
    this.lapStart = 0; this.lastLapMs = null; this.nitro = 1;
    this.nitroActive = false; this.drifting = false; this.offTrack = false;
    this.raceTime = 0;
  }

  // --- player input ---
  drivePlayer(input, dt) {
    const s = this.spec;
    const forward = Math.cos(this.angle), right = Math.sin(this.angle);
    let accel = 0;
    if (input.up) accel += s.accel;
    if (input.down) accel -= this.speed > 20 ? s.brake : s.accel * 0.55;
    const grip = this.offTrack ? 0.55 : 1;
    const wantDrift = input.drift && Math.abs(this.speed) > 120;
    this.drifting = wantDrift;
    // Steering: stronger at low speed, weaker flat-out; drift trades grip for angle.
    const steerAuthority = clamp(1 - Math.abs(this.speed) / (s.topSpeed * 1.9), 0.35, 1);
    const steerRate = s.steer * steerAuthority * (wantDrift ? 1.75 : 1) * (this.speed < 0 ? -1 : 1);
    if (input.left) this.angle -= steerRate * dt;
    if (input.right) this.angle += steerRate * dt;
    if (wantDrift) this.speed *= Math.pow(0.55, dt);
    this.speed += accel * dt * grip;
    this.applyNitro(input.nitro, dt);
    this.integrate(dt, grip, wantDrift);
  }

  applyNitro(want, dt) {
    const s = this.spec;
    this.nitroActive = false;
    if (want && this.nitro > 0.02 && this.speed > 60) {
      this.nitro = Math.max(0, this.nitro - dt / 3.2);
      this.speed += s.nitroPower * dt;
      this.nitroActive = true;
    } else if (!want || this.speed <= 60) {
      this.nitro = Math.min(1, this.nitro + dt / 9);
    }
  }

  integrate(dt, grip, drifting) {
    const s = this.spec;
    // Drag + rolling resistance; off-track caps speed hard.
    const drag = 0.12 + Math.abs(this.speed) / (s.topSpeed * 2.6);
    this.speed -= this.speed * drag * dt * (this.offTrack ? 2.4 : 1);
    const max = (this.offTrack ? s.topSpeed * 0.42 : s.topSpeed) + (this.nitroActive ? s.nitroPower * 0.55 : 0);
    this.speed = clamp(this.speed, -s.topSpeed * 0.32, max);
    const slip = drifting ? s.driftGrip : 1;
    const vx = Math.cos(this.angle) * this.speed;
    const vy = Math.sin(this.angle) * this.speed;
    // Drift: velocity lags behind heading, so the car slides sideways.
    this.vx = this.vx == null ? vx : this.vx + (vx - this.vx) * Math.min(1, slip * 9 * dt);
    this.vy = this.vy == null ? vy : this.vy + (vy - this.vy) * Math.min(1, slip * 9 * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (drifting && Math.abs(this.speed) > 150) this.smoke = Math.min(1, this.smoke + dt * 4);
    else this.smoke = Math.max(0, this.smoke - dt * 3);
  }

  // --- AI: follow the racing line, brake for corners, rubber-band to the player ---
  driveAI(dt, playerDist, raceTime) {
    const s = this.spec;
    const look = 90 + Math.abs(this.speed) * 0.55;
    const target = this.track.pointAt(this.dist + look);
    const corner = this.track.cornerAhead(this.dist, 320);
    // Rubber-band: chase when behind the player, ease off when ahead — the field stays close.
    const gap = playerDist - this.dist;
    const band = clamp(gap / 900, -0.09, 0.13);
    let targetSpeed = s.topSpeed * this.aiSkill * (1 + band);
    targetSpeed *= 1 - clamp(corner * 900, 0, 0.42);
    if (this.offTrack) targetSpeed *= 0.45;
    // Steering toward a point ahead on the line, with a per-car lateral offset.
    const nx = -Math.sin(target.angle), ny = Math.cos(target.angle);
    const tx = target.x + nx * this.aiOffset, ty = target.y + ny * this.aiOffset;
    const want = Math.atan2(ty - this.y, tx - this.x);
    const diff = wrapAngle(want - this.angle);
    const steerRate = s.steer * clamp(1 - Math.abs(this.speed) / (s.topSpeed * 1.9), 0.35, 1);
    this.angle += clamp(diff, -steerRate * dt, steerRate * dt);
    this.drifting = Math.abs(diff) > 0.55 && Math.abs(this.speed) > 200;
    if (this.speed < targetSpeed) this.speed += s.accel * dt * (this.offTrack ? 0.55 : 1);
    else this.speed -= s.brake * 0.6 * dt;
    const wantNitro = corner < 0.12 && gap > 120 && this.nitro > 0.3 && this.speed > 200;
    this.applyNitro(wantNitro, dt);
    this.integrate(dt, this.offTrack ? 0.55 : 1, this.drifting);
  }

  // Track position, walls, laps. Returns true when this car just finished the race.
  updateTrack(clockMs) {
    const near = this.track.nearest(this.x, this.y, this.nearestIndex);
    this.nearestIndex = near.index;
    this.offTrack = Math.abs(near.lateral) > this.track.halfWidth;
    this.scrape = 0;
    // Soft wall: beyond the barrier the car is pushed back and scrubbed of speed.
    const wallAt = this.track.halfWidth + 26;
    if (Math.abs(near.lateral) > wallAt) {
      const over = Math.abs(near.lateral) - wallAt;
      const sign = near.lateral > 0 ? 1 : -1;
      const p = near.point;
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      this.x -= nx * sign * over;
      this.y -= ny * sign * over;
      this.speed *= 0.82;
      this.scrape = 1;
    }
    // Unwrap distance along the centreline.
    let delta = near.dist - (this.lastNearDist ?? near.dist);
    if (delta > this.track.length / 2) delta -= this.track.length;
    if (delta < -this.track.length / 2) delta += this.track.length;
    this.lastNearDist = near.dist;
    this.dist += delta;
    this.wrongWay = delta < -1 && Math.abs(this.speed) > 40;
    // Lap counting: laps are measured from the car's grid slot, so crossing the
    // start line at the green light still counts as lap 1, not lap 2.
    const raced = this.dist - this.startDist;
    const lap = Math.floor(raced / this.track.length) + 1;
    if (lap > this.lap && !this.finished) {
      this.lastLapMs = clockMs - this.lapStart;
      if (this.bestLap == null || this.lastLapMs < this.bestLap) this.bestLap = this.lastLapMs;
      this.lapStart = clockMs;
      this.lap = Math.min(lap, TOTAL_LAPS + 1);
      if (this.lap > TOTAL_LAPS) {
        this.finished = true;
        this.finishTime = clockMs;
        return true;
      }
    }
    return false;
  }
}

// Gentle circle repulsion so cars cannot drive through each other.
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = 44;
      if (d2 < min * min && d2 > 0.01) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = a.speed * 0.94 + avg * 0.06;
        b.speed = b.speed * 0.94 + avg * 0.06;
      }
    }
  }
}
