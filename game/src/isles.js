// Generates one seeded archipelago: a hearth island to wake on, smaller isles
// around it, a tall needle, a glass vault, and the Umbra — a whole island that
// hangs upside down overhead with the last gem beneath it. Structures are
// placed against the surface they actually find, so seeds stay walkable.

import {
  AIR, CLOUDSTONE, EMBERWOOD, LEAFPUFF, MOSSROCK, SKYGOLD, VOIDGLASS,
} from './blockbook.js';
import { BODY, SKYLINE } from './config.js';
import { makeRandom, valueNoise } from './random.js';
import { SkyWorld } from './voxel-world.js';

const TAU = Math.PI * 2;

const ISLAND_PLAN = [
  { key: 'hearth', name: 'Hearthlight', x: 0, z: 0, cap: 20, radius: 15, depth: 18, core: 9.2, mossy: true },
  { key: 'sundial', name: 'Ambersill', x: -27, z: 13, cap: 18, radius: 7.6, depth: 13, core: 4.4, mossy: true },
  { key: 'ember', name: 'Cinder Grove', x: 25, z: -15, cap: 17, radius: 8.6, depth: 15, core: 5.1, mossy: true },
  { key: 'vault', name: 'Glass Vault', x: -27, z: -25, cap: 16, radius: 9.2, depth: 14, core: 5.6, mossy: true },
  { key: 'needle', name: 'The Needle', x: 33, z: 23, cap: 27, radius: 4.6, depth: 26, core: 2.4, mossy: true },
];

const CEILING_PLAN = {
  key: 'umbra', name: 'Umbra', x: 3, z: -5, cap: 46, radius: 21, depth: 16, core: 13.5, mossy: true, dir: -1,
};

const SMALL_PLAN = [
  { key: 'step-a', name: 'Petal Step', x: -16, z: 7, cap: 19, radius: 2.8, depth: 7, core: 1.7, mossy: true },
  { key: 'step-b', name: 'Reed Step', x: 12, z: -7, cap: 18, radius: 3.1, depth: 8, core: 1.8, mossy: true },
  { key: 'step-c', name: 'High Step', x: 21, z: 12, cap: 22, radius: 2.7, depth: 9, core: 1.6, mossy: true },
  { key: 'step-d', name: 'West Step', x: -16, z: -13, cap: 17, radius: 3.2, depth: 8, core: 1.9, mossy: true },
  { key: 'step-e', name: 'Gull Step', x: 8, z: 19, cap: 23, radius: 2.6, depth: 10, core: 1.6, mossy: true },
  { key: 'step-f', name: 'Low Step', x: -9, z: -22, cap: 15, radius: 3.0, depth: 8, core: 1.8, mossy: false },
];

const FAR_PLAN = [
  { key: 'far-a', name: 'Drift Wisp', x: 68, z: -14, cap: 25, radius: 7.5, depth: 13, core: 3.6, mossy: false },
  { key: 'far-b', name: 'Low Wisp', x: -64, z: 32, cap: 11, radius: 6.5, depth: 11, core: 3.1, mossy: true },
  { key: 'far-c', name: 'Long Wisp', x: 12, z: -66, cap: 21, radius: 8.5, depth: 15, core: 4.2, mossy: false },
  { key: 'far-d', name: 'High Wisp', x: -50, z: -58, cap: 19, radius: 4.8, depth: 10, core: 2.4, mossy: true },
  { key: 'far-e', name: 'Side Wisp', x: 60, z: 50, cap: 14, radius: 5.4, depth: 9, core: 2.6, mossy: true },
  { key: 'far-f', name: 'Crown Wisp', x: 0, z: 72, cap: 33, radius: 6.2, depth: 11, core: 3.1, mossy: true },
  { key: 'far-g', name: 'Far Wisp', x: -72, z: -4, cap: 29, radius: 5.2, depth: 10, core: 2.5, mossy: false },
];

function circleShape(rand, radius) {
  const phaseA = rand() * TAU;
  const phaseB = rand() * TAU;
  const ampA = 0.07 + rand() * 0.08;
  const ampB = 0.02 + rand() * 0.05;
  return (angle) => radius * (1 + ampA * Math.sin(3 * angle + phaseA) + ampB * Math.sin(5 * angle + phaseB));
}

