// The one canvas of Skyfall Isles. Three tiny WebGL programs do all the work:
// a full-screen dawn sky with a cloud sea, a terrain program for chunk meshes
// and loose cubes, and an additive point program for sparks, motes and gem
// light. No libraries, no textures, no network.

import { SKY } from './config.js';
import { BLOCKS } from './blockbook.js';
import {
  cameraBasis, extractFrustum, boxInFrustum, lookAt, multiply, newMatrix, perspective,
} from './linmath.js';

const FOV = (74 * Math.PI) / 180;
const NEAR = 0.06;
const FAR = 460;
const FOG_NEAR = 64;
const FOG_FAR = 290;
const SUN = normalize([-0.52, 0.19, -0.83]);

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

const SKY_VERT = `
attribute vec2 aCorner;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uTanHalf;
uniform float uAspect;
varying vec3 vRay;
void main() {
  vRay = uForward + uRight * (aCorner.x * uTanHalf * uAspect) + uUp * (aCorner.y * uTanHalf);
  gl_Position = vec4(aCorner, 0.9995, 1.0);
}`;

const SKY_FRAG = `
precision highp float;
varying vec3 vRay;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uCloud;
uniform vec3 uCloudDeep;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.04 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vRay);
  float h = clamp(dir.y, -1.0, 1.0);

  vec3 sky = mix(uHorizon, uMid, smoothstep(-0.02, 0.34, h));
  sky = mix(sky, uZenith, smoothstep(0.22, 0.92, h));

  // a warm seam of haze where the cloud sea meets the sky
  float seam = exp(-abs(h + 0.015) * 9.0);
  sky = mix(sky, uHorizon * 1.04, seam * 0.45);

  float sun = max(dot(dir, uSun), 0.0);
  sky += uGlow * (pow(sun, 7.0) * 0.24 + pow(sun, 240.0) * 1.5);
  sky += uGlow * pow(max(dir.y, 0.0), 3.0) * 0.045;

  // stars only in the deep upper sky
  float starField = hash(floor(dir.xz * 260.0 + dir.y * 70.0));
  float stars = smoothstep(0.9975, 1.0, starField) * smoothstep(0.28, 0.8, h);
  sky += vec3(0.78, 0.88, 1.0) * stars * (0.7 + 0.3 * sin(uTime * 1.7 + dir.x * 40.0));

  // distant high cirrus, drifting slowly
  vec2 cirrusUv = vec2(atan(dir.z, dir.x) * 1.4, h * 5.0) + vec2(uTime * 0.008, 0.0);
  float cirrus = smoothstep(0.58, 0.9, fbm(cirrusUv * 1.6)) * smoothstep(0.02, 0.26, h) * (1.0 - smoothstep(0.6, 1.0, h));
  sky = mix(sky, uCloud, cirrus * 0.28);

  // the sea of clouds, far below the isles
  float below = smoothstep(0.015, -0.14, h);
  if (below > 0.001) {
    vec2 plane = dir.xz / max(-h, 0.055);
    vec2 drift = vec2(uTime * 0.004, -uTime * 0.0025);
    float billow = fbm(plane * 0.32 + drift);
    float detail = fbm(plane * 1.15 - drift * 2.0);
    float cover = smoothstep(0.42, 0.72, billow * 0.72 + detail * 0.38);
    vec3 cloudCol = mix(uCloudDeep, uCloud, smoothstep(0.35, 0.85, billow * 0.7 + detail * 0.5));
    cloudCol += uGlow * pow(sun, 3.0) * 0.18 * cover;
    sky = mix(sky, cloudCol, cover * below * 0.94);
  }

  // gentle dither against banding
  sky += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.006;
  gl_FragColor = vec4(sky, 1.0);
}`;

const TERRAIN_VERT = `
attribute vec3 aPos;
attribute vec3 aColor;
attribute vec2 aUv;
attribute float aGlow;
attribute float aCrack;
uniform mat4 uVP;
varying vec3 vColor;
varying vec2 vUv;
varying float vGlow;
varying float vCrack;
varying vec3 vWorld;
void main() {
  vWorld = aPos;
  vColor = aColor;
  vUv = aUv;
  vGlow = aGlow;
  vCrack = aCrack;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const TERRAIN_FRAG = `
