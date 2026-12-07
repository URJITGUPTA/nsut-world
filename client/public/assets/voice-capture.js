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
      this.energy = 0;
      this.tail = 0;
      this.previous = null;
    };
  }

  send(frame) {
    this.port.postMessage({ generation: this.generation, pcm: frame.buffer }, [frame.buffer]);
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
      this.energy += average * average;
      this.sum = 0;
      this.count = 0;
      if (this.index !== this.frameSize) continue;
      // Preserve the start of speech and short pauses, then stop sending idle mic frames.
      if (this.energy / this.frameSize >= 0.006 * 0.006) this.tail = 6;
      if (this.tail > 0) {
        if (this.previous) this.send(this.previous);
        this.previous = null;
        this.send(this.frame);
        this.frame = new Int16Array(this.frameSize);
        this.tail--;
      } else {
        const spare = this.previous;
        this.previous = this.frame;
        this.frame = spare ?? new Int16Array(this.frameSize);
      }
      this.energy = 0;
      this.index = 0;
    }
    return true;
  }
}
registerProcessor('nsut-voice', VoiceCapture);
