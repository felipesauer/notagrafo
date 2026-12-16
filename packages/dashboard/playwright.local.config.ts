import { defineConfig, devices } from '@playwright/test';

const BASE = process.env.VITE_BASE ?? '/';

/**
 * E2E do painel local, o mesmo que vai para o GitHub Pages: build com
 * VITE_MODO=local servido pelo `vite preview`, sem API nem banco. Guarda uma
 * captura de cada tela em test-results-local/ para revisão visual.
 *
 * Antes de rodar: VITE_MODO=local pnpm --filter @notagrafo/dashboard build
 * (com VITE_BASE=/notagrafo/ nos dois comandos para testar como no GitHub Pages)
 */
export default defineConfig({
    testDir: './e2e-local',
    outputDir: './test-results-local',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-local' }]] : 'list',
    use: {
        baseURL: `http://localhost:4173${BASE}`,
        locale: 'pt-BR',
        timezoneId: 'America/Cuiaba',
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
        { name: 'celular', use: { ...devices['Pixel 7'] } },
    ],
    webServer: {
        command: 'pnpm exec vite preview --port 4173 --strictPort',
        url: `http://localhost:4173${BASE}`,
        timeout: 60_000,
        reuseExistingServer: !process.env.CI,
    },
});