precision highp float;
varying vec3 vColor;
varying vec2 vUv;
varying float vGlow;
varying float vCrack;
varying vec3 vWorld;
uniform vec3 uFog;
uniform vec3 uCam;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(41.31, 289.17));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

void main() {
  float grain = hash(floor(vUv * 7.0) + floor(vWorld.xz * 0.6) + vWorld.y * 0.37) * 0.11 - 0.045;
  vec2 e = min(vUv, 1.0 - vUv);
  float bevel = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec3 col = vColor * (0.93 + grain) * (0.845 + 0.155 * bevel);
  col += vColor * vGlow * 0.62;

  if (vCrack > 0.02) {
    float vein = abs(fract(vUv.x * 2.0 + vUv.y * 3.0 + vWorld.y * 0.05) - 0.5);
    float line = smoothstep(0.075, 0.0, vein) * vCrack;
    col = mix(col, vec3(1.0, 0.58, 0.26), line * 0.6);
    col += vec3(0.4, 0.16, 0.03) * vCrack * (0.5 + 0.5 * sin(uTime * 9.0));
  }

  float dist = length(vWorld - uCam);
  float fog = smoothstep(uFogNear, uFogFar, dist);
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
}`;

const GLOW_VERT = `
attribute vec3 aPos;
attribute vec4 aTint;
attribute float aSize;
uniform mat4 uVP;
uniform float uScale;
varying vec4 vTint;
void main() {
  vTint = aTint;
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uScale / max(clip.w, 0.2), 1.0, 190.0);
}`;

const GLOW_FRAG = `
precision mediump float;
varying vec4 vTint;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  float falloff = smoothstep(1.0, 0.0, r);
  falloff *= falloff;
  gl_FragColor = vec4(vTint.rgb, vTint.a * falloff);
}`;

const LINE_VERT = `
attribute vec3 aPos;
uniform mat4 uVP;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;

const LINE_FRAG = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error('shader error: ' + gl.getShaderInfoLog(shader));
  }
  return shader;
}

function link(gl, vertSource, fragSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertSource));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('program error: ' + gl.getProgramInfoLog(program));
  }
  return program;
}

function locations(gl, program, attribs, uniforms) {
  const out = { attrib: {}, uniform: {} };
  for (const name of attribs) out.attrib[name] = gl.getAttribLocation(program, name);
  for (const name of uniforms) out.uniform[name] = gl.getUniformLocation(program, name);
  return out;
}

function pushQuad(target, a, b, c, d) {
  const order = [a, b, c, a, c, d];
  for (const vertex of order) target.push(vertex);
}

// A cube written as 36 vertices of 10 floats, rotated about Y and shaded by
// facing. Used for falling debris and the block held in the player's hand.
function pushCube(out, cx, cy, cz, size, tones, glow, rot, crack = 0) {
  const h = size * 0.5;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const corners = [];
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? h : -h);
    const y = (i & 2 ? h : -h);
    const z = (i & 4 ? h : -h);
    corners.push([cx + x * cos - z * sin, cy + y, cz + x * sin + z * cos]);
  }
  const faces = [
    { idx: [1, 5, 7, 3], tone: tones.flank, shade: 0.88 },
    { idx: [0, 2, 6, 4], tone: tones.flank, shade: 0.74 },
    { idx: [4, 6, 7, 5], tone: tones.crown, shade: 1.0 },
    { idx: [0, 1, 3, 2], tone: tones.underside, shade: 0.6 },
    { idx: [2, 3, 7, 6], tone: tones.flank, shade: 0.93 },
    { idx: [0, 4, 5, 1], tone: tones.flank, shade: 0.7 },
  ];
  for (const face of faces) {
    const verts = face.idx.map((index, k) => {
      const p = corners[index];
      const uv = [[0, 0], [1, 0], [1, 1], [0, 1]][k];
      return [p[0], p[1], p[2],
        face.tone[0] * face.shade, face.tone[1] * face.shade, face.tone[2] * face.shade,
        uv[0], uv[1], glow, crack];
    });
    pushQuad(out, verts[0], verts[1], verts[2], verts[3]);
  }
}

