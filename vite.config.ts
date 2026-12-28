/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { mcpDownloads } from './mcp/build.ts'

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths, so the build works from any sub-path (e.g. GitHub Pages /planbreeze/).
  base: './',
  // (And the MCP server for AI agents, to download: mcp/build.ts.)
  plugins: [react(), tailwindcss(), mcpDownloads()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Listen on all network interfaces so other devices on the LAN can open the app.
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  // Tests (npm test): the model's and the MCP server's, in Node, next to what they test.
  test: { include: ['src/**/*.test.ts', 'mcp/**/*.test.ts'], environment: 'node' },
})
