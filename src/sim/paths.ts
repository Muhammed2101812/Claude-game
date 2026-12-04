import type { LevelPaths } from '../levels/schema';
import { tideHeight, type TideBody } from './tide';
import type { TerrainHeightFn } from './terrain';
import { cross, dot, latLonToDir, length, scale, add, type Vec3 } from './vec3';

/** Zemin "kuru" sayılması için gereken güvenlik payı: `tide − terrain < −DRY_MARGIN`. */
export const DRY_MARGIN = 0.05;

/** Bir kenarı temsil eden örnek noktalar arası en büyük açı (derece). */
export const PATH_SAMPLE_STEP_DEG = 1.5;

const RAD_TO_DEG = 180 / Math.PI;

export interface PathEdge {
  /** Düğüm indeksleri (yön yalnızca örnek/slerp sırasını belirler). */
  readonly a: number;
  readonly b: number;
  /** Büyük çember yayının uzunluğu (derece). */
  readonly lengthDeg: number;
  /** Yay açısı (radyan) ve sinüsü; slerp için önceden hesaplanır. */
  readonly omega: number;
  readonly sinOmega: number;
  /** a'dan b'ye eşit aralıklı örnek noktalar (uçlar dahil). */
  readonly samples: readonly Vec3[];
  /** Örnek noktalardaki arazi yüksekliği (arazi sabit, bir kez örneklenir). */
  readonly terrain: Float64Array;
  /** Bu tick tüm örnekler kuru mu? (`updatePassability` günceller) */
  passable: boolean;
}

/** Yol ağı: düğümler + kenarlar + anlık geçilebilirlik + BFS çalışma belleği. */
export interface PathNetwork {
  readonly nodes: readonly Vec3[];
  readonly nodeTerrain: Float64Array;
  readonly edges: readonly PathEdge[];
  /** Düğüm başına kenar indeksleri (kenar indeksi sırasıyla, deterministik). */
  readonly adjacency: readonly (readonly number[])[];
  /** Bu tick düğüm kuru mu? Islak düğümde köylü yola çıkamaz, rota ona uğrayamaz. */
  readonly nodeDry: Uint8Array;
  // BFS çalışma belleği (tick başına ayırma yapmamak için)
  readonly queue: Int32Array;
  readonly prevEdge: Int32Array;
  readonly visited: Uint8Array;
}

/** Su yüzeyi zeminin yeterince altındaysa kuru: `tide − terrain < −margin`. */
export function isDryHeight(tide: number, terrain: number, margin: number = DRY_MARGIN): boolean {
  return tide - terrain < -margin;
}

function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b));
}

/** Büyük çember üzerinde a→b yayının t∈[0,1] noktası (omega ≈ 0 ise a). */
function slerpAt(a: Vec3, b: Vec3, omega: number, sinOmega: number, t: number): Vec3 {
  if (sinOmega < 1e-9) return a;
  const wa = Math.sin((1 - t) * omega) / sinOmega;
  const wb = Math.sin(t * omega) / sinOmega;
  return add(scale(a, wa), scale(b, wb));
}

/**
 * Yol tanımından ağı kurar. Kenarlar büyük çember yayıdır ve en fazla `PATH_SAMPLE_STEP_DEG`
 * aralıklı örnek noktayla temsil edilir. `paths` yoksa boş ağ döner.
 */
