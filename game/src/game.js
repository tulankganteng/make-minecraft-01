// Skyfall Isles, assembled: one seeded archipelago, a walker with a gravity
// sign, six gems to bring home, and edges that will not hold. This file owns
// the loop, the states, and the rules that connect the pieces.

import { IslandView } from './gl-view.js';
import { Controls } from './controls.js';
import { BlockWalker } from './blockwalker.js';
import { Sparks } from './sparks.js';
import { Soundscape } from './audioscape.js';
import { Screen } from './screen.js';
import { generateArchipelago } from './isles.js';
import { buildChunkMesh } from './mesher.js';
import {
  BUILD_ORDER, BLOCKS, AIR, CLOUDSTONE,
} from './blockbook.js';
import { BODY, GEM_TOTAL, SKYLINE, VOID_LIMITS } from './config.js';
import { stageShot } from './shots.js';

const query = new URLSearchParams(window.location.search);
const shotKind = query.get('shot');
const shotSeed = Number.parseInt(query.get('seed') ?? '', 10);
const shotMode = Boolean(shotKind);

let seed = Number.isFinite(shotSeed) && shotSeed > 0
  ? shotSeed >>> 0
  : ((Math.random() * 1e9) | 0) >>> 0;

const canvas = document.getElementById('world-view');
const view = new IslandView(canvas);
const audio = new Soundscape();
const controls = new Controls(canvas);
const sparks = new Sparks();

let state = 'loading';
let world = null;
let gems = [];
let walker = null;
let islands = [];
let windwells = [];
let spawn = { x: 0.5, y: 24, z: 9.5 };
let stats = { gems: 0, placed: 0, mined: 0, seconds: 0 };
let inventory = {};
let selected = 0;
let meshQueue = [];
let meshTotal = 1;
let meshBuilt = 0;
let autoPlay = false;
let elapsed = 0;
let mineCooldown = 0;
let placeCooldown = 0;
let moteClock = 0;
let windClock = 0;
let sparkleClock = 0;
let crumbleClock = 0;
let startRoll = 0;
let previousKeys = new Set();
let shotFrames = 0;
let shotArmed = false;
let shotTarget = null;
let frameTime = performance.now();

const screen = new Screen({
  onEnter: () => {
    audio.ensure();
    audio.click();
    if (!shotMode) controls.requestLock();
    startPlaying();
  },
  onReseed: () => {
    audio.ensure();
    audio.click();
    if (!shotMode) controls.requestLock();
    const fromRun = state === 'playing' || state === 'paused' || state === 'won' || state === 'lost';
    newSky(randomSeed(), fromRun);
  },
  onAgain: () => {
    audio.ensure();
    audio.click();
    if (!shotMode) controls.requestLock();
    newSky(seed, true);
  },
  onResume: () => {
    if (state !== 'paused') return;
    state = 'playing';
    screen.showPause(false);
    if (!shotMode) controls.requestLock();
  },
});

controls.onLockChange = (locked) => {
  if (!locked && state === 'playing' && !shotMode) pauseGame();
};
controls.onWheel = (direction) => {
  if (state !== 'playing') return;
  selected = (selected + direction + BUILD_ORDER.length) % BUILD_ORDER.length;
  screen.updateBelt(inventory, selected);
  audio.click();
};

function randomSeed() {
  return ((Math.random() * 1e9) | 0) >>> 0;
}

function freshInventory() {
  return {
    [CLOUDSTONE]: Infinity,
    2: 14,
    3: 5,
    4: 9,
    5: 12,
    6: 3,
  };
}

