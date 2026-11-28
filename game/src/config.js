// Numbers and limits that shape the whole game: the skyline band where gravity
// can be turned over, the walker's body, the void limits and the world extent.
// Keeping them here means the HUD, the physics and the sky shader agree.

export const SKYLINE = { floor: 27, ceiling: 59 };

export const VOID_LIMITS = { below: -30, above: 110 };

export const BODY = {
  halfWidth: 0.3,
  halfHeight: 0.86,
  eyeHeight: 0.79,
  walkSpeed: 5.5,
  sprintSpeed: 8.4,
  jumpSpeed: 9.3,
  gravity: 27,
  stepHeight: 1.05,
};

export const WORLD_EXTENT = 116;
export const WORLD_FLOOR = -64;
export const WORLD_CEILING = 132;
export const CHUNK_SPAN = 16;

export const GEM_TOTAL = 6;

// Edge decay: blocks outside an island's protected core crack, then fall.
export const DECAY = {
  naturalDelay: 34,
  placedDelay: 21,
  crackTime: 6,
  spreadChance: 0.55,
};

// Colours used by the screen shader for the perpetual dawn sky.
export const SKY = {
  zenith: [0.043, 0.075, 0.168],
  middle: [0.192, 0.322, 0.463],
  horizon: [0.965, 0.706, 0.549],
  glow: [1.0, 0.816, 0.522],
  cloud: [0.72, 0.80, 0.92],
  cloudDeep: [0.36, 0.46, 0.62],
  fog: [0.62, 0.70, 0.80],
};
