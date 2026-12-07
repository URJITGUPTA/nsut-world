import { encodeVoice, decodeVoice, VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE, type VoicePeer } from '@nsut/shared';
import { bus } from '../state/bus';
import { store } from '../state/store';
import type { NetClient } from './NetClient';

interface Playback {
  next: number;
  sources: Set<AudioBufferSourceNode>;
}

export class VoiceClient {
  private context?: AudioContext;
  private stream?: MediaStream;
  private capture?: AudioWorkletNode;
  private micSource?: MediaStreamAudioSourceNode;
  private silentOutput?: GainNode;
  private peers = new Set<string>();
  private muted = new Set<string>();
  private playback = new Map<string, Playback>();
  private disposed = false;
  private micMuted = false;
  private transmitting = false;
  private generation = 0;
  private queuedFrames = 0;
  private unsubscribeJoined: () => void;

  constructor(private net: NetClient, private onPeers: (peers: VoicePeer[]) => void) {
    net.socket.on('voicePeers', this.receivePeers);
    net.socket.on('voiceFrame', this.receiveFrame);
    net.socket.on('disconnect', this.onDisconnect);
    this.unsubscribeJoined = bus.on('joined', this.enableRelay);
  }

  async enable() {
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) throw new Error('Voice needs microphone access on a secure page.');
    const context = new AudioContext();
    this.context = context;
    try {
      await context.resume();
      if (!context.audioWorklet) throw new Error('This browser does not support in-game voice.');
      await context.audioWorklet.addModule('/assets/voice-capture.js');
      if (this.disposed) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      for (const track of stream.getTracks()) track.enabled = false;
      if (this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      const capture = new AudioWorkletNode(context, 'nsut-voice', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: { rate: VOICE_SAMPLE_RATE, samples: VOICE_FRAME_SAMPLES },
      });
      this.capture = capture;
      // Keep the worklet in the browser's active render graph. The mic
      // monitor is silent, so nobody hears an echo of their own voice.
      this.micSource = context.createMediaStreamSource(stream);
      this.silentOutput = context.createGain();
      this.silentOutput.gain.value = 0;
      this.micSource.connect(capture).connect(this.silentOutput).connect(context.destination);
      capture.port.onmessage = ({ data }) => {
        if (this.transmitting && data.generation === this.generation) this.sendFrame(data.pcm);
      };
      this.enableRelay();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private enableRelay = () => {
    if (this.capture && !this.disposed && store.get().connection === 'connected') {
      this.net.socket.emit('voiceEnable', true, 'base64', 'mulaw');
    }
  };

  private onDisconnect = () => {
    this.queuedFrames = 0;
    this.receivePeers([]);
  };

  private sendFrame(pcm: ArrayBuffer) {
    const socket = this.net.socket;
    if (!socket.connected) return;
    const engine = socket.io.engine;
    const compact = encodeVoice(new Int16Array(pcm));
    if (engine.transport.name !== 'polling') {
      socket.volatile.emit('voiceFrame', compact.buffer);
    } else if (this.queuedFrames < 6) {
      if (!this.queuedFrames) engine.once('flush', () => { this.queuedFrames = 0; });
      this.queuedFrames++;
      // Encode each frame as one packet so its header and audio cannot
      // be split between separate HTTP requests.
      socket.emit('voiceFrame', btoa(String.fromCharCode(...compact)));
    }
  }

  async testSound() {
    const context = this.context;
    if (!context) return;
    await context.resume();
    const tone = context.createOscillator();
    const volume = context.createGain();
    const start = context.currentTime;
    tone.frequency.value = 660;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.14, start + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
    tone.connect(volume).connect(context.destination);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    tone.start(start);
    tone.stop(start + 0.25);
  }

  setMicMuted(muted: boolean) {
    this.micMuted = muted;
    this.syncMicrophone();
  }

  private syncMicrophone() {
    const transmitting = !this.micMuted && !this.disposed && !!this.capture && this.peers.size > 0;
    if (transmitting === this.transmitting) return;
    this.transmitting = transmitting;
    for (const track of this.stream?.getAudioTracks() ?? []) track.enabled = transmitting;
    this.capture?.port.postMessage(transmitting ? ++this.generation : 0);
    if (transmitting) void this.context?.resume().catch(() => {});
  }

  private receivePeers = (peers: VoicePeer[]) => {
    this.peers = new Set(peers.map((peer) => peer.id));
    for (const id of this.playback.keys()) if (!this.peers.has(id)) this.stopPlayback(id);
    this.syncMicrophone();
    this.onPeers(peers);
  };

  setMuted(id: string, mute: boolean) {
    if (mute) {
      this.muted.add(id);
      this.stopPlayback(id);
    } else {
      this.muted.delete(id);
    }
  }

  private receiveFrame = (id: string, pcm: ArrayBuffer | Blob | string) => {
    if (pcm instanceof Blob) {
      if (pcm.size === VOICE_FRAME_SAMPLES || pcm.size === VOICE_FRAME_SAMPLES * 2) void pcm.arrayBuffer().then((data) => this.receiveFrame(id, data)).catch(() => {});
      return;
    }
    const context = this.context;
    if (this.disposed || !context || !this.peers.has(id) || this.muted.has(id)) return;
    if (context.state !== 'running') {
      void context.resume().catch(() => {});
      return;
    }
    if (typeof pcm === 'string') {
      try {
        pcm = Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0)).buffer;
      } catch {
        return;
      }
    }
    if (!(pcm instanceof ArrayBuffer) || (pcm.byteLength !== VOICE_FRAME_SAMPLES && pcm.byteLength !== VOICE_FRAME_SAMPLES * 2)) return;
    const player = this.playback.get(id) ?? { next: 0, sources: new Set<AudioBufferSourceNode>() };
    const polling = this.net.socket.io.engine.transport.name === 'polling';
    const lead = polling ? 0.12 : 0.04;
    if (player.next > context.currentTime + lead + 0.24) return;
    this.playback.set(id, player);
    const audio = context.createBuffer(1, VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE);
    const data = audio.getChannelData(0);
    const samples = pcm.byteLength === VOICE_FRAME_SAMPLES ? decodeVoice(new Uint8Array(pcm)) : new Int16Array(pcm);
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      data[i] = samples[i] / 32768;
      peak = Math.max(peak, Math.abs(data[i]));
    }
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    const start = player.next > context.currentTime ? player.next : context.currentTime + lead;
    player.next = start + audio.duration;
    player.sources.add(source);
    source.onended = () => {
      source.disconnect();
      player.sources.delete(source);
    };
    source.start(start);
    if (peak > 0.025) bus.emit('voiceActivity', id);
  };

  private stopPlayback(id: string) {
    const player = this.playback.get(id);
    if (!player) return;
    for (const source of player.sources) {
      source.stop();
      source.disconnect();
    }
    this.playback.delete(id);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.syncMicrophone();
    for (const id of this.playback.keys()) this.stopPlayback(id);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.micSource?.disconnect();
    this.capture?.disconnect();
    this.silentOutput?.disconnect();
    this.capture?.port.close();
    if (this.context) void this.context.close().catch(() => {});
    this.net.socket.off('voicePeers', this.receivePeers);
    this.net.socket.off('voiceFrame', this.receiveFrame);
    this.net.socket.off('disconnect', this.onDisconnect);
    this.unsubscribeJoined();
    if (this.net.socket.connected) this.net.socket.emit('voiceEnable', false);
  }
}
