import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

const base = (process.env.PUBLIC_BASE_PATH ?? '').replace(/^\/+|\/+$/g, '');

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter({ pages: 'build', assets: 'build', precompress: false }),
      paths: { base: base ? `/${base}` : '' },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 550,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              test: /[\\/]three[\\/]/,
              name: (id) =>
                /[\\/]examples[\\/]/.test(id) ? 'vendor-three-examples' : 'vendor-three-core',
            },
            { name: 'vendor-i18n', test: /[\\/]i18next(?:-http-backend)?[\\/]/ },
          ],
        },
      },
    },
  },
});
