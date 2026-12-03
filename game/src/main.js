// Midnight Neon Grand Prix — game loop, states, input, HUD, results and screenshot staging.
// States: menu -> countdown -> racing -> finished. ?shot=start|play|end stages a scene for screenshots.

import { Track } from './track.js';
import { Car, separateCars } from './physics.js';
import { Renderer } from './render.js';
import { EngineAudio } from './audio.js';
import { CARS, TRACKS, TOTAL_LAPS } from './config.js';
import { formatTime, ordinal, clamp } from './rng.js';

const canvas = document.getElementById('game');
const minimap = document.getElementById('minimap');
const hud = document.getElementById('hud');
const menuEl = document.getElementById('menu');
const resultsEl = document.getElementById('results');
const bannerEl = document.getElementById('banner');

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'); // start | play | end | menu
const seed = Number(params.get('seed') || 7);
const autoplay = params.get('autoplay') === '1' || !!shotMode;

let trackIndex = 0;
const trackParam = Number(params.get('track') || 0);
if (trackParam >= 0 && trackParam < TRACKS.length) trackIndex = trackParam;

const renderer = new Renderer(canvas, minimap);
const audio = new EngineAudio();

let track = new Track(TRACKS[trackIndex]);
let cars = [];
let player = null;
let state = 'menu';
let raceClock = 0; // ms since GO
let countdownT = 0;
let lastTs = 0;
let camera = { x: 0, y: 0 };
let bannerUntil = 0;
let bannerText = '';
let resultsShown = false;
let finishDelay = 0;
let raceLog = [];
let bestLapEver = null;

const input = { up: false, down: false, left: false, right: false, drift: false, nitro: false };

function buildCars() {
  cars = CARS.map((def, i) => {
    const car = new Car(def, i, track);
    car.gridSlot = i;
    return car;
  });
  player = cars[0];
  renderer.buildCity(track);
}

function showBanner(text, ms) {
  bannerText = text;
  bannerEl.textContent = text;
  bannerEl.classList.remove('hidden');
  bannerUntil = performance.now() + ms;
}

function hideBanner() { bannerEl.classList.add('hidden'); }

function startRace() {
  buildCars();
  raceClock = 0;
  state = 'countdown';
  countdownT = 0;
  resultsShown = false;
  finishDelay = 0;
  raceLog = [];
  menuEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
  hud.classList.remove('hidden');
  document.getElementById('hud-track').textContent = track.name + '  ·  ' + track.def.lengthKm;
  audio.countdown();
  updateHud();
}

function positions() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
}

function playerPosition() { return positions().indexOf(player) + 1; }

function updateHud() {
  const pos = playerPosition();
  document.getElementById('lap').textContent = Math.min(player.lap, TOTAL_LAPS);
  document.getElementById('pos').textContent = pos;
  document.getElementById('pos-suffix').textContent = ordinal(pos);
  document.getElementById('time').textContent = formatTime(raceClock);
  document.getElementById('best').textContent = player.bestLap == null
    ? 'BEST --:--.--' : 'BEST ' + formatTime(player.bestLap);
  document.getElementById('speed').textContent = Math.round(Math.abs(player.speed) * 0.42);
  document.getElementById('nitro-fill').style.width = Math.round(player.nitro * 100) + '%';
}