export class IslandView {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      antialias: true, alpha: false, depth: true, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL is unavailable in this browser.');
    this.gl = gl;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.time = 0;
    this.meshes = new Map();
    this.scratch = [];

    this.skyProgram = link(gl, SKY_VERT, SKY_FRAG);
    this.terrainProgram = link(gl, TERRAIN_VERT, TERRAIN_FRAG);
    this.glowProgram = link(gl, GLOW_VERT, GLOW_FRAG);
    this.lineProgram = link(gl, LINE_VERT, LINE_FRAG);

    this.sky = locations(gl, this.skyProgram,
      ['aCorner'],
      ['uForward', 'uRight', 'uUp', 'uTanHalf', 'uAspect', 'uTime', 'uSun',
        'uZenith', 'uMid', 'uHorizon', 'uGlow', 'uCloud', 'uCloudDeep']);
    this.terrain = locations(gl, this.terrainProgram,
      ['aPos', 'aColor', 'aUv', 'aGlow', 'aCrack'],
      ['uVP', 'uFog', 'uCam', 'uFogNear', 'uFogFar', 'uTime']);
    this.glow = locations(gl, this.glowProgram,
      ['aPos', 'aTint', 'aSize'],
      ['uVP', 'uScale']);
    this.line = locations(gl, this.lineProgram, ['aPos'], ['uVP', 'uColor']);

    this.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    this.dynamicBuffer = gl.createBuffer();
    this.glowBuffer = gl.createBuffer();
    this.lineBuffer = gl.createBuffer();

