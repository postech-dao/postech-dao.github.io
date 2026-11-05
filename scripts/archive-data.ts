import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { ArchiveContribution, ArchiveEntry, ArchiveEra } from '../src/lib/types';

const LEGACY_URL =
  'https://docs.google.com/spreadsheets/d/1gzEAcSmZwlPBPSziNlcjXvckQ2K-XN2okdbM2m2i2AE/gviz/tq?tqx=out:csv&gid=0&headers=0';
const AWARDS_URL =
  'https://docs.google.com/spreadsheets/d/1jrYOQvmCeiAqr9XgUI1toXxroMt1HeEFplmZxsfFQac/gviz/tq?tqx=out:csv&gid=928068437&headers=0';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(field.trim());
      field = '';
      if (char !== ',') {
        rows.push(row);
        row = [];
        if (char === '\r' && text[index + 1] === '\n') index += 1;
      }
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Unterminated CSV field');
  if (field || row.length) rows.push([...row, field.trim()]);
  return rows;
}

function contribution(value: string): ArchiveContribution {
  const colon = value.indexOf(':');
  return colon < 0
    ? { role: '', description: value }
    : { role: value.slice(0, colon).trim(), description: value.slice(colon + 1).trim() };
}

function entry(name: string, handle: string, values: string[]): ArchiveEntry {
  const contributions = values.filter(Boolean).map(contribution);
  if (contributions.some((item) => !item.description)) {
    throw new Error(`Empty contribution for ${name}`);
  }
  return {
    name,
    handle,
    roles: [...new Set(contributions.map((item) => item.role).filter(Boolean))],
    contributions,
  };
}

export function parseLegacyArchive(csv: string): ArchiveEra[] {
  const rows = parseCsv(csv);
  const headerIndex = rows.findIndex((row) =>
    ['이름', 'Discord Handle', 'Category', 'Col 1'].every((header) => row.includes(header)),
  );
  if (headerIndex < 0) throw new Error('Legacy archive headers missing');
  const headers = rows[headerIndex];
  const eras: ArchiveEra[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some(Boolean)) continue;
    const value = (header: string) => row[headers.indexOf(header)] || '';
    const name = value('이름');
    const era = value('Category');
    if (!name || !era) throw new Error('Legacy archive row missing name or category');
    eras.push({
      name: era,
      entries: [
        entry(
          name,
          value('Discord Handle'),
          Array.from({ length: 8 }, (_, i) => value(`Col ${i + 1}`)),
        ),
      ],
    });
  }
  if (!eras.length) throw new Error('Legacy archive is empty');
  return mergeArchives(eras);
}

export function parseAwardsArchive(csv: string, era: string): ArchiveEra[] {
  const rows = parseCsv(csv);
  const headerIndex = rows.findIndex(
    (row) => row[1] === 'ID' && row[2] === 'Counts' && row[3] === '활동1',
  );
  if (headerIndex < 0) throw new Error('Awards archive headers missing');
  const entries: ArchiveEntry[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some(Boolean)) continue;
    const [name, handle = '', count = ''] = row;
    const activities = row.slice(3).filter(Boolean);
    if (!name || !/^\d+$/.test(count) || Number(count) !== activities.length) {
      throw new Error(`Awards archive row invalid or count mismatch: ${name || '(unnamed)'}`);
    }
    if (activities.length) entries.push(entry(name, handle, activities));
  }
  if (!entries.length) throw new Error('Awards archive is empty');
  return mergeArchives([{ name: era, entries }]);
}

export function mergeArchives(...sources: ArchiveEra[][]): ArchiveEra[] {
  const eras = new Map<string, Map<string, ArchiveEntry>>();
  for (const era of sources.flat()) {
    let members = eras.get(era.name);
    if (!members) {
      members = new Map();
      eras.set(era.name, members);
    }
    for (const member of era.entries) {
      // An absent handle must not collapse unrelated recipients into one person.
      const key = JSON.stringify([member.name, member.handle.toLowerCase()]);
      const merged = members.get(key) ?? { ...member, roles: [], contributions: [] };
      merged.roles = [...new Set([...merged.roles, ...member.roles])];
      for (const item of member.contributions) {
        if (
          !merged.contributions.some(
            (existing) => existing.role === item.role && existing.description === item.description,
          )
        ) {
          merged.contributions.push({ ...item });
        }
      }
      members.set(key, merged);
    }
  }
  return [...eras]
    .map(([name, members]) => ({
      name,
      entries: [...members.values()].sort((a, b) =>
        (a.handle || a.name).localeCompare(b.handle || b.name, undefined, { sensitivity: 'base' }),
      ),
    }))
    .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
}

function isArchive(value: unknown): value is ArchiveEra[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (era) =>
        typeof era?.name === 'string' &&
        Array.isArray(era.entries) &&
        era.entries.length > 0 &&
        era.entries.every(
          (member: ArchiveEntry) =>
            typeof member?.name === 'string' &&
            typeof member.handle === 'string' &&
            Array.isArray(member.roles) &&
            member.roles.every((role) => typeof role === 'string') &&
            Array.isArray(member.contributions) &&
            member.contributions.every(
              (item) => typeof item?.role === 'string' && typeof item.description === 'string',
            ),
        ),
    )
  );
}

function writeArchive(output: string, content: string): void {
  const temporary = `${output}.tmp`;
  writeFileSync(temporary, content);
  renameSync(temporary, output);
}

export async function refreshArchive(options: {
  output: string;
  cache: string;
  fetchText: (url: string, label: string) => Promise<string>;
}): Promise<void> {
  const { output, cache, fetchText } = options;
  let archive: ArchiveEra[];
  try {
    const [legacy, awards] = await Promise.all([
      fetchText(LEGACY_URL, 'Legacy archive').then(parseLegacyArchive),
      fetchText(AWARDS_URL, '2026 H2 awards').then((csv) => parseAwardsArchive(csv, '2026 H2')),
    ]);
    archive = mergeArchives(legacy, awards);
  } catch (error) {
    console.warn('Archive refresh failed:', error);
    for (const file of [output, cache]) {
      let content: string;
      try {
        content = readFileSync(file, 'utf8');
        if (!isArchive(JSON.parse(content))) continue;
      } catch {
        continue;
      }
      if (file !== output) writeArchive(output, content);
      console.warn(`Using existing archive cache: ${file}`);
      return;
    }
    throw error;
  }
  writeArchive(output, JSON.stringify(archive));
  console.info(
    `Updated archive: ${archive.reduce((sum, era) => sum + era.entries.length, 0)} entries`,
  );
}
