// Запись голосовых: MediaRecorder + AnalyserNode для «волны» уровня сигнала.
// Длительность считаем по таймеру: у webm-блобов из Chrome поле duration равно Infinity.

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime)) || '';
}

function averageBuckets(values, count) {
  if (!values.length) return new Array(count).fill(0.12);
  const out = [];
  const size = values.length / count;
  for (let i = 0; i < count; i += 1) {
    const slice = values.slice(Math.floor(i * size), Math.floor((i + 1) * size));
    const avg = slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
    out.push(Math.round(Math.max(0.1, Math.min(1, avg)) * 100) / 100);
  }
  return out;
}

export class VoiceRecorder {
  constructor({ onLevel } = {}) {
    this.onLevel = onLevel;
    this.stream = null;
    this.levels = [];
    this.timer = null;
    this.startedAt = 0;
  }

  get elapsed() {
    return this.startedAt ? Date.now() - this.startedAt : 0;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Запись звука недоступна в этом браузере');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mimeType = pickMime();
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    this.audioCtx = audioCtx;
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    audioCtx.createMediaStreamSource(this.stream).connect(analyser);
    const buffer = new Uint8Array(analyser.frequencyBinCount);
    this.recorder.start(250);
    this.startedAt = Date.now();
    this.timer = setInterval(() => {
      analyser.getByteTimeDomainData(buffer);
      let peak = 0;
      for (const v of buffer) peak = Math.max(peak, Math.abs(v - 128) / 128);
      this.levels.push(Math.min(1, peak * 1.8));
      this.onLevel?.(this.levels);
    }, 100);
  }

  #release(onStop) {
    clearInterval(this.timer);
    this.timer = null;
    this.recorder.onstop = () => {
      this.stream.getTracks().forEach((t) => t.stop());
      this.audioCtx.close().catch(() => {});
      onStop();
    };
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    else this.recorder.onstop();
  }

  /** Останавливает запись и возвращает { blob, durationMs, waveform }. */
  stop() {
    const durationMs = this.elapsed;
    const waveform = averageBuckets(this.levels, 32);
    const mimeType = this.recorder.mimeType || 'audio/webm';
    return new Promise((resolve) => {
      this.#release(() => resolve({ blob: new Blob(this.chunks, { type: mimeType }), durationMs, waveform, mimeType }));
    });
  }

  cancel() {
    return new Promise((resolve) => this.#release(resolve));
  }
}

/** Воспроизведение голосового с известной длительностью (webm-блобы не сообщают duration). */
export class VoicePlayer {
  constructor(url, durationMs, { onProgress, onState } = {}) {
    this.duration = durationMs / 1000;
    this.audio = new Audio(url);
    this.onProgress = onProgress;
    this.onState = onState;
    this.audio.addEventListener('timeupdate', () => this.#tick());
    this.audio.addEventListener('ended', () => this.reset());
    this.audio.addEventListener('pause', () => this.onState?.('paused'));
  }

  #tick() {
    const total = Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : this.duration;
    this.onProgress?.(Math.min(1, this.audio.currentTime / total));
  }

  async toggle() {
    if (this.audio.paused) {
      await this.audio.play();
      this.onState?.('playing');
    } else {
      this.reset();
    }
  }

  reset() {
    this.audio.pause();
    this.audio.currentTime = 0;
    this.onProgress?.(0);
    this.onState?.('idle');
  }

  dispose() {
    this.reset();
    this.audio.src = '';
  }
}
