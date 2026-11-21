import { describe, expect, it } from 'vitest';
import { buildProfileSearchUrl, readProfileSearch } from './profile-search.ts';

describe('readProfileSearch', () => {
  it('returns the current search query from the url', () => {
    expect(
      readProfileSearch(new URL('https://dao.postech.ac.kr/profile/?search=Junha%20Yang')),
    ).toBe('Junha Yang');
  });

  it('falls back to an empty query when the parameter is missing', () => {
    expect(readProfileSearch(new URL('https://dao.postech.ac.kr/profile/'))).toBe('');
  });
});

describe('buildProfileSearchUrl', () => {
  it('adds the trimmed search query to the current url', () => {
    expect(
      buildProfileSearchUrl(
        new URL('https://dao.postech.ac.kr/profile/#contribution-archive'),
        '  Junha Yang  ',
      ),
    ).toBe('/profile/?search=Junha+Yang#contribution-archive');
  });

  it('removes the search query when it is empty', () => {
    expect(
      buildProfileSearchUrl(new URL('https://dao.postech.ac.kr/profile/?search=Junha+Yang'), '   '),
    ).toBe('/profile/');
  });

  it('edits a copy and preserves the base, repeated parameters, and fragment', () => {
    const href = 'https://example.org/v2/profile/?ref=a&search=old&ref=b#contribution-archive';
    const location = Object.freeze({ href });
    expect(readProfileSearch(location)).toBe('old');
    expect(buildProfileSearchUrl(location, '  한 글  ')).toBe(
      '/v2/profile/?ref=a&search=%ED%95%9C+%EA%B8%80&ref=b#contribution-archive',
    );
    expect(buildProfileSearchUrl(location, '')).toBe(
      '/v2/profile/?ref=a&ref=b#contribution-archive',
    );
    expect(readProfileSearch(location)).toBe('old');
  });
});
