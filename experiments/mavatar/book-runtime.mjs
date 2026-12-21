import { createHash } from 'node:crypto';
import upstream from './upstream.json' with { type: 'json' };

// Painted eyelids include skin below the lashes. Shade that skin in the same
// source coordinates as the face, before the renderer cross-fades the layers.
function shadeEyeSkin(source) {
  const start = source.indexOf('      float blush = exp(');
  const end = source.indexOf('    } else if (uFace >= 4)', start);
  const output = source.indexOf('    outColor = c * uAlpha;', end);
  if (start < 0 || end < 0 || output < 0) throw new Error('Unexpected MAvatar cheek shader');
  const blush = source.slice(start, end);
  // Negative mode uses the unwarped texture. Half lids and reading retain
  // their gaze UVs (4–7). Exclude the iris, eye whites and ink from the tint.
  const shader = `    if (uCheek > 0.0 && (uFace == 1 || uFace == -1 || uFace >= 4)) {
      float skin = c.a;
      if (uFace != 1) {
        // Premultiplied RGB already fades at the sprite's feathered edge.
        vec3 rgb = c.rgb / max(c.a, 0.001);
        skin = smoothstep(0.35, 0.7, rgb.r) * smoothstep(0.01, 0.055, rgb.r - rgb.b);
      }
${blush.replace(' * c.a);', ' * skin);')}    }
`;
  return (source.slice(0, start) + source.slice(end, output) + shader + source.slice(output))
    .replace('let _ = M.face ? 1 : 0;',
      'let _ = M.face ? 1 : (b.startsWith("eyes_") || b.endsWith("-eyes")) ? -1 : 0;');
}

// Adapt the pinned Element bundle in memory. Keep the vendor file intact.
export function previewRuntime(bundle, projectName) {
  if (!['frieren-book', 'frieren-chest'].includes(projectName)) return bundle;
  if (createHash('sha256').update(bundle).digest('hex').toUpperCase() !== upstream.standaloneSha256) {
    console.warn('Unexpected MAvatar runtime. Using the original pointer origin and painted eyes.');
    return bundle;
  }
  // Both 2:3 rigs put the eyes 15% down the source, about 19% down the padded
  // canvas. Normalize against the eyes before smoothing, including in close-up.
  const runtime = shadeEyeSkin(bundle.toString()).replace('y: r((n.top + n.height * 0.5 - e) / s)',
    'y: r((n.top + n.height * 0.19 - e) / Math.max(120, n.height * 0.25))');
  if (projectName !== 'frieren-book') return runtime;

  // Element 0.6.1 paints the sad eyes with fixed pupils. Reuse its halfEyeUv
  // shader on those two layers only while reading.
  // In the pinned sprite draw callback, O is the pose and D is the eye index.
  // Modes 4/5 are the normal half lids, 6/7 use the wider opening for reading.
  return runtime
    .replace('const $ = Y[`${se}_${D}`];', `$&
            if (se === "eyes_sad" && $) $.layer.faceMode = O.readingGaze ? 6 + D : -1;`)
    .replace('halfEyeUv(uFace - 4, p)', 'halfEyeUv((uFace - 4) % 2, p)')
    .replace('clamp(gaze.y / height, -0.05, 0.05) * w',
      '(uFace >= 6 ? clamp(2.2 * gaze.y / height, -0.16, 0.16) : clamp(gaze.y / height, -0.05, 0.05)) * w');
}
