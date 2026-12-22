import { defineConfig } from 'astro/config';
import images from './scripts/images.mjs';

export default defineConfig({
  site: 'https://dynamicduooq.github.io',
  base: '/dynamic-duo-web',
  output: 'static',
  integrations: [images()],
});