function newSky(nextSeed, playAfterLoad) {
  seed = nextSeed >>> 0;
  const generated = generateArchipelago(seed);
  world = generated.world;
  gems = generated.gems;
  islands = generated.islands;
  windwells = generated.windwells;
  spawn = generated.spawn;
  walker = new BlockWalker(spawn);
  startRoll = 0;
  stats = { gems: 0, placed: 0, mined: 0, seconds: 0 };
  inventory = freshInventory();
  selected = 0;
  sparks.clear();
  previousKeys = new Set();
  mineCooldown = 0;
  placeCooldown = 0;
  shotTarget = null;
  shotFrames = 0;
  shotArmed = false;
  autoPlay = Boolean(playAfterLoad);
  window.__shotReady = false;

  view.clear();
  world.onCrumble = (x, y, z, id) => {
    sparks.blockDust(x + 0.5, y + 0.5, z + 0.5, id, 7);
    crumbleClock -= 1;
    if (crumbleClock <= 0) {
      crumbleClock = 0.35;
      audio.crumble();
    }
  };

  meshQueue = [...world.chunks.values()].filter((chunk) => chunk.filled > 0);
  meshTotal = Math.max(1, meshQueue.length);
  meshBuilt = 0;
  const px = spawn.x;
  const pz = spawn.z;
  meshQueue.sort((a, b) => {
    const da = (a.cx * 16 - px) ** 2 + (a.cz * 16 - pz) ** 2 + (a.cy * 16 - spawn.y) ** 2;
    const db = (b.cx * 16 - px) ** 2 + (b.cz * 16 - pz) ** 2 + (b.cy * 16 - spawn.y) ** 2;
    return da - db;
  });

  screen.buildBelt();
  screen.updateBelt(inventory, selected);
  screen.setSeed(seed);
  screen.setGems(0);
  screen.setGravity(1);
  screen.setFlipAvailable(false);
  screen.setAltitude(spawn.y);
  screen.setObjective('Recover the six sky-gems', '');
  screen.setTagline(`seed ${seed} \u00b7 alt ${Math.round(spawn.y)} \u00b7 0 placed`);
  screen.showTitle(false);
  screen.showHud(false);
  screen.hideEnding();
  screen.showPause(false);
  screen.showLoading(true);
  screen.setLoading(0, 'pulling the first island out of the clouds\u2026');
  state = 'loading';
}

function finishLoading() {
  state = 'title';
  screen.showLoading(false);
  screen.showTitle(true);
  screen.showHud(false);
  if (autoPlay) {
    startPlaying();
  } else if (shotMode) {
    stageShot(shotKind, shotInterface);
  }
}

function startPlaying() {
  audio.ensure();
  audio.startAmbient();
  state = 'playing';
  screen.showTitle(false);
  screen.hideEnding();
  screen.showHud(true);
  screen.showPause(false);
  screen.setGems(stats.gems);
  screen.setGravity(walker.gravitySign);
  screen.updateBelt(inventory, selected);
  screen.setObjective('Recover the six sky-gems', '');
  if (!shotMode) controls.requestLock();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  screen.showPause(true);
  controls.clear();
}