function showResults() {
  state = 'finished';
  resultsShown = true;
  audio.stopEngine();
  audio.finishJingle();
  const order = positions();
  const winner = order[0];
  document.getElementById('results-title').textContent =
    winner === player ? 'YOU WIN THE NEON GP!' : winner.def.name + ' WINS THE NEON GP';
  const rows = order.map((car, i) => {
    const gap = car.finishTime == null
      ? 'DNF'
      : (i === 0 ? formatTime(car.finishTime) : '+' + ((car.finishTime - order[0].finishTime) / 1000).toFixed(2) + 's');
    const lapTxt = car.finished ? '' : ' · LAP ' + Math.min(car.lap, TOTAL_LAPS);
    return `<tr class="${car === player ? 'me' : ''}"><td>${i + 1}</td><td>${car.def.name} — ${car.def.fullName}${lapTxt}</td><td class="time">${car.bestLap == null ? '--' : formatTime(car.bestLap)}</td><td class="gap">${gap}</td></tr>`;
  }).join('');
  document.getElementById('results-table').innerHTML =
    '<tr><th>POS</th><th>DRIVER</th><th>BEST LAP</th><th>TIME</th></tr>' + rows;
  resultsEl.classList.remove('hidden');
  hud.classList.add('hidden');
  window.__raceResult = {
    winner: winner.def.name,
    order: order.map((c) => ({ name: c.def.name, time: c.finishTime, bestLap: c.bestLap, finished: c.finished })),
  };
}

function step(dt) {
  // dt in seconds, fixed-step friendly.
  if (state === 'countdown') {
    countdownT += dt;
    const n = 3 - Math.floor(countdownT);
    if (countdownT < 2.1) showBanner(String(Math.max(1, n)), 0);
    else showBanner('GO!', 0);
    if (countdownT >= 2.2) {
      state = 'racing';
      raceClock = 0;
      for (const c of cars) { c.lapStart = 0; }
      hideBanner();
      showBanner('GO!', 900);
    }
    return;
  }
  if (state !== 'racing') return;
  raceClock += dt * 1000;
  // Player: keyboard, or AI autopilot in shot/autoplay mode.
  if (autoplay) player.driveAI(dt, player.dist, raceClock);
  else player.drivePlayer(input, dt);
  for (const car of cars) {
    if (car === player) continue;
    if (!car.finished) car.driveAI(dt, player.dist, raceClock);
    else if (car.speed > 60) car.speed -= car.spec.brake * 0.5 * dt;
  }
  separateCars(cars);
  let finishedNow = false;
  for (const car of cars) {
    const justFinished = car.updateTrack(raceClock);
    if (justFinished) {
      raceLog.push({ name: car.def.name, time: raceClock, lap: car.lap });
      if (car === player) finishedNow = true;
    }
    if (car.scrape) renderer.addParticles(car.x, car.y, 2, '#ffd400', 120, 0.4);
    if (car.drifting && Math.abs(car.speed) > 150 && Math.random() < 0.5) {
      renderer.addParticles(car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, 1, '#94a3b8', 40, 0.7);
    }
  }
  // Lap banners for the player.
  if (player.lap === TOTAL_LAPS && !player._finalShown) {
    player._finalShown = true;
    showBanner('FINAL LAP', 1800);
  } else if (player.lastLapMs != null && player._lastLapShown !== player.lap) {
    player._lastLapShown = player.lap;
    if (player.lap <= TOTAL_LAPS) showBanner('LAP ' + player.lap, 1200);
  }
  if (player.wrongWay) showBanner('WRONG WAY', 0);
  // Player finishes -> short delay, then results (AI keep circulating behind).
  if (finishedNow) finishDelay = 1.4;
  if (finishDelay > 0) {
    finishDelay -= dt;
    if (finishDelay <= 0) showResults();
  }
  // Safety: a 4-minute race always ends with a table.
  if (raceClock > 240000 && !resultsShown) showResults();
  updateHud();
  const speedNorm = clamp(Math.abs(player.speed) / 500, 0, 1);
  audio.update(speedNorm, player.drifting, player.nitroActive, state === 'racing');
}

function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (dt > 0.05) dt = 0.05;
  if (state === 'menu' || state === 'finished') {
    // Idle camera drift over the track so the menu stays alive behind the overlay.
    const p = track.pointAt((ts / 40) % track.length);
    camera.x = p.x; camera.y = p.y;
    if (state === 'menu' && !player) { /* no cars yet */ }
  }
  if (state === 'countdown' || state === 'racing') step(dt);
  renderer.updateParticles(dt);
  if (player && (state === 'countdown' || state === 'racing' || state === 'finished')) {
    camera.x += (player.x - camera.x) * Math.min(1, dt * 4);
    camera.y += (player.y - camera.y) * Math.min(1, dt * 4);
  }
  if (player) {
    renderer.render({ track, cars, player, camera, time: ts / 1000 }, dt);
  }
  if (bannerUntil && ts > bannerUntil) hideBanner();
}

