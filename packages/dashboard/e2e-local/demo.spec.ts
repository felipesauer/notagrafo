import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const PASTA_EXEMPLOS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'core', 'src', '__fixtures__', 'documentos');
const NFE_1042 = '51261212345678000195550010000010421104200015';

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
    test('importa XMLs do usuário, guarda e abre por link direto', async ({ page }) => {
        const erros: string[] = [];
        page.on('pageerror', (e) => erros.push(e.message));
        page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));

        await page.goto('documents');
        const arquivos = readdirSync(PASTA_EXEMPLOS)
            .filter((f) => f.endsWith('.xml'))
            .map((f) => ({ name: f, mimeType: 'text/xml', buffer: readFileSync(join(PASTA_EXEMPLOS, f)) }));
        await page
            .locator('input[type=file]')
            .first()
            .setInputFiles([...arquivos, { name: 'quebrado.xml', mimeType: 'text/xml', buffer: Buffer.from('<nada/>') }]);
        const relatorio = page.getByRole('status').filter({ hasText: 'importados' });
        await expect(relatorio).toContainText(`${arquivos.length} documentos importados`);
        await expect(relatorio).toContainText('1 com problema');
        await expect(relatorio).toContainText('quebrado.xml');
        const linhas = page.getByTestId('tabela-documentos').locator('tbody tr');
        await expect(linhas).toHaveCount(arquivos.length);

        // o mesmo arquivo de novo não duplica
        await page.goto('documents');
        await page.getByRole('button', { name: /importar/i }).first().click();
        await page.getByRole('dialog').locator('input[type=file]').setInputFiles(arquivos[0]!);
        await expect(page.getByRole('dialog').getByRole('status')).toContainText('1 já existia');
        await page.keyboard.press('Escape');

        // continua lá depois de recarregar e abre direto pelo endereço
        await page.reload();
        await expect(linhas).toHaveCount(arquivos.length);
        await page.goto(`documents/${NFE_1042}`);
        await expect(page.getByRole('heading', { name: /NF-e 1042/ })).toBeVisible();
        await expect(page.getByTestId('cadeia-documentos')).toContainText('CT-e 3');

        for (const rota of ['', 'documents', 'links', `documents/${NFE_1042}`]) {
            await page.goto(rota || './');
            await page.waitForTimeout(400);
            const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(sobra, `rolagem lateral em /${rota}`).toBeLessThanOrEqual(1);
        }
        expect(erros, 'erros no console').toEqual([]);
    });

    test('o painel do documento escolhido não cobre o próprio documento', async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop', 'no celular o grafo é vertical e o painel fica por cima');
        await page.getByRole('button', { name: 'Carregar exemplos' }).first().click();
        await expect(page.getByTestId('kpi-card').first()).toContainText('7');
        await page.goto('links');
        const nos = page.locator('.react-flow__node');
        await expect(nos).toHaveCount(7);
        for (const nome of ['NF-e 1043', 'CT-e 3', 'NF-e 1042']) {
            await nos.filter({ hasText: nome }).first().click();
            const painel = page.getByTestId('painel-selecionado');
            await expect(painel).toContainText(nome);
            await page.waitForTimeout(700); // fim do reenquadramento
            const caixaPainel = (await painel.boundingBox())!;
            const caixaNo = (await nos.filter({ hasText: nome }).first().boundingBox())!;
            expect(caixaNo.x + caixaNo.width, `${nome} fica à esquerda do painel`).toBeLessThanOrEqual(caixaPainel.x);
        }
    });
});

