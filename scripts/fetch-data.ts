import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { refreshArchive } from './archive-data.ts';

const OUTPUT_DIR = join(import.meta.dirname, '..', 'static', 'assets', 'data');
const BUILD_CACHE_DIR = join(import.meta.dirname, '..', 'build', 'assets', 'data');
const ARCHIVE_OUTPUT = join(OUTPUT_DIR, 'archive.json');
const MEDIUM_OUTPUT = join(OUTPUT_DIR, 'medium.json');
const ARCHIVE_CACHE = join(BUILD_CACHE_DIR, 'archive.json');
const MEDIUM_CACHE = join(BUILD_CACHE_DIR, 'medium.json');
const MEDIUM_FEED_URL = 'https://medium.com/feed/postech-dao';

interface MediumPost {
  id: string;
  title: string;
  author: string;
  url: string;
  summary: string;
  publishedAt: string;
  thumbnail: string | null;
}

function extractText(xml: string, tag: string): string {
  const pattern = new RegExp(
    `<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>|<${tag}[^>]*>([\\s\\S]*?)</${tag}>`,
  );
  const match = xml.match(pattern);
  return match ? (match[1] ?? match[2] ?? '') : '';
}
function extractThumbnail(html: string): string | null {
  const match = html.match(/<img[^>]+src="([^"]+)"/);
  return match ? match[1] : null;
}
function buildSummary(html: string, maxLength = 180): string {
  const text = html.replace(/<[^>]+>/g, '').trim();
  return text.length <= maxLength ? text : `${text.slice(0, maxLength).trim()}...`;
}
function parseMediumRss(xml: string): MediumPost[] {
  const items: string[] = [];
  let rest = xml;
  while (true) {
    const start = rest.indexOf('<item>');
    if (start === -1) break;
    const end = rest.indexOf('</item>', start);
    if (end === -1) break;
    items.push(rest.slice(start, end + 7));
    rest = rest.slice(end + 7);
  }
  return items
    .map((item) => {
      const title = extractText(item, 'title');
      const link = extractText(item, 'link');
      const guid = extractText(item, 'guid') || link;
      const pubDate = extractText(item, 'pubDate');
      const description = extractText(item, 'description');
      const contentEncoded = extractText(item, 'content:encoded');
      const creator = extractText(item, 'dc:creator');
      return {
        id: guid,
        title,
        author: creator,
        url: link,
        summary: buildSummary(description),
        publishedAt: pubDate ? new Date(pubDate).toISOString() : '',
        thumbnail: extractThumbnail(contentEncoded) || extractThumbnail(description),
      } satisfies MediumPost;
    })
    .sort(
      (left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime(),
    );
}

async function fetchTextOrThrow(url: string, label: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
  return response.text();
}

async function refreshMedium(): Promise<void> {
  try {
    const rss = await fetchTextOrThrow(MEDIUM_FEED_URL, 'Medium RSS');
    const medium = { posts: parseMediumRss(rss) };
    writeFileSync(MEDIUM_OUTPUT, JSON.stringify(medium));
  } catch (error) {
    console.warn('Medium refresh failed:', error);
    if (existsSync(MEDIUM_OUTPUT)) {
      console.warn('Using existing Medium cache.');
      return;
    }
    if (existsSync(MEDIUM_CACHE)) {
      copyFileSync(MEDIUM_CACHE, MEDIUM_OUTPUT);
      console.warn('Using Medium cache from previous build output.');
      return;
    }
    throw error;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  await Promise.all([
    refreshArchive({ output: ARCHIVE_OUTPUT, cache: ARCHIVE_CACHE, fetchText: fetchTextOrThrow }),
    refreshMedium(),
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
