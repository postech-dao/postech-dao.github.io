import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mergeArchives,
  parseAwardsArchive,
  parseLegacyArchive,
  refreshArchive,
} from './archive-data';

const legacyCsv =
  'Notes,,,,\n이름,Discord Handle,Category,Col 1,Col 2\n정현재,cdn77.com,2025 H1,Dev: 4th prize,Dev: 3rd prize';
const awardsCsv = readFileSync(new URL('./fixtures/2026-h2-awards.csv', import.meta.url), 'utf8');
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('archive sources', () => {
  it('preserves legacy entries and parses six award recipients with eight contributions', () => {
    const legacy = parseLegacyArchive(legacyCsv);
    const awards = parseAwardsArchive(awardsCsv, '2026 H2');
    const merged = mergeArchives(legacy, awards);
    expect(merged.map((era) => era.name)).toEqual(['2026 H2', '2025 H1']);
    expect(merged[1]).toEqual(legacy[0]);
    expect(awards[0].entries).toHaveLength(6);
    expect(awards[0].entries.flatMap((entry) => entry.contributions)).toHaveLength(8);
    expect(awards[0].entries.find((entry) => entry.name === '오승준')?.contributions).toHaveLength(
      3,
    );
    expect(
      awards[0].entries
        .filter((entry) => !entry.handle)
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['김영균', '김재호', '조민우']);
    expect(awards[0].entries.every((entry) => entry.roles.join() === 'Research')).toBe(true);
    expect(
      awards[0].entries
        .flatMap((entry) => entry.contributions)
        .every((item) => item.description.endsWith('(2026-10-01)')),
    ).toBe(true);
  });

  it('handles quoted newlines, commas, and escaped quotes without splitting activities', () => {
    const csv =
      'Column 13,ID,Counts,활동1\r\n김영균,,1,"Research : title, ""quoted""\nsecond line"';
    expect(parseAwardsArchive(csv, '2026 H2')[0].entries[0].contributions).toEqual([
      { role: 'Research', description: 'title, "quoted"\nsecond line' },
    ]);
  });

  it('rejects missing headers, empty sources, mismatched counts, and malformed CSV', () => {
    expect(() => parseLegacyArchive('<html>Sign in</html>')).toThrow();
    expect(() => parseAwardsArchive('Column 13,ID,Counts,활동1', '2026 H2')).toThrow();
    expect(() =>
      parseAwardsArchive('Column 13,ID,Counts,활동1\n김영균,,2,Research: award', '2026 H2'),
    ).toThrow();
    expect(() =>
      parseAwardsArchive('Column 13,ID,Counts,활동1\n김영균,,1,"unterminated', '2026 H2'),
    ).toThrow();
  });

  it('deduplicates within an era and person without merging different recipients or eras', () => {
    const awards = parseAwardsArchive(awardsCsv, '2026 H2');
    const nextEra = parseAwardsArchive(awardsCsv, '2027 H1');
    const merged = mergeArchives(awards, awards, nextEra);
    expect(merged.map((era) => era.name)).toEqual(['2027 H1', '2026 H2']);
    for (const era of merged) {
      expect(era.entries).toHaveLength(6);
      expect(era.entries.flatMap((entry) => entry.contributions)).toHaveLength(8);
    }
  });
});

describe('archive refresh', () => {
  function paths() {
    const dir = mkdtempSync(join(tmpdir(), 'pdao-archive-test-'));
    directories.push(dir);
    return { output: join(dir, 'archive.json'), cache: join(dir, 'previous.json') };
  }

  it('writes only after both sources succeed', async () => {
    const files = paths();
    await refreshArchive({
      ...files,
      fetchText: async (_url, label) => (label === 'Legacy archive' ? legacyCsv : awardsCsv),
    });
    const result = JSON.parse(readFileSync(files.output, 'utf8'));
    expect(result.map((era: { name: string }) => era.name)).toEqual(['2026 H2', '2025 H1']);
  });

  it.each(['offline', 'malformed'])(
    'keeps the complete cache when a source is %s',
    async (failure) => {
      const files = paths();
      const cached = JSON.stringify(
        mergeArchives(parseLegacyArchive(legacyCsv), parseAwardsArchive(awardsCsv, '2026 H2')),
      );
      writeFileSync(files.output, cached);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await refreshArchive({
        ...files,
        fetchText: async (_url, label) => {
          if (label === 'Legacy archive') return legacyCsv;
          if (failure === 'offline') throw new Error('Awards unavailable');
          return '<html>Sign in</html>';
        },
      });
      expect(readFileSync(files.output, 'utf8')).toBe(cached);
      expect(warn).toHaveBeenCalled();
    },
  );

  it('restores a valid build cache when the output is corrupt', async () => {
    const files = paths();
    const cached = JSON.stringify(parseAwardsArchive(awardsCsv, '2026 H2'));
    writeFileSync(files.output, '{broken');
    writeFileSync(files.cache, cached);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await refreshArchive({
      ...files,
      fetchText: async () => {
        throw new Error('offline');
      },
    });
    expect(readFileSync(files.output, 'utf8')).toBe(cached);
  });

  it('fails without a valid cache instead of publishing partial data', async () => {
    const files = paths();
    writeFileSync(files.output, '[]');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      refreshArchive({
        ...files,
        fetchText: async () => {
          throw new Error('offline');
        },
      }),
    ).rejects.toThrow('offline');
    expect(readFileSync(files.output, 'utf8')).toBe('[]');
  });
});
