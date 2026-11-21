import { readJsonFile } from '#lib/server/data.ts';
import type { MediumPost } from '#lib/types.ts';

export async function load(): Promise<{ posts: MediumPost[] }> {
  const data = await readJsonFile<{ posts: MediumPost[] }>('medium.json');
  return {
    posts: data.posts ?? [],
  };
}
