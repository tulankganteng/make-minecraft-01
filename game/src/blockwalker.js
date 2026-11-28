// The body that walks the isles. An axis-aligned box with one unusual rule:
// its own "down" is a sign, so every surface — floor or ceiling — is ground.
// The camera rolls a half turn whenever that sign flips, which is what makes
// the upside-down isle read as upside down.

import { AIR } from './blockbook.js';
import { BODY, SKYLINE } from './config.js';
import { clamp, damp } from './linmath.js';

const SAFETY = 0.001;
const MAX_FALL = 46;

export class BlockWalker {
  constructor(spawn) {
    this.pos = [spawn.x, spawn.y, spawn.z];
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = -0.06;
    this.roll = 0;
    this.rollTarget = 0;
    this.gravitySign = 1;
    this.onGround = false;
    this.groundId = 1;
    this.lift = 0;
    this.eyeLerp = 0;
    this.stepClock = 0;
    this.walkCycle = 0;
    this.fallSpeed = 0;
  }

  teleport(spawn) {
    this.pos = [spawn.x, spawn.y, spawn.z];
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = -0.06;
    this.roll = 0;
    this.rollTarget = 0;
    this.gravitySign = 1;
    this.onGround = false;
    this.lift = 0;
    this.stepClock = 0;
  }

  get eyeY() {
    return this.pos[1] + this.gravitySign * BODY.eyeHeight;
  }

  eye() {
    return [this.pos[0], this.eyeY, this.pos[2]];
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
  }

  atSkyline() {
    const y = this.pos[1];
    return y >= SKYLINE.floor && y <= SKYLINE.ceiling;
  }

  flipGravity() {
    if (!this.atSkyline()) return false;
    this.gravitySign *= -1;
    // The camera rolls with the turn so the horizon stays level underfoot;
    // the world being upside down is read from what is growing overhead.
    this.rollTarget = this.gravitySign > 0 ? 0 : Math.PI;
    this.roll = this.gravitySign > 0 ? -0.55 : 0.55;
    this.onGround = false;
    this.vel[1] = this.gravitySign * -1.4;
    return true;
  }

