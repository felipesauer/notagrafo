import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';

const g = vi.hoisted(() => ({
    listDocumentos: vi.fn(),
    getDocumento: vi.fn(),
    getCadeiaDocumento: vi.fn(),
    getGrafoDocumentos: vi.fn(),
    resumoDocumentos: vi.fn(),
    GRAFO_LIMITE_MAX: 1000,
    POR_PAGINA_MAX: 100,
    PROFUNDIDADE_MAX: 8,
}));
vi.mock('@notagrafo/graph', () => g);

import { buildTestApi } from '../__test-helpers__/build-test-api.js';
import { makeFakeDriver } from '../__test-helpers__/fake-driver.js';
import { documentoRoutes } from './documento.routes.js';

const CTE = '51261223456789000195570010000000031300000010';
const NFSE = '51034031234567891000184000000000012326129876543210';

let app: FastifyInstance;
afterEach(async () => app?.close());
beforeEach(() => {
    g.listDocumentos.mockReset();
    g.getDocumento.mockReset();
    g.getCadeiaDocumento.mockReset();
    g.getGrafoDocumentos.mockReset();
    g.resumoDocumentos.mockReset();
});

const build = async (): Promise<FastifyInstance> => buildTestApi((a) => documentoRoutes(a, makeFakeDriver(() => []).driver));

describe('GET /documentos (unit)', () => {
    it('sem filtros pede a primeira página', async () => {
        g.listDocumentos.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 25 });
        app = await build();
        const res = await app.inject({ method: 'GET', url: '/documentos' });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 25 });
        expect(g.listDocumentos.mock.calls[0]!.slice(1)).toEqual([{}, 1, undefined]);
    });

    it('repassa tipo, busca (aparada), página e pendentes', async () => {
        g.listDocumentos.mockResolvedValue({ itens: [], total: 0, pagina: 2, porPagina: 10 });
        app = await build();
        const res = await app.inject({ method: 'GET', url: '/documentos?tipo=cte&busca=%20123%20&pagina=2&porPagina=10&incluirPendentes=true' });
        expect(res.statusCode).toBe(200);
        expect(g.listDocumentos.mock.calls[0]!.slice(1)).toEqual([{ tipo: 'cte', busca: '123', incluirPendentes: true }, 2, 10]);
    });

    it('busca só com espaços é ignorada', async () => {
        g.listDocumentos.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 25 });
        app = await build();
        await app.inject({ method: 'GET', url: '/documentos?busca=%20%20' });
        expect(g.listDocumentos.mock.calls[0]![1]).toEqual({});
    });

    it.each(['tipo=boleto', 'porPagina=500', 'pagina=0'])('400 para %s', async (qs) => {
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos?${qs}` });
        expect(res.statusCode).toBe(400);
        expect(g.listDocumentos).not.toHaveBeenCalled();
    });
});

describe('GET /documentos/resumo (unit)', () => {
    it('devolve os totais', async () => {
        const resumo = { porTipo: { nfe: 3, nfce: 1, cte: 1, mdfe: 1, nfse: 1 }, pendentes: 0, ligacoes: { transporta: 2 } };
        g.resumoDocumentos.mockResolvedValue(resumo);
        app = await build();
        const res = await app.inject({ method: 'GET', url: '/documentos/resumo' });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual(resumo);
    });
});

describe('GET /documentos/:chave (unit)', () => {
    it.each([CTE, NFSE])('200 para a chave %s', async (chave) => {
        g.getDocumento.mockResolvedValue({ chave, pendente: false, ligacoes: [] });
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos/${chave}` });
        expect(res.statusCode).toBe(200);
        expect(res.json().chave).toBe(chave);
    });

    it('404 DOCUMENTO_NOT_FOUND quando não existe', async () => {
        g.getDocumento.mockResolvedValue(null);
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos/${CTE}` });
        expect(res.statusCode).toBe(404);
        expect(res.json().error).toBe('DOCUMENTO_NOT_FOUND');
    });

    it('400 para chave que não tem 44 nem 50 dígitos', async () => {
        app = await build();
        const res = await app.inject({ method: 'GET', url: '/documentos/123' });
        expect(res.statusCode).toBe(400);
        expect(g.getDocumento).not.toHaveBeenCalled();
    });
});

describe('GET /documentos/:chave/cadeia (unit)', () => {
    it('200 com a profundidade pedida', async () => {
        g.getCadeiaDocumento.mockResolvedValue({ nos: [], arestas: [] });
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos/${CTE}/cadeia?profundidade=3` });
        expect(res.statusCode).toBe(200);
        expect(g.getCadeiaDocumento.mock.calls[0]!.slice(1)).toEqual([CTE, 3]);
    });

    it('404 quando o documento não existe', async () => {
        g.getCadeiaDocumento.mockResolvedValue(null);
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos/${CTE}/cadeia` });
        expect(res.statusCode).toBe(404);
    });

    it('400 para profundidade acima do máximo', async () => {
        app = await build();
        const res = await app.inject({ method: 'GET', url: `/documentos/${CTE}/cadeia?profundidade=9` });
        expect(res.statusCode).toBe(400);
    });
});

describe('GET /documentos/grafo (unit)', () => {
    it('200 com o limite pedido, sem cair na rota de detalhe', async () => {
        g.getGrafoDocumentos.mockResolvedValue({ nos: [], arestas: [] });
        app = await build();
        const res = await app.inject({ method: 'GET', url: '/documentos/grafo?limite=50' });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({ nos: [], arestas: [] });
        expect(g.getGrafoDocumentos.mock.calls[0]!.slice(1)).toEqual([50]);
        expect(g.getDocumento).not.toHaveBeenCalled();
    });

    it('sem limite deixa o padrão para o graph', async () => {
        g.getGrafoDocumentos.mockResolvedValue({ nos: [], arestas: [] });
        app = await build();
        await app.inject({ method: 'GET', url: '/documentos/grafo' });
        expect(g.getGrafoDocumentos.mock.calls[0]!.slice(1)).toEqual([undefined]);
    });

    it('400 para limite fora da faixa', async () => {
        app = await build();
        expect((await app.inject({ method: 'GET', url: '/documentos/grafo?limite=0' })).statusCode).toBe(400);
        expect((await app.inject({ method: 'GET', url: '/documentos/grafo?limite=1001' })).statusCode).toBe(400);
    });
});
