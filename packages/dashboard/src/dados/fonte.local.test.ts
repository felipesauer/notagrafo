import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CHAVE_ARMAZENAMENTO,
    MENSAGEM_SEM_ESPACO,
    MENSAGEM_SO_XML,
    criarFonteLocal,
    type Armazenamento,
} from './fonte.local.js';

const PASTA = join(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    '..',
    'core',
    'src',
    '__fixtures__',
    'documentos',
);
const xml = (f: string): string => readFileSync(join(PASTA, f), 'utf8');
const exemplos = (): Array<{ nome: string; xml: string }> =>
    readdirSync(PASTA)
        .filter((f) => f.endsWith('.xml'))
        .sort()
        .map((nome) => ({ nome, xml: xml(nome) }));

const CTE = '51261223456789000195570010000000031300000010';
const MDFE = '51261223456789000195580010000000511510000017';
const NFE1042 = '51261212345678000195550010000010421104200015';

function memoria(): Armazenamento & { dados: Map<string, string> } {
    const dados = new Map<string, string>();
    return {
        dados,
        getItem: (k) => dados.get(k) ?? null,
        setItem: (k, v) => void dados.set(k, v),
        removeItem: (k) => void dados.delete(k),
    };
}

let arm: ReturnType<typeof memoria>;
beforeEach(() => {
    arm = memoria();
});

describe('criarFonteLocal', () => {
    it('começa vazia', async () => {
        const f = criarFonteLocal(arm);
        expect(f.modo).toBe('local');
        expect(f.uso()).toEqual({ bytes: 0, limite: 5 * 1024 * 1024 });
        expect((await f.listar()).total).toBe(0);
        expect((await f.resumo()).pendentes).toBe(0);
        expect(await f.detalhe(CTE)).toBeUndefined();
        expect(await f.cadeia(CTE)).toBeUndefined();
    });

    it('importa os exemplos, guarda no armazenamento e responde às consultas', async () => {
        const f = criarFonteLocal(arm);
        const r = await f.importarTextos(exemplos());
        expect(r).toEqual({
            aceitos: 7,
            duplicados: 0,
            erros: [],
            porTipo: { cte: 1, mdfe: 1, nfce: 1, nfe: 3, nfse: 1 },
            jobs: [],
        });
        expect(JSON.parse(arm.dados.get(CHAVE_ARMAZENAMENTO) ?? '{}').documentos).toHaveLength(7);

        expect((await f.listar({ tipo: 'nfe' })).total).toBe(3);
        expect((await f.detalhe(CTE))?.ligacoes).toHaveLength(3);
        expect((await f.cadeia(MDFE, 1))?.nos).toHaveLength(2);
        expect((await f.resumo()).ligacoes.transporta).toBe(2);
        const grafo = await f.grafo();
        expect(grafo.nos).toHaveLength(7);
        expect(grafo.arestas).toHaveLength(4);
        expect((await f.grafo(1)).nos.length).toBeLessThan(7);

        expect(f.uso().bytes).toBeGreaterThan(1000);

        // outra instância lê o mesmo armazenamento
        expect((await criarFonteLocal(arm).listar()).total).toBe(7);
    });

    it('ignora o que já foi importado, no mesmo lote ou depois', async () => {
        const f = criarFonteLocal(arm);
        const cte = { nome: 'cte.xml', xml: xml('cte-3-transporte.xml') };
        expect(await f.importarTextos([cte, cte])).toMatchObject({ aceitos: 1, duplicados: 1 });
        expect(await f.importarTextos([cte])).toMatchObject({ aceitos: 0, duplicados: 1 });
        expect((await f.listar({ incluirPendentes: true })).total).toBe(3);
    });

    it('relata o arquivo que não é documento suportado e guarda os outros', async () => {
        const f = criarFonteLocal(arm);
        const r = await f.importarTextos([
            { nome: 'lixo.xml', xml: '<nada/>' },
            { nome: 'mdfe.xml', xml: xml('mdfe-51-viagem.xml') },
        ]);
        expect(r.aceitos).toBe(1);
        expect(r.erros).toHaveLength(1);
        expect(r.erros[0]?.arquivo).toBe('lixo.xml');
        expect(r.erros[0]?.motivo.length).toBeGreaterThan(0);
        expect((await f.detalhe(CTE))?.pendente).toBe(true);
    });

    it('importa arquivos do navegador e recusa o que não é XML', async () => {
        const f = criarFonteLocal(arm);
        const r = await f.importar([
            { nome: 'nfe.XML', arquivo: new Blob([xml('nfe-1042-venda.xml')]) },
            { nome: 'lote.zip', arquivo: new Blob(['PK']) },
        ]);
        expect(r.aceitos).toBe(1);
        expect(r.erros).toEqual([{ arquivo: 'lote.zip', motivo: MENSAGEM_SO_XML }]);
        expect((await f.detalhe(NFE1042))?.conteudo?.tipo).toBe('nfe');
    });

    it('não grava nada quando o lote não tem documento novo', async () => {
        const f = criarFonteLocal(arm);
        await f.importarTextos([{ nome: 'x.xml', xml: '<x/>' }]);
        expect(arm.dados.has(CHAVE_ARMAZENAMENTO)).toBe(false);
    });

    it('avisa quando o navegador fica sem espaço e não perde o que já estava', async () => {
        const f = criarFonteLocal(arm);
        await f.importarTextos([{ nome: 'cte.xml', xml: xml('cte-3-transporte.xml') }]);
        const antes = arm.dados.get(CHAVE_ARMAZENAMENTO);
        arm.setItem = () => {
            const e = new Error('cheio');
            e.name = 'QuotaExceededError';
            throw e;
        };
        const r = await f.importarTextos([{ nome: 'mdfe.xml', xml: xml('mdfe-51-viagem.xml') }]);
        expect(r.aceitos).toBe(0);
        expect(r.porTipo).toEqual({});
        expect(r.erros).toEqual([{ arquivo: MDFE, motivo: MENSAGEM_SEM_ESPACO }]);
        expect(arm.dados.get(CHAVE_ARMAZENAMENTO)).toBe(antes);
    });

    it('repassa outros erros de gravação', async () => {
        const f = criarFonteLocal(arm);
        arm.setItem = () => {
            throw new Error('outro problema');
        };
        await expect(f.importarTextos([{ nome: 'cte.xml', xml: xml('cte-3-transporte.xml') }])).rejects.toThrow(
            'outro problema',
        );
    });

    it('ignora conteúdo gravado que não entende', async () => {
        arm.dados.set(CHAVE_ARMAZENAMENTO, '{quebrado');
        expect((await criarFonteLocal(arm).listar()).total).toBe(0);
        arm.dados.set(CHAVE_ARMAZENAMENTO, JSON.stringify({ versao: 99, documentos: [{}] }));
        expect((await criarFonteLocal(arm).listar()).total).toBe(0);
    });

    it('limpa tudo', async () => {
        const f = criarFonteLocal(arm);
        await f.importarTextos(exemplos());
        await f.limpar();
        expect(arm.dados.has(CHAVE_ARMAZENAMENTO)).toBe(false);
        expect((await f.listar()).total).toBe(0);
    });
});
