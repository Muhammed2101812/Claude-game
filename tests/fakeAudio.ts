/**
 * Web Audio taklidi (Node'da AudioContext yok): kurulan ve başlatılan kaynak düğümlerini sayar.
 * Yalnızca testlerin ihtiyaç duyduğu yüzey uygulanmıştır.
 */

export class FakeParam {
  value = 0;
  readonly calls: string[] = [];
  setValueAtTime(v: number): this {
    this.value = v;
    this.calls.push('set');
    return this;
  }
  linearRampToValueAtTime(v: number): this {
    this.value = v;
    this.calls.push('lin');
    return this;
  }
  exponentialRampToValueAtTime(v: number): this {
    this.value = v;
    this.calls.push('exp');
    return this;
  }
  setTargetAtTime(v: number): this {
    this.value = v;
    this.calls.push('target');
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

export class FakeNode {
  readonly connections: unknown[] = [];
  connect(dest: unknown): unknown {
    this.connections.push(dest);
    return dest;
  }
  disconnect(): void {}
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
  constructor() {
    super();
    this.gain.value = 1;
  }
}

export class FakeFilter extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly gain = new FakeParam();
}

export class FakeSource extends FakeNode {
  started = 0;
  stopped = 0;
  loop = false;
  buffer: unknown = null;
  type = 'sine';
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  start(): void {
    this.started += 1;
  }
  stop(): void {
    this.stopped += 1;
  }
}

export class FakeAudioContext {
  currentTime = 0;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  sampleRate = 44100;
  readonly destination = new FakeNode();
  readonly gains: FakeGain[] = [];
  readonly sources: FakeSource[] = [];
  resumeCalls = 0;
  suspendCalls = 0;

  createGain(): GainNode {
    const g = new FakeGain();
    this.gains.push(g);
    return g as unknown as GainNode;
  }
  createBiquadFilter(): BiquadFilterNode {
    return new FakeFilter() as unknown as BiquadFilterNode;
  }
  createOscillator(): OscillatorNode {
    const s = new FakeSource();
    this.sources.push(s);
    return s as unknown as OscillatorNode;
  }
  createBufferSource(): AudioBufferSourceNode {
    const s = new FakeSource();
    this.sources.push(s);
    return s as unknown as AudioBufferSourceNode;
  }
  createBuffer(_channels: number, length: number): AudioBuffer {
    const data = new Float32Array(length);
    return {
      length,
      getChannelData: () => data,
    } as unknown as AudioBuffer;
  }
  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }

  /** Başlatılmış (start() çağrılmış) kaynak düğümü sayısı. */
  startedSources(): number {
    return this.sources.filter((s) => s.started > 0).length;
  }
}

/** `document` taklidi: olayları elle tetiklemek için. */
export class FakeDoc {
  hidden = false;
  private readonly listeners = new Map<string, Set<() => void>>();
  addEventListener(type: string, listener: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string): void {
    for (const l of [...(this.listeners.get(type) ?? [])]) l();
  }
  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

export class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}
