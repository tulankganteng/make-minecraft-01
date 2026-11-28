// All of Skyfall's sound is synthesised here: oscillator blips and filtered
// noise, no audio files and no request. Each block kind has its own pitch, so
// mining skygold rings while cloudstone thuds. A slow pad and a wind bed sit
// underneath the whole game once play begins.

import { BLOCKS } from './blockbook.js';

export class Soundscape {
  constructor() {
    this.context = null;
    this.master = null;
    this.noise = null;
    this.pad = null;
    this.muted = false;
  }

  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    this.context = context;

    this.master = context.createGain();
    this.master.gain.value = 0.4;
    this.master.connect(context.destination);

    const length = Math.floor(context.sampleRate * 1.2);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
  }

  tone(frequency, duration, options = {}) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime + (options.delay || 0);
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = options.type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    if (options.glideTo) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, options.glideTo), now + duration);
    }
    const peak = options.gain ?? 0.12;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
  }

  hiss(duration, options = {}) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime + (options.delay || 0);
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = options.type || 'bandpass';
    filter.frequency.setValueAtTime(options.frequency || 900, now);
    if (options.sweepTo) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(50, options.sweepTo), now + duration);
    }
    filter.Q.value = options.q ?? 1.1;
    const gain = this.context.createGain();
    const peak = options.gain ?? 0.11;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.04);
  }

  mine(id) {
    const def = BLOCKS[id] || BLOCKS[1];
    this.hiss(0.15, { frequency: def.ping * 2.6, q: 1.7, gain: 0.15, sweepTo: def.ping * 1.2 });
    this.tone(def.ping, 0.12, { type: 'triangle', gain: 0.07, glideTo: def.ping * 0.7 });
  }

  place(id) {
    const def = BLOCKS[id] || BLOCKS[1];
    this.hiss(0.08, { frequency: def.ping * 3.4, q: 2.6, gain: 0.09, sweepTo: def.ping * 2.1 });
    this.tone(def.ping * 1.5, 0.1, { type: 'sine', gain: 0.08, glideTo: def.ping * 1.1 });
  }

  step(id) {
    const def = BLOCKS[id] || BLOCKS[1];
    this.hiss(0.06, { frequency: def.ping * 4.5, q: 3.2, gain: 0.028, sweepTo: def.ping * 3.4 });
  }

  jump() {
    this.tone(310, 0.13, { type: 'triangle', gain: 0.045, glideTo: 460 });
  }

  land(impact) {
    const weight = Math.min(1, impact / 30);
    this.hiss(0.16, { type: 'lowpass', frequency: 320, gain: 0.05 + weight * 0.08, sweepTo: 90 });
    this.tone(110, 0.16, { type: 'sine', gain: 0.05 + weight * 0.05, glideTo: 70 });
  }

  flip() {
    this.hiss(0.7, { frequency: 220, q: 0.9, gain: 0.17, sweepTo: 2800 });
    this.tone(96, 0.7, { type: 'sawtooth', gain: 0.045, glideTo: 300 });
    this.tone(392, 0.6, { type: 'sine', gain: 0.05, glideTo: 784, delay: 0.1 });
    this.tone(587, 0.5, { type: 'triangle', gain: 0.035, glideTo: 1174, delay: 0.2 });
  }

  gem(index) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const base = scale[Math.min(index, 5)];
    const intervals = [1, 1.25, 1.5, 2];
    for (let i = 0; i < 4; i++) {
      this.tone(base * intervals[i], 0.55, {
        type: i % 2 ? 'triangle' : 'sine',
        gain: 0.11,
        delay: i * 0.085,
      });
    }
    this.tone(base / 2, 0.85, { type: 'sine', gain: 0.08, delay: 0.03 });
  }

  crumble() {
    this.hiss(0.5, { type: 'lowpass', frequency: 420, q: 0.7, gain: 0.075, sweepTo: 80 });
    this.tone(72, 0.35, { type: 'triangle', gain: 0.03, glideTo: 48 });
  }

  wind(strength) {
    this.hiss(0.28, { type: 'bandpass', frequency: 900 + strength * 30, q: 0.6, gain: 0.02, sweepTo: 500 });
  }

  voidFall() {
    this.hiss(1.1, { frequency: 700, q: 0.7, gain: 0.1, sweepTo: 60, type: 'lowpass' });
    this.tone(240, 1.6, { type: 'sine', gain: 0.09, glideTo: 48 });
    this.tone(160, 1.9, { type: 'triangle', gain: 0.05, glideTo: 40 });
  }

  win() {
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
    chord.forEach((frequency, i) => {
      this.tone(frequency, 1.6, { type: 'triangle', gain: 0.075, delay: i * 0.12 });
      this.tone(frequency / 2, 2.0, { type: 'sine', gain: 0.045, delay: i * 0.12 });
    });
    this.tone(1046.5, 1.4, { type: 'sine', gain: 0.05, delay: 0.7 });
  }

  click() {
    this.tone(680, 0.05, { type: 'square', gain: 0.022, glideTo: 520 });
  }

  startAmbient() {
    if (!this.context || this.pad) return;
    const context = this.context;

    const bus = context.createGain();
    bus.gain.value = 0.0001;
    bus.connect(this.master);

    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 640;
    lowpass.Q.value = 0.4;
    lowpass.connect(bus);

    const voices = [110, 164.81, 220, 277.18].map((frequency, i) => {
      const oscillator = context.createOscillator();
      oscillator.type = i % 2 ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = (i - 1.5) * 4;
      const gain = context.createGain();
      gain.gain.value = 0.13 / (i + 1);
      oscillator.connect(gain);
      gain.connect(lowpass);
      oscillator.start();
      return oscillator;
    });

    const wind = context.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.6;
    const windGain = context.createGain();
    windGain.gain.value = 0.02;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.master);
    wind.start();

    const lfo = context.createOscillator();
    const lfoDepth = context.createGain();
    lfo.frequency.value = 0.06;
    lfoDepth.gain.value = 140;
    lfo.connect(lfoDepth);
    lfoDepth.connect(windFilter.frequency);
    lfo.start();

    const now = context.currentTime;
    bus.gain.linearRampToValueAtTime(0.5, now + 5);
    this.pad = { bus, lowpass, voices, wind, lfo };
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.4;
  }
}
