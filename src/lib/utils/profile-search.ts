export const PROFILE_SEARCH_PARAM = 'search';

type SearchLocation = Pick<URL, 'href'>;

export function readProfileSearch(url: SearchLocation): string {
  return new URL(url.href).searchParams.get(PROFILE_SEARCH_PARAM) ?? '';
}

export function buildProfileSearchUrl(url: SearchLocation, query: string): string {
  const nextUrl = new URL(url.href);
  const normalizedQuery = query.trim();
  if (normalizedQuery) {
    nextUrl.searchParams.set(PROFILE_SEARCH_PARAM, normalizedQuery);
  } else {
    nextUrl.searchParams.delete(PROFILE_SEARCH_PARAM);
  }

  return `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}
