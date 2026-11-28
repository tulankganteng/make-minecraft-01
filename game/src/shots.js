// Screenshot staging. `?shot=start|play|build|end&seed=N` builds a composed
// scene from the game's own rules and sets window.__shotReady once it has been
// rendered, so the four screenshots are real frames of the game itself.
// Everything here runs through the same world, walker and HUD as normal play.

import {
  CLOUDSTONE, EMBERWOOD, LEAFPUFF, MOSSROCK, SKYGOLD, VOIDGLASS,
} from './blockbook.js';
import { BODY } from './config.js';

const HALF = BODY.halfHeight;

function highestBlock(world, x, z, from = 34, to = 0) {
  for (let y = from; y >= to; y--) if (world.solid(x, y, z)) return y;
  return null;
}

function lowestBlock(world, x, z, from = 38, to = 70) {
  for (let y = from; y <= to; y++) if (world.solid(x, y, z)) return y;
  return null;
}

function clearAir(world, x0, x1, y0, y1, z0, z1) {
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) world.set(x, y, z, 0);
    }
  }
}

function lookAngle(eye, target) {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz) || 1),
  };
}

function stageStart(game) {
  game.hideLoading();
  game.showTitle();
  game.showHud(false);
  game.setState('title');
  game.finishShot();
}

function stagePlay(game) {
  const { world, gems } = game;
  game.hideLoading();
  game.hideTitle();
  game.showHud(true);
  game.setState('playing');

  const x = 9.5;
  const z = 5.5;
  const ceiling = lowestBlock(world, 9, 5) ?? 46;

  // A pocket of air under the ceiling, a hand-built shelf of cloudstone along
  // the old root line, and gold where the shelf meets the island.
  clearAir(world, 4, 16, ceiling - 5, ceiling - 1, -6, 8);
  for (let bz = -2; bz <= 7; bz++) {
    const bx = 10 + Math.round(Math.sin(bz * 0.5) * 1.3);
    game.put(bx, ceiling, bz, bz % 4 === 0 ? MOSSROCK : CLOUDSTONE);
    if (bz % 3 === 0) game.put(bx + 1, ceiling, bz, CLOUDSTONE);
  }
  game.put(9, ceiling, -2, SKYGOLD);
  game.put(12, ceiling, 3, SKYGOLD);

  // A grove of upside-down growth around the gem, and roots at the near rim.
  const grove = [[0, -7], [6, -8], [1, -2], [7, -1], [11, -5]];
  for (const [bx, bz] of grove) {
    const length = 2 + ((bx + bz + 12) % 2);
    for (let step = 1; step <= length; step++) {
      game.put(bx, ceiling - step, bz, step === length ? LEAFPUFF : EMBERWOOD);
    }
  }
  game.put(5, ceiling - 1, -6, SKYGOLD);
  game.put(12, ceiling - 1, -3, SKYGOLD);
  for (let bx = 4; bx <= 16; bx++) {
    if (bx % 2) continue;
    game.put(bx, ceiling - 1, 8, LEAFPUFF);
  }

  game.crack(9, ceiling, 1, 2.2);
  game.crack(11, ceiling, 5, 2.4);
  game.crack(10, ceiling, 6, 2.7);
  game.crack(12, ceiling, 7, 2.9);
  game.crack(13, ceiling, 4, 3.2);

  // Debris already on its way to the clouds.
  const falling = [CLOUDSTONE, CLOUDSTONE, SKYGOLD, VOIDGLASS];
  for (let i = 0; i < 18; i++) {
    game.drop(2 + (i % 9) * 1.1, ceiling - 2 - (i % 5) * 0.8, -6 + (i % 6) * 1.2,
      falling[i % falling.length], {
        vx: (i % 3) - 1, vy: -1.2 - (i % 3) * 0.6, vz: 0.3, life: 3.2 + (i % 4) * 0.5,
      });
  }
  for (let i = 0; i < 24; i++) {
    game.mote(-2 + (i % 14), ceiling - 1 - (i % 5) * 0.5, -12 + (i % 16));
  }

  const gem = gems.find((candidate) => candidate.key === 'umbra') || gems[0];
  const eyeY = ceiling - HALF - 0.02 - BODY.eyeHeight;
  const eye = [x, eyeY, z];
  const angle = lookAngle(eye, [gem.x, gem.y, gem.z]);

  game.pose({
    x, y: ceiling - HALF - 0.02, z,
    yaw: angle.yaw, pitch: Math.max(-0.1, Math.min(0.05, angle.pitch)),
    roll: Math.PI, gravity: -1,
  });
  game.setGems(3);
  game.stats.placed = 11;
  game.stats.mined = 24;
  game.stats.seconds = 3 * 60 + 12;
  game.setGravity(-1);
  game.setObjective('Recover the six sky-gems', 'Umbra Gem \u00b7 26 m');
  game.setTagline('seed ' + game.seed + ' \u00b7 GRAVITY UP \u00b7 11 placed');

  game.rebuild();
  game.finishShot();
}

