/** Global game constants shared by client and server. */
export const TILE = 16;

/** Movement speeds in world px / second. */
export const WALK_SPEED = 84;
/** Sprint speed while holding Shift. */
export const RUN_SPEED = 138;
export const CYCLE_SPEED = 150;

/** Networking cadence. */
export const NET_SEND_HZ = 15;
export const SNAPSHOT_HZ = 12;
export const BALL_HZ = 30;
export const INTERP_DELAY_MS = 140;

/** Social. */
export const CHAT_RADIUS = 14 * TILE;
export const CHAT_MAX_LEN = 140;
export const NAME_MIN = 2;
export const NAME_MAX = 16;

/** Interaction reach from the player's feet (px). */
export const INTERACT_RANGE = 18;

/** Instances. */
export const INSTANCE_CAPACITY = 40;
export const RECONNECT_GRACE_MS = 20_000;

/** One full in-game day lasts this long in real time (24 real minutes). */
export const DAY_LENGTH_MS = 24 * 60 * 1000;

/**
 * Player collision box: centred horizontally on (x), bottom edge on (y).
 * (x, y) is always the point between the character's feet.
 */
export const FEET_W = 10;
export const FEET_H = 6;
