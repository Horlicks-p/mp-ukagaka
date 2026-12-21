import { createHash } from 'node:crypto';
import upstream from './upstream.json' with { type: 'json' };

// Element 0.4.6 paints the sad eyes with fixed pupils. Reuse its halfEyeUv
// shader on those two layers only while reading. Keep the vendor file intact.
export function bookRuntime(bundle) {
  if (createHash('sha256').update(bundle).digest('hex').toUpperCase() !== upstream.standaloneSha256) {
    console.warn('Unexpected MAvatar runtime. Using the original painted eyes without pupil tracking.');
    return bundle;
  }
  // In the pinned sprite draw callback, $ is the pose and L is the eye index.
  // Modes 4/5 are the normal half lids, 6/7 use the wider opening for reading.
  return bundle.toString()
    .replace('const V = X[`${k}_${L}`];', `$&
            if (k === "eyes_sad" && V) V.layer.faceMode = $.readingGaze ? 6 + L : 0;`)
    .replace('halfEyeUv(uFace - 4, p)', 'halfEyeUv((uFace - 4) % 2, p)')
    .replace('clamp(gaze.y / height, -0.05, 0.05) * w',
      '(uFace >= 6 ? clamp(2.2 * gaze.y / height, -0.16, 0.16) : clamp(gaze.y / height, -0.05, 0.05)) * w');
}