// --- input ---
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
  ShiftLeft: 'nitro', ShiftRight: 'nitro',
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter') {
    audio.ensure();
    if (state === 'menu') startRace();
    else if (state === 'finished') { trackIndex = (trackIndex + 1) % TRACKS.length; track = new Track(TRACKS[trackIndex]); startRace(); }
    return;
  }
  if (e.code === 'KeyR') {
    audio.ensure();
    if (state === 'racing' || state === 'finished' || state === 'countdown') startRace();
    return;
  }
  if (e.code === 'KeyM') { audio.ensure(); audio.setMuted(!audio.muted); return; }
  if (e.code === 'Digit1' || e.code === 'Digit2') {
    if (state === 'menu') {
      trackIndex = Number(e.code.slice(-1)) - 1;
      track = new Track(TRACKS[trackIndex]);
      syncTrackButtons();
    }
    return;
  }
  const k = KEYMAP[e.code];
  if (k) { input[k] = true; audio.ensure(); e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) input[k] = false;
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (state === 'menu') startRace();
});
document.querySelectorAll('.track-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (state !== 'menu') return;
    trackIndex = Number(btn.dataset.track);
    track = new Track(TRACKS[trackIndex]);
    syncTrackButtons();
  });
});

function syncTrackButtons() {
  document.querySelectorAll('.track-btn').forEach((btn) => {
    btn.classList.toggle('selected', Number(btn.dataset.track) === trackIndex);
  });
}

// Car roster chips on the menu.
document.getElementById('car-pick').innerHTML = CARS.map((c) =>
  `<span class="car-chip"><i style="background:${c.color}"></i>${c.name} &middot; ${c.fullName}</span>`).join('');

// --- screenshot staging: deterministic scenes, no input needed ---
function stageShot(kind) {
  startRace();
  const dt = 1 / 60;
  if (kind === 'start') {
    // Grid + countdown "3": run 0.5s of countdown only.
    for (let i = 0; i < 30; i++) step(dt);
    // Force the banner to "3" for the shot.
    showBanner('3', 60000);
  } else if (kind === 'play') {
    // Mid-race, lap 2, field bunched: ~28s of racing.
    for (let i = 0; i < 60 * 30; i++) step(dt);
  } else if (kind === 'end') {
    // Full race to the results table.
    let guard = 0;
    while (state !== 'finished' && guard++ < 60 * 240) step(dt);
    if (state !== 'finished') showResults();
  }
  // One render pass so the frame is complete, then flag readiness.
  const ts = performance.now();
  renderer.render({ track, cars, player, camera: { x: player.x, y: player.y }, time: ts / 1000 }, dt);
  updateHud();
  window.__shotReady = true;
  window.__raceResult = window.__raceResult || {
    positions: positions().map((c) => ({ name: c.def.name, lap: c.lap, dist: Math.round(c.dist), finished: c.finished })),
    raceClock,
  };
}

// Debug / playtest handle: headless checks read this.
window.__game = {
  get state() { return state; },
  get raceClock() { return raceClock; },
  get playerLap() { return player ? player.lap : 0; },
  get playerPosition() { return player ? playerPosition() : 0; },
  positions: () => positions().map((c) => ({ name: c.def.name, lap: c.lap, finished: c.finished, time: c.finishTime })),
  startRace,
  step,
};

buildCars();
syncTrackButtons();
if (shotMode === 'menu') {
  window.__shotReady = true;
} else if (shotMode) {
  stageShot(shotMode);
} else {
  // Menu backdrop: show the track from above with cars on the grid.
  camera.x = track.points[0].x;
  camera.y = track.points[0].y;
}
requestAnimationFrame(frame);
