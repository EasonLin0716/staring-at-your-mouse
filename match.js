// Pure functions: given a cursor position, work out how to place each photo so the gaze passes through the cursor.
//
// Photo annotation { w, h, eye: [x, y], angle, face }
//   eye   midpoint between the eyes, as 0..1 fractions of the photo
//   angle on-screen gaze direction in degrees: 0 = right, 90 = down, 180 = left, -90 = up
//   face  face height as a fraction of the photo height

export const MAX_ZOOM = 2.6; // maximum zoom relative to "just covers the view"; beyond this it gets blurry
const ZOOMS = [1, 1.15, 1.3, 1.5, 1.7, 1.9, 2.2, MAX_ZOOM];
export const MAX_GAP = 0.95; // maximum eye-to-cursor distance, in face heights
export const MAX_REACH = 0.4; // same, as a fraction of the short side of the view; stops big faces staring from half a screen away
export const MIN_FACE = 0.28; // minimum face height as a fraction of the short side; smaller faces are hard to read
const MIN_CHOICES = 12;
const RAD = Math.PI / 180;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Smallest difference between two angles, in degrees. */
export function angleDiff(a, b) {
  return Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
}

/** Find the offset with the best gaze for one flip and zoom setting. */
function place(photo, cursor, view, flip, zoom) {
  const scale = Math.max(view.w / photo.w, view.h / photo.h) * zoom;
  const w = photo.w * scale;
  const h = photo.h * scale;
  const ex = (flip ? 1 - photo.eye[0] : photo.eye[0]) * w;
  const ey = photo.eye[1] * h;
  const angle = flip ? 180 - photo.angle : photo.angle;
  const dx = Math.cos(angle * RAD);
  const dy = Math.sin(angle * RAD);
  const face = photo.face * h;

  // The photo must cover the view, so its top-left corner stays within [view - size, 0]
  const short = Math.min(view.w, view.h);
  const minX = view.w - w;
  const minY = view.h - h;
  let best = null;

  // Step back along the gaze by t to find where the eyes belong. Keep the cursor close to the face without covering it:
  // the edge of the face is near when looking sideways, but looking down has to clear the chin.
  const near = face * (dy > 0 ? 0.5 + 0.35 * dy : 0.5 - 0.15 * dy);
  const far = face * 2.5;
  const smallness = Math.max(0, MIN_FACE - face / short);
  for (let i = 0; i <= 20; i++) {
    const t = near + (far - near) * (i / 20) ** 2;
    const x = clamp(cursor.x - dx * t - ex, minX, 0);
    const y = clamp(cursor.y - dy * t - ey, minY, 0);
    const eyeX = x + ex;
    const eyeY = y + ey;
    const gx = cursor.x - eyeX;
    const gy = cursor.y - eyeY;
    const dist = Math.hypot(gx, gy);
    if (dist < near * 0.95) continue;
    // Keep the eyes on screen, or there is nobody to see looking
    const pad = Math.min(face * 0.45, short * 0.2);
    if (eyeX < pad || eyeX > view.w - pad || eyeY < pad || eyeY > view.h - pad) continue;

    const error = angleDiff(Math.atan2(gy, gx) / RAD, angle);
    const gap = dist / face;
    const reach = dist / short;
    const cost = error + ((dist - near) / face) * 15 + smallness * 60 + Math.max(0, reach - MAX_REACH) * 60 + (zoom - 1) * 2;
    if (!best || cost < best.cost) best = { x, y, scale, flip, error, gap, reach, smallness, cost, eyeX, eyeY };
  }
  return best;
}

/** Best placement of one photo for this cursor position, or null if there is none. */
export function fit(photo, cursor, view) {
  let best = null;
  for (const flip of photo.noflip ? [false] : [false, true]) {
    for (const zoom of ZOOMS) {
      const p = place(photo, cursor, view, flip, zoom);
      if (p && (!best || p.cost < best.cost)) best = p;
    }
  }
  return best;
}

/** Accurate gaze and a face close and large enough to be obviously looking at the cursor. */
export const isClear = (f) => f.error <= 3 && f.gap <= MAX_GAP && f.reach <= MAX_REACH && f.smallness <= 0.03;

/**
 * Pick a photo at random from all the clear ones, so the same spot does not always show the same person.
 * Photos never seen go first, then the ones seen longest ago. `history` lists files, newest first.
 */
export function pick(photos, cursor, view, history = [], random = Math.random) {
  const all = photos
    .map((photo) => ({ photo, ...(fit(photo, cursor, view) ?? { cost: Infinity }) }))
    .filter((c) => c.cost < Infinity)
    .sort((a, b) => a.cost - b.cost);
  if (!all.length) return null;
  const good = all.filter(isClear);
  // Corners and narrow phone screens may have few clear photos, so fall back to the closest matches
  const usable = good.length >= MIN_CHOICES ? good : all.slice(0, MIN_CHOICES);
  const unseen = usable.filter((c) => !history.includes(c.photo.file));
  const age = (c) => history.indexOf(c.photo.file);
  const choices = unseen.length ? unseen : usable.sort((a, b) => age(b) - age(a)).slice(0, Math.ceil(usable.length / 3));
  return choices[Math.floor(random() * choices.length)];
}
