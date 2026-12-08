import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Vite handles the dev server and the production build. In development, /api calls go to the
// session server (npm run dev starts both). The `test` block configures Vitest (engine + server
// logic only, no DOM needed).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.{ts,tsx}'],
  },
});