function raiseIsland(world, rand, plan) {
  const dir = plan.dir ?? 1;
  const edgeAt = circleShape(rand, plan.radius);
  const reach = Math.ceil(plan.radius * 1.35);
  const low = dir > 0 ? plan.cap - plan.depth - 8 : plan.cap - 8;
  const high = dir > 0 ? plan.cap + 8 : plan.cap + plan.depth + 8;

  if (plan.core > 0) {
    world.addCore({
      x: plan.x, z: plan.z, coreRadius: plan.core,
      radius: plan.radius + 0.5, low, high, dir,
    });
  }

  const veins = [];
  const veinCount = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < veinCount; i++) {
    const a = rand() * TAU;
    const r = rand() * plan.radius * 0.7;
    veins.push([
      plan.x + Math.cos(a) * r,
      plan.cap + (dir > 0 ? -1 : 1) * (3 + rand() * plan.depth * 0.6),
      plan.z + Math.sin(a) * r,
    ]);
  }

  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      const angle = Math.atan2(dz, dx);
      const edge = edgeAt(angle);
      const dist = Math.hypot(dx, dz);
      if (dist > edge) continue;
      const t = Math.min(1, dist / edge);
      const tapering = Math.pow(1 - Math.pow(t, 2.1), 0.62);
      const span = Math.max(1, Math.round(plan.depth * tapering));
      const bump = Math.round((valueNoise((plan.x + dx) * 0.35, (plan.z + dz) * 0.35) - 0.5) * 2.2 * (1 - t));

      const crown = plan.cap + bump;
      for (let layer = 0; layer < span; layer++) {
        const y = dir > 0 ? crown - layer : crown + layer;
        let id = CLOUDSTONE;

        if (layer === 0) id = plan.mossy ? MOSSROCK : CLOUDSTONE;
        else if (layer === 1 && plan.mossy && rand() < 0.42) id = MOSSROCK;
        else if (layer > span * 0.58 && rand() < 0.14) id = VOIDGLASS;
        else if (rand() < 0.012) id = SKYGOLD;

        for (let v = 0; v < veins.length; v++) {
          const vein = veins[v];
          const ex = plan.x + dx - vein[0];
          const ey = y - vein[1];
          const ez = plan.z + dz - vein[2];
          if (ex * ex + ey * ey + ez * ez < 2.8) { id = SKYGOLD; break; }
        }
        world.set(plan.x + dx, y, plan.z + dz, id);
      }
    }
  }

  return { ...plan, dir, edgeAt };
}

function surfaceY(world, x, z, from, to) {
  const start = Math.round(from);
  const end = Math.round(to);
  for (let y = start; y >= end; y--) if (world.solid(x, y, z)) return y;
  return null;
}

function ceilingY(world, x, z, from, to) {
  for (let y = from; y <= to; y++) if (world.solid(x, y, z)) return y;
  return null;
}

function carveBall(world, cx, cy, cz, radius) {
  const r = Math.ceil(radius);
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
        world.set(cx + dx, cy + dy, cz + dz, AIR);
      }
    }
  }
}

function clearColumn(world, x, y, z, height) {
  for (let i = 0; i < height; i++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) world.set(x + dx, y + i, z + dz, AIR);
    }
  }
}

function plantTree(world, rand, x, y, z) {
  const trunk = 2 + Math.floor(rand() * 3);
  world.set(x, y, z, MOSSROCK);
  for (let i = 1; i <= trunk; i++) world.set(x, y + i, z, EMBERWOOD);
  const top = y + trunk + 1;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (Math.abs(dx) + Math.abs(dz) === 2 && rand() < 0.4) continue;
      world.set(x + dx, top, z + dz, LEAFPUFF);
    }
  }
  world.set(x, top, z, LEAFPUFF);
  world.set(x, top + 1, z, LEAFPUFF);
  if (rand() < 0.5) world.set(x + 1, top + 1, z, LEAFPUFF);
}

