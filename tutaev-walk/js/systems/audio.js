/** Процедурный звук: ветер, птицы, шаги, интерфейс. */

export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.enabled = true;
    this.started = false;
    this.birdTimer = null;
  }

  unlock() {
    if (this.started) {
      this.context?.resume?.();
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = this.enabled ? 0.55 : 0;
      this.master.connect(this.context.destination);
      this.startAmbient();
      this.started = true;
    } catch (error) {
      console.warn('Звук недоступен:', error);
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) {
      this.master.gain.setTargetAtTime(enabled ? 0.55 : 0, this.context.currentTime, 0.1);
    }
  }

  startAmbient() {
    const noiseBuffer = this.createNoiseBuffer(3);
    const source = this.context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const gain = this.context.createGain();
    gain.gain.value = 0.05;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();

    const windLfo = this.context.createOscillator();
    windLfo.frequency.value = 0.11;
    const windGain = this.context.createGain();
    windGain.gain.value = 0.025;
    windLfo.connect(windGain).connect(gain.gain);
    windLfo.start();

    this.birdTimer = setInterval(() => this.chirp(), 4200 + Math.random() * 5200);
  }

  createNoiseBuffer(seconds) {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  chirp() {
    if (!this.context || !this.enabled) return;
    try {
      const now = this.context.currentTime;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = 'sine';
      const base = 1900 + Math.random() * 900;
      oscillator.frequency.setValueAtTime(base, now);
      oscillator.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.08);
      oscillator.frequency.exponentialRampToValueAtTime(base * 0.9, now + 0.18);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      oscillator.connect(gain).connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + 0.24);
    } catch {
      /* ignore */
    }
  }

  burst({ frequency = 900, duration = 0.07, volume = 0.12, type = 'bandpass' }) {
    if (!this.context || !this.enabled) return;
    try {
      const now = this.context.currentTime;
      const source = this.context.createBufferSource();
      source.buffer = this.noise || (this.noise = this.createNoiseBuffer(0.3));
      const filter = this.context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      source.connect(filter).connect(gain).connect(this.master);
      source.start(now);
      source.stop(now + duration + 0.02);
    } catch {
      /* ignore */
    }
  }

  step(running = false) {
    this.burst({ frequency: running ? 700 : 520, duration: 0.06, volume: running ? 0.1 : 0.07 });
  }

  ui() {
    this.burst({ frequency: 1600, duration: 0.03, volume: 0.05, type: 'highpass' });
  }

  chime() {
    if (!this.context || !this.enabled) return;
    try {
      const now = this.context.currentTime;
      [660, 880, 1320].forEach((frequency, index) => {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + index * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.09, now + index * 0.06 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.06 + 0.6);
        oscillator.connect(gain).connect(this.master);
        oscillator.start(now + index * 0.06);
        oscillator.stop(now + index * 0.06 + 0.65);
      });
    } catch {
      /* ignore */
    }
  }

  flowers() {
    if (!this.context || !this.enabled) return;
    try {
      const now = this.context.currentTime;
      [523.25, 659.25, 783.99].forEach((frequency, index) => {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.07, now + 0.05 + index * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        oscillator.connect(gain).connect(this.master);
        oscillator.start(now);
        oscillator.stop(now + 1);
      });
    } catch {
      /* ignore */
    }
  }

  dispose() {
    if (this.birdTimer) clearInterval(this.birdTimer);
    this.context?.close?.();
  }
}