export function createPathNetwork(
  paths: LevelPaths | undefined,
  terrain: TerrainHeightFn,
): PathNetwork {
  const nodes = (paths?.nodes ?? []).map((n) => latLonToDir(n[0], n[1]));
  const nodeTerrain = new Float64Array(nodes.length);
  nodes.forEach((n, i) => {
    nodeTerrain[i] = terrain(n);
  });

  const edges: PathEdge[] = (paths?.edges ?? []).map(([a, b]) => {
    const pa = nodes[a]!;
    const pb = nodes[b]!;
    const omega = angleBetween(pa, pb);
    const sinOmega = Math.sin(omega);
    const lengthDeg = omega * RAD_TO_DEG;
    const segments = Math.max(1, Math.ceil(lengthDeg / PATH_SAMPLE_STEP_DEG));
    const samples: Vec3[] = [];
    const heights = new Float64Array(segments + 1);
    for (let i = 0; i <= segments; i += 1) {
      const p = i === 0 ? pa : i === segments ? pb : slerpAt(pa, pb, omega, sinOmega, i / segments);
      samples.push(p);
      heights[i] = terrain(p);
    }
    return { a, b, lengthDeg, omega, sinOmega, samples, terrain: heights, passable: false };
  });

  const adjacency: number[][] = nodes.map(() => []);
  edges.forEach((e, i) => {
    adjacency[e.a]!.push(i);
    adjacency[e.b]!.push(i);
  });

  return {
    nodes,
    nodeTerrain,
    edges,
    adjacency,
    nodeDry: new Uint8Array(nodes.length),
    queue: new Int32Array(nodes.length),
    prevEdge: new Int32Array(nodes.length),
    visited: new Uint8Array(nodes.length),
  };
}

/** Kenar üzerinde `fromA` yönünde `progressDeg` kadar ilerlemiş noktanın konumu. */
export function edgePointAt(
  edge: PathEdge,
  nodes: readonly Vec3[],
  fromA: boolean,
  progressDeg: number,
): Vec3 {
  const t = edge.lengthDeg <= 1e-9 ? 0 : Math.min(1, Math.max(0, progressDeg / edge.lengthDeg));
  return slerpAt(nodes[edge.a]!, nodes[edge.b]!, edge.omega, edge.sinOmega, fromA ? t : 1 - t);
}

/**
 * Geçilebilirliği günceller: düğüm kuruysa `nodeDry`, tüm örnekleri kuruysa kenar `passable`.
 * Örneklerde yalnızca gelgit yeniden hesaplanır (arazi önceden örneklenmiştir).
 */
export function updatePassability(
  net: PathNetwork,
  bodies: readonly TideBody[],
  margin: number = DRY_MARGIN,
): void {
  for (let i = 0; i < net.nodes.length; i += 1) {
    net.nodeDry[i] = isDryHeight(tideHeight(net.nodes[i]!, bodies), net.nodeTerrain[i]!, margin)
      ? 1
      : 0;
  }
  for (let e = 0; e < net.edges.length; e += 1) {
    const edge = net.edges[e]!;
    let dry = true;
    for (let i = 0; i < edge.samples.length; i += 1) {
      if (!isDryHeight(tideHeight(edge.samples[i]!, bodies), edge.terrain[i]!, margin)) {
        dry = false;
        break;
      }
    }
    edge.passable = dry;
  }
}

/**
 * `from` düğümünden `to` düğümüne, şu an tamamen geçilebilir en kısa yolun (kenar sayısına göre,
 * BFS) İLK kenarının indeksi; yol yoksa -1. `from === to` ise de -1 (gidecek yer yok).
 * Geçilebilirlik `updatePassability` ile güncel olmalıdır.
 */
export function nextHop(net: PathNetwork, from: number, to: number): number {
  if (from === to) return -1;
  const { queue, prevEdge, visited } = net;
  visited.fill(0);
  let head = 0;
  let tail = 0;
  queue[tail++] = from;
  visited[from] = 1;
  while (head < tail) {
    const cur = queue[head++]!;
    const adj = net.adjacency[cur]!;
    for (let k = 0; k < adj.length; k += 1) {
      const ei = adj[k]!;
      const edge = net.edges[ei]!;
      if (!edge.passable) continue;
      const other = edge.a === cur ? edge.b : edge.a;
      if (visited[other]) continue;
      visited[other] = 1;
      prevEdge[other] = ei;
      if (other === to) {
        // Geri izle: from'a bağlanan ilk kenarı bul
        let node = to;
        for (;;) {
          const pe = prevEdge[node]!;
          const pedge = net.edges[pe]!;
          const prev = pedge.a === node ? pedge.b : pedge.a;
          if (prev === from) return pe;
          node = prev;
        }
      }
      queue[tail++] = other;
    }
  }
  return -1;
}
