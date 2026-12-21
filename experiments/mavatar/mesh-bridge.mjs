// Experimental renderer boundary. No WordPress, SSE or LLM dependencies.
import { prepareJapaneseLine, sampleJapaneseLine } from './japanese-speech.mjs';
const expressions = { neutral: 'neutral', happy: 'smile', sad: 'sad', angry: 'angry',
  surprised: 'surprise', relaxed: 'neutral', reading: 'sad', awkward: 'neutral',
  shy: 'shy', halfLidded: 'halfLidded', wink: 'wink' };
const emotions = new Set([...Object.keys(expressions), 'good_mood', 'smug']);
// The open-mouth sprite starts fading in at 0.16 and reaches half opacity at 0.18.
const closedMouthThreshold = 0.16;
const visibleMouthOpening = 0.18;

function smooth(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// A mostly open resting gaze with one slow close/hold/reopen in each 8.6 s cycle.
// This clock advances with rendered animation, so hidden or sleeping avatars do not catch up.
export function relaxedPose(seconds) {
  const phase = ((seconds % 8.6) + 8.6) % 8.6;
  let openness = 0.96;
  if (phase >= 4.5 && phase < 4.78) openness *= 1 - smooth((phase - 4.5) / 0.28);
  else if (phase >= 4.78 && phase < 5.1) openness = 0;
  else if (phase >= 5.1 && phase < 5.6) openness *= smooth((phase - 5.1) / 0.5);
  return { eyeLOpen: openness, eyeROpen: openness, browY: 0.12, browAngle: 0, blush: 0.08 };
}

// Read two lines, pausing at each end. The eyes return ahead of the head.
export function readingPose(seconds) {
  const phase = seconds % 7.2;
  const line = phase % 3.6;
  const gaze = 2 * (smooth((line - 0.3) / 2.35) - smooth((line - 2.95) / 0.26)) - 1;
  const turn = 2 * (smooth((line - 0.48) / 2.36) - smooth((line - 3) / 0.6)) - 1;
  const row = smooth((phase - 3) / 0.6) - smooth((phase - 6.6) / 0.6);
  // Match the drawn sad eyes, blinking during the second return.
  const blink = smooth((phase - 6.55) / 0.1) - smooth((phase - 6.72) / 0.15);
  const open = 0.78 * (1 - blink);
  return { angleX: 12 * turn, angleY: -26 - 4 * row, angleZ: -6 * turn,
    readingGaze: 1, gazeX: 0.85 * gaze, gazeY: -0.9 - 0.1 * row,
    eyeLOpen: open, eyeROpen: open, browY: -0.06, browAngle: 0 };
}

const animatedPoses = { relaxed: relaxedPose, reading: readingPose };

export class MeshBridge extends EventTarget {
  #generation = 0;
  #element = null;
  #cancelLoad = null;
  #restoreAvatar = null;
  #heldFace = null;
  #poseSeconds = 0;
  #facePresets;
  #overlayKey = null;
  #japaneseLine = null;
  #host;
  #poster;
  state = { status: 'empty', speaking: false, sleeping: false, visible: true, emotion: 'neutral',
    speechText: '', speechUnit: '', speechVowel: null, speechError: null };

  constructor(host, poster, facePresets = {}) {
    super();
    this.#host = host;
    this.#poster = poster;
    this.#facePresets = facePresets;
  }

  get element() { return this.#element; }
  get generation() { return this.#generation; }

  #update(values) {
    Object.assign(this.state, values);
    this.dispatchEvent(new CustomEvent('statechange', { detail: { ...this.state, generation: this.#generation } }));
  }

  async load(source) {
    const generation = ++this.#generation;
    this.#cancelLoad?.();
    this.stopSpeaking();
    this.#restoreAvatar?.();
    this.#restoreAvatar = null;
    this.#element?.remove();
    this.#element = null;
    this.#poster.hidden = false;
    this.#update({ status: 'loading', sleeping: false, error: null, speechError: null });
    await customElements.whenDefined('mesh-avatar');
    if (generation !== this.#generation) return false;
    const element = document.createElement('mesh-avatar');
    if (typeof source === 'string') element.src = source;
    else element.load(source); // Standalone gallery embeds the archive as a Uint8Array.
    element.setAttribute('label', 'フリーレン');
    element.hidden = !this.state.visible;
    element.paused = !this.state.visible;
    this.#element = element;
    this.#overlayKey = null;
    const loaded = element.ready;
    const cancelled = new Promise(resolve => { this.#cancelLoad = () => resolve(false); });
    this.#host.append(element);
    try {
      const completed = await Promise.race([loaded.then(() => true), cancelled]);
      if (!completed || generation !== this.#generation) return false;
      this.#cancelLoad = null;
      // Keep automatic reactions restrained; normal breathing, blinking and small idle remain.
      element.avatar.setAutoMotion(false);
      element.avatar.setLipSync({ granularity: 0.5, openness: 0.3, closeSpeed: 0.7 });
      this.#poseSeconds = 0;
      this.#installAnimationClock(element);
      this.#applyExpression();
      this.#poster.hidden = true;
      this.#update({ status: 'ready' });
      return true;
    } catch (error) {
      if (generation !== this.#generation) return false;
      this.#cancelLoad = null;
      element.remove();
      this.#element = null;
      this.#poster.hidden = false;
      this.#update({ status: 'error', error: String(error.message || error) });
      return false;
    }
  }

  #installAnimationClock(element) {
    const avatar = element.avatar;
    const setParameters = avatar.setParameters.bind(avatar);
    // Element writes a weighted head/gaze override each frame, then {} on release.
    // Keep the selected brows and eyelids at full strength through both writes.
    avatar.setParameters = (values, weight, weights) => {
      if (element.followPointer && this.#heldFace) {
        if ('gazeX' in values && 'angleX' in values && weight !== undefined) {
          return setParameters({ ...this.#heldFace, ...values }, 1,
            { angleX: weight, angleY: weight, gazeX: weight, gazeY: weight });
        }
        if (!Object.keys(values).length) return setParameters(this.#heldFace);
      }
      return setParameters(values, weight, weights);
    };
    const advance = avatar.advance.bind(avatar);
    avatar.advance = (seconds, fps = 60) => {
      const pose = !this.state.sleeping && this.state.visible && animatedPoses[this.state.emotion];
      const observe = pose || this.#facePresets[this.state.emotion]?.eyeOverlay || this.#japaneseLine;
      if (!observe) return advance(seconds, fps);
      const step = duration => {
        if (pose) {
          this.#poseSeconds += duration;
          this.#applyPose(avatar, pose);
        }
        const speech = this.#advanceSpeech(duration, avatar);
        advance(duration, fps);
        if (speech?.finishClosing && avatar.getLipSyncState().open >= closedMouthThreshold) {
          // Finish a short closure without advancing the rest of the avatar again.
          avatar.stopLipSync();
          avatar.holdMouth('n');
          advance(0, fps);
        }
        if (speech) this.#publishSpeech(speech.sample, avatar.getParameters().mouthOpen);
        // Painted open eyes yield to the native blink; redraw the same simulation
        // instant only when visibility changed, so closed eyes are never covered.
        if (this.#syncOverlays()) advance(0, fps);
      };
      if (seconds === 0) step(0);
      else for (let frame = 0; frame < Math.round(seconds * fps); frame++) {
        step(1 / fps);
      }
    };
    this.#restoreAvatar = () => {
      avatar.advance = advance;
      avatar.setParameters = setParameters;
    };
  }

  #syncOverlays() {
    const avatar = this.#element?.avatar;
    if (!avatar) return false;
    const names = [];
    if (!this.state.sleeping) {
      const speaking = this.state.speaking || avatar.getLipSyncState().active;
      if (this.state.emotion === 'awkward') {
        names.push('awkward-eyes');
        if (!speaking) names.push('awkward-mouth');
      } else {
        const face = this.#facePresets[this.state.emotion];
        const p = avatar.getParameters();
        if (face?.eyeOverlay && Math.min(p.eyeLOpen ?? 1, p.eyeROpen ?? 1) >= 0.75) names.push(face.eyeOverlay);
        // Pair the native wink with the book model's gentle smile between lines.
        const mouth = this.state.emotion === 'wink' ? this.#facePresets.good_mood?.mouthOverlay : face?.mouthOverlay;
        if (mouth && !speaking) names.push(mouth);
      }
    }
    const key = names.join('|');
    if (key === this.#overlayKey) return false;
    this.#element.overlays = names;
    this.#overlayKey = key;
    return true;
  }

  #applyPose(avatar, pose) {
    const weight = pose === readingPose ? smooth(this.#poseSeconds / 0.48) : 1;
    avatar.setParameters(pose(this.#poseSeconds), weight);
  }

  #applyExpression() {
    const avatar = this.#element?.avatar;
    if (!avatar || this.state.sleeping) return;
    // setEmotion uses subtle talking faces and expires after a line. The preview
    // picker represents a held expression, including the painted smiling-eye sprite.
    avatar.setEmotion(null, { playMotion: false });
    const face = this.#facePresets[this.state.emotion];
    // The native surprise parameters hold the mouth open over lip sync.
    // Keep its eye sprite and raised brows while letting kana drive the mouth.
    const talkingSurprised = this.state.emotion === 'surprised' && !!this.#japaneseLine;
    const pose = animatedPoses[this.state.emotion];
    // Reading and the chest model's resting animation own the gaze until deselected.
    this.#element.followPointer = !pose;
    this.#heldFace = null;
    if (pose) this.#applyPose(avatar, pose);
    else {
      this.#heldFace = this.state.emotion === 'awkward'
        ? { eyeLOpen: 0, eyeROpen: 0, browY: 0.15, browAngle: -0.15 }
        : talkingSurprised ? { browY: 1 } : face?.parameters;
      avatar.setParameters(this.#heldFace || {});
    }
    // Reading borrows only the painted eyes. Keep its own brows, pitch and gaze.
    avatar.setExpression(face?.expression || expressions[this.state.emotion],
      { parameters: !face && !talkingSurprised && pose !== readingPose });
    this.#syncOverlays();
  }

  setEmotion(emotion) {
    if (!emotions.has(emotion)) emotion = 'neutral';
    if (['good_mood', 'smug'].includes(emotion) && !this.#facePresets[emotion]) emotion = 'neutral';
    if (emotion !== this.state.emotion) this.#poseSeconds = 0;
    this.#update({ emotion });
    this.#applyExpression();
  }

  startSpeaking(text = 'あいうえお', options) {
    return this.speakKana(text, options);
  }

  stopSpeaking() {
    const restoreSurprise = this.state.emotion === 'surprised' && !!this.#japaneseLine;
    this.#japaneseLine = null;
    this.#element?.avatar?.setSpeaking(false);
    this.#element?.avatar?.stopLipSync();
    this.#element?.avatar?.setLipSync({ openness: 0.3, closeSpeed: 0.7 });
    this.#element?.setVoiceLevel(0);
    this.#update({ speaking: false, speechUnit: '', speechVowel: null });
    if (restoreSurprise) this.#applyExpression();
    else this.#syncOverlays();
  }

  speakKana(text, options) {
    const avatar = this.#element?.avatar;
    if (!avatar || this.state.sleeping || !this.state.visible) return false;
    this.stopSpeaking();
    let line;
    try { line = prepareJapaneseLine(text, options); }
    catch (error) { this.#update({ speechError: error.message }); return false; }
    this.#japaneseLine = { line, seconds: 0, debt: 0, index: -1, vowel: null };
    avatar.setLipSync({ openness: 0.3, closeSpeed: 1 });
    avatar.setSpeaking(true);
    this.#update({ speaking: true, speechText: '', speechError: null });
    if (this.state.emotion === 'surprised') this.#applyExpression();
    avatar.advance(0);
    return true;
  }

  #advanceSpeech(duration, avatar) {
    const playback = this.#japaneseLine;
    if (!playback) return;
    // Forced closure frames below rewind the clock; repay that debt by running up to
    // a quarter faster afterwards, so long lines still finish on their scheduled time.
    const catchUp = Math.min(playback.debt, duration * 0.25);
    playback.debt -= catchUp;
    playback.seconds += duration + catchUp;
    let sample = sampleJapaneseLine(playback.line, playback.seconds);
    if (sample.done) {
      this.stopSpeaking();
      this.#update({ speechText: playback.line.text });
      return;
    }
    const previous = playback.line.units[playback.index];
    const unit = playback.line.units[sample.index];
    let finishClosing = false;
    if (sample.index !== playback.index && previous?.tailDip &&
        avatar.getLipSyncState().open >= closedMouthThreshold) {
      // A long frame can skip the dip entirely. Draw one closed frame with the old text.
      playback.debt += playback.seconds - unit.start;
      playback.seconds = unit.start;
      sample = sampleJapaneseLine(playback.line, previous.end - previous.tailDip / 2);
      finishClosing = true;
    } else if (sample.index !== playback.index && unit.lipClose && sample.vowel !== 'n') {
      // Keep a visible bilabial onset even when this frame lands after its window.
      playback.debt += Math.max(0, playback.seconds - (unit.start + unit.lipClose));
      playback.seconds = unit.start + unit.lipClose;
      sample = sampleJapaneseLine(playback.line, unit.start);
      finishClosing = true;
    } else if (sample.vowel === 'n') {
      const inTail = unit.tailDip > 0 && playback.seconds >= unit.end - unit.tailDip;
      const closureEnd = inTail ? unit.end : unit.start + unit.lipClose;
      finishClosing = (inTail || unit.lipClose > 0) && playback.seconds + duration >= closureEnd - 1e-9;
    }
    if (sample.vowel !== playback.vowel) {
      // Keep あ in the existing half-open drawing, near お's visible size.
      // Restore the usual opening for every other vowel and for pauses.
      avatar.setLipSync({ openness: sample.vowel === 'a' ? 0 : 0.3 });
      avatar.holdMouth(sample.vowel);
    }
    playback.index = sample.index;
    playback.vowel = sample.vowel;
    return { sample, finishClosing };
  }

  #publishSpeech(sample, open) {
    // A vowel target can change before the open sprite is visible. Reveal its text
    // on the first rendered open frame; closures and pauses can show their own text.
    if (sample.vowel !== 'n' && open < visibleMouthOpening && sample.text !== this.state.speechText) return;
    if (sample.text !== this.state.speechText || sample.vowel !== this.state.speechVowel) {
      this.#update({ speechText: sample.text, speechUnit: sample.unit, speechVowel: sample.vowel });
    }
  }

  sleep(sleeping) {
    const avatar = this.#element?.avatar;
    if (!avatar) return;
    this.stopSpeaking();
    this.#element.followPointer = false;
    avatar.setEmotion(null);
    avatar.setExpression('neutral');
    this.#element.overlays = [];
    this.#overlayKey = '';
    avatar.setAutoIdle(!sleeping);
    avatar.setAutoMotion(false);
    this.#update({ sleeping });
    avatar.setParameters(sleeping ? { eyeLOpen: 0, eyeROpen: 0, mouthOpen: 0 } : {});
    avatar.advance(0.5, 60);
    this.#element.paused = sleeping || !this.state.visible;
    if (!sleeping) this.#applyExpression();
  }

  setVisible(visible) {
    if (!visible) this.stopSpeaking();
    this.#host.hidden = !visible;
    if (this.#element) {
      this.#element.hidden = !visible;
      this.#element.paused = !visible || this.state.sleeping;
    }
    this.#update({ visible });
  }

  destroy() {
    ++this.#generation;
    this.#cancelLoad?.();
    this.#cancelLoad = null;
    this.stopSpeaking();
    this.#restoreAvatar?.();
    this.#restoreAvatar = null;
    this.#element?.remove();
    this.#element = null;
    this.#poster.hidden = false;
    this.#update({ status: 'destroyed', sleeping: false });
  }
}