// Hanging growth for the ceiling isle: roots and lanterns point at the clouds.
function hangUnder(world, rand, plan) {
  const spots = 20 + Math.floor(plan.radius);
  for (let i = 0; i < spots; i++) {
    const angle = rand() * TAU;
    const r = rand() * plan.radius * 0.86;
    const x = Math.round(plan.x + Math.cos(angle) * r);
    const z = Math.round(plan.z + Math.sin(angle) * r);
    const y = ceilingY(world, x, z, plan.cap - 3, plan.cap + 6);
    if (y === null) continue;
    if (rand() < 0.34) {
      const length = 1 + Math.floor(rand() * 3);
      for (let h = 1; h <= length; h++) {
        world.set(x, y - h, z, h === length ? LEAFPUFF : EMBERWOOD);
      }
    } else if (rand() < 0.3) {
      world.set(x, y - 1, z, SKYGOLD);
    }
  }
}

function scatterGroundCover(world, rand, plan) {
  const tries = 10 + Math.floor(plan.radius * 2.4);
  for (let i = 0; i < tries; i++) {
    const angle = rand() * TAU;
    const r = rand() * plan.radius * 0.72;
    const x = Math.round(plan.x + Math.cos(angle) * r);
    const z = Math.round(plan.z + Math.sin(angle) * r);
    const y = surfaceY(world, x, z, plan.cap + 3, plan.cap - 3);
    if (y === null) continue;
    const ground = world.get(x, y, z);
    if (ground !== MOSSROCK) continue;
    if (world.get(x, y + 1, z) !== AIR) continue;
    if (rand() < 0.55) world.set(x, y + 1, z, LEAFPUFF);
    else if (rand() < 0.4) world.set(x, y + 1, z, SKYGOLD);
  }
}

function buildShrine(world, x, z, baseY) {
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) world.set(x + dx, baseY, z + dz, MOSSROCK);
    }
  }
  const corners = [[-2, -2], [2, -2], [-2, 2], [2, 2]];
  for (let i = 0; i < corners.length; i++) {
    const [px, pz] = corners[i];
    for (let y = 1; y <= 3; y++) world.set(x + px, baseY + y, z + pz, CLOUDSTONE);
    world.set(x + px, baseY + 4, z + pz, SKYGOLD);
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (Math.abs(dx) + Math.abs(dz) === 1) world.set(x + dx, baseY + 1, z + dz, VOIDGLASS);
    }
  }
}

function buildVault(world, x, z, baseY) {
  const radius = 4;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dy = 0; dy <= 4; dy++) {
        const dist = Math.hypot(dx, dz);
        const shell = Math.abs(dist - radius) < 1.1 || dy === 0 || dy === 4;
        if (!shell) continue;
        if (dy === 0 && dist < radius) continue;
        world.set(x + dx, baseY + dy, z + dz, VOIDGLASS);
      }
    }
  }
  for (let dy = 1; dy <= 3; dy++) {
    const gap = baseY + dy;
    world.set(x, gap, z + radius, AIR);
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      world.set(x + dx, baseY + 1, z + dz, SKYGOLD);
    }
  }
  world.set(x, baseY + 4, z, AIR);
}

function buildSpireStair(world, cx, cz, baseY, steps, radius) {
  for (let i = 0; i < steps; i++) {
    const angle = 0.7 + i * 0.58;
    const x = Math.round(cx + Math.cos(angle) * radius);
    const z = Math.round(cz + Math.sin(angle) * radius);
    const y = baseY + i;
    world.set(x, y, z, CLOUDSTONE);
    world.set(x, y, z + 1, CLOUDSTONE);
    world.set(x + 1, y, z, CLOUDSTONE);
  }
}

function buildNeedleCrown(world, plan) {
  for (let i = 0; i < 5; i++) {
    const y = plan.cap + 1 + i;
    const r = 2.4 - i * 0.35;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.hypot(dx, dz) > r) continue;
        world.set(plan.x + dx, y, plan.z + dz, i === 4 ? MOSSROCK : CLOUDSTONE);
      }
    }
  }
  world.set(plan.x, plan.cap + 6, plan.z, SKYGOLD);
}

