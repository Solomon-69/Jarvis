// The loudness of an audio frame, for the onset line in the service log (routes.js).

/** Root mean square of a Float32 frame, 0 for an empty one. */
export function level(f) {
  let sum = 0;
  for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
  return f.length ? Math.sqrt(sum / f.length) : 0;
}
