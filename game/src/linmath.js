// Just enough linear algebra for one camera and one voxel world: a projection,
// a view that can roll when gravity turns over, a matrix product, and six
// frustum planes for throwing away chunks the player cannot see.

export function newMatrix() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY * 0.5);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

// Camera basis from yaw/pitch/roll. Shared with the sky shader and the held block.
export function cameraBasis(yaw, pitch, roll) {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);

  const forward = [-sy * cp, sp, -cy * cp];
  let right = [cy, 0, -sy];
  let up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];

  if (roll) {
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const rx = right[0], ry = right[1], rz = right[2];
    const ux = up[0], uy = up[1], uz = up[2];
    right = [rx * cr - ux * sr, ry * cr - uy * sr, rz * cr - uz * sr];
    up = [ux * cr + rx * sr, uy * cr + ry * sr, uz * cr + rz * sr];
  }

  return { forward, right, up };
}

export function lookAt(out, eye, yaw, pitch, roll) {
  const { forward, right, up } = cameraBasis(yaw, pitch, roll);
  out[0] = right[0]; out[1] = up[0]; out[2] = -forward[0]; out[3] = 0;
  out[4] = right[1]; out[5] = up[1]; out[6] = -forward[1]; out[7] = 0;
  out[8] = right[2]; out[9] = up[2]; out[10] = -forward[2]; out[11] = 0;
  out[12] = -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]);
  out[13] = -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]);
  out[14] = forward[0] * eye[0] + forward[1] * eye[1] + forward[2] * eye[2];
  out[15] = 1;
  return out;
}

export function multiply(out, a, b) {
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function extractFrustum(m, planes) {
  const rows = [
    [m[0], m[4], m[8], m[12]],
    [m[1], m[5], m[9], m[13]],
    [m[2], m[6], m[10], m[14]],
    [m[3], m[7], m[11], m[15]],
  ];
  const write = (index, row, sign) => {
    const p = planes[index];
    p[0] = rows[3][0] + sign * rows[row][0];
    p[1] = rows[3][1] + sign * rows[row][1];
    p[2] = rows[3][2] + sign * rows[row][2];
    p[3] = rows[3][3] + sign * rows[row][3];
    const length = Math.hypot(p[0], p[1], p[2]) || 1;
    p[0] /= length; p[1] /= length; p[2] /= length; p[3] /= length;
  };
  write(0, 0, 1);
  write(1, 0, -1);
  write(2, 1, 1);
  write(3, 1, -1);
  write(4, 2, 1);
  write(5, 2, -1);
  return planes;
}

export function boxInFrustum(planes, min, max) {
  for (let i = 0; i < 6; i++) {
    const p = planes[i];
    const x = p[0] > 0 ? max[0] : min[0];
    const y = p[1] > 0 ? max[1] : min[1];
    const z = p[2] > 0 ? max[2] : min[2];
    if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
  }
  return true;
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
