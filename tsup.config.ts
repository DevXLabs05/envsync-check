import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/commands/**/*.ts'],
  format: ['esm'],
  target: 'node18',
  clean: true,
  dts: true,
  splitting: false,
  sourcemap: true,
  minify: false,
  outDir: 'dist',
});
