class VoiceCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.targetRate = processorOptions.rate;
    this.frameSize = processorOptions.samples;
    this.port.onmessage = ({ data }) => {
      this.generation = data;
      this.frame = data ? new Int16Array(this.frameSize) : null;
      this.index = 0;
      this.phase = 0;
      this.sum = 0;
      this.count = 0;
    };
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!this.frame || !input) return true;
    for (const sample of input) {
      this.sum += sample;
      this.count++;
      this.phase += this.targetRate;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const average = Math.max(-1, Math.min(1, this.sum / this.count));
      this.frame[this.index++] = Math.round(average * 32767);
      this.sum = 0;
      this.count = 0;
      if (this.index !== this.frameSize) continue;
      this.port.postMessage({ generation: this.generation, pcm: this.frame.buffer }, [this.frame.buffer]);
      this.frame = new Int16Array(this.frameSize);
      this.index = 0;
    }
    return true;
  }
}
registerProcessor('nsut-voice', VoiceCapture);
