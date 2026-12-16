import { describe, it, expect, vi } from 'vitest';
import { ApiError, type apiFetch } from '../api/api.client.js';
import { criarFonteServidor } from './fonte.servidor.js';

type Chamada = [string, { method?: string; body?: unknown }?];

function requisicao(...respostas: Array<unknown>) {
    const fn = vi.fn();
    for (const r of respostas) {
        if (r instanceof Error) fn.mockRejectedValueOnce(r);
        else fn.mockResolvedValueOnce(r);
    }
    return fn;
}

const fonte = (fn: ReturnType<typeof vi.fn>) => criarFonteServidor(fn as unknown as typeof apiFetch);

describe('criarFonteServidor', () => {
    it('lista com os filtros na query, sem parâmetros vazios', async () => {
        const fn = requisicao({ itens: [], total: 0, pagina: 1, porPagina: 25 }, {});
        const f = fonte(fn);
        expect(f.modo).toBe('servidor');
        await f.listar({ tipo: 'cte', busca: '  rapido mt ', incluirPendentes: true }, 2, 50);
        expect(fn.mock.calls[0]?.[0]).toBe('/documentos?tipo=cte&busca=rapido+mt&incluirPendentes=true&pagina=2&porPagina=50');
        await f.listar({ busca: '   ', incluirPendentes: false });
        expect(fn.mock.calls[1]?.[0]).toBe('/documentos?pagina=1');
    });

    it('busca detalhe, cadeia e resumo nas rotas certas', async () => {
        const fn = requisicao({ chave: '1' }, { nos: [], arestas: [] }, { nos: [], arestas: [] }, { pendentes: 0 }, {}, {});
        const f = fonte(fn);
        await expect(f.detalhe('1')).resolves.toEqual({ chave: '1' });
        await f.cadeia('1', 3);
        await f.cadeia('1');
        await f.resumo();
        await f.grafo(50);
        await f.grafo();
        expect(fn.mock.calls.map((c: Chamada) => c[0])).toEqual([
            '/documentos/1',
            '/documentos/1/cadeia?profundidade=3',
            '/documentos/1/cadeia',
            '/documentos/resumo',
            '/documentos/grafo?limite=50',
            '/documentos/grafo',
        ]);
    });

    it('troca 404 por undefined e repassa outros erros', async () => {
        const fn = requisicao(
            new ApiError(404, 'DOCUMENTO_NOT_FOUND', 'não achei'),
            new ApiError(404, 'DOCUMENTO_NOT_FOUND', 'não achei'),
            new ApiError(500, 'ERRO', 'falhou'),
        );
        const f = fonte(fn);
        await expect(f.detalhe('x')).resolves.toBeUndefined();
        await expect(f.cadeia('x')).resolves.toBeUndefined();
        await expect(f.detalhe('x')).rejects.toMatchObject({ status: 500 });
    });

    it('envia um arquivo por vez e soma o que a API aceitou', async () => {
        const fn = requisicao(
            { jobId: 'j1', porTipo: { nfe: 2, cte: 1 }, arquivos: 3 },
            new ApiError(409, 'DUPLICATE_NF', 'já existe'),
            new ApiError(422, 'INVALID_XML', 'não é documento'),
            { jobId: 'j2', arquivos: 1 },
            {},
            new Error('rede caiu'),
            'texto',
        );
        const f = fonte(fn);
        const arq = (nome: string) => ({ nome, arquivo: new Blob(['<x/>']) });
        const r = await f.importar([arq('lote.zip'), arq('a.xml'), arq('b.xml'), arq('c.xml'), arq('d.xml'), arq('e.xml')]);
        expect(r).toEqual({
            aceitos: 5,
            duplicados: 1,
            erros: [
                { arquivo: 'b.xml', motivo: 'não é documento' },
                { arquivo: 'e.xml', motivo: 'rede caiu' },
            ],
            porTipo: { nfe: 2, cte: 1 },
            jobs: ['j1', 'j2'],
        });
        const [path, opts] = fn.mock.calls[0] as Chamada;
        expect(path).toBe('/nf/upload');
        expect(opts?.method).toBe('POST');
        const form = opts?.body as FormData;
        expect((form.get('file') as File).name).toBe('lote.zip');
    });

    it('relata erro que não é Error', async () => {
        const fn = vi.fn().mockRejectedValueOnce('falha estranha');
        const r = await fonte(fn).importar([{ nome: 'a.xml', arquivo: new Blob(['x']) }]);
        expect(r.erros).toEqual([{ arquivo: 'a.xml', motivo: 'falha estranha' }]);
    });
});
