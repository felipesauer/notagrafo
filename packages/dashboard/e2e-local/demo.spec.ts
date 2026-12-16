import { expect, test, type Page, type TestInfo } from '@playwright/test';

/** Captura da tela inteira, guardada junto do resultado do teste. */
async function capturar(page: Page, info: TestInfo, nome: string): Promise<void> {
    await page.waitForTimeout(700); // deixa as animações de entrada terminarem
    // O conteúdo rola dentro do <main>, então a captura de página inteira não o
    // pega. Estica a janela até a altura do conteúdo antes de capturar.
    const tamanho = page.viewportSize();
    const altura = await page.evaluate(() => Math.max(...[...document.querySelectorAll('*')].map((e) => e.scrollHeight)));
    if (tamanho && altura > tamanho.height) {
        await page.setViewportSize({ width: tamanho.width, height: Math.min(altura, 4000) });
        await page.waitForTimeout(300);
    }
    await page.screenshot({ path: info.outputPath(`${nome}.png`), fullPage: true });
    // Cópia leve para revisão rápida pelo log do CI (só quando pedido).
    if (process.env.CAPTURAS_NO_LOG) {
        await page.screenshot({ path: `test-results-local/log/${info.project.name}-${nome}.jpg`, fullPage: true, type: 'jpeg', quality: 55 });
    }
    if (tamanho) await page.setViewportSize(tamanho);
}

/** Abre o menu no celular quando o item não está visível na lateral. */
async function irPeloMenu(page: Page, nome: RegExp): Promise<void> {
    const lateral = page.getByTestId('app-sidebar');
    if (!(await lateral.isVisible())) {
        await page.getByRole('button', { name: /geral/i }).first().click();
        await page.getByRole('dialog').getByRole('link', { name: nome }).click();
        return;
    }
    await lateral.getByRole('link', { name: nome }).first().click();
}

