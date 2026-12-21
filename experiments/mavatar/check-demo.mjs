import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createDemoServer } from './server.mjs';
import upstream from './upstream.json' with { type: 'json' };
import { readingPose, relaxedPose } from './mesh-bridge.mjs';
import { VOWELS } from './studio/packages/runtime/src/engine/kana.js';
import { createRig, PARAMS } from './studio/packages/runtime/src/engine/rig.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const requireStudio = createRequire(new URL('./studio/package.json', import.meta.url));
const { chromium } = requireStudio('@playwright/test');
const { unzipSync } = requireStudio('fflate');
const projectName = process.argv[2] || 'frieren-chest';
const hasBook = projectName === 'frieren-book';
assert(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(projectName), 'invalid local project name');
const project = path.join(root, 'studio/projects', projectName);
let study = {};
try { study = JSON.parse(await readFile(path.join(project, 'study.json'), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
let facePresets = {};
try { facePresets = JSON.parse(await readFile(path.join(project, 'expressions/bridge.json'), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const output = path.join(project, 'review-demo');
await mkdir(output, { recursive: true });
const rig = JSON.parse(await readFile(path.join(project, 'rig.json'), 'utf8'));
const defaults = Object.fromEntries(PARAMS.map(p => [p.id, p.def]));
const roi = study.roi || { leftHand: [170, 785, 325, 850], rightHand: [750, 780, 880, 850],
  chest: [15, 750, 1018, 1370], legs: [375, 850, 715, 1540] };
const poses = { breath: { breath: 1 }, left: { bodyAngleX: -10, bodyAngleZ: -8, angleX: -30, angleZ: -15, breath: 1 },
  right: { bodyAngleX: 10, bodyAngleZ: 8, angleX: 30, angleZ: 15, breath: 1 } };
if (hasBook) Object.assign(poses, { readingLeft: readingPose(0.6), readingRight: readingPose(6.5) });
const result = { project: projectName, upstream: upstream.commit, checks: [], numerical: {}, pixels: {} };
const archiveBytes = new Uint8Array(await readFile(path.join(project, 'frieren-runtime.mavatar')));
result.avatarBytes = archiveBytes.length;
result.avatarSha256 = createHash('sha256').update(archiveBytes).digest('hex');
const archive = unzipSync(archiveBytes);
assert(!Object.keys(archive).some(name => /(^|\/)source\.png$/.test(name)));
result.checks.push('archive omits source.png');
const spriteManifest = JSON.parse(Buffer.from(archive['built/sprites/sprites.json']).toString('utf8'));
for (const name of ['eyes_sad_0', 'eyes_sad_1', 'mouth_angry']) {
  assert(spriteManifest.layers[name] && archive[`built/sprites/${name}.png`], `${name} absent from exported archive`);
}
assert(!spriteManifest.layers.mouth_sad && !archive['built/sprites/mouth_sad.png'], 'sad face must retain the original closed mouth');
result.checks.push('exported archive retains sad eyes and angry mouth, omits the exaggerated sad mouth');
const overlayManifest = JSON.parse(Buffer.from(archive['built/overlays/overlays.json']).toString('utf8'));
for (const name of ['awkward-eyes', 'awkward-mouth']) {
  assert(overlayManifest.overlays.some(item => item.name === name && archive[`built/overlays/${item.file}`]), `${name} overlay missing`);
}
for (const face of Object.values(facePresets)) for (const name of [face.eyeOverlay, face.mouthOverlay].filter(Boolean)) {
  assert(overlayManifest.overlays.some(item => item.name === name && archive[`built/overlays/${item.file}`]), `${name} overlay missing`);
}
result.checks.push('native archive includes independent awkward eye and mouth overlays');
const samples = Array.from({ length: 860 }, (_, i) => relaxedPose(i / 100).eyeLOpen);
result.relaxedTiming = { openFraction: samples.filter(value => value >= 0.75).length / samples.length,
  halfFraction: samples.filter(value => value >= 0.3 && value < 0.75).length / samples.length,
  closedFraction: samples.filter(value => value < 0.3).length / samples.length };
assert(result.relaxedTiming.openFraction > 0.8 && result.relaxedTiming.halfFraction < 0.1);
assert(result.relaxedTiming.closedFraction > 0);
result.checks.push('relaxed timing spends >80% open and <10% half-open, with a brief closed rest');

// Evaluate the actual upstream deformer at densely sampled points, not a second implementation.
const model = createRig(rig);
const physics = { gain: 0, strands: [], bunL: [0, 0], bunR: [0, 0] };
for (const [name, box] of Object.entries(roi)) {
  let max = 0;
  for (let y = box[1]; y <= box[3]; y += 5) for (let x = box[0]; x <= box[2]; x += 5) {
    const weights = model.baseWeights(x, y);
    for (const values of Object.values(poses)) {
      const transformed = model.deformBase(x, y, weights, { ...defaults, ...values }, physics, [0, 0]);
      max = Math.max(max, Math.hypot(transformed[0] - x, transformed[1] - y));
    }
  }
  result.numerical[name] = { maxSourcePixelDisplacement: max };
  assert(max < 0.001, `${name} drifted ${max} source pixels`);
}
result.checks.push('anchored ROI source displacement < 0.001px under extreme poses');

const server = createDemoServer(projectName);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch();
  result.browser = browser.version();
  const context = await browser.newContext({ viewport: { width: 1280, height: 940 }, deviceScaleFactor: 1,
    recordVideo: { dir: path.join(output, 'video'), size: { width: 1280, height: 940 } } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const external = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) { external.push(url.origin); return route.abort(); }
    return route.continue();
  });
  const loadStarted = Date.now();
  await page.goto(origin);
  await page.waitForFunction(() => window.mavatarDemo?.state.status === 'ready');
  result.initialLoadMs = Date.now() - loadStarted;
  result.availableExpressions = await page.evaluate(() => window.mavatarDemo.element.avatar.expressions);
  result.checks.push('real .mavatar loads in WebGL2 with only local assets');
  await page.screenshot({ path: path.join(output, 'desktop.png'), fullPage: true });
  result.pixels = await page.evaluate(({ defaults, roi, poses, rig }) => {
    const el = window.mavatarDemo.element, av = el.avatar;
    el.paused = true;
    av.setAutoIdle(false); av.setAutoMotion(false); av.setEmotion(null); av.setExpression('neutral');
    const canvas = el.shadowRoot.querySelector('canvas');
    const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height;
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    const snapshot = () => { ctx.clearRect(0, 0, copy.width, copy.height); ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, copy.width, copy.height).data; };
    av.setParameters(defaults); av.advance(1, 60);
    const base = snapshot();
    const scale = Math.min(canvas.width / (rig.image.width * (1 + 2 * rig.view.padSide)), canvas.height / (rig.image.height * (1 + rig.view.padTop)));
    const ox = (canvas.width - rig.image.width * scale) / 2, oy = canvas.height - rig.image.height * scale;
    const stats = {};
    for (const [pose, values] of Object.entries(poses)) {
      av.setParameters({ ...defaults, ...values }); av.advance(1, 60);
      const data = snapshot(); stats[pose] = {};
      for (const [name, [x0, y0, x1, y1]] of Object.entries(roi)) {
        let maximum = 0, changed = 0, sum = 0, pixels = 0;
        for (let y = Math.ceil(oy + y0 * scale); y < Math.floor(oy + y1 * scale); y++) {
          for (let x = Math.ceil(ox + x0 * scale); x < Math.floor(ox + x1 * scale); x++) {
            const index = (y * canvas.width + x) * 4;
            let delta = 0;
            for (let k = 0; k < 4; k++) delta = Math.max(delta, Math.abs(data[index + k] - base[index + k]));
            maximum = Math.max(maximum, delta); changed += delta > 8 ? 1 : 0; sum += delta; pixels++;
          }
        }
        stats[pose][name] = { maxChannelDelta: maximum, pixelsOver8: changed, meanDelta: sum / pixels, pixels };
      }
    }
    let readingEyePixels, underEyeBlush;
    if (poses.readingLeft) {
      // Hold the head and physics still. The painted eyes must respond to gaze
      // during reading, and remain unmodified for the original sad expression.
      av.setExpression('sad', { parameters: false });
      const changed = readingGaze => {
        const render = gazeX => {
          av.setParameters({ ...defaults, ...poses.readingLeft, readingGaze, gazeX });
          av.advance(0);
          return snapshot();
        };
        const left = render(-0.85), right = render(0.85);
        let count = 0;
        for (let i = 0; i < left.length; i += 4) {
          if (Math.abs(left[i + 1] - right[i + 1]) > 4) count++;
        }
        return count;
      };
      readingEyePixels = { reading: changed(1), sad: changed(0) };
      av.setExpression('neutral');

      // At 1:1, sample skin inside both eyelid sprites, just below the lashes.
      // Checking the blush parameter alone misses opaque patches over the cheeks.
      av.setViewport({ scale: 1, x: 445, y: 200 });
      const step = (open, frames, smile = 0) => {
        av.setParameters({ ...defaults, eyeLOpen: open, eyeROpen: open, eyeSmile: smile, eyeSmileL: smile });
        av.advance(frames / 60, 60);
        const pixels = snapshot();
        return [500, 620].map(cx => {
          let red = 0;
          for (let y = 268; y < 273; y++) for (let x = cx - 3; x <= cx + 3; x++) {
            const i = ((y - 200) * canvas.width + x - 445) * 4;
            red += pixels[i] - pixels[i + 1];
          }
          return Math.round(red / 35);
        });
      };
      window.mavatarDemo.setEmotion('shy');
      underEyeBlush = { open: step(1, 42), half: step(0.63, 0), closed: step(0, 0),
        smiling: step(0, 0, 1), reopened: step(1, 0) };
      window.mavatarDemo.setEmotion('halfLidded');
      underEyeBlush.fading = step(1, 3);
      underEyeBlush.settled = step(1, 42);
      window.mavatarDemo.setEmotion('neutral');
      av.setViewport(null);
    }
    av.setParameters({}); av.setAutoIdle(true); el.paused = false;
    return { canvas: [canvas.width, canvas.height], poses: stats, readingEyePixels, underEyeBlush };
  }, { defaults, roi, poses, rig });
  for (const [pose, values] of Object.entries(result.pixels.poses)) for (const [name, stats] of Object.entries(values)) {
    assert.equal(stats.pixelsOver8, 0, `${pose}/${name} visibly changed`);
  }
  result.checks.push(`350px rendered ${Object.keys(roi).join('/')} ROI: no pixels differ by >8/255`);
  if (hasBook) {
    const blush = result.pixels.underEyeBlush;
    for (const side of [0, 1]) {
      for (const pose of ['half', 'closed', 'smiling', 'reopened']) {
        assert(Math.abs(blush[pose][side] - blush.open[side]) < 8, `blush changed at ${pose} eye ${side}`);
      }
      assert(blush.open[side] > blush.fading[side] + 6 && blush.fading[side] > blush.settled[side] + 6,
        'blush should fade gradually from shy to half-lidded');
    }
    result.checks.push('both cheeks keep their tint through a blink and fade together with the expression');
  }
  const comparisonEmotions = ['neutral', 'happy', ...(facePresets.good_mood ? ['good_mood'] : []),
    'angry', 'sad', 'surprised', hasBook ? 'reading' : 'relaxed', 'awkward', ...(facePresets.smug ? ['smug'] : []),
    ...(hasBook ? ['shy', 'halfLidded', 'wink'] : [])];
  const expressions = await page.evaluate(async ({ defaults, rig, faceCrop, comparisonEmotions }) => {
    const bridge = window.mavatarDemo, el = bridge.element, av = el.avatar;
    el.paused = true;
    av.setAutoIdle(false);
    // Hold unrelated pose parameters fixed for the comparison, while keeping
    // the actual overrides supplied by the bridge.
    const setParameters = av.setParameters.bind(av);
    av.setParameters = (values, ...args) => setParameters({ ...defaults, ...values }, ...args);
    const result = {};
    const canvas = el.shadowRoot.querySelector('canvas');
    const sheet = document.createElement('canvas'); sheet.width = comparisonEmotions.length * 234; sheet.height = 570;
    const ctx = sheet.getContext('2d'); ctx.fillStyle = '#192421'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    const scale = Math.min(canvas.width / (rig.image.width * (1 + 2 * rig.view.padSide)), canvas.height / (rig.image.height * (1 + rig.view.padTop)));
    const ox = (canvas.width - rig.image.width * scale) / 2, oy = canvas.height - rig.image.height * scale;
    let column = 0;
    for (const emotion of comparisonEmotions) {
      av.setParameters(defaults);
      bridge.setEmotion(emotion);
      av.advance(0.8, 60);
      result[emotion] = { expression: av.getExpression().name, parameters: av.getParameters() };
      const x = column++ * 234;
      ctx.drawImage(canvas, x, 0, 234, 350);
      ctx.fillStyle = '#e4e9df'; ctx.font = '16px sans-serif'; ctx.fillText(emotion, x + 12, 375);
      ctx.drawImage(canvas, ox + faceCrop[0] * scale, oy + faceCrop[1] * scale, faceCrop[2] * scale, faceCrop[3] * scale, x + 8, 405, 218, 103);
      if (emotion === 'happy') {
        bridge.startSpeaking(); bridge.stopSpeaking(); av.advance(2, 60);
        result.afterSpeech = av.getExpression().name;
      }
    }
    // Restore the normal animation path for the following lifecycle checks.
    av.setParameters = setParameters;
    bridge.setEmotion('neutral'); av.setParameters({}); av.setAutoIdle(true); el.paused = false;
    result.comparison = sheet.toDataURL('image/png');
    return result;
  }, { defaults, rig, faceCrop: study.faceCrop || [325, 155, 435, 205], comparisonEmotions });
  await writeFile(path.join(output, 'emotions.png'), Buffer.from(expressions.comparison.split(',')[1], 'base64'));
  delete expressions.comparison;
  assert(expressions.happy.parameters.eyeLOpen < 0.1);
  assert(expressions.happy.parameters.eyeSmile > 0.9);
  assert(expressions.surprised.parameters.mouthOpen > 0.5);
  if (facePresets.angry) {
    assert(expressions.angry.parameters.browAngle > 0 && expressions.angry.parameters.browAngle < 0.2);
    assert(expressions.angry.parameters.browY > -0.15);
    assert(expressions.angry.parameters.eyeLOpen > 0.9, 'restrained anger should keep the original open eyes');
    assert(expressions.good_mood.parameters.eyeLOpen > 0.9, 'good mood should be distinct from closed-eye happiness');
  } else {
    assert(expressions.angry.parameters.browAngle > 0.7);
    assert(expressions.angry.parameters.eyeLOpen > 0.71 && expressions.angry.parameters.eyeLOpen < 0.73);
  }
  assert(expressions.sad.parameters.browAngle < -0.7);
  assert(expressions.sad.parameters.mouthOpen < 0.01);
  if (hasBook) {
    const extra = { shy: '照れ', halfLidded: 'ジト目', wink: 'ウインク' };
    assert.equal(await page.locator('[data-emotion]').count(), comparisonEmotions.length);
    for (const [id, label] of Object.entries(extra)) {
      assert.equal(await page.locator(`[data-emotion="${id}"]`).textContent(), label);
      assert.equal(expressions[id].expression, id);
    }
    const shy = expressions.shy.parameters, half = expressions.halfLidded.parameters, wink = expressions.wink.parameters;
    assert(shy.blush > 0.95 && shy.gazeX > 0.6 && shy.browAngle < 0);
    assert(Math.abs(half.eyeLOpen - 0.5) < 0.01 && Math.abs(half.eyeROpen - 0.5) < 0.01);
    assert(wink.eyeLOpen < 0.1 && wink.eyeSmileL > 0.9 && wink.eyeROpen > 0.9);
    const smile = await page.evaluate(() => {
      const b = window.mavatarDemo, el = b.element;
      document.querySelector('[data-emotion="wink"]').click();
      const resting = el.overlays;
      b.speakKana('あー。');
      const speaking = el.overlays;
      b.stopSpeaking();
      const restored = el.overlays;
      b.setEmotion('neutral');
      return { resting, speaking, restored, cleared: el.overlays };
    });
    assert.deepEqual(smile, { resting: ['good-mood-mouth'], speaking: [], restored: ['good-mood-mouth'], cleared: [] });
    result.checks.push('shy blush, half-lidded eyes and a one-eye wink with a smile that yields to speech');
    assert(result.pixels.readingEyePixels.reading > 0, 'reading pupils must visibly track the page');
    assert.equal(result.pixels.readingEyePixels.sad, 0, 'sad eyes must retain the original drawing');
    assert.equal(await page.locator('[data-emotion="reading"]').textContent(), '読書');
    assert.equal(await page.locator('[data-emotion="relaxed"]').count(), 0);
    const cycle = await page.evaluate(() => {
      const b = window.mavatarDemo, el = b.element, av = el.avatar;
      el.paused = true;
      document.querySelector('[data-emotion="reading"]').click();
      const step = seconds => { av.advance(seconds, 60); return av.getParameters(); };
      const left = step(0.6), right = step(2.3);
      b.speakKana('あー。');
      const speaking = step(0.2);
      b.stopSpeaking();
      const next = step(0.6), blink = step(3), reopened = step(0.5);
      b.sleep(true);
      const asleep = av.getParameters();
      b.sleep(false); el.paused = true;
      const awake = step(0.2);
      b.setEmotion('neutral');
      const neutral = step(0.2);
      el.paused = false;
      return { left, right, speaking, next, blink, reopened, asleep, awake, neutral };
    });
    for (const p of [cycle.left, cycle.right, cycle.speaking, cycle.next, cycle.reopened, cycle.awake]) {
      assert(p.angleY < -20 && p.gazeY < -0.8);
      assert(Math.abs(p.eyeLOpen - expressions.sad.parameters.eyeLOpen) < 0.01 && p.eyeROpen === p.eyeLOpen);
      assert.equal(p.browAngle, 0);
    }
    assert(cycle.left.angleX < 0 && cycle.left.gazeX < 0);
    assert(cycle.right.angleX > 0 && cycle.right.gazeX > 0);
    assert(cycle.speaking.mouthOpen > 0.16 && cycle.speaking.gazeX < cycle.right.gazeX);
    assert(cycle.next.angleX < 0 && cycle.next.angleY < cycle.left.angleY);
    assert(cycle.blink.eyeLOpen < 0.3 && cycle.asleep.eyeLOpen < 0.1);
    assert(cycle.neutral.angleY > -20);
    result.checks.push('reading tracks the page, changes lines, blinks, speaks, wakes and releases the pose');
  } else {
    assert(expressions.relaxed.parameters.eyeLOpen > 0.8);
    assert(Math.abs(expressions.relaxed.parameters.browAngle) < 0.01);
    assert(expressions.relaxed.parameters.browY > 0);
  }
  assert(expressions.awkward.parameters.eyeLOpen < 0.1);
  assert.equal(expressions.afterSpeech, 'smile');
  result.expressions = expressions;
  result.checks.push('picker holds distinct expressions; happy uses smiling eyes, surprise opens mouth, speech end preserves selection');
  const relaxedCycle = await page.evaluate(() => {
    const bridge = window.mavatarDemo, el = bridge.element, av = el.avatar;
    el.paused = true; av.setAutoIdle(false); bridge.setEmotion('relaxed');
    av.advance(0.8, 60);
    const relaxed = av.getParameters();
    av.advance(4.1, 60);
    const closedRest = av.getParameters();
    av.advance(1, 60);
    const reopened = av.getParameters();
    bridge.sleep(true);
    const asleep = av.getParameters();
    bridge.sleep(false); el.paused = true; av.advance(0.8, 60);
    const awake = av.getParameters();
    bridge.setEmotion('neutral'); av.setAutoIdle(true); el.paused = false;
    return { relaxed, closedRest, reopened, asleep, awake };
  });
  assert(relaxedCycle.relaxed.eyeLOpen > 0.8);
  assert(relaxedCycle.closedRest.eyeLOpen < 0.1);
  assert(relaxedCycle.reopened.eyeLOpen > 0.8);
  assert(relaxedCycle.asleep.eyeLOpen < 0.1 && relaxedCycle.asleep.eyeROpen < 0.1);
  assert(Math.abs(relaxedCycle.awake.browAngle) < 0.01);
  result.checks.push('relaxed animation opens, slowly closes, reopens; sleep closes both eyes and wake restores relaxed face');
  const awkward = await page.evaluate(async () => {
    const b = window.mavatarDemo;
    b.setEmotion('awkward');
    const resting = b.element.overlays;
    b.startSpeaking(); const speaking = b.element.overlays;
    b.stopSpeaking(); const stopped = b.element.overlays;
    b.sleep(true); const sleeping = b.element.overlays;
    b.sleep(false); const awake = b.element.overlays;
    await b.load('/avatar.mavatar'); const reloaded = b.element.overlays;
    b.setEmotion('neutral'); const cleared = b.element.overlays;
    return { resting, speaking, stopped, sleeping, awake, reloaded, cleared };
  });
  for (const state of ['resting', 'stopped', 'awake', 'reloaded']) assert.deepEqual(awkward[state], ['awkward-eyes', 'awkward-mouth']);
  assert.deepEqual(awkward.speaking, ['awkward-eyes']);
  assert.deepEqual(awkward.sleeping, []); assert.deepEqual(awkward.cleared, []);
  result.checks.push('awkward overlays survive reload/wake, mouth yields to speech, and clear on emotion change');
  if (facePresets.smug) {
    const referenceStates = await page.evaluate(async () => {
      const b = window.mavatarDemo, results = {};
      for (const emotion of ['good_mood', 'smug']) {
        b.setEmotion(emotion);
        let el = b.element, av = el.avatar;
        el.paused = true; av.setAutoIdle(false); av.advance(0.2, 60);
        const record = results[emotion] = { resting: el.overlays };
        const parameters = av.getParameters();
        av.setParameters({ ...parameters, eyeLOpen: 0, eyeROpen: 0 }); av.advance(0);
        record.blinkClosed = el.overlays;
        av.setParameters({ ...parameters, eyeLOpen: 1, eyeROpen: 1 }); av.advance(0);
        record.blinkOpen = el.overlays;
        b.setEmotion(emotion);
        b.startSpeaking(); record.speaking = el.overlays;
        b.stopSpeaking(); record.stopped = el.overlays;
        b.speakKana('こんにちは。'); av.advance(0.1, 60); record.kana = el.overlays;
        b.stopSpeaking(); record.cancelled = el.overlays;
        b.speakKana('こんにちは。');
        for (let step = 0; step < 48 && av.getLipSyncState().active; step++) av.advance(0.25, 60);
        // Open-eye overlays intentionally yield to a native blink or an already
        // playing idle. Inspect restoration once that eye cycle has reopened.
        for (let step = 0; step < 40 && Math.min(av.getParameters().eyeLOpen, av.getParameters().eyeROpen) < 0.75; step++) av.advance(0.2, 60);
        record.kanaEnded = { overlays: el.overlays, speaking: b.state.speaking, active: av.getLipSyncState().active };
        b.sleep(true); record.sleeping = el.overlays;
        b.sleep(false); av.setAutoIdle(false); av.advance(0.5, 60);
        for (let step = 0; step < 40 && Math.min(av.getParameters().eyeLOpen, av.getParameters().eyeROpen) < 0.75; step++) av.advance(0.2, 60);
        record.awake = el.overlays;
        b.setVisible(false); record.hidden = { speaking: b.state.speaking, paused: el.paused };
        b.setVisible(true);
        await b.load('/avatar.mavatar'); el = b.element; av = el.avatar;
        el.paused = true; av.setAutoIdle(false); av.advance(0.2, 60); record.reloaded = el.overlays;
        b.setEmotion('neutral'); record.cleared = el.overlays;
        av.setParameters({}); av.setAutoIdle(true); el.paused = false;
      }
      return results;
    });
    result.referenceStates = referenceStates;
    for (const [emotion, states] of Object.entries(referenceStates)) {
      const mouth = emotion === 'smug' ? 'smug-mouth' : 'good-mood-mouth';
      const resting = emotion === 'smug' ? ['smug-eyes', mouth] : [mouth];
      for (const state of ['resting', 'blinkOpen', 'stopped', 'cancelled', 'awake', 'reloaded']) assert.deepEqual(states[state], resting, `${emotion}/${state}`);
      assert.deepEqual(states.blinkClosed, [mouth]);
      for (const state of ['speaking', 'kana']) assert(!states[state].includes(mouth), `${emotion}/${state} mouth must yield to lip sync`);
      assert.deepEqual(states.kanaEnded.overlays, resting);
      assert.equal(states.kanaEnded.speaking, false); assert.equal(states.kanaEnded.active, false);
      assert.deepEqual(states.sleeping, []); assert.deepEqual(states.cleared, []);
      assert.deepEqual(states.hidden, { speaking: false, paused: true });
    }
    result.checks.push('reference anger is restrained and good mood keeps open eyes');
    result.checks.push('smug eye drawing yields to closed blinks and restores on opening');
    result.checks.push('reference mouths yield to mock speech/kana, restore after natural kana end and cancellation');
    result.checks.push('good mood/smug survive sleep, visibility changes and reload without overlay leakage');
  }
  await page.click('[data-emotion="neutral"]');
  await page.mouse.move(2, 2);
  await page.waitForFunction(() => {
    const p = window.mavatarDemo.element.avatar.getParameters();
    return p.angleX < -9 && p.angleY > 5 && p.gazeX < -0.5 && p.gazeY > 0.35;
  });
  // The open book sits above the canvas midpoint, but below Frieren's eyes.
  const bounds = await page.locator('mesh-avatar').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height * 0.4);
  await page.waitForFunction(() => {
    const p = window.mavatarDemo.element.avatar.getParameters();
    return Math.abs(p.gazeX) < 0.1 && p.gazeY < -0.25 && p.angleY < -3;
  });
  await page.click('[data-emotion="awkward"]');
  await page.mouse.move(1278, 938);
  await page.waitForFunction(() => {
    const p = window.mavatarDemo.element.avatar.getParameters();
    return p.angleX > 9 && p.angleY < -5 && p.gazeX > 0.5 && p.gazeY < -0.35;
  });
  const held = await page.evaluate(() => {
    const el = window.mavatarDemo.element;
    const tracking = el.avatar.getParameters();
    el.paused = true; // Element clears its pointer override on pause.
    el.avatar.advance(0);
    const released = el.avatar.getParameters();
    el.paused = false;
    return [tracking, released];
  });
  for (const p of held) {
    assert.equal(p.eyeLOpen, 0);
    assert.equal(p.browAngle, -0.15);
  }
  await page.click(hasBook ? '[data-emotion="reading"]' : '[data-emotion="relaxed"]');
  await page.mouse.move(3, 3);
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.followPointer), false);
  if (hasBook) await page.waitForFunction(() => window.mavatarDemo.element.avatar.getParameters().gazeY < -0.85);
  result.checks.push('pointer follows both axes, preserves the held face and yields to reading/rest');
  await page.click('[data-emotion="happy"]');
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.followPointer), true);
  await page.click('#say');
  await page.waitForFunction(() => window.mavatarDemo.state.speaking);
  await page.waitForFunction(() => document.getElementById('dialog').textContent.length >= 4);
  await page.click('#cancel');
  assert.equal(await page.evaluate(() => window.mavatarDemo.state.speaking), false);
  await page.click('#kana');
  await page.waitForFunction(() => window.mavatarDemo.element.avatar.getLipSyncState().active);
  await page.click('#cancel');
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.avatar.getLipSyncState().active), false);
  result.checks.push('Japanese stream / five-vowel preview start and cancel');
  const japanese = await page.evaluate(() => {
    const b = window.mavatarDemo, el = b.element, av = el.avatar;
    el.paused = true; av.setAutoIdle(false); b.setEmotion('neutral'); av.setParameters({});
    const events = [];
    const listener = () => { if (b.state.speaking) events.push({ text: b.state.speechText, vowel: b.state.speechVowel }); };
    b.addEventListener('statechange', listener);
    b.speakKana('あいうえお、きゃティまんっコー。', { moraSeconds: 0.3 });
    const samples = [];
    av.advance(0.15, 60);
    for (let index = 0; index < 6; index++) {
      samples.push({ ...b.state, parameters: av.getParameters(), dialog: document.getElementById('dialog').textContent });
      av.advance(0.3, 60);
    }
    av.advance(8, 60);
    const ended = { ...b.state, active: av.getLipSyncState().active };
    b.speakKana('あいうえお'); av.advance(0.2, 60); b.stopSpeaking();
    const cancelledText = b.state.speechText;
    av.advance(1, 60);
    const cancelled = { ...b.state, active: av.getLipSyncState().active };
    const invalid = b.speakKana('魔法の本');
    const rejected = { invalid, error: b.state.speechError, active: av.getLipSyncState().active };
    b.speakKana('いー'); b.setVisible(false); av.advance(1, 60);
    const hidden = { speaking: b.state.speaking, active: av.getLipSyncState().active };
    b.setVisible(true);
    b.speakKana('いー'); b.sleep(true);
    const asleep = { speaking: b.state.speaking, active: av.getLipSyncState().active };
    b.sleep(false); b.speakKana('あ'); av.advance(2, 60);
    b.removeEventListener('statechange', listener);
    const framesFor = (text, moraSeconds, fps) => {
      b.speakKana(text, { moraSeconds });
      const frames = [];
      for (let frame = 0; frame < fps * 2 && b.state.speaking; frame++) {
        av.advance(1 / fps, fps);
        if (b.state.speaking) frames.push({ text: b.state.speechText, open: av.getParameters().mouthOpen });
      }
      return frames;
    };
    const boundaries = {
      fast: framesFor('おか', 0.1, 60),
      skippedDip: framesFor('おか', 0.1, 20),
      repeatedVowel: framesFor('おお', 0.1, 60),
      narrowVowel: framesFor('あふ', 0.19, 120),
      bilabial: framesFor('おま', 0.1, 20),
      glide: framesFor('あい', 0.19, 120),
    };
    // Forced closure frames rewind the line; long lines must still end on schedule.
    const elapsedFor = (text, moraSeconds, fps) => {
      b.speakKana(text, { moraSeconds });
      let frames = 0;
      while (b.state.speaking && frames < fps * 10) { av.advance(1 / fps, fps); frames++; }
      return frames / fps;
    };
    const timing = { lowFps: elapsedFor('おかおかおかおかおかおかおかおかおかおか', 0.1, 20),
      bilabialLowFps: elapsedFor('おまおまおまおまおまおまおまおまおまおま', 0.1, 20) };
    b.setEmotion('surprised'); av.advance(0.6, 60);
    boundaries.surprised = framesFor('おか', 0.1, 60);
    const restoredSurprise = av.getParameters().mouthOpen;
    b.setEmotion('neutral');
    av.setAutoIdle(true); el.paused = false;
    return { samples, events, ended, cancelledText, cancelled, rejected, hidden, asleep, boundaries, timing, restoredSurprise };
  });
  for (let i = 0; i < 5; i++) {
    const sample = japanese.samples[i], vowel = 'aiueo'[i];
    assert.equal(sample.speechVowel, vowel);
    assert.equal(sample.speechText, 'あいうえお'.slice(0, i + 1));
    assert.equal(sample.dialog, sample.speechText);
    assert(Math.abs(sample.parameters.mouthForm - VOWELS[vowel].form) < 0.01, `${vowel} rendered wrong vowel`);
  }
  assert.equal(japanese.samples[5].speechVowel, 'n');
  assert(japanese.samples[0].parameters.mouthOpen < 0.6, 'a must stay in the restrained half-open drawing');
  assert(japanese.samples[0].parameters.mouthOpen < japanese.samples[4].parameters.mouthOpen, 'a must open less than o');
  for (let i = 1; i < 5; i++) {
    assert(Math.abs(japanese.samples[i].parameters.mouthOpen - VOWELS['aiueo'[i]].open * 0.82) < 0.02,
      'smaller a setting must not leak into other vowels');
  }
  assert(japanese.samples[5].parameters.mouthOpen < 0.05, 'punctuation must close the mouth');
  assert.equal(japanese.ended.speaking, false); assert.equal(japanese.ended.active, false);
  assert.equal(japanese.ended.speechText, 'あいうえお、きゃティまんっコー。');
  assert.equal(japanese.cancelled.speechText, japanese.cancelledText);
  assert.equal(japanese.cancelled.speaking, false); assert.equal(japanese.cancelled.active, false);
  assert.equal(japanese.rejected.invalid, false); assert(japanese.rejected.error.includes('かな'));
  assert.equal(japanese.rejected.active, false);
  assert.deepEqual(japanese.hidden, { speaking: false, active: false });
  assert.deepEqual(japanese.asleep, { speaking: false, active: false });
  for (const [name, first, next] of [['fast', 'お', 'おか'], ['skippedDip', 'お', 'おか'],
    ['repeatedVowel', 'お', 'おお'], ['narrowVowel', 'あ', 'あふ'], ['surprised', 'お', 'おか']]) {
    const frames = japanese.boundaries[name];
    assert(frames.some(frame => frame.text === first && frame.open < 0.16), `${name}: close before revealing the next mora`);
    assert(frames.find(frame => frame.text === next)?.open >= 0.18, `${name}: visibly open on the first frame of the next mora`);
  }
  const bilabial = japanese.boundaries.bilabial.filter(frame => frame.text === 'おま');
  assert(bilabial[0]?.open < 0.16 && bilabial.some(frame => frame.open >= 0.18), 'bilabial onset closes before opening');
  const glide = japanese.boundaries.glide.filter(frame => frame.text);
  assert(glide.every(frame => frame.open >= 0.18) && glide.some(frame => frame.text === 'あい'), 'vowel glide stays open');
  assert(japanese.restoredSurprise > 0.5, 'surprised mouth returns after speech');
  result.checks.push('mora boundaries render a closed dip and reveal the next vowel on a visibly open frame');
  // 20 moras x 0.1 s: allow two 20 fps frames for the final closure and the done frame.
  for (const [name, seconds] of Object.entries(japanese.timing)) {
    assert(Math.abs(seconds - 2) <= 0.1 + 1e-9, `${name}: line took ${seconds}s instead of 2s`);
  }
  result.checks.push('forced closure frames do not lengthen long kana lines at 20 fps');
  result.japanese = japanese;
  result.checks.push('all five rendered vowels and streamed kana agree on the same simulation clock; punctuation closes the mouth');
  result.checks.push('Japanese timeline completes, cancels without late text, rejects kanji and stops on hide/sleep');
  await page.click('[data-emotion="happy"]');
  await page.click('#sleep');
  await page.waitForFunction(() => window.mavatarDemo.state.sleeping);
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.followPointer), false);
  await page.screenshot({ path: path.join(output, 'sleep.png'), fullPage: true });
  await page.click('#sleep');
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.followPointer), true);
  assert.equal(await page.evaluate(() => window.mavatarDemo.element.avatar.getExpression().name), 'smile');
  await page.click('#visibility');
  assert.equal(await page.locator('#avatar-host').isVisible(), false);
  await page.click('#visibility');
  assert.equal(await page.locator('#avatar-host').isVisible(), true);
  result.checks.push('sleep / wake / hide / show');
  const rapid = await page.evaluate(async () => {
    const b = window.mavatarDemo;
    return Promise.all([b.load('/avatar.mavatar?generation=old'), b.load('/avatar.mavatar?generation=new')]);
  });
  assert.deepEqual(rapid, [false, true]);
  assert.equal(await page.locator('mesh-avatar').count(), 1);
  result.checks.push('overlapping loads settle [false,true], one current avatar');
  await page.click('#fallback');
  await page.waitForFunction(() => window.mavatarDemo.state.status === 'error');
  assert.equal(await page.locator('#poster').isVisible(), true);
  assert.equal(await page.locator('mesh-avatar').count(), 0);
  await page.click('#reload');
  await page.waitForFunction(() => window.mavatarDemo.state.status === 'ready');
  result.checks.push('404 fallback and recovery');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, 'mobile.png'), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  result.checks.push('390px viewport without horizontal overflow');
  const destroyed = await page.evaluate(async () => {
    const b = window.mavatarDemo;
    const pending = b.load('/avatar.mavatar'); b.destroy(); return pending;
  });
  assert.equal(destroyed, false);
  assert.equal(await page.locator('mesh-avatar').count(), 0);
  result.checks.push('destroy cancels in-flight load');
  await context.close();

  const noGL = await browser.newContext();
  await noGL.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (type === 'webgl2') return null;
      return getContext.call(this, type, ...args);
    };
  });
  const fallbackPage = await noGL.newPage();
  await fallbackPage.goto(origin);
  await fallbackPage.waitForFunction(() => window.mavatarDemo?.state.status === 'error');
  assert.equal(await fallbackPage.locator('#poster').isVisible(), true);
  result.checks.push('no WebGL2 shows complete poster');
  await noGL.close();
  const reduced = await browser.newContext({ reducedMotion: 'reduce' });
  const reducedPage = await reduced.newPage();
  await reducedPage.goto(origin);
  await reducedPage.waitForFunction(() => window.mavatarDemo?.state.status === 'ready');
  assert(await reducedPage.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  result.checks.push('prefers-reduced-motion loads successfully (upstream reduces hair sway)');
  await reduced.close();
  assert.deepEqual(external, [], 'avatar contacted an external host');
  assert.deepEqual(errors, [], 'browser script errors');
  result.checks.push('no page errors or external requests');
  result.passed = true;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'results.json'), JSON.stringify(result, null, 2));
}
console.log(JSON.stringify(result, null, 2));
