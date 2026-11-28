// The voxel store for Skyfall Isles. Blocks live in 16^3 chunks; islands carry
// a protected core and everything beyond it is rim ground that cracks, sheds
// and falls. The world also owns the debris of blocks that have given way.

import { AIR } from './blockbook.js';
import {
  CHUNK_SPAN, DECAY, WORLD_CEILING, WORLD_EXTENT, WORLD_FLOOR,
} from './config.js';
import { makeRandom } from './random.js';

const PACK_X = 512;
const PACK_Z = 512;
const PACK_Y = 256;

export function packPosition(x, y, z) {
  return (x + 256) + (z + 256) * PACK_X + (y + 256) * PACK_X * PACK_Z;
}

export class Chunk {
  constructor(cx, cy, cz) {
    this.cx = cx;
    this.cy = cy;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_SPAN * CHUNK_SPAN * CHUNK_SPAN);
    this.filled = 0;
    this.dirty = true;
    this.mesh = null;
  }
}

export class SkyWorld {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.chunks = new Map();
    this.cores = [];
    this.cracked = new Map();
    this.debris = [];
    this.rimBlocks = [];
    this.elapsed = 0;
    this.erodeClock = 0;
    this.random = makeRandom(this.seed ^ 0x51ed270b);
    this.onCrumble = null;
    this.freezeDecay = false;
  }

  chunkAt(cx, cy, cz, create) {
    const key = cx + '|' + cy + '|' + cz;
    let chunk = this.chunks.get(key);
    if (!chunk && create) {
      chunk = new Chunk(cx, cy, cz);
      this.chunks.set(key, chunk);
    }
    return chunk;
  }

  inBounds(x, y, z) {
    return y >= WORLD_FLOOR && y < WORLD_CEILING &&
      x >= -WORLD_EXTENT && x < WORLD_EXTENT &&
      z >= -WORLD_EXTENT && z < WORLD_EXTENT;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    const chunk = this.chunks.get((x >> 4) + '|' + (y >> 4) + '|' + (z >> 4));
    if (!chunk) return AIR;
    return chunk.blocks[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)];
  }

  solid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    let chunk = this.chunkAt(cx, cy, cz, false);
    if (!chunk) {
      if (id === AIR) return;
      chunk = this.chunkAt(cx, cy, cz, true);
    }
    const index = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
    const previous = chunk.blocks[index];
    if (previous === id) return;
    if (previous === AIR) chunk.filled++;
    else if (id === AIR) chunk.filled--;
    chunk.blocks[index] = id;
    chunk.dirty = true;

    const key = packPosition(x, y, z);
    this.cracked.delete(key);

    const lx = x & 15, ly = y & 15, lz = z & 15;
    if (lx === 0) this.markNeighbour(cx - 1, cy, cz);
    if (lx === 15) this.markNeighbour(cx + 1, cy, cz);
    if (ly === 0) this.markNeighbour(cx, cy - 1, cz);
    if (ly === 15) this.markNeighbour(cx, cy + 1, cz);
    if (lz === 0) this.markNeighbour(cx, cy, cz - 1);
    if (lz === 15) this.markNeighbour(cx, cy, cz + 1);
  }

  markNeighbour(cx, cy, cz) {
    const chunk = this.chunks.get(cx + '|' + cy + '|' + cz);
    if (chunk) chunk.dirty = true;
  }

  addCore(core) {
    this.cores.push(core);
  }

  // How protected a spot is: 0 inside an island's core, 1 at the ragged rim.
  rimFactor(x, y, z) {
    let rim = 0;
    for (let i = 0; i < this.cores.length; i++) {
      const core = this.cores[i];
      if (y < core.low || y > core.high) continue;
      const dx = x - core.x;
      const dz = z - core.z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      const span = core.radius - core.coreRadius;
      if (distance <= core.coreRadius) return 0;
      const f = Math.min(1, (distance - core.coreRadius) / Math.max(1, span));
      if (f > rim) rim = f;
    }
    return rim;
  }

  inCore(x, y, z) {
    for (let i = 0; i < this.cores.length; i++) {
      const core = this.cores[i];
      if (y < core.low || y > core.high) continue;
      const dx = x - core.x;
      const dz = z - core.z;
      if (dx * dx + dz * dz <= core.coreRadius * core.coreRadius) return true;
    }
    return false;
  }

  scheduleCrack(x, y, z, delay) {
    const key = packPosition(x, y, z);
    if (this.cracked.has(key)) return;
    this.cracked.set(key, { x, y, z, left: delay, total: delay });
    const chunk = this.chunks.get((x >> 4) + '|' + (y >> 4) + '|' + (z >> 4));
    if (chunk) chunk.dirty = true;
  }

  // 0 for stable blocks, rising to 1 as a block is about to let go.
  crackLevel(x, y, z) {
    const entry = this.cracked.get(packPosition(x, y, z));
    if (!entry) return 0;
    if (entry.left > DECAY.crackTime) return 0.08;
    return 1 - Math.max(0, entry.left) / DECAY.crackTime;
  }

  afterPlaced(x, y, z) {
    if (this.inCore(x, y, z)) return;
    this.scheduleCrack(x, y, z, DECAY.placedDelay + this.random() * 9);
  }

  scanRims() {
    this.rimBlocks.length = 0;
    for (const chunk of this.chunks.values()) {
      if (!chunk.filled) continue;
      const bx = chunk.cx * CHUNK_SPAN;
      const by = chunk.cy * CHUNK_SPAN;
      const bz = chunk.cz * CHUNK_SPAN;
      for (let i = 0; i < chunk.blocks.length; i++) {
        if (!chunk.blocks[i]) continue;
        const x = bx + (i & 15);
        const z = bz + ((i >> 4) & 15);
        const y = by + (i >> 8);
        if (this.rimFactor(x, y, z) <= 0.02) continue;
        const open = !this.solid(x + 1, y, z) || !this.solid(x - 1, y, z) ||
          !this.solid(x, y, z + 1) || !this.solid(x, y, z - 1) ||
          !this.solid(x, y - 1, z) || !this.solid(x, y + 1, z);
        if (open) this.rimBlocks.push(packPosition(x, y, z));
      }
    }
    for (let i = this.rimBlocks.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      const swap = this.rimBlocks[i];
      this.rimBlocks[i] = this.rimBlocks[j];
      this.rimBlocks[j] = swap;
    }
  }

  exposeAround(x, y, z) {
    const around = [
      [x + 1, y, z], [x - 1, y, z], [x, y, z + 1],
      [x, y, z - 1], [x, y - 1, z], [x, y + 1, z],
    ];
    for (let i = 0; i < around.length; i++) {
      const [ax, ay, az] = around[i];
      if (!this.solid(ax, ay, az)) continue;
      if (this.rimFactor(ax, ay, az) <= 0.02) continue;
      this.scheduleCrack(ax, ay, az, DECAY.naturalDelay * 0.5 + this.random() * 14);
    }
  }

  shatter(x, y, z, id) {
    this.set(x, y, z, AIR);
    this.debris.push({
      x: x + 0.5,
      y: y + 0.5,
      z: z + 0.5,
      vx: (this.random() - 0.5) * 1.7,
      vy: -0.5 - this.random() * 1.2,
      vz: (this.random() - 0.5) * 1.7,
      id,
      life: 2.6 + this.random() * 1.8,
      size: 0.62 + this.random() * 0.34,
      spin: (this.random() - 0.5) * 2.4,
      angle: this.random() * 6.28,
    });
    if (this.debris.length > 120) this.debris.shift();
    if (this.onCrumble) this.onCrumble(x, y, z, id);
    this.exposeAround(x, y, z);
  }

  tick(dt) {
    this.elapsed += dt;

    // Map iteration with deletion is awkward, so collect due keys first.
    if (this.cracked.size && !this.freezeDecay) {
      for (const entry of this.cracked.values()) {
        entry.left -= dt;
      }
      let due = null;
      for (const [key, entry] of this.cracked) {
        if (entry.left > 0) continue;
        if (!due) due = [];
        due.push([key, entry]);
      }
      if (due) {
        for (const [key, entry] of due) {
          this.cracked.delete(key);
          if (!this.solid(entry.x, entry.y, entry.z)) continue;
          this.shatter(entry.x, entry.y, entry.z, this.get(entry.x, entry.y, entry.z));
        }
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const shard = this.debris[i];
      shard.vy -= 23 * dt;
      shard.vx *= 0.996;
      shard.vz *= 0.996;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.z += shard.vz * dt;
      shard.angle += shard.spin * dt;
      shard.life -= dt;
      if (shard.life <= 0 || shard.y < WORLD_FLOOR) this.debris.splice(i, 1);
    }

    this.erodeClock += dt;
    if (this.erodeClock >= 1.15 && !this.freezeDecay) {
      this.erodeClock = 0;
      if (!this.rimBlocks.length) return;
      for (let attempt = 0; attempt < 4; attempt++) {
        const i = Math.floor(this.random() * this.rimBlocks.length);
        const key = this.rimBlocks[i];
        const x = (key % PACK_X) - 256;
        const z = (Math.floor(key / PACK_X) % PACK_Z) - 256;
        const y = Math.floor(key / (PACK_X * PACK_Z)) - 256;
        if (!this.solid(x, y, z) || this.cracked.has(key)) {
          this.rimBlocks[i] = this.rimBlocks[this.rimBlocks.length - 1];
          this.rimBlocks.pop();
          continue;
        }
        this.scheduleCrack(x, y, z, DECAY.naturalDelay + this.random() * 26);
        break;
      }
    }
  }
}
