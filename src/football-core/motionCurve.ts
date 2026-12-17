/** Resample a uniformly spaced film trace. Preserve the direction of each interval
 * and settle at both ends when it joins a held pose. No playback history. */
export function motionCurve(keys: readonly number[], phase: number) {
  if (!keys.length || !Number.isFinite(phase)) return 0;
  if (phase <= 0 || keys.length === 1) return keys[0];
  if (phase >= 1) return keys[keys.length - 1];
  const t = phase * (keys.length - 1);
  const i = Math.floor(t);
  const a = keys[i], b = keys[i+1], u = t-i;
  const tangent = (l:number, r:number) => l*r > 0 ? 2*l*r/(l+r) : 0;
  const incoming = tangent(a-(keys[i-1] ?? a), b-a);
  const outgoing = tangent(b-a, (keys[i+2] ?? b)-b);
  return a + (b-a)*u*u*(3-2*u) + u*(1-u)*((1-u)*incoming-u*outgoing);
}
