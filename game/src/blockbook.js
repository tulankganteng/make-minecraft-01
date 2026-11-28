// The six materials of the isles. Each kind owns its own name, palette, glow
// and voice so blocks read differently in the world, the belt and the mix.
// Colour is kept as three face tones: crown (top), flank (side), underside.

export const AIR = 0;
export const CLOUDSTONE = 1;
export const MOSSROCK = 2;
export const SKYGOLD = 3;
export const EMBERWOOD = 4;
export const LEAFPUFF = 5;
export const VOIDGLASS = 6;

const kind = (id, key, name, short, tones, extra) => ({
  id,
  key,
  name,
  short,
  crown: tones[0],
  flank: tones[1],
  underside: tones[2],
  glow: extra.glow ?? 0,
  ping: extra.ping ?? 220,
  grit: extra.grit ?? 0.5,
  builds: extra.builds !== false,
});

export const BLOCKS = [
  null,
  kind(CLOUDSTONE, 'cloudstone', 'Cloudstone', 'Cloud', [
    [0.949, 0.969, 1.0], [0.827, 0.886, 0.965], [0.694, 0.784, 0.918],
  ], { glow: 0.05, ping: 335, grit: 0.32 }),

  kind(MOSSROCK, 'mossrock', 'Mossrock', 'Moss', [
    [0.447, 0.729, 0.529], [0.494, 0.569, 0.573], [0.373, 0.463, 0.451],
  ], { glow: 0.02, ping: 196, grit: 0.62 }),

  kind(SKYGOLD, 'skygold', 'Skygold', 'Gold', [
    [1.0, 0.808, 0.353], [0.949, 0.741, 0.302], [0.741, 0.541, 0.208],
  ], { glow: 0.46, ping: 528, grit: 0.78 }),

  kind(EMBERWOOD, 'emberwood', 'Emberwood', 'Ember', [
    [0.845, 0.62, 0.416], [0.667, 0.408, 0.278], [0.502, 0.298, 0.208],
  ], { glow: 0.0, ping: 152, grit: 0.92 }),

  kind(LEAFPUFF, 'leafpuff', 'Leafpuff', 'Puff', [
    [0.616, 0.914, 0.682], [0.506, 0.831, 0.596], [0.404, 0.71, 0.518],
  ], { glow: 0.08, ping: 646, grit: 0.86 }),

  kind(VOIDGLASS, 'voidglass', 'Voidglass', 'Void', [
    [0.416, 0.337, 0.678], [0.337, 0.267, 0.565], [0.235, 0.184, 0.416],
  ], { glow: 0.27, ping: 268, grit: 0.22 }),
];

export const BUILD_ORDER = [CLOUDSTONE, MOSSROCK, EMBERWOOD, LEAFPUFF, SKYGOLD, VOIDGLASS];

export function blockOf(id) {
  return id > 0 && id < BLOCKS.length ? BLOCKS[id] : null;
}

export function toneOf(id, face) {
  const b = BLOCKS[id];
  if (!b) return ZERO;
  if (face === 1) return b.crown;
  if (face === 0) return b.underside;
  return b.flank;
}

const ZERO = [0, 0, 0];

export function isSolidId(id) {
  return id !== AIR;
}