    this.projection = newMatrix();
    this.viewMatrix = newMatrix();
    this.viewProjection = newMatrix();
    this.planes = [new Float32Array(4), new Float32Array(4), new Float32Array(4),
      new Float32Array(4), new Float32Array(4), new Float32Array(4)];

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const gl = this.gl;
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * this.pixelRatio));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * this.pixelRatio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
  }

  upload(chunk, mesh) {
    const gl = this.gl;
    let entry = this.meshes.get(chunk);
    if (!mesh || !mesh.count) {
      if (entry) {
        gl.deleteBuffer(entry.buffer);
        this.meshes.delete(chunk);
      }
      return;
    }
    if (!entry) {
      entry = { buffer: gl.createBuffer() };
      this.meshes.set(chunk, entry);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    entry.count = mesh.count;
    entry.min = mesh.min;
    entry.max = mesh.max;
  }

  clear() {
    for (const entry of this.meshes.values()) this.gl.deleteBuffer(entry.buffer);
    this.meshes.clear();
  }

  draw(scene) {
    const gl = this.gl;
    this.time = scene.time;
    this.resize();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(SKY.fog[0], SKY.fog[1], SKY.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { camera } = scene;
    perspective(this.projection, FOV, this.canvas.width / this.canvas.height, NEAR, FAR);
    lookAt(this.viewMatrix, camera.eye, camera.yaw, camera.pitch, camera.roll);
    multiply(this.viewProjection, this.projection, this.viewMatrix);
    extractFrustum(this.viewProjection, this.planes);

    this.drawSky(camera);
    if (scene.world) this.drawChunks(scene.world, camera);
    this.drawLoose(scene, camera);
    if (scene.target) this.drawTarget(scene.target);
    this.drawLights(scene);
    if (scene.heldBlockId) this.drawHeld(camera, scene.heldBlockId);
  }

  drawSky(camera) {
    const gl = this.gl;
    const uniforms = this.sky.uniform;
    const basis = cameraBasis(camera.yaw, camera.pitch, camera.roll);

    gl.useProgram(this.skyProgram);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);

    gl.uniform3fv(uniforms.uForward, basis.forward);
    gl.uniform3fv(uniforms.uRight, basis.right);
    gl.uniform3fv(uniforms.uUp, basis.up);
    gl.uniform1f(uniforms.uTanHalf, Math.tan(FOV / 2));
    gl.uniform1f(uniforms.uAspect, this.canvas.width / this.canvas.height);
    gl.uniform1f(uniforms.uTime, this.time);
    gl.uniform3fv(uniforms.uSun, SUN);
    gl.uniform3fv(uniforms.uZenith, SKY.zenith);
    gl.uniform3fv(uniforms.uMid, SKY.middle);
    gl.uniform3fv(uniforms.uHorizon, SKY.horizon);
    gl.uniform3fv(uniforms.uGlow, SKY.glow);
    gl.uniform3fv(uniforms.uCloud, SKY.cloud);
    gl.uniform3fv(uniforms.uCloudDeep, SKY.cloudDeep);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    const loc = this.sky.attrib.aCorner;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(loc);

    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  bindTerrainAttributes() {
    const gl = this.gl;
    const a = this.terrain.attrib;
    const stride = 10 * 4;
    gl.enableVertexAttribArray(a.aPos);
    gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(a.aColor);
    gl.vertexAttribPointer(a.aColor, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(a.aUv);
    gl.vertexAttribPointer(a.aUv, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(a.aGlow);
    gl.vertexAttribPointer(a.aGlow, 1, gl.FLOAT, false, stride, 32);
    gl.enableVertexAttribArray(a.aCrack);
    gl.vertexAttribPointer(a.aCrack, 1, gl.FLOAT, false, stride, 36);
  }

  useTerrain(camera) {
    const gl = this.gl;
    const u = this.terrain.uniform;
    gl.useProgram(this.terrainProgram);
    gl.uniformMatrix4fv(u.uVP, false, this.viewProjection);
    gl.uniform3fv(u.uFog, SKY.fog);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform1f(u.uFogNear, FOG_NEAR);
    gl.uniform1f(u.uFogFar, FOG_FAR);
    gl.uniform1f(u.uTime, this.time);
  }

  drawChunks(world, camera) {
    const gl = this.gl;
    this.useTerrain(camera);
    const eye = camera.eye;
    const limit = 330 * 330;

    for (const chunk of world.chunks.values()) {
      const entry = this.meshes.get(chunk);
      if (!entry || !entry.count) continue;
      if (!boxInFrustum(this.planes, entry.min, entry.max)) continue;
      const cx = (entry.min[0] + entry.max[0]) * 0.5;
      const cy = (entry.min[1] + entry.max[1]) * 0.5;
      const cz = (entry.min[2] + entry.max[2]) * 0.5;
      const dx = cx - eye[0];
      const dy = cy - eye[1];
      const dz = cz - eye[2];
      if (dx * dx + dy * dy + dz * dz > limit) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
      this.bindTerrainAttributes();
      gl.drawArrays(gl.TRIANGLES, 0, entry.count);
    }
  }

  drawLoose(scene, camera) {
    const gl = this.gl;
    const world = scene.world;
    const gems = scene.gems || [];
    const data = this.scratch;
    data.length = 0;

    for (const gem of gems) {
      if (gem.taken) continue;
      const bob = Math.sin(this.time * 1.8 + gem.x * 0.6) * 0.14;
      const spin = this.time * 1.3 + gem.x * 0.4;
      const radius = 0.62;
      const cx = gem.x;
      const cy = gem.y + bob;
      const cz = gem.z;
      const ring = [];
      for (let i = 0; i < 4; i++) {
        const angle = spin + (i * Math.PI) / 2;
        ring.push([cx + Math.cos(angle) * radius, cy, cz + Math.sin(angle) * radius]);
      }
      const apex = [cx, cy + radius * 1.85, cz];
      const nadir = [cx, cy - radius * 1.85, cz];
      const tones = { crown: gem.color, flank: gem.color, underside: gem.color };
      for (let i = 0; i < 4; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % 4];
        const faces = [[apex, a, b], [nadir, b, a]];
        for (const face of faces) {
          for (const v of face) {
            data.push(v[0], v[1], v[2],
              tones.crown[0] * 0.6, tones.crown[1] * 0.7, tones.crown[2] * 0.8,
              0.5, 0.5, 0.95, 0);
          }
        }
      }
      void tones;
    }

    if (world) {
      for (const shard of world.debris) {
        const def = BLOCKS[shard.id];
        if (!def) continue;
        const fade = Math.min(1, shard.life / 1.2);
        const tones = {
          crown: [def.crown[0] * fade, def.crown[1] * fade, def.crown[2] * fade],
          flank: [def.flank[0] * fade, def.flank[1] * fade, def.flank[2] * fade],
          underside: [def.underside[0] * fade, def.underside[1] * fade, def.underside[2] * fade],
        };
        pushCube(data, shard.x, shard.y, shard.z, shard.size, tones, def.glow * 0.6, shard.angle || 0);
      }
    }

    if (!data.length) return;
    this.useTerrain(camera);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    this.bindTerrainAttributes();
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 10);
    gl.enable(gl.CULL_FACE);
  }

  drawTarget(target) {
    const gl = this.gl;
    const { x, y, z } = target;
    const p = 0.003;
    const x0 = x - p, x1 = x + 1 + p;
    const y0 = y - p, y1 = y + 1 + p;
    const z0 = z - p, z1 = z + 1 + p;
    const edges = [
      [x0, y0, z0, x1, y0, z0], [x0, y1, z0, x1, y1, z0],
      [x0, y0, z1, x1, y0, z1], [x0, y1, z1, x1, y1, z1],
      [x0, y0, z0, x0, y1, z0], [x1, y0, z0, x1, y1, z0],
      [x0, y0, z1, x0, y1, z1], [x1, y0, z1, x1, y1, z1],
      [x0, y0, z0, x0, y0, z1], [x1, y0, z0, x1, y0, z1],
      [x0, y1, z0, x0, y1, z1], [x1, y1, z0, x1, y1, z1],
    ];
    const vertices = new Float32Array(edges.length * 6);
    edges.forEach((edge, i) => vertices.set(edge, i * 6));

    gl.useProgram(this.lineProgram);
    gl.uniformMatrix4fv(this.line.uniform.uVP, false, this.viewProjection);
    gl.uniform4f(this.line.uniform.uColor, 1.0, 0.94, 0.72, 0.85);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.line.attrib.aPos);
    gl.vertexAttribPointer(this.line.attrib.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, edges.length * 2);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  drawLights(scene) {
    const gl = this.gl;
    const points = [];
    for (const p of scene.particles || []) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      points.push(p.x, p.y, p.z, p.r, p.g, p.b, alpha * alpha, p.size);
    }
    for (const gem of scene.gems || []) {
      if (gem.taken) continue;
      const pulse = 0.62 + Math.sin(this.time * 2.3 + gem.z) * 0.14;
      points.push(gem.x, gem.y, gem.z, gem.color[0], gem.color[1], gem.color[2], 0.55 * pulse, 4.4);
      // a thin beacon rising out of every gem so it can be spotted across the isles
      for (let step = 1; step <= 12; step++) {
        const alpha = (1 - step / 13) * 0.26;
        points.push(gem.x, gem.y + step * 1.6, gem.z,
          gem.color[0], gem.color[1], gem.color[2], alpha, 2.1);
      }
    }

    if (!points.length) return;
    const u = this.glow.uniform;
    const a = this.glow.attrib;
    gl.useProgram(this.glowProgram);
    gl.uniformMatrix4fv(u.uVP, false, this.viewProjection);
    gl.uniform1f(u.uScale, this.canvas.height / (2 * Math.tan(FOV / 2)));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(a.aPos);
    gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(a.aTint);
    gl.vertexAttribPointer(a.aTint, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(a.aSize);
    gl.vertexAttribPointer(a.aSize, 1, gl.FLOAT, false, stride, 28);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, points.length / 8);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawHeld(camera, blockId) {
    const gl = this.gl;
    const def = BLOCKS[blockId];
    if (!def) return;
    const basis = cameraBasis(camera.yaw, camera.pitch, camera.roll);
    const eye = camera.eye;
    const bob = Math.sin(this.time * 2.6) * 0.012;
    const cx = eye[0] + basis.forward[0] * 1.05 + basis.right[0] * 0.42 + basis.up[0] * (-0.38 + bob);
    const cy = eye[1] + basis.forward[1] * 1.05 + basis.right[1] * 0.42 + basis.up[1] * (-0.38 + bob);
    const cz = eye[2] + basis.forward[2] * 1.05 + basis.right[2] * 0.42 + basis.up[2] * (-0.38 + bob);

    const data = [];
    pushCube(data, cx, cy, cz, 0.42, def, def.glow * 0.5, this.time * 0.35);

    this.useTerrain(camera);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    this.bindTerrainAttributes();
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 10);
    gl.enable(gl.CULL_FACE);
  }
}
