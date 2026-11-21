import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import Footer from '#lib/components/Footer.svelte';
import LogoGallery from '#lib/components/LogoGallery.svelte';
import MediumFeed from '#lib/components/MediumFeed.svelte';
import { logoItems } from '#lib/data/assets.ts';

const paths = vi.hoisted(() => ({ base: '', assets: '' }));
vi.mock('$app/paths', () => ({
  asset: (file: string) => `${paths.assets}/${file}`,
  resolve: (path: string) => `${paths.base}/${path.replace(/^\//, '')}`,
}));

describe('rendered URLs', () => {
  it.each([
    { base: '/v2', assets: '/v2' },
    { base: '..', assets: '..' },
    { base: '/v2', assets: 'https://cdn.example.com' },
  ])('uses the current route base $base and asset prefix $assets', ({ base, assets }) => {
    Object.assign(paths, { base, assets });
    const footer = render(Footer).body;
    expect(footer).toContain(`href="${base}/about/"`);
    expect(footer).toContain(`href="${base}/profile/#founder"`);

    const gallery = render(LogoGallery, { props: { items: logoItems } }).body;
    expect(gallery).toContain(`src="${assets}/images/logo/favicon.png"`);
    expect(gallery).toContain(`href="${assets}/images/logo/favicon.png"`);
  });

  it('preserves a data URL supplied by the feed', () => {
    const thumbnail = 'data:image/png;base64,iVBORw0KGgo=';
    const post = { id: '1', title: 'Article', url: 'https://medium.com/postech-dao', thumbnail };
    expect(render(MediumFeed, { props: { posts: [post] } }).body).toContain(`src="${thumbnail}"`);
  });
});
