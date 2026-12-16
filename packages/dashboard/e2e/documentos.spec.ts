import { test, expect } from '@playwright/test';
import { login } from './helpers.js';

/**
 * Documentos no modo servidor. O seed gera NF-e, os CT-e que as transportam e os
 * MDF-e que manifestam os CT-e, então a cadeia de um MDF-e chega até as vendas.
 */
test.describe('documentos e ligações (servidor)', () => {
    test('a cadeia de um MDF-e do seed chega ao CT-e e às NF-e', async ({ page }) => {
        await login(page);
        await page.goto('/documents?tipo=mdfe');
        const linhas = page.getByTestId('tabela-documentos').locator('tbody tr');
        await expect(linhas.first()).toBeVisible({ timeout: 10_000 });

        await linhas.first().click();
        await expect(page).toHaveURL(/\/documents\/\d{44}/);
        const cadeia = page.getByTestId('cadeia-documentos');
        await expect(cadeia).toBeVisible();
        await expect(cadeia.getByText(/^manifesta|^manifests/).first()).toBeVisible();
        await expect(cadeia.getByText(/^transporta|^carries/).first()).toBeVisible();
        await expect(cadeia.getByText(/^NF-e \d+/).first()).toBeVisible();
    });

    test('o explorador de ligações desenha os documentos do seed', async ({ page }) => {
        await login(page);
        await page.goto('/links');
        const nos = page.getByTestId('grafo-documentos').locator('.react-flow__node');
        await expect(nos.first()).toBeVisible({ timeout: 10_000 });
        expect(await nos.count()).toBeGreaterThan(3);
    });
});
