import { readJsonFile } from '#lib/server/data.ts';
import type { ArchiveEra } from '#lib/types.ts';

export async function load(): Promise<{ eras: ArchiveEra[] }> {
  const eras = await readJsonFile<ArchiveEra[]>('archive.json');
  return {
    eras,
  };
}