function timeText(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function winGame() {
  if (state === 'won') return;
  state = 'won';
  controls.clear();
  controls.releaseLock();
  audio.win();
  screen.setObjective('All sky-gems recovered', '');
  screen.showEnding({
    kicker: 'ALL SIX SKY-GEMS',
    title: 'The Isles Breathe Again',
    copy: 'The last gem comes home and the archipelago settles \u2014 the Umbra turns its right side up, and the edges hold for one long dawn.',
    stats: [
      { label: 'Sky-gems', value: `${GEM_TOTAL} / ${GEM_TOTAL}` },
      { label: 'Blocks placed', value: String(stats.placed) },
      { label: 'Blocks mined', value: String(stats.mined) },
      { label: 'Time', value: timeText(stats.seconds) },
    ],
    again: 'Climb again',
  });
}

function loseGame(cause) {
  if (state !== 'playing') return;
  state = 'lost';
  controls.clear();
  controls.releaseLock();
  audio.voidFall();
  screen.showEnding({
    kicker: 'THE CLOUDS TAKE YOU',
    title: 'Lost to the Sky',
    failure: true,
    copy: `You fell into ${cause}. The isles keep drifting without you; the next sky is only a breath away.`,
    stats: [
      { label: 'Sky-gems', value: `${stats.gems} / ${GEM_TOTAL}` },
      { label: 'Blocks placed', value: String(stats.placed) },
      { label: 'Blocks mined', value: String(stats.mined) },
      { label: 'Time', value: timeText(stats.seconds) },
    ],
    again: 'Try another fall',
  });
}

function processMeshQueue(budgetMs) {
  const started = performance.now();
  while (meshQueue.length && performance.now() - started < budgetMs) {
    const chunk = meshQueue.shift();
    view.upload(chunk, buildChunkMesh(world, chunk));
    chunk.dirty = false;
    meshBuilt++;
  }
  const progress = meshBuilt / meshTotal;
  screen.setLoading(
    progress,
    progress < 0.35 ? 'pulling the first island out of the clouds\u2026'
      : progress < 0.72 ? 'hanging the upside-down isle\u2026'
        : 'lighting six sky-gems\u2026',
  );
  if (!meshQueue.length) finishLoading();
}

function rebuildDirty(limit) {
  let rebuilt = 0;
  for (const chunk of world.chunks.values()) {
    if (!chunk.dirty) continue;
    view.upload(chunk, buildChunkMesh(world, chunk));
    chunk.dirty = false;
    rebuilt++;
    if (rebuilt >= limit) break;
  }
}

function rebuildEverything() {
  for (const chunk of world.chunks.values()) {
    if (!chunk.dirty) continue;
    view.upload(chunk, buildChunkMesh(world, chunk));
    chunk.dirty = false;
  }
}

function aimedBlock() {
  if (!walker) return null;
  return walker.raycast(world, 6.5);
}

function mineBlock() {
  if (state !== 'playing') return;
  const hit = aimedBlock();
  if (!hit) return;
  world.set(hit.x, hit.y, hit.z, AIR);
  world.exposeAround(hit.x, hit.y, hit.z);
  sparks.blockDust(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, hit.id, 10);
  audio.mine(hit.id);
  stats.mined++;
  if (BLOCKS[hit.id] && BLOCKS[hit.id].builds) {
    inventory[hit.id] = (inventory[hit.id] ?? 0) + 1;
  }
  screen.updateBelt(inventory, selected);
}

function placeBlock() {
  if (state !== 'playing') return;
  const hit = aimedBlock();
  if (!hit) return;
  const id = BUILD_ORDER[selected];
  if (!(inventory[id] > 0)) {
    screen.toast(`No ${BLOCKS[id].name} left \u2014 mine some`);
    return;
  }
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (y <= VOID_LIMITS.below + 1 || y >= VOID_LIMITS.above - 1) return;
  if (world.get(x, y, z) !== AIR) return;

  const body = walker.pos;
  const overlapX = Math.abs(x + 0.5 - body[0]) < BODY.halfWidth + 0.5;
  const overlapY = Math.abs(y + 0.5 - body[1]) < BODY.halfHeight + 0.5;
  const overlapZ = Math.abs(z + 0.5 - body[2]) < BODY.halfWidth + 0.5;
  if (overlapX && overlapY && overlapZ) return;

  world.set(x, y, z, id);
  world.afterPlaced(x, y, z);
  sparks.dust(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].flank, 5, 0.9);
  audio.place(id);
  stats.placed++;
  if (inventory[id] !== Infinity) inventory[id] -= 1;
  screen.updateBelt(inventory, selected);
}

function flipGravity() {
  if (state !== 'playing') return;
  if (!walker.atSkyline()) {
    screen.toast('Gravity only turns inside the skyline band');
    return;
  }
  walker.flipGravity();
  audio.flip();
  screen.setGravity(walker.gravitySign);
  const origin = walker.eye();
  sparks.burst(origin[0], origin[1], origin[2], [0.72, 0.95, 1.0], 30, 5.5, 0.2);
  screen.toast(walker.gravitySign > 0 ? 'Gravity pulls down' : 'Gravity pulls up', 1600);
}

function collectGems() {
  const eye = walker.eye();
  for (const gem of gems) {
    if (gem.taken) continue;
    const dx = gem.x - eye[0];
    const dy = gem.y - eye[1];
    const dz = gem.z - eye[2];
    if (dx * dx + dy * dy + dz * dz > 4.2) continue;
    gem.taken = true;
    stats.gems++;
    screen.setGems(stats.gems);
    audio.gem(stats.gems - 1);
    sparks.burst(gem.x, gem.y, gem.z, gem.color, 38, 6.5, 0.22);
    sparks.glitter(gem.x, gem.y, gem.z, gem.color, 16);
    screen.toast(`Sky-gem ${stats.gems} of ${GEM_TOTAL} \u2014 ${gem.label}`);
    if (stats.gems >= GEM_TOTAL) winGame();
  }
}

