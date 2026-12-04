import GUI from 'lil-gui';
import type { QualityTier } from './quality';
import type { DriftModel } from '../sim/ship';

/** Canlı değiştirilebilir gemi fiziği (World.tuning ile aynı nesne paylaşılır). */
export interface ShipTuningState {
  model: DriftModel;
  kDrift: number;
  kDamp: number;
  maxSpeed: number;
}

/** Gemi klasörünün görsel anahtarları. */
export interface ShipDebugState {
  showDepthRings: boolean;
}

export interface PrototypeTuningState {
  amp: number;
  tideScale: number;
  response: number;
  depthFalloff: number;
  biolumIntensity: number;
  bloomIntensity: number;
  qualityTier: QualityTier;
  deepColor: string;
  shallowColor: string;
  foamColor: string;
  biolumColor: string;
  skyZenith: string;
  skyHorizon: string;
  moonColor: string;
}

export interface DebugGuiHandlers {
  onAmpChange: (amp: number) => void;
  onTideScaleChange: (scale: number) => void;
  onResponseChange: (response: number) => void;
  onDepthFalloffChange: (falloff: number) => void;
  onBiolumIntensityChange: (intensity: number) => void;
  onBloomIntensityChange: (intensity: number) => void;
  onQualityTierChange: (tier: QualityTier) => void;
  onColorsChange: (state: PrototypeTuningState) => void;
  onResetCamera: () => void;
  onShowDepthRingsChange: (show: boolean) => void;
}

/**
 * Faz 1 prototip parametrelerini canlı ayarlamak için lil-gui paneli.
 * Varsayılan olarak kapalı başlar; tek dokunuşla açılır.
 */
export function createDebugGui(
  state: PrototypeTuningState,
  handlers: DebugGuiHandlers,
  ship: { tuning: ShipTuningState; visual: ShipDebugState },
): { gui: GUI; dispose(): void } {
  const gui = new GUI({ title: 'Ayarlar', width: 256 });
  gui.close();

  const tideFolder = gui.addFolder('Gelgit');
  tideFolder
    .add(state, 'amp', 0.2, 2.0, 0.05)
    .name('Genlik (A)')
    .onChange((v: number) => handlers.onAmpChange(v));
  tideFolder
    .add(state, 'tideScale', 0.3, 1.5, 0.05)
    .name('Kabarma Ölçeği')
    .onChange((v: number) => handlers.onTideScaleChange(v));
  tideFolder
    .add(state, 'response', 0.6, 8.0, 0.1)
    .name('Tepki Hızı (w)')
    .onChange((v: number) => handlers.onResponseChange(v));
  tideFolder
    .add(state, 'depthFalloff', 0.4, 3.5, 0.05)
    .name('Derinlik Geçişi')
    .onChange((v: number) => handlers.onDepthFalloffChange(v));
  tideFolder
    .add(state, 'biolumIntensity', 0.0, 1.8, 0.05)
    .name('Biyolüminesans')
    .onChange((v: number) => handlers.onBiolumIntensityChange(v));

  const colorFolder = gui.addFolder('Renkler');
  colorFolder
    .addColor(state, 'deepColor')
    .name('Derin Su')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'shallowColor')
    .name('Sığ Su')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'foamColor')
    .name('Köpük')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'biolumColor')
    .name('Plankton')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'skyZenith')
    .name('Gökyüzü Üst')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'skyHorizon')
    .name('Gökyüzü Ufuk')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder
    .addColor(state, 'moonColor')
    .name('Ay')
    .onChange(() => handlers.onColorsChange(state));
  colorFolder.close();

  const renderFolder = gui.addFolder('Görüntü');
  renderFolder
    .add(state, 'qualityTier', ['low', 'medium', 'high'])
    .name('Kalite')
    .onChange((v: QualityTier) => handlers.onQualityTierChange(v));
  renderFolder
    .add(state, 'bloomIntensity', 0.0, 1.6, 0.05)
    .name('Bloom')
    .onChange((v: number) => handlers.onBloomIntensityChange(v));
  renderFolder.add({ reset: handlers.onResetCamera }, 'reset').name('Kamerayı Sıfırla');

  // Gemi: sürüklenme modelleri canlı karşılaştırılır; değişiklikler yeniden başlatma gerektirmez.
  const shipFolder = gui.addFolder('Gemi');
  shipFolder.add(ship.tuning, 'model', ['gradient', 'current']).name('Sürüklenme Modeli');
  shipFolder.add(ship.tuning, 'kDrift', 0.05, 2.0, 0.05).name('kDrift (itme)');
  shipFolder.add(ship.tuning, 'kDamp', 0.5, 6.0, 0.1).name('kDamp (sönüm)');
  shipFolder.add(ship.tuning, 'maxSpeed', 0.1, 1.5, 0.05).name('Azami Hız (rad/s)');
  shipFolder
    .add(ship.visual, 'showDepthRings')
    .name('Derinlik Halkalarını Göster')
    .onChange((v: boolean) => handlers.onShowDepthRingsChange(v));

  return {
    gui,
    dispose(): void {
      gui.destroy();
    },
  };
}