function stageBuild(game) {
  const { world } = game;
  game.hideLoading();
  game.hideTitle();
  game.showHud(true);
  game.setState('playing');

  const base = highestBlock(world, -20, 8) ?? 20;
  clearAir(world, -22, -11, base + 1, base + 4, 6, 10);

  // Rebuild the broken causeway outward from the west rim, with two new gaps
  // and a temporary span of blocks already warning of the fall.
  for (let bx = -21; bx <= -12; bx++) {
    for (let bz = 8; bz <= 9; bz++) {
      if (bx === -18 || bx === -15) continue;
      game.put(bx, base, bz, CLOUDSTONE);
    }
  }
  game.put(-16, base, 7, VOIDGLASS);
  game.put(-16, base + 1, 7, SKYGOLD);
  game.put(-13, base, 7, LEAFPUFF);
  game.put(-19, base, 7, EMBERWOOD);
  game.crack(-20, base, 9, 2.2);
  game.crack(-19, base, 8, 2.6);
  game.crack(-14, base, 9, 2.9);
  game.crack(-13, base, 8, 3.3);

  for (let i = 0; i < 14; i++) {
    game.drop(-21 + (i % 7) * 1.1, base - 1 - (i % 3), 7 + (i % 4),
      i % 3 === 0 ? SKYGOLD : CLOUDSTONE, { vy: -1.1, life: 3.2 });
  }

  const x = -21.5;
  const z = 8.6;
  const eye = [x, base + 1 + HALF + BODY.eyeHeight, z];
  const angle = lookAngle(eye, [0, base + 5, 0]);

  game.pose({
    x, y: base + 1 + HALF + 0.02, z,
    yaw: angle.yaw - 0.18, pitch: Math.max(-0.06, angle.pitch),
    gravity: 1,
  });
  game.setGems(4);
  game.stats.placed = 18;
  game.stats.mined = 47;
  game.stats.seconds = 5 * 60 + 41;
  game.setGravity(1);
  game.setObjective('Recover the six sky-gems', 'Hearthlight Gem \u00b7 22 m');
  game.setTagline('seed ' + game.seed + ' \u00b7 alt ' + Math.round(base + 1) + ' \u00b7 18 placed');

  game.rebuild();
  game.finishShot();
}

function stageEnd(game) {
  game.hideLoading();
  game.hideTitle();
  game.showHud(false);
  game.setState('won');

  const ground = highestBlock(game.world, -3, 11) ?? 20;
  const eye = [-3.0, ground + 1 + HALF + BODY.eyeHeight, 11.5];
  const angle = lookAngle(eye, [3, ground + 14, -8]);

  game.pose({
    x: -3.0, y: ground + 1 + HALF + 0.03, z: 11.5,
    yaw: angle.yaw, pitch: Math.min(0.62, angle.pitch),
    gravity: 1,
  });
  game.setGems(6);
  game.stats.placed = 63;
  game.stats.mined = 118;
  game.stats.seconds = 7 * 60 + 24;

  game.showEnding({
    kicker: 'ALL SIX SKY-GEMS',
    title: 'The Isles Breathe Again',
    copy: 'The last gem comes home and the archipelago settles \u2014 the Umbra turns its right side up, and the edges hold for one long dawn.',
    stats: [
      { label: 'Sky-gems', value: '6 / 6' },
      { label: 'Blocks placed', value: '63' },
      { label: 'Blocks mined', value: '118' },
      { label: 'Time', value: '7:24' },
    ],
    again: 'Climb again',
  });

  game.rebuild();
  game.finishShot();
}

export function stageShot(kind, game) {
  // Keep the staging still while the screenshot is taken; the blocks shown
  // cracking are genuinely on their decay timers in normal play.
  game.world.freezeDecay = true;
  try {
    if (kind === 'start') stageStart(game);
    else if (kind === 'play') stagePlay(game);
    else if (kind === 'build') stageBuild(game);
    else if (kind === 'end') stageEnd(game);
    else stageStart(game);
  } catch (error) {
    console.error('shot staging failed', error);
    stageStart(game);
  }
}