function updatePlaying(dt) {
  const fx = {
    onJump: () => audio.jump(),
    onStep: (id) => audio.step(id),
    onWind: (speed) => {
      if (Math.random() < 0.08) audio.wind(speed);
    },
    onVoid: (cause) => loseGame(cause),
  };

  // windwells lift the walker toward the skyline no matter which way down is
  walker.lift = 0;
  for (const well of windwells) {
    const dx = walker.pos[0] - (well.x + 0.5);
    const dz = walker.pos[2] - (well.z + 0.5);
    if (dx * dx + dz * dz > 2.2) continue;
    if (walker.pos[1] < well.top - 1 || walker.pos[1] > SKYLINE.ceiling + 6) continue;
    walker.lift = 58;
    windClock -= dt;
    if (windClock <= 0) {
      windClock = 0.05;
      sparks.windMote(well.x + 0.5, well.top + 0.6, well.z + 0.5, 5.5);
    }
  }

  walker.update(dt, controls, world, fx);
  world.tick(dt);
  collectGems();
  stats.seconds += dt;

  if (state !== 'playing') return;

  const clicks = controls.takeClicks();
  mineCooldown -= dt;
  placeCooldown -= dt;
  if (clicks.mine) { mineBlock(); mineCooldown = 0.22; }
  if (clicks.build) { placeBlock(); placeCooldown = 0.26; }
  if (controls.mining && mineCooldown <= 0) { mineBlock(); mineCooldown = 0.2; }
  if (controls.building && placeCooldown <= 0) { placeBlock(); placeCooldown = 0.24; }

  const gPressed = controls.down('KeyG') && !previousKeys.has('KeyG');
  if (gPressed) flipGravity();

  for (let i = 0; i < BUILD_ORDER.length; i++) {
    const code = 'Digit' + (i + 1);
    if (controls.down(code) && !previousKeys.has(code)) {
      selected = i;
      screen.updateBelt(inventory, selected);
      audio.click();
    }
  }

  if (controls.down('Escape') && !previousKeys.has('Escape')) pauseGame();

  screen.setFlipAvailable(walker.atSkyline());
  screen.setGravity(walker.gravitySign);
  screen.setAltitude(walker.pos[1]);

  // drifting motes inside the skyline band, and near the player everywhere
  moteClock -= dt;
  if (moteClock <= 0) {
    moteClock = 0.075;
    const angle = Math.random() * Math.PI * 2;
    const radius = 4 + Math.random() * 24;
    sparks.mote(
      walker.pos[0] + Math.cos(angle) * radius,
      SKYLINE.floor + Math.random() * (SKYLINE.ceiling - SKYLINE.floor),
      walker.pos[2] + Math.sin(angle) * radius,
    );
  }

  sparkleClock -= dt;
  if (sparkleClock <= 0) {
    sparkleClock = 0.24;
    for (const gem of gems) {
      if (gem.taken) continue;
      const dx = gem.x - walker.pos[0];
      const dz = gem.z - walker.pos[2];
      if (dx * dx + dz * dz < 2400) sparks.glitter(gem.x, gem.y, gem.z, gem.color, 1);
    }
  }

  let nearest = null;
  let nearestDistance = Infinity;
  for (const gem of gems) {
    if (gem.taken) continue;
    const distance = Math.hypot(gem.x - walker.pos[0], gem.y - walker.pos[1], gem.z - walker.pos[2]);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = gem;
    }
  }
  screen.setObjective(
    stats.gems >= GEM_TOTAL ? 'All sky-gems recovered' : 'Recover the six sky-gems',
    nearest ? `${nearest.label} \u00b7 ${Math.round(nearestDistance)} m` : '',
  );
  screen.setTagline(`seed ${seed} \u00b7 alt ${Math.round(walker.pos[1])} \u00b7 ${stats.placed} placed`);

  if (walker.pos[1] < VOID_LIMITS.below) loseGame('the clouds below');
  else if (walker.pos[1] > VOID_LIMITS.above) loseGame('the thin air above');
}

function orbitCamera(time) {
  const angle = 0.85 + (shotMode ? 0.12 : time * 0.045);
  const radius = 64;
  const eye = [
    Math.cos(angle) * radius,
    35 + Math.sin(angle * 1.7) * 3,
    Math.sin(angle) * radius,
  ];
  const target = [0, 23, 0];
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  const horizontal = Math.hypot(dx, dz) || 1;
  return {
    eye,
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, horizontal),
    roll: 0,
  };
}

