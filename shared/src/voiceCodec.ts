/** G.711 μ-law compands each signed 16-bit sample to one byte at 8 kHz. */
export function encodeVoice(samples: Int16Array) {
  const encoded = new Uint8Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    const magnitude = Math.min(Math.abs(sample), 32635) + 132;
    const exponent = 24 - Math.clz32(magnitude);
    const mantissa = (magnitude >>> (exponent + 3)) & 15;
    encoded[i] = ~((sample < 0 ? 128 : 0) | (exponent << 4) | mantissa);
  }
  return encoded;
}

export function decodeVoice(bytes: Uint8Array) {
  const samples = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const code = ~bytes[i] & 255;
    const value = (((code & 15) << 3) + 132) << ((code >>> 4) & 7);
    samples[i] = code & 128 ? 132 - value : value - 132;
  }
  return samples;
}
