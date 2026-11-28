// Turns a 16^3 chunk into one triangle soup. A face is emitted only where it
// touches air; each corner is darkened by its neighbours (soft shadowing), and
// rim blocks carry a warm crack tint so a crumbling edge is visible before it
// falls. Vertex: xyz, rgb, uv, glow, crack (10 floats).

import { BLOCKS, AIR } from './blockbook.js';
import { hash3 } from './random.js';
import { CHUNK_SPAN } from './config.js';

const STRIDE = 10;
const CHUNK_VOLUME = CHUNK_SPAN * CHUNK_SPAN * CHUNK_SPAN;
const CORNER_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const TRI_ORDER = [0, 1, 2, 0, 2, 3];

const FACES = [
  { axis: 0, n: [1, 0, 0], shade: 0.87, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { axis: 0, n: [-1, 0, 0], shade: 0.75, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { axis: 1, n: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { axis: 1, n: [0, -1, 0], shade: 0.6, corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  { axis: 2, n: [0, 0, 1], shade: 0.93, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { axis: 2, n: [0, 0, -1], shade: 0.69, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

// A comfortably large buffer; a chunk never needs more than its block count of
// faces, and terrain here is far sparser than solid stone.
const MAX_FACES = CHUNK_VOLUME;
let vertexData = new Float32Array(MAX_FACES * 6 * STRIDE);
let cursor = 0;
let minX = 0, minY = 0, minZ = 0, maxX = 0, maxY = 0, maxZ = 0;
let emitted = false;

function grow(needed) {
  if (vertexData.length >= needed) return;
  let next = vertexData.length || (STRIDE * 6 * 512);
  while (next < needed) next *= 2;
  const larger = new Float32Array(next);
  larger.set(vertexData);
  vertexData = larger;
}

function faceColor(id, faceIndex) {
  const block = BLOCKS[id];
  if (faceIndex === 2) return block.crown;
  if (faceIndex === 3) return block.underside;
  return block.flank;
}

// The two neighbours beside a face corner and the one diagonally behind it,
// expressed in the chunk's local block space.
function occlusionNeighbours(lx, ly, lz, normal, corner) {
  const tangents = [0, 1, 2].filter((axis) => normal[axis] === 0);
  const axisA = tangents[0];
  const axisB = tangents[1];
  const offsetA = [0, 0, 0];
  const offsetB = [0, 0, 0];
  offsetA[axisA] = corner[axisA] === 1 ? 1 : -1;
  offsetB[axisB] = corner[axisB] === 1 ? 1 : -1;
  return {
    sideA: [lx + normal[0] + offsetA[0], ly + normal[1] + offsetA[1], lz + normal[2] + offsetA[2]],
    sideB: [lx + normal[0] + offsetB[0], ly + normal[1] + offsetB[1], lz + normal[2] + offsetB[2]],
    far: [
      lx + normal[0] + offsetA[0] + offsetB[0],
      ly + normal[1] + offsetA[1] + offsetB[1],
      lz + normal[2] + offsetA[2] + offsetB[2],
    ],
  };
}

export function buildChunkMesh(world, chunk) {
  const blocks = chunk.blocks;
  const baseX = chunk.cx * CHUNK_SPAN;
  const baseY = chunk.cy * CHUNK_SPAN;
  const baseZ = chunk.cz * CHUNK_SPAN;

  cursor = 0;
  emitted = false;
  minX = baseX; maxX = baseX + CHUNK_SPAN;
  minY = baseY; maxY = baseY + CHUNK_SPAN;
  minZ = baseZ; maxZ = baseZ + CHUNK_SPAN;

  const blockAt = (lx, ly, lz) => {
    if (lx >= 0 && lx < CHUNK_SPAN && ly >= 0 && ly < CHUNK_SPAN && lz >= 0 && lz < CHUNK_SPAN) {
      return blocks[(ly << 8) | (lz << 4) | lx];
    }
    return world.get(baseX + lx, baseY + ly, baseZ + lz);
  };

  for (let index = 0; index < blocks.length; index++) {
    const id = blocks[index];
    if (id === AIR) continue;
    const block = BLOCKS[id];
    if (!block) continue;

    const lx = index & 15;
    const lz = (index >> 4) & 15;
    const ly = index >> 8;
    const wx = baseX + lx;
    const wy = baseY + ly;
    const wz = baseZ + lz;

    const rim = world.rimFactor(wx, wy, wz);
    const crack = world.crackLevel(wx, wy, wz);
    const grain = 0.94 + hash3(wx, wy, wz) * 0.12;
    const rimShade = 1 - rim * 0.16;

    for (let f = 0; f < FACES.length; f++) {
      const face = FACES[f];
      const n = face.n;
      if (blockAt(lx + n[0], ly + n[1], lz + n[2]) !== AIR) continue;

      if (!emitted) { emitted = true; }
      const tone = faceColor(id, f);

      grow(cursor + 6 * STRIDE * 4);
      const corners = face.corners;

      for (let k = 0; k < 6; k++) {
        const v = TRI_ORDER[k];
        const corner = corners[v];
        const x = wx + corner[0];
        const y = wy + corner[1];
        const z = wz + corner[2];

        const occ = occlusionNeighbours(lx, ly, lz, n, corner);
        const s1 = blockAt(occ.sideA[0], occ.sideA[1], occ.sideA[2]) !== AIR;
        const s2 = blockAt(occ.sideB[0], occ.sideB[1], occ.sideB[2]) !== AIR;
        const s3 = blockAt(occ.far[0], occ.far[1], occ.far[2]) !== AIR;
        const ao = s1 && s2 ? 0.44 : 1 - 0.16 * ((s1 ? 1 : 0) + (s2 ? 1 : 0) + (s3 ? 1 : 0));

        const uv = CORNER_UV[v];
        const light = face.shade * ao * grain * rimShade;
        const warm = crack * 0.7;

        const o = cursor;
        vertexData[o] = x;
        vertexData[o + 1] = y;
        vertexData[o + 2] = z;
        vertexData[o + 3] = Math.min(1.15, tone[0] * light + warm * 0.34);
        vertexData[o + 4] = Math.min(1.15, tone[1] * light * (1 - crack * 0.18) + warm * 0.13);
        vertexData[o + 5] = Math.min(1.15, tone[2] * light * (1 - crack * 0.3));
        vertexData[o + 6] = uv[0];
        vertexData[o + 7] = uv[1];
        vertexData[o + 8] = block.glow + crack * 0.22;
        vertexData[o + 9] = crack;
        cursor += STRIDE;
      }
    }
  }

  if (!emitted) return { count: 0, min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
  return {
    vertices: vertexData.slice(0, cursor),
    count: cursor / STRIDE,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

export const VERTEX_STRIDE = STRIDE;
