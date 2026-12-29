/**
 * Lightweight local microphone VOLUME analyser used strictly to drive the
 * Monster's jaw opening and eye movement expressions.
 * NEVER records, stores, or transmits any audio stream!
 */
export class MicLevelMonitor {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private level = 0;
  private requesting = false;
  private status: 'idle' | 'granted' | 'denied' | 'unavailable' = 'idle';

  public getStatus() {
    return this.status;
  }

  public getLevel(): number {
    if (!this.analyser || !this.freqData) return 0;
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    // Focus on human speech energy bins
    const count = Math.min(this.freqData.length, 48);
    for (let i = 2; i < count; i++) {
      sum += this.freqData[i];
    }
    const avg = sum / Math.max(1, count - 2);
    const raw = Math.min(1, Math.max(0, (avg - 8) / 68));
    // Smooth snappy response for natural jaw motion
    this.level = raw > this.level ? this.level * 0.35 + raw * 0.65 : this.level * 0.72 + raw * 0.28;
    return this.level;
  }

  public async requestPermission(): Promise<boolean> {
    if (this.status === 'granted' && this.stream) return true;
    if (this.requesting) return false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.status = 'unavailable';
      return false;
    }
    this.requesting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume().catch(() => {});
      }
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.55;
      src.connect(analyser);

      this.stream = stream;
      this.source = src;
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.status = 'granted';
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      this.status =
        name === 'NotFoundError' || name === 'DevicesNotFoundError' ? 'unavailable' : 'denied';
      return false;
    } finally {
      this.requesting = false;
    }
  }

  public stop() {
    this.level = 0;
    try {
      this.source?.disconnect();
      this.analyser?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.ctx?.close().catch(() => {});
    } catch {
      // ignore cleanup error
    }
    this.source = null;
    this.analyser = null;
    this.stream = null;
    this.freqData = null;
    this.ctx = null;
    if (this.status === 'granted') this.status = 'idle';
  }
}
