import type { LevelVillagers } from '../levels/schema';
import {
  DRY_MARGIN,
  edgePointAt,
  isDryHeight,
  nextHop,
  type PathNetwork,
  updatePassability,
} from './paths';
import type { TerrainHeightFn } from './terrain';
import { tideHeight, type TideBody } from './tide';
import type { Vec3 } from './vec3';

/** Yürüme hızı (derece/sn). */
export const VILLAGER_WALK_SPEED_DEG = 6;
/** Geri kaçış hızı çarpanı. */
export const VILLAGER_RETREAT_MULT = 1.5;
/** Aynı gruptaki köylülerin art arda yola çıkış aralığı (sn). */
export const VILLAGER_DEPART_GAP = 0.4;

export type VillagerState = 'waiting' | 'walking' | 'retreating' | 'arrived';

export interface Villager {
  /** `villagers` dizisindeki grup indeksi. */
  readonly group: number;
  /** Hedef düğüm. */
  readonly target: number;
  state: VillagerState;
  /** Son geçilen (veya bekleme) düğümü; geri kaçışın varış noktası. */
  node: number;
  /** Yürürken/geri kaçarken içinde bulunulan kenar; aksi halde -1. */
  edge: number;
  /** Kenar `a → b` yönünde mi yürünüyor? */
  fwd: boolean;
  /** Başlangıç düğümünden kenar boyunca katedilen yol (derece). */
  progressDeg: number;
  /** Yola çıkmadan önce kalan bekleme (sn); yalnızca yol açıkken azalır (sıra düzeni). */
  holdoff: number;
  /** Birim yön vektörü (gezegen yüzeyinde konum). */
  pos: Vec3;
}

/** Her grup kaydı `count` köylü üretir; köylüler `VILLAGER_DEPART_GAP` aralıkla tek sıra yürür. */
export function createVillagers(
  specs: readonly LevelVillagers[] | undefined,
  net: PathNetwork,
): Villager[] {
  const out: Villager[] = [];
  (specs ?? []).forEach((s, group) => {
    for (let i = 0; i < s.count; i += 1) {
      out.push({
        group,
        target: s.to,
        state: 'waiting',
        node: s.from,
        edge: -1,
        fwd: true,
        progressDeg: 0,
        holdoff: i * VILLAGER_DEPART_GAP,
        pos: net.nodes[s.from]!,
      });
    }
  });
  return out;
}

export function countArrived(villagers: readonly Villager[]): number {
  let n = 0;
  for (let i = 0; i < villagers.length; i += 1) {
    if (villagers[i]!.state === 'arrived') n += 1;
  }
  return n;
}

/** `hop` kenarında yürümeye başlar (önceki kenardan artan yol `carryDeg` ile taşınır). */
function depart(v: Villager, net: PathNetwork, hop: number, carryDeg: number): void {
  v.edge = hop;
  v.fwd = net.edges[hop]!.a === v.node;
  v.progressDeg = carryDeg;
  v.state = 'walking';
}

/**
 * Köylüleri bir adım ilerletir (önce geçilebilirlik güncellenir).
 *  - `waiting`: şu an tamamen geçilebilir en kısa yol varsa (ve sıra beklemesi bittiyse, ayrıca
 *    grubun `startsAfter` koşulu `released` ile açıldıysa) yürür.
 *  - `walking`: sabit hızla ilerler; her düğümde rota yeniden hesaplanır. Ayağının altı ıslanırsa
 *    `retreating`; hedef düğüme varınca `arrived`.
 *  - `retreating`: son düğüme ×1.5 hızla koşar, orada `waiting` olur.
 * Köylü asla boğulmaz (docs/02 §6.3).
 */
export function stepVillagers(
  villagers: readonly Villager[],
  net: PathNetwork,
  bodies: readonly TideBody[],
  terrain: TerrainHeightFn,
  dt: number,
  released?: Uint8Array,
): void {
  if (villagers.length === 0) return;
  updatePassability(net, bodies);

  for (let i = 0; i < villagers.length; i += 1) {
    const v = villagers[i]!;
    switch (v.state) {
      case 'arrived':
        break;

      case 'waiting': {
        if (v.node === v.target) {
          v.state = 'arrived';
          v.pos = net.nodes[v.node]!;
          break;
        }
        // `startsAfter` koşulu sağlanmadıysa grup hiç yola çıkmaz (sıra sayacı da durur)
        if (released !== undefined && released[v.group] === 0) break;
        const hop = nextHop(net, v.node, v.target);
        if (hop < 0) break; // yol yok: bekle (sıra sayacı da durur)
        if (v.holdoff > 0) {
          v.holdoff -= dt;
          if (v.holdoff > 0) break;
        }
        depart(v, net, hop, 0);
        break;
      }

      case 'walking': {
        const edge = net.edges[v.edge]!;
        v.progressDeg += VILLAGER_WALK_SPEED_DEG * dt;
        if (v.progressDeg >= edge.lengthDeg) {
          // Düğüme varış: artan yolu taşı, rotayı yeniden hesapla
          const carry = v.progressDeg - edge.lengthDeg;
          v.node = v.fwd ? edge.b : edge.a;
          v.pos = net.nodes[v.node]!;
          v.edge = -1;
          v.progressDeg = 0;
          if (v.node === v.target) {
            v.state = 'arrived';
          } else {
            const hop = nextHop(net, v.node, v.target);
            if (hop < 0) v.state = 'waiting';
            else depart(v, net, hop, carry);
          }
          break;
        }
        v.pos = edgePointAt(edge, net.nodes, v.fwd, v.progressDeg);
        // Ayağının altı ıslandı mı?
        if (!isDryHeight(tideHeight(v.pos, bodies), terrain(v.pos), DRY_MARGIN)) {
          v.state = 'retreating';
        }
        break;
      }

      case 'retreating': {
        const edge = net.edges[v.edge]!;
        v.progressDeg -= VILLAGER_WALK_SPEED_DEG * VILLAGER_RETREAT_MULT * dt;
        if (v.progressDeg <= 0) {
          v.pos = net.nodes[v.node]!;
          v.edge = -1;
          v.progressDeg = 0;
          v.state = 'waiting';
        } else {
          v.pos = edgePointAt(edge, net.nodes, v.fwd, v.progressDeg);
        }
        break;
      }
    }
  }
}
