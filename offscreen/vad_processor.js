/**
 * AudioWorkletProcessor that collects mono PCM blocks (20 ms)
 * and forwards them to the offscreen VAD & WAV encoder thread.
 */
class ZynoVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // 882 samples at 44.1 kHz or 960 at 48 kHz map to exactly
    // 320 samples at 16 kHz, avoiding per-block rounding drift.
    this._bufferSize = Math.round(sampleRate / 50);
    this._buffer = new Float32Array(this._bufferSize);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs && inputs[0];
    if (!input || input.length === 0) return true;

    const channel0 = input[0];
    const channel1 = input.length > 1 ? input[1] : null;
    if (!channel0 || channel0.length === 0) return true;

    for (let i = 0; i < channel0.length; i++) {
      const sample = channel1 ? (channel0[i] + channel1[i]) * 0.5 : channel0[i];
      this._buffer[this._offset++] = sample;

      if (this._offset >= this._bufferSize) {
        const copy = this._buffer.slice(0);
        this.port.postMessage(copy, [copy.buffer]);
        this._offset = 0;
      }
    }

    return true;
  }
}

registerProcessor('zyno-vad-processor', ZynoVadProcessor);
