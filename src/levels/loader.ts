import type { Level } from './schema';
import { parseLevel } from './validate';

/**
 * Vite'a özgü yükleyici (`import.meta.glob`). `sim/` bu modülü import etmez; yalnızca tipleri kullanır.
 * `data/` oyuncunun göreceği bölümlerdir (sıra = bölüm sırası). `dev/` geliştirme ve test
 * bölümleridir: `?level=<id>` ile açılır ama bölüm sırasına girmez ("Sonraki" onları açmaz).
 */
const modules = import.meta.glob('./data/*.json', { eager: true, import: 'default' });
const devModules = import.meta.glob('./dev/*.json', { eager: true, import: 'default' });

/** Ham `./data/<id>.json` modül tablosundan doğrulanmış, id'ye göre sıralı bölüm listesi üretir. */
export function loadLevelsFromModules(mods: Readonly<Record<string, unknown>>): Level[] {
  const levels: Level[] = [];
  for (const [path, data] of Object.entries(mods)) {
    const fileId = path.replace(/^.*\//, '').replace(/\.json$/, '');
    const level = parseLevel(data, path);
    if (level.id !== fileId) {
      throw new Error(`${path}: dosya adı (${fileId}) ile id (${level.id}) uyuşmuyor`);
    }
    levels.push(level);
  }
  return levels.sort(
    (a, b) => a.chapter - b.chapter || a.id.localeCompare(b.id, 'en', { numeric: true }),
  );
}

let cache: Level[] | null = null;
let devCache: Level[] | null = null;

/** Oyuncuya görünen bölümler, oyun sırasıyla. */
export function listLevels(): readonly Level[] {
  cache ??= loadLevelsFromModules(modules);
  return cache;
}

/** Geliştirme/test bölümleri (`src/levels/dev/`); bölüm sırasında yer almaz. */
export function listDevLevels(): readonly Level[] {
  devCache ??= loadLevelsFromModules(devModules);
  return devCache;
}

/** Oyuncu bölümleri ve geliştirme bölümleri (`?level=` ve test kancaları için). */
export function getLevel(id: string): Level | undefined {
  return listLevels().find((l) => l.id === id) ?? listDevLevels().find((l) => l.id === id);
}
