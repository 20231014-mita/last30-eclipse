import { defineConfig } from 'vite'

// デバッグ設定（固定入力・首位固定など）は --mode debug のビルドと単体試験だけに含める。
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __DEBUG__: JSON.stringify(mode === 'debug' || mode === 'test') },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 600000 },
}))
