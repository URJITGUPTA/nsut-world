/**
 * Avatar configuration. Every field is an index into the option tables
 * below, which keeps network payloads tiny and makes server-side
 * sanitisation trivial (clamp each index).
 */
export interface AvatarConfig {
  skin: number;
  hair: number;
  hairColor: number;
  face: number;
  shirt: number;
  shirtColor: number;
  pants: number;
  pantsColor: number;
  shoes: number;
  accessory: number;
  backpack: number;
}

export const AVATAR_OPTIONS = {
  skin: ['#f6d3b3', '#e8b98f', '#d49a6a', '#b97a4e', '#8d5a36', '#5e3a22'],
  hair: ['Short', 'Spiky', 'Long', 'Ponytail', 'Bun', 'Curly', 'Buzz', 'Side part', 'Bob', 'Turban', 'Balding'],
  hairColor: ['#1d1a1f', '#3b2a20', '#5a3a22', '#8a5a2b', '#c08a3e', '#a33b2a', '#5b5f6b', '#2f4c7a', '#dcd8cf'],
  face: ['Neutral', 'Smile', 'Sleepy', 'Wink', 'Blush', 'Grumpy'],
  shirt: ['T-shirt', 'Hoodie', 'Kurta', 'Shirt', 'Jacket'],
  shirtColor: ['#7a1f2e', '#2f5e9e', '#2e7d5b', '#e0a82e', '#f2efe6', '#2b2530', '#d96a3b', '#7b5ea7', '#4aa3b8', '#e58fb0'],
  pants: ['Jeans', 'Trousers', 'Shorts', 'Skirt', 'Track pants'],
  pantsColor: ['#2c3e66', '#3b3342', '#7a6a55', '#1f2a2e', '#5a6b7a', '#8a2f3a'],
  shoes: ['#2b2530', '#f2efe6', '#8a5a2b', '#c0392b', '#2f5e9e'],
  accessory: ['None', 'Glasses', 'Sunglasses', 'Cap', 'Headphones', 'Beanie'],
  backpack: ['None', '#2b2530', '#7a1f2e', '#2f5e9e', '#2e7d5b', '#e0a82e'],
} as const;

export type AvatarField = keyof AvatarConfig;
export const AVATAR_FIELDS = Object.keys(AVATAR_OPTIONS) as AvatarField[];

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: 2,
  hair: 0,
  hairColor: 0,
  face: 1,
  shirt: 0,
  shirtColor: 0,
  pants: 0,
  pantsColor: 0,
  shoes: 1,
  accessory: 0,
  backpack: 1,
};

export function sanitizeAvatar(input: unknown): AvatarConfig {
  const out = { ...DEFAULT_AVATAR };
  if (!input || typeof input !== 'object') return out;
  for (const f of AVATAR_FIELDS) {
    const v = Number((input as Record<string, unknown>)[f]);
    const n = AVATAR_OPTIONS[f].length;
    if (Number.isInteger(v) && v >= 0 && v < n) out[f] = v;
  }
  return out;
}

export function randomAvatar(rand: () => number = Math.random): AvatarConfig {
  const out = { ...DEFAULT_AVATAR };
  for (const f of AVATAR_FIELDS) out[f] = Math.floor(rand() * AVATAR_OPTIONS[f].length);
  if (rand() < 0.5) out.accessory = 0;
  return out;
}

/** Stable key used to cache generated sprite sheets. */
export function avatarKey(a: AvatarConfig) {
  return 'av_' + AVATAR_FIELDS.map((f) => a[f]).join('-');
}