function gemSpot(world, gem, carve) {
  carveBall(world, Math.floor(gem.x), Math.floor(gem.y), Math.floor(gem.z), carve);
}

export function generateArchipelago(seed) {
  const s = (seed >>> 0) || 0x5eed;
  const rand = makeRandom(s);
  const world = new SkyWorld(s);

  for (const plan of ISLAND_PLAN) raiseIsland(world, rand, plan);
  raiseIsland(world, rand, CEILING_PLAN);
  for (const plan of SMALL_PLAN) raiseIsland(world, rand, plan);
  for (const plan of FAR_PLAN) raiseIsland(world, rand, plan);

  for (const plan of ISLAND_PLAN) scatterGroundCover(world, rand, plan);
  for (const plan of SMALL_PLAN) if (rand() < 0.5) scatterGroundCover(world, rand, plan);

  hangUnder(world, rand, CEILING_PLAN);

  const hearth = ISLAND_PLAN[0];
  const ember = ISLAND_PLAN[2];
  const vault = ISLAND_PLAN[3];
  const needle = ISLAND_PLAN[4];
  const sundial = ISLAND_PLAN[1];

  // A shrine on the hearth, and the first gem above its altar.
  const shrineX = -6;
  const shrineZ = 5;
  const shrineBase = surfaceY(world, shrineX, shrineZ, hearth.cap + 2, hearth.cap - 3) ?? hearth.cap;
  buildShrine(world, shrineX, shrineZ, shrineBase);

  // The windwell: a gold-rimmed vent that lifts you toward the skyline.
  const wellX = 4;
  const wellZ = -4;
  const wellTop = surfaceY(world, wellX, wellZ, hearth.cap + 2, hearth.cap - 3) ?? hearth.cap;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (Math.abs(dx) + Math.abs(dz) !== 1) continue;
      world.set(wellX + dx, wellTop, wellZ + dz, SKYGOLD);
    }
  }
  world.set(wellX, wellTop, wellZ, AIR);

  // A broken spiral stair climbing the hearth's flank, half of it already gone.
  buildSpireStair(world, 9, 4, hearth.cap + 1, 8, 4.4);

  // A crossbeam walkway from the hearth toward the first stepping isle.
  for (let i = 0; i < 9; i++) {
    const x = -10 - i;
    const z = 4 + Math.floor(i / 2);
    if (i === 3 || i === 6) continue;
    world.set(x, hearth.cap, z, CLOUDSTONE);
    world.set(x, hearth.cap, z + 1, CLOUDSTONE);
  }

  // Trees on the green isles, each with its own lean.
  for (let i = 0; i < 7; i++) {
    const angle = rand() * TAU;
    const r = rand() * 9;
    const x = Math.round(hearth.x + Math.cos(angle) * r);
    const z = Math.round(hearth.z + Math.sin(angle) * r);
    const y = surfaceY(world, x, z, hearth.cap + 3, hearth.cap - 3);
    if (y === null || world.get(x, y, z) !== MOSSROCK) continue;
    if (Math.abs(x - shrineX) < 4 && Math.abs(z - shrineZ) < 4) continue;
    plantTree(world, rand, x, y, z);
  }
  for (let i = 0; i < 5; i++) {
    const angle = rand() * TAU;
    const r = rand() * ember.radius * 0.7;
    const x = Math.round(ember.x + Math.cos(angle) * r);
    const z = Math.round(ember.z + Math.sin(angle) * r);
    const y = surfaceY(world, x, z, ember.cap + 3, ember.cap - 3);
    if (y === null || world.get(x, y, z) !== MOSSROCK) continue;
    plantTree(world, rand, x, y, z);
  }
  for (let i = 0; i < 2; i++) {
    const angle = rand() * TAU;
    const r = rand() * sundial.radius * 0.6;
    const x = Math.round(sundial.x + Math.cos(angle) * r);
    const z = Math.round(sundial.z + Math.sin(angle) * r);
    const y = surfaceY(world, x, z, sundial.cap + 3, sundial.cap - 3);
    if (y === null || world.get(x, y, z) !== MOSSROCK) continue;
    plantTree(world, rand, x, y, z);
  }

  // A hollow in the Cinder Grove, roofed with emberwood and leafpuff.
  carveBall(world, ember.x, ember.cap - 3, ember.z, 3.2);
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      if (Math.hypot(dx, dz) > 3.4) continue;
      if (rand() < 0.4) world.set(ember.x + dx, ember.cap - 6, ember.z + dz, SKYGOLD);
    }
  }
  clearColumn(world, ember.x, ember.cap - 3, ember.z + 3, 4);

  // The voidglass vault on its own isle.
  const vaultBase = surfaceY(world, vault.x, vault.z, vault.cap + 2, vault.cap - 3) ?? vault.cap;
  buildVault(world, vault.x, vault.z, vaultBase);

  // The Needle's crown, reached by stair or by air.
  buildNeedleCrown(world, needle);
  for (let i = 0; i < 8; i++) {
    const angle = rand() * TAU;
    const r = rand() * 2.4;
    const x = Math.round(needle.x + Math.cos(angle) * r);
    const z = Math.round(needle.z + Math.sin(angle) * r);
    if (!world.solid(x, needle.cap + 1, z)) world.set(x, needle.cap + 1, z, LEAFPUFF);
  }

  // Two cracked gold arches over the hearth -> a landmark visible from spawn.
  for (const side of [-1, 1]) {
    const ax = 2;
    const az = 8 * side;
    for (let h = 1; h <= 5; h++) world.set(ax, hearth.cap + h, az, h === 5 ? SKYGOLD : CLOUDSTONE);
    world.set(ax, hearth.cap + 6, az, SKYGOLD);
  }
  for (let dz = -7; dz <= 7; dz++) {
    if (Math.abs(dz) < 2) continue;
    world.set(2, hearth.cap + 6, dz, CLOUDSTONE);
  }

  // ------------------------------------------------------------- the gems
  const gems = [];
  const addGem = (key, label, x, y, z, color, basin) => {
    const gem = { key, label, x, y, z, color, taken: false };
    if (basin) gemSpot(world, gem, basin);
    gems.push(gem);
    return gem;
  };

  addGem('hearth', 'Hearthlight Gem', shrineX + 0.5, shrineBase + 3.2, shrineZ + 0.5, [1.0, 0.798, 0.463], 1.4);
  addGem('sundial', 'Amber Gem', sundial.x + 0.5, sundial.cap + 2.3, sundial.z + 0.5, [1.0, 0.596, 0.365], 1.3);

  const hollowY = ember.cap - 3.4;
  addGem('ember', 'Ember Gem', ember.x + 0.5, hollowY, ember.z + 0.5, [1.0, 0.475, 0.325], 0);

  addGem('vault', 'Void Gem', vault.x + 0.5, vaultBase + 2.2, vault.z + 0.5, [0.706, 0.596, 1.0], 0);

  addGem('needle', 'Needle Gem', needle.x + 0.5, needle.cap + 7.1, needle.z + 0.5, [0.988, 0.945, 0.639], 0);

  const umbraUnder = ceilingY(world, 3, -5, CEILING_PLAN.cap - 3, CEILING_PLAN.cap + 6) ?? CEILING_PLAN.cap;
  addGem('umbra', 'Umbra Gem', 3.5, umbraUnder - 1.9, -4.5, [0.639, 0.784, 1.0], 1.5);

  world.scanRims();

  const spawnGround = surfaceY(world, 0, 9, hearth.cap + 2, hearth.cap - 4) ?? hearth.cap;
  const spawn = { x: 0.5, y: spawnGround + 1 + BODY.halfHeight + 0.04, z: 9.5 };

  const windwells = [{ x: wellX, z: wellZ, top: wellTop }];

  return {
    world,
    gems,
    spawn,
    windwells,
    seed: s,
    skyline: SKYLINE,
    islands: [hearth, sundial, ember, vault, needle, CEILING_PLAN],
    landmark: { x: shrineX, z: shrineZ, y: shrineBase },
  };
}
