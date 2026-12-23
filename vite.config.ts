import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'path';

export default defineConfig(({ mode }) => {
  const isReleaseBuild = mode === 'release';

  return {
    define: isReleaseBuild
      ? { 'process.env.NODE_ENV': JSON.stringify('production') }
      : {},
    plugins: [
      vue({
        template: {
          compilerOptions: {
            runtimeModuleName: resolve(
              import.meta.dirname,
              'scripts/vue-runtime.ts',
            ).replaceAll('\\', '/'),
          },
        },
      }),
      {
        name: 'export-renderer-css',
        apply: 'build',
        async generateBundle() {
          const { readFile } = await import('node:fs/promises');
          this.emitFile({
            type: 'asset',
            fileName: 'index.css',
            source: await readFile(
              new URL('./src/style.css', import.meta.url),
              'utf8',
            ),
          });
        },
      },
    ],
    build: {
      lib: {
        entry: resolve(import.meta.dirname, 'src/index.ts'),
        name: 'VitepressMermaidRenderer',
        cssFileName: 'index',
        fileName: () => 'vitepress-mermaid-renderer.js',
        formats: ['es'],
      },
      rollupOptions: {
        treeshake: {
          moduleSideEffects: false,
          propertyReadSideEffects: false,
          unknownGlobalSideEffects: false,
        },
        external: ['vue', 'mermaid', '@mermaid-js/mermaid-zenuml'],
        output: {
          globals: {
            vue: 'Vue',
            mermaid: 'mermaid',
          },
        },
      },
      sourcemap: false,
      target: 'esnext',
      minify: 'terser',
      terserOptions: {
        compress: {
          passes: 3,
          pure_getters: true,
          unsafe_arrows: true,
          hoist_funs: true,
          drop_debugger: true,
          drop_console: isReleaseBuild,
          sequences: false,
          conditionals: true,
          evaluate: true,
          booleans: true,
          loops: true,
          unused: true,
          warnings: false,
          comparisons: true,
          inline: 2,
          join_vars: true,
        },
        mangle: {
          toplevel: true,
        },
        format: {
          comments: false,
          ascii_only: true,
        },
      },
      cssMinify: true,
      cssCodeSplit: false,
      outDir: 'dist',
      emptyOutDir: true,
    },
    test: {
      maxWorkers: 1,
      environment: 'happy-dom',
      setupFiles: ['./vitest.setup.ts'],
      include: ['tests/**/*.test.ts'],
      exclude: ['dist/**', 'docs/**', 'test-project/**'],
      coverage: {
        provider: 'v8',
        thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
        reporter: ['text', 'html'],
        include: ['src/**/*.{ts,vue}'],
        exclude: ['src/types/**'],
      },
    },
  };
});
