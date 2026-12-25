import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  // On GitHub Pages a site lives under the name of its repository, so a fork works as well.
  base: `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'hexathon2022'}/`,
  plugins: [vue()],
  worker: { format: 'es' },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
