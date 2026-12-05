export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityPreset {
  readonly tier: QualityTier;
  readonly maxPixelRatio: number;
  readonly oceanDetail: number;
  readonly bloom: 'off' | 'half' | 'half-wide';
  readonly waveSines: number;
  readonly starCount: number;
  readonly tiltShift: boolean;
  /** Gezegen dekorundaki ağaç sayısı (kayalar her kademede aynıdır). */
  readonly treeCount: number;
  /** Biyolüminesans parçacık sayısı (Points havuzu); 0 = hiç parçacık yok. */
  readonly particleCount: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = {
  low: {
    tier: 'low',
    maxPixelRatio: 1.0,
    oceanDetail: 24,
    bloom: 'off',
    waveSines: 0,
    starCount: 800,
    tiltShift: false,
    treeCount: 40,
    particleCount: 0,
  },
  medium: {
    tier: 'medium',
    maxPixelRatio: 1.5,
    oceanDetail: 40,
    bloom: 'half',
    waveSines: 2,
    starCount: 2000,
    tiltShift: false,
    treeCount: 120,
    particleCount: 300,
  },
  high: {
    tier: 'high',
    maxPixelRatio: 2.0,
    oceanDetail: 64,
    bloom: 'half-wide',
    waveSines: 3,
    starCount: 4000,
    tiltShift: true,
    treeCount: 250,
    particleCount: 800,
  },
};

export const DEFAULT_QUALITY_TIER: QualityTier = 'medium';

export function getQualityPreset(tier: QualityTier = DEFAULT_QUALITY_TIER): QualityPreset {
  return QUALITY_PRESETS[tier];
}

/**
 * Kalite ayarından (menü) kademeye. `auto` Orta ile başlar; sonra `qualityGovernor` gerekirse
 * kademeyi düşürür (yükseltme otomatik yapılmaz).
 */
export function resolveQualityTier(setting: 'auto' | QualityTier): QualityTier {
  return setting === 'auto' ? DEFAULT_QUALITY_TIER : setting;
}