function currentCamera() {
  if (state === 'title' || state === 'loading') return orbitCamera(elapsed);
  return {
    eye: [walker.pos[0], walker.eyeY, walker.pos[2]],
    yaw: walker.yaw,
    pitch: walker.pitch,
    roll: walker.roll,
  };
}

const shotInterface = {
  get state() { return state; },
  set state(next) { state = next; },
  get world() { return world; },
  get walker() { return walker; },
  get gems() { return gems; },
  get sparks() { return sparks; },
  get screen() { return screen; },
  get stats() { return stats; },
  get seed() { return seed; },
  setState(next) { state = next; },
  setGems(count) {
    stats.gems = count;
    gems.forEach((gem, index) => { gem.taken = index < count; });
    screen.setGems(count);
  },
  pose({ x, y, z, yaw = 0, pitch = 0, roll = 0, gravity = 1 }) {
    walker.pos = [x, y, z];
    walker.vel = [0, 0, 0];
    walker.yaw = yaw;
    walker.pitch = pitch;
    walker.gravitySign = gravity;
    walker.rollTarget = gravity > 0 ? 0 : Math.PI;
    walker.roll = roll;
    walker.onGround = true;
    walker.lift = 0;
  },
  put(x, y, z, id) { world.set(x, y, z, id); },
  crack(x, y, z, seconds) { world.scheduleCrack(x, y, z, seconds); },
  drop(x, y, z, id, options = {}) {
    world.debris.push({
      x, y, z, id,
      vx: options.vx ?? (Math.random() - 0.5) * 1.4,
      vy: options.vy ?? -1.4,
      vz: options.vz ?? (Math.random() - 0.5) * 1.4,
      life: options.life ?? 3.4,
      size: options.size ?? 0.85,
      spin: (Math.random() - 0.5) * 2,
      angle: Math.random() * 6.28,
    });
  },
  mote(x, y, z) { sparks.mote(x, y, z); },
  glitter(x, y, z, color, count) { sparks.glitter(x, y, z, color, count); },
  burst(x, y, z, color, count, power, size) { sparks.burst(x, y, z, color, count, power, size); },
  rebuild() { rebuildEverything(); },
  hideTitle() { screen.showTitle(false); },
  showTitle() { screen.showTitle(true); },
  showHud(on) { screen.showHud(on); },
  hideLoading() { screen.showLoading(false); },
  setTagline(text) { screen.setTagline(text); },
  setObjective(text, nearest) { screen.setObjective(text, nearest); },
  setGravity(sign) { screen.setGravity(sign); },
  toast(text) { screen.toast(text); },
  showEnding(options) { screen.showEnding(options); },
  finishShot() { shotArmed = true; },
};

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - frameTime) / 1000));
  frameTime = now;
  elapsed += dt;

  if (state === 'loading') {
    processMeshQueue(12);
  } else if (state === 'playing') {
    updatePlaying(dt);
    rebuildDirty(4);
  } else if (state === 'won' || state === 'lost') {
    rebuildDirty(2);
  } else if (state === 'paused') {
    rebuildDirty(1);
  }

  if (state === 'title') rebuildDirty(1);
  sparks.update(dt, walker ? walker.gravitySign : 1);

  const camera = currentCamera();
  const target = shotMode && shotTarget
    ? shotTarget
    : (state === 'playing' ? aimedBlock() : null);

  view.draw({
    camera,
    world,
    gems,
    particles: sparks.list,
    target: target ? { x: target.x, y: target.y, z: target.z } : null,
    heldBlockId: state === 'playing' || state === 'paused' ? BUILD_ORDER[selected] : null,
    time: elapsed,
  });

  previousKeys = new Set(controls.keys);

  if (shotMode && shotArmed) {
    shotFrames++;
    if (shotFrames > 6 && !window.__shotReady) window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

window.__skyfall = {
  get state() { return state; },
  controls,
  get world() { return world; },
  get walker() { return walker; },
  get gems() { return gems; },
  get seed() { return seed; },
  get stats() { return stats; },
  get inventory() { return inventory; },
  newSky,
  startPlaying,
  flipGravity,
  islands,
};

newSky(seed, false);
frameTime = performance.now();
requestAnimationFrame(frame);