  look(dx, dy) {
    const sensitivity = 0.00215;
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.52, 1.52);
  }

  overlaps(world, px, py, pz) {
    const minX = Math.floor(px - BODY.halfWidth);
    const maxX = Math.floor(px + BODY.halfWidth);
    const minY = Math.floor(py - BODY.halfHeight);
    const maxY = Math.floor(py + BODY.halfHeight);
    const minZ = Math.floor(pz - BODY.halfWidth);
    const maxZ = Math.floor(pz + BODY.halfWidth);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (world.get(x, y, z) !== AIR) return true;
        }
      }
    }
    return false;
  }

  // Move along one axis; push the body back out of the first block it meets.
  moveAxis(world, axis, amount) {
    if (!amount) return false;
    this.pos[axis] += amount;
    const [px, py, pz] = this.pos;
    const minX = Math.floor(px - BODY.halfWidth);
    const maxX = Math.floor(px + BODY.halfWidth);
    const minY = Math.floor(py - BODY.halfHeight);
    const maxY = Math.floor(py + BODY.halfHeight);
    const minZ = Math.floor(pz - BODY.halfWidth);
    const maxZ = Math.floor(pz + BODY.halfWidth);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (world.get(x, y, z) === AIR) continue;
          if (axis === 0) {
            this.pos[0] = amount > 0 ? x - BODY.halfWidth - SAFETY : x + 1 + BODY.halfWidth + SAFETY;
          } else if (axis === 1) {
            this.pos[1] = amount > 0 ? y - BODY.halfHeight - SAFETY : y + 1 + BODY.halfHeight + SAFETY;
            this.groundId = world.get(x, y, z);
          } else {
            this.pos[2] = amount > 0 ? z - BODY.halfWidth - SAFETY : z + 1 + BODY.halfWidth + SAFETY;
          }
          return true;
        }
      }
    }
    return false;
  }

  // Hopping onto a single-block ledge in whichever direction down is.
  tryStep(world, dx, dz) {
    const before = [this.pos[0], this.pos[1], this.pos[2]];
    this.pos[1] += this.gravitySign * 1.06;
    if (this.overlaps(world, this.pos[0], this.pos[1], this.pos[2])) {
      this.pos = before;
      return false;
    }
    this.pos[0] += dx;
    this.pos[2] += dz;
    if (this.overlaps(world, this.pos[0], this.pos[1], this.pos[2])) {
      this.pos = before;
      return false;
    }
    return true;
  }

  update(dt, controls, world, fx) {
    const look = controls.takeLook();
    this.look(look.x, look.y);

    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let wishX = 0;
    let wishZ = 0;
    if (controls.down('KeyW') || controls.down('ArrowUp')) { wishX += forwardX; wishZ += forwardZ; }
    if (controls.down('KeyS') || controls.down('ArrowDown')) { wishX -= forwardX; wishZ -= forwardZ; }
    if (controls.down('KeyD') || controls.down('ArrowRight')) { wishX += rightX; wishZ += rightZ; }
    if (controls.down('KeyA') || controls.down('ArrowLeft')) { wishX -= rightX; wishZ -= rightZ; }
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 0) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    const sprint = controls.down('ShiftLeft') || controls.down('ShiftRight');
    const speed = sprint ? BODY.sprintSpeed : BODY.walkSpeed;
    const control = this.onGround ? 16 : 4.2;
    const blend = Math.min(1, control * dt);
    this.vel[0] += (wishX * speed - this.vel[0]) * blend;
    this.vel[2] += (wishZ * speed - this.vel[2]) * blend;

    this.vel[1] -= BODY.gravity * this.gravitySign * dt;
    if (this.lift > 0) this.vel[1] = Math.min(this.vel[1] + this.lift * dt, 12);
    this.vel[1] = clamp(this.vel[1], -MAX_FALL, MAX_FALL);

    if (controls.down('Space') && this.onGround) {
      this.vel[1] = this.gravitySign * BODY.jumpSpeed;
      this.onGround = false;
      if (fx.onJump) fx.onJump();
    }

    const wasGrounded = this.onGround;
    this.onGround = false;

    const dx = this.vel[0] * dt;
    const dy = this.vel[1] * dt;
    const dz = this.vel[2] * dt;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.32));
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = dz / steps;

    let bumpedX = false;
    let bumpedZ = false;
    for (let step = 0; step < steps; step++) {
      if (this.moveAxis(world, 0, sx)) bumpedX = true;
      if (this.moveAxis(world, 2, sz)) bumpedZ = true;
      if ((bumpedX || bumpedZ) && wasGrounded) {
        const steppedX = bumpedX ? 0 : sx;
        const steppedZ = bumpedZ ? 0 : sz;
        if (this.tryStep(world, steppedX * 1.4, steppedZ * 1.4)) {
          bumpedX = false;
          bumpedZ = false;
          this.vel[0] = 0;
          this.vel[2] = 0;
        }
      }
      if (this.moveAxis(world, 1, sy)) {
        if (Math.sign(sy) === -this.gravitySign) this.onGround = true;
        this.vel[1] = 0;
      }
    }

    this.roll = damp(this.roll, this.rollTarget, 3.6, dt);
    if (Math.abs(this.rollTarget - this.roll) < 0.002) this.roll = this.rollTarget;

    const horizontal = Math.hypot(this.vel[0], this.vel[2]);
    if (this.onGround && horizontal > 1.1) {
      this.walkCycle += horizontal * dt;
      this.stepClock -= dt;
      if (this.stepClock <= 0) {
        this.stepClock = 0.33;
        if (fx.onStep) fx.onStep(this.groundId);
      }
    }

    this.fallSpeed = this.onGround ? 0 : Math.abs(this.vel[1]);
    if (!this.onGround && this.fallSpeed > 20 && fx.onWind) fx.onWind(this.fallSpeed);

    if (this.pos[1] < -26 || this.pos[1] > 106) {
      if (fx.onVoid) fx.onVoid(this.pos[1] < 0 ? 'the clouds below' : 'the thin air above');
    }
  }

  raycast(world, maxDistance = 6.5) {
    const eye = this.eye();
    const dir = this.forward();
    let x = Math.floor(eye[0]);
    let y = Math.floor(eye[1]);
    let z = Math.floor(eye[2]);

    let nx = 0, ny = 1, nz = 0;
    if (world.get(x, y, z) !== AIR) {
      return { x, y, z, nx, ny, nz, id: world.get(x, y, z) };
    }

    const stepX = dir[0] > 0 ? 1 : -1;
    const stepY = dir[1] > 0 ? 1 : -1;
    const stepZ = dir[2] > 0 ? 1 : -1;
    const deltaX = Math.abs(1 / (dir[0] || 1e-9));
    const deltaY = Math.abs(1 / (dir[1] || 1e-9));
    const deltaZ = Math.abs(1 / (dir[2] || 1e-9));
    let travelX = (stepX > 0 ? x + 1 - eye[0] : eye[0] - x) * deltaX;
    let travelY = (stepY > 0 ? y + 1 - eye[1] : eye[1] - y) * deltaY;
    let travelZ = (stepZ > 0 ? z + 1 - eye[2] : eye[2] - z) * deltaZ;
    let distance = 0;

    for (let i = 0; i < 180; i++) {
      if (travelX < travelY && travelX < travelZ) {
        x += stepX;
        distance = travelX;
        travelX += deltaX;
        nx = -stepX; ny = 0; nz = 0;
      } else if (travelY < travelZ) {
        y += stepY;
        distance = travelY;
        travelY += deltaY;
        nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ;
        distance = travelZ;
        travelZ += deltaZ;
        nx = 0; ny = 0; nz = -stepZ;
      }
      if (distance > maxDistance) return null;
      const id = world.get(x, y, z);
      if (id !== AIR) return { x, y, z, nx, ny, nz, id };
    }
    return null;
  }
}