test.describe('painel local (demo do GitHub Pages)', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('./');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
    });

    test('começa vazio, carrega os exemplos e mostra o início', async ({ page }, info) => {
        await expect(page.getByRole('heading', { name: 'Nenhum documento ainda' })).toBeVisible();
        await capturar(page, info, '01-inicio-vazio');

        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByText('7 exemplos carregados.')).toBeVisible();

        const kpis = page.getByTestId('kpi-card');
        await expect(kpis).toHaveCount(4);
        await expect(kpis.first()).toContainText('7');
        await expect(page.getByText('Cadeia em destaque', { exact: true })).toBeVisible();
        await expect(page.getByTestId('grafo-documentos').locator('.react-flow__node')).toHaveCount(5);
        await expect(page.getByTestId('por-tipo-nfe')).toContainText('3');
        await expect(page.getByTestId('tabela-documentos').locator('tbody tr')).toHaveCount(6);
        await capturar(page, info, '02-inicio');

        // continua lá depois de recarregar
        await page.reload();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');
    });

    test('lista, filtra, abre um documento e vê a cadeia', async ({ page }, info) => {
        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');

        await irPeloMenu(page, /^Documentos$/);
        await expect(page).toHaveURL(/\/documents$/);
        const linhas = page.getByTestId('tabela-documentos').locator('tbody tr');
        await expect(linhas).toHaveCount(7);
        await capturar(page, info, '03-documentos');

        await page.getByRole('button', { name: /^CT-e/ }).click();
        await expect(linhas).toHaveCount(1);
        await expect(page).toHaveURL(/tipo=cte/);

        await page.getByRole('button', { name: /^Todos/ }).click();
        await page.getByLabel('Buscar por chave, número, empresa ou CNPJ').fill('boa vista');
        await expect(linhas).not.toHaveCount(7);

        await page.getByLabel('Buscar por chave, número, empresa ou CNPJ').fill('');
        await expect(linhas).toHaveCount(7);
        await linhas.filter({ hasText: '1042' }).first().click();
        await expect(page).toHaveURL(/\/documents\/51261212345678000195550010000010421104200015$/);
        await expect(page.getByRole('heading', { name: /NF-e 1042/ })).toBeVisible();
        await expect(page.getByText('Cadeia de documentos')).toBeVisible();
        const cadeia = page.getByTestId('cadeia-documentos');
        await expect(cadeia).toContainText('CT-e 3');
        await expect(cadeia).toContainText('MDF-e 51');
        await expect(cadeia).toContainText('NF-e 1088');
        await expect(page.getByText('transportado por').first()).toBeVisible();
        await expect(page.getByText('devolvido por').first()).toBeVisible();
        await capturar(page, info, '04-documento-nfe');

        await page.getByTestId('cadeia-documentos').getByRole('link', { name: 'CT-e 3' }).click();
        await expect(page.getByRole('heading', { name: /CT-e 3/ })).toBeVisible();
        await expect(page.getByText('Valor do frete')).toBeVisible();
        await capturar(page, info, '05-documento-cte');
    });

    test('explora as ligações no grafo', async ({ page }, info) => {
        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');

        await irPeloMenu(page, /^Ligações$/);
        await expect(page).toHaveURL(/\/links/);
        const nos = page.locator('.react-flow__node');
        await expect(nos).toHaveCount(7);
        await expect(page.locator('.react-flow__edge')).toHaveCount(4);
        await capturar(page, info, '06-ligacoes');

        await page.getByRole('button', { name: 'MDF-e' }).click();
        await expect(nos).toHaveCount(6);
        await page.getByRole('button', { name: 'MDF-e' }).click();

        await nos.filter({ hasText: 'CT-e 3' }).click();
        await expect(page.getByTestId('painel-selecionado')).toContainText('CT-e 3');
        await expect(page).toHaveURL(/foco=/);
        await capturar(page, info, '07-ligacoes-selecionado');
    });

    test('publica llms.txt e llms-full.txt junto da demo', async ({ request }) => {
        test.skip(!process.env.CI, 'gerados só no build da demo');
        const indice = await request.get('llms.txt');
        expect(indice.ok()).toBe(true);
        expect(await indice.text()).toMatch(/^# notagrafo\n/);
        const completo = await request.get('llms-full.txt');
        expect(completo.ok()).toBe(true);
        expect(await completo.text()).toContain('<!-- README.md -->');
    });

    test('rotas do servidor voltam ao início e limpar apaga tudo', async ({ page }, info) => {
        await page.goto('explore');
        await expect(page).toHaveURL(/\/notagrafo\/$|:4173\/$/);
        await page.goto('login');
        await expect(page).toHaveURL(/\/notagrafo\/$|:4173\/$/);

        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');

        const lateral = page.getByTestId('app-sidebar');
        if (await lateral.isVisible()) {
            const quadro = page.getByTestId('modo-demo-local');
            if (!(await quadro.isVisible())) await lateral.getByRole('button', { name: /expandir/i }).click();
            await capturar(page, info, '08-menu-modo-local');
            await quadro.getByRole('button', { name: 'Limpar dados' }).click();
            await quadro.getByRole('button', { name: 'Clique de novo para apagar' }).click();
            await expect(page.getByRole('heading', { name: 'Nenhum documento ainda' })).toBeVisible();
        }
    });
});

// Temporário: gera as imagens do README e do social preview pelo log do CI.
test.describe('capturas para o README', () => {
    test.skip(!process.env.CAPTURAS_NO_LOG, 'só quando o CI pede as capturas no log');

    test('telas em 1280x800', async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop', 'só no computador');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('./');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');
        await expect(page.getByText('7 exemplos carregados.')).toBeHidden({ timeout: 15_000 });

        const guardar = async (nome: string) => {
            await page.mouse.move(0, 0);
            await page.waitForTimeout(1200);
            await page.screenshot({ path: `test-results-local/log/readme-${nome}.png` });
        };

        await guardar('inicio');

        await page.goto('./documents/51261212345678000195550010000010421104200015');
        await expect(page.getByTestId('cadeia-documentos')).toContainText('CT-e 3');
        await guardar('documento');

        await page.goto('./links');
        await expect(page.locator('.react-flow__node')).toHaveCount(7);
        await page.locator('.react-flow__node').filter({ hasText: 'CT-e 3' }).click();
        await expect(page.getByTestId('painel-selecionado')).toContainText('CT-e 3');
        await guardar('ligacoes');

        await page.setViewportSize({ width: 1280, height: 640 });
        await page.goto('./links');
        await expect(page.locator('.react-flow__node')).toHaveCount(7);
        await guardar('social');
    });
});
