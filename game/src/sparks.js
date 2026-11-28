// Every small light in the sky: chips when a block breaks, dust when an edge
// gives way, glitter around a gem and the motes that mark the skyline.

import { BLOCKS } from './blockbook.js';

const LIMIT = 900;

export class Sparks {
  constructor() {
    this.list = [];
  }

  push(particle) {
    if (this.list.length >= LIMIT) return;
    this.list.push(particle);
  }

  // Bright chips thrown out by a block being broken or placed.
  burst(x, y, z, color, count, power, size = 0.16) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const vertical = Math.random() * 2 - 1;
      const flat = Math.sqrt(1 - vertical * vertical);
      const speed = (0.4 + Math.random() * 0.7) * power;
      this.push({
        x, y, z,
        vx: Math.cos(angle) * flat * speed,
        vy: vertical * speed * 0.8 + power * 0.4,
        vz: Math.sin(angle) * flat * speed,
        life: 0.4 + Math.random() * 0.5,
        maxLife: 0.9,
        size: size * (0.6 + Math.random() * 0.9),
        r: color[0], g: color[1], b: color[2],
        gravity: 9, drag: 2.4,
      });
    }
  }

  // Lazy dust, the sound made visible.
  dust(x, y, z, color, count = 10, spread = 1.2) {
    for (let i = 0; i < count; i++) {
      this.push({
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread,
        z: z + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 1.1,
        vy: Math.random() * 1.3,
        vz: (Math.random() - 0.5) * 1.1,
        life: 0.8 + Math.random() * 1.1,
        maxLife: 1.9,
        size: 0.2 + Math.random() * 0.3,
        r: color[0], g: color[1], b: color[2],
        gravity: 0.5, drag: 1.1,
      });
    }
  }

  blockDust(x, y, z, id, count = 9) {
    const def = BLOCKS[id] || BLOCKS[1];
    const color = def.flank;
    this.dust(x, y, z, color, count, 1.0);
    this.burst(x, y, z, def.crown, Math.round(count * 0.7), 3.6, 0.13);
  }

  glitter(x, y, z, color, count = 2) {
    for (let i = 0; i < count; i++) {
      this.push({
        x: x + (Math.random() - 0.5) * 1.7,
        y: y + (Math.random() - 0.5) * 1.7,
        z: z + (Math.random() - 0.5) * 1.7,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.25) * 0.4,
        vz: (Math.random() - 0.5) * 0.4,
        life: 0.7 + Math.random() * 1.1,
        maxLife: 1.8,
        size: 0.12 + Math.random() * 0.12,
        r: color[0], g: color[1], b: color[2],
        gravity: 0, drag: 0.7,
      });
    }
  }

  mote(x, y, z) {
    this.push({
      x, y, z,
      vx: (Math.random() - 0.5) * 0.3,
      vy: 0.05 + Math.random() * 0.16,
      vz: (Math.random() - 0.5) * 0.3,
      life: 2.2 + Math.random() * 2.6,
      maxLife: 4.8,
      size: 0.09 + Math.random() * 0.13,
      r: 0.58, g: 0.94, b: 0.9,
      gravity: 0, drag: 0.5,
    });
  }

  windMote(x, y, z, height) {
    this.push({
      x: x + (Math.random() - 0.5) * 1.2,
      y,
      z: z + (Math.random() - 0.5) * 1.2,
      vx: (Math.random() - 0.5) * 0.2,
      vy: height,
      vz: (Math.random() - 0.5) * 0.2,
      life: 1.4 + Math.random() * 0.8,
      maxLife: 2.2,
      size: 0.1 + Math.random() * 0.1,
      r: 0.95, g: 0.82, b: 0.5,
      gravity: 0, drag: 0.2,
    });
  }

  update(dt, gravitySign = 1) {
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list[i] = list[list.length - 1];
        list.pop();
        continue;
      }
      const drag = Math.max(0, 1 - p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy -= p.gravity * gravitySign * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  clear() {
    this.list.length = 0;
  }
}
