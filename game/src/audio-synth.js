// audio-synth.js — all sound is synthesized with WebAudio: engine hum that
// follows speed, countdown beeps, pickup chime, boost whoosh, bubble pop,
// spin whistle, wall thud, the deep shrink rumble and a finish fanfare.
// No audio files, no network. Starts on first user gesture; M mutes.

export function createAudioSynth() {
  return {
    context: null,
    master: null,
    engineOscillator: null,
    engineGain: null,
    muted: false,
    started: false,
  };
}

export function ensureAudioStarted(synth) {
  if (synth.started) {
    if (synth.context?.state === 'suspended') synth.context.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  synth.context = new AudioCtor();
  synth.master = synth.context.createGain();
  synth.master.gain.value = synth.muted ? 0 : 0.5;
  synth.master.connect(synth.context.destination);
  synth.engineOscillator = synth.context.createOscillator();
  synth.engineOscillator.type = 'sawtooth';
  synth.engineGain = synth.context.createGain();
  synth.engineGain.gain.value = 0;
  const engineFilter = synth.context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 620;
  synth.engineOscillator.connect(engineFilter);
  engineFilter.connect(synth.engineGain);
  synth.engineGain.connect(synth.master);
  synth.engineOscillator.start();
  synth.started = true;
}

export function setAudioMuted(synth, muted) {
  synth.muted = muted;
  if (synth.master) synth.master.gain.value = muted ? 0 : 0.5;
}

export function updateEngineSound(synth, speed, racing) {
  if (!synth.started) return;
  const now = synth.context.currentTime;
  const pitch = 62 + Math.min(1, speed / 620) * 190;
  synth.engineOscillator.frequency.setTargetAtTime(pitch, now, 0.06);
  synth.engineGain.gain.setTargetAtTime(racing ? 0.045 : 0.012, now, 0.12);
}

function tone(synth, { frequency, endFrequency, seconds, type = 'sine', volume = 0.22, delay = 0 }) {
  if (!synth.started) return;
  const start = synth.context.currentTime + delay;
  const oscillator = synth.context.createOscillator();
  const gain = synth.context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, endFrequency), start + seconds);
  }
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  oscillator.connect(gain);
  gain.connect(synth.master);
  oscillator.start(start);
  oscillator.stop(start + seconds + 0.02);
}

function noiseBurst(synth, { seconds, volume = 0.2, filterFrequency = 900, delay = 0 }) {
  if (!synth.started) return;
  const start = synth.context.currentTime + delay;
  const frames = Math.floor(synth.context.sampleRate * seconds);
  const buffer = synth.context.createBuffer(1, frames, synth.context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = synth.context.createBufferSource();
  source.buffer = buffer;
  const filter = synth.context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFrequency;
  const gain = synth.context.createGain();
  gain.gain.value = volume;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(synth.master);
  source.start(start);
}

export function playCountdownBeep(synth, isGo) {
  tone(synth, {
    frequency: isGo ? 880 : 440, seconds: isGo ? 0.5 : 0.22,
    type: 'square', volume: 0.16,
  });
}

export function playPickupChime(synth) {
  tone(synth, { frequency: 880, seconds: 0.12, type: 'triangle', volume: 0.2 });
  tone(synth, { frequency: 1318, seconds: 0.18, type: 'triangle', volume: 0.2, delay: 0.08 });
}

export function playBoostWhoosh(synth) {
  noiseBurst(synth, { seconds: 0.55, volume: 0.24, filterFrequency: 1400 });
  tone(synth, { frequency: 220, endFrequency: 660, seconds: 0.5, type: 'sawtooth', volume: 0.07 });
}

export function playBubblePop(synth) {
  tone(synth, { frequency: 720, endFrequency: 180, seconds: 0.16, type: 'sine', volume: 0.26 });
}

export function playSpinWhistle(synth) {
  tone(synth, { frequency: 1200, endFrequency: 320, seconds: 0.7, type: 'triangle', volume: 0.18 });
}

export function playWallThud(synth) {
  noiseBurst(synth, { seconds: 0.16, volume: 0.3, filterFrequency: 240 });
  tone(synth, { frequency: 92, endFrequency: 48, seconds: 0.2, type: 'sine', volume: 0.3 });
}

export function playKartBump(synth) {
  noiseBurst(synth, { seconds: 0.1, volume: 0.16, filterFrequency: 520 });
}

export function playShrinkRumble(synth) {
  tone(synth, { frequency: 58, endFrequency: 36, seconds: 1.15, type: 'sine', volume: 0.42 });
  noiseBurst(synth, { seconds: 1.0, volume: 0.16, filterFrequency: 180 });
  tone(synth, { frequency: 523, seconds: 0.2, type: 'square', volume: 0.12, delay: 0.12 });
  tone(synth, { frequency: 392, seconds: 0.3, type: 'square', volume: 0.12, delay: 0.34 });
}

export function playMagnetHum(synth) {
  tone(synth, { frequency: 180, endFrequency: 420, seconds: 0.8, type: 'triangle', volume: 0.16 });
}

export function playFinishFanfare(synth) {
  const notes = [523, 659, 784, 1046, 784, 1046];
  notes.forEach((frequency, index) => {
    tone(synth, {
      frequency, seconds: 0.34, type: 'triangle', volume: 0.22, delay: index * 0.16,
    });
  });
}

export function playUiClick(synth) {
  tone(synth, { frequency: 660, seconds: 0.07, type: 'triangle', volume: 0.14 });
}
