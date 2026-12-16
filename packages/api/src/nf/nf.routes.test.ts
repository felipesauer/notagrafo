import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { fastifyMultipart } from '@fastify/multipart';
import type { Driver } from 'neo4j-driver';
import type { Queue } from 'bullmq';
import AdmZip from 'adm-zip';

// Mocks do graph e worker (vi.hoisted: factories içados ao topo).
const g = vi.hoisted(() => ({
    listInvoices: vi.fn(),
    countInvoices: vi.fn(),
    activeFilters: vi.fn(() => [] as string[]),
    getInvoice: vi.fn(),
    getDocumento: vi.fn(),
}));
const w = vi.hoisted(() => ({
    enqueueNFe: vi.fn(),
    enqueueDocumento: vi.fn(),
    DocumentoDuplicadoError: class extends Error {
        chave: string;
        tipo: string;
        constructor(c: string, t: string) {
            super(c);
            this.chave = c;
            this.tipo = t;
        }
    },
    XmlMuitoGrandeError: class extends Error {
        bytes = 1;
        maxBytes = 0;
    },
    NotaFiscalDuplicadaError: class extends Error {
        chaveAcesso: string;
        constructor(c: string) {
            super(c);
            this.chaveAcesso = c;
        }
    },
}));
vi.mock('@notagrafo/graph', () => g);
vi.mock('@notagrafo/worker', () => w);

import { buildTestApi } from '../__test-helpers__/build-test-api.js';
import { makeFakeDriver } from '../__test-helpers__/fake-driver.js';
import { nfRoutes, mensagemDoLote } from './nf.routes.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'core', 'src', '__fixtures__');
const xml = readFileSync(join(FIXTURES, 'nfe-valida-v4.00.xml'), 'utf8');
const CHAVE = '35200114200166000187550010000000071234567890';

let app: FastifyInstance;
afterEach(async () => app?.close());
beforeEach(() => {
    Object.values(g).forEach((f) => (f as { mockReset?: () => void }).mockReset?.());
    g.activeFilters.mockReturnValue([]);
    w.enqueueNFe.mockReset();
    w.enqueueDocumento.mockReset();
});

function makeQueue(getJob: (id: string) => unknown): Queue {
    return { getJob: vi.fn(async (id: string) => getJob(id)) } as unknown as Queue;
}
const fakeStorage = (over: Record<string, unknown> = {}) =>
    ({ exists: vi.fn(async () => true), get: vi.fn(async () => xml), save: vi.fn(async () => 'ref'), ...over }) as never;

async function build(queue: Queue, storage = fakeStorage(), driver?: Driver): Promise<FastifyInstance> {
    const d = driver ?? makeFakeDriver(() => []).driver;
    return buildTestApi((a) => nfRoutes(a, { driver: d, queue, storage }));
}

describe('GET /nf (unit)', () => {
    it('retorna data + pagination + meta', async () => {
        g.listInvoices.mockResolvedValue({ data: [{ chaveAcesso: 'a' }], nextCursor: null, limit: 20, hasMore: false });
        g.countInvoices.mockResolvedValue(1);
        g.activeFilters.mockReturnValue(['status']);
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: '/nf?status=ativa' });
        expect(res.statusCode).toBe(200);
        expect(res.json().meta).toEqual({ total: 1, filtrosAtivos: ['status'] });
        expect(res.json().pagination.hasMore).toBe(false);
    });

    it('repassa os filtros fiscais (vICMSMin/Max, comImposto) coagidos a listInvoices', async () => {
        g.listInvoices.mockResolvedValue({ data: [], nextCursor: null, limit: 50, hasMore: false });
        g.countInvoices.mockResolvedValue(0);
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: '/nf?vICMSMin=100&vICMSMax=500&comImposto=true' });
        expect(res.statusCode).toBe(200);
        // o ajv coage a query string → number/boolean antes de chegar ao filtro
        const filtros = g.listInvoices.mock.calls[0]![1];
        expect(filtros).toMatchObject({ vICMSMin: 100, vICMSMax: 500, comImposto: true });
    });
});

describe('GET /nf/:chave (unit)', () => {
    it('200 quando existe', async () => {
        g.getInvoice.mockResolvedValue({ chaveAcesso: CHAVE, numero: '7' });
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}` });
        expect(res.statusCode).toBe(200);
        expect(res.json().chaveAcesso).toBe(CHAVE);
    });

    it('reformata o detalhe no contrato: tributos por item, ncm aninhado, totais e cfop', async () => {
        g.getInvoice.mockResolvedValue({
            chaveAcesso: CHAVE,
            numero: '8',
            total_vNF: 1373.5,
            total_vICMS: 180,
            cfop: { codigo: '6102', descricao: 'Venda interestadual' },
            itens: [
                { numeroItem: 1, valorTotal: 1000, vICMS: 180, vIPI: 50, produto: { idUnico: '789' }, ncm: { codigo: '84713012', descricao: 'Máquinas' } },
            ],
        });
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}` });
        expect(res.statusCode).toBe(200);
        const j = res.json();
        expect(j.cfop).toEqual({ codigo: '6102', descricao: 'Venda interestadual' });
        expect(j.totais).toMatchObject({ vNF: 1373.5, vICMS: 180 });
        expect(j).not.toHaveProperty('total_vNF');
        expect(j.itens[0].tributos).toMatchObject({ vICMS: 180, vIPI: 50 });
        expect(j.itens[0].produto.ncm).toMatchObject({ codigo: '84713012', descricao: 'Máquinas' });
        expect(j.itens[0]).not.toHaveProperty('vICMS');
    });
    it('404 NF_NOT_FOUND quando não existe', async () => {
        g.getInvoice.mockResolvedValue(null);
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}` });
        expect(res.statusCode).toBe(404);
        expect(res.json().error).toBe('NF_NOT_FOUND');
    });
});

describe('GET /nf/:chave/xml (unit)', () => {
    it('200 application/xml quando existe no storage', async () => {
        app = await build(makeQueue(() => null), fakeStorage());
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}/xml` });
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toContain('application/xml');
    });
    it('404 quando não existe no storage', async () => {
        app = await build(makeQueue(() => null), fakeStorage({ exists: vi.fn(async () => false) }));
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}/xml` });
        expect(res.statusCode).toBe(404);
    });
});

describe('GET /nf/jobs/:jobId (unit)', () => {
    it('404 quando o job não existe', async () => {
        app = await build(makeQueue(() => null));
        const res = await app.inject({ method: 'GET', url: '/nf/jobs/x' });
        expect(res.statusCode).toBe(404);
        expect(res.json().error).toBe('JOB_NOT_FOUND');
    });
    it('completed → total/iniciadoEm/concluidoEm/resultado', async () => {
        const job = { id: CHAVE, progress: 100, processedOn: 1700000000000, finishedOn: 1700000005000, getState: async () => 'completed' };
        app = await build(makeQueue(() => job));
        const res = await app.inject({ method: 'GET', url: `/nf/jobs/${CHAVE}` });
        const j = res.json();
        expect(j.status).toBe('completed');
        expect(j.total).toBe(1);
        expect(j.resultado).toEqual({ processadas: 1, duplicatas: 0, erros: 0 });
        expect(j.iniciadoEm).toBeTruthy();
        expect(j.concluidoEm).toBeTruthy();
    });
    it('failed → erro interno é sanitizado (não vaza failedReason cru) — NOTA-205', async () => {
        const job = { id: CHAVE, attemptsMade: 3, failedReason: 'Error: connect ECONNREFUSED 10.0.0.5:7687', getState: async () => 'failed' };
        app = await build(makeQueue(() => job));
        const res = await app.inject({ method: 'GET', url: `/nf/jobs/${CHAVE}` });
        const j = res.json();
        expect(j.status).toBe('failed');
        expect(j.tentativas).toBe(3);
        // não vaza o detalhe interno (host/infra) ao cliente
        expect(j.erro).not.toContain('ECONNREFUSED');
        expect(j.erro).not.toContain('10.0.0.5');
        expect(j.erro).toContain('Falha interna');
    });
    it('failed → erro de negócio (validação NF-e) é preservado para o usuário — NOTA-205', async () => {
        const job = { id: CHAVE, attemptsMade: 1, failedReason: 'XmlMalformadoError: XML mal-formado: ...', getState: async () => 'failed' };
        app = await build(makeQueue(() => job));
        const res = await app.inject({ method: 'GET', url: `/nf/jobs/${CHAVE}` });
        expect(res.json().erro).toContain('XmlMalformadoError');
    });

    it.each(['waiting', 'active', 'delayed', 'paused'])('estado não-terminal (%s) → status "processing" com total, sem resultado', async (estado) => {
        const job = { id: CHAVE, progress: 0, getState: async () => estado };
        app = await build(makeQueue(() => job));
        const res = await app.inject({ method: 'GET', url: `/nf/jobs/${CHAVE}` });
        const j = res.json();
        expect(j.status).toBe('processing'); // mapeado do estado cru do BullMQ (contrato §3)
        expect(j.total).toBe(1);
        expect(j.resultado).toBeUndefined();
        expect(j.concluidoEm).toBeUndefined();
    });
});

describe('GET /nf/:chave/events (unit)', () => {
    it('retorna chaveAcesso no topo e eventos com timestamp ISO8601', async () => {
        const { driver } = makeFakeDriver(() => [
            { get: (k: string) => ({ tipo: 'consultada', timestamp: '2026-06-01T10:00:00.000Z', autor: 'a@b.com', ipOrigem: '1.2.3.4' }[k]) },
        ]);
        app = await build(makeQueue(() => null), fakeStorage(), driver);
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}/events` });
        expect(res.statusCode).toBe(200);
        const j = res.json();
        expect(j.chaveAcesso).toBe(CHAVE);
        expect(j.eventos[0]).toMatchObject({ tipo: 'consultada', autor: 'a@b.com', ipOrigem: '1.2.3.4' });
        expect(new Date(j.eventos[0].timestamp).toISOString()).toBe(j.eventos[0].timestamp);
    });

    it('404 NF_NOT_FOUND quando a NF não existe (0 linhas)', async () => {
        const { driver } = makeFakeDriver(() => []);
        app = await build(makeQueue(() => null), fakeStorage(), driver);
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}/events` });
        expect(res.statusCode).toBe(404);
        expect(res.json().error).toBe('NF_NOT_FOUND');
    });

    it('200 com eventos:[] quando a NF existe mas não tem eventos (linha sentinela ev=null)', async () => {
        const { driver } = makeFakeDriver(() => [{ get: () => null }]);
        app = await build(makeQueue(() => null), fakeStorage(), driver);
        const res = await app.inject({ method: 'GET', url: `/nf/${CHAVE}/events` });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({ chaveAcesso: CHAVE, eventos: [] });
    });
});

describe('POST /nf/upload validação (unit)', () => {
    async function buildWithMultipart(): Promise<FastifyInstance> {
        const driver = makeFakeDriver(() => []).driver;
        return buildTestApi(async (a) => {
            await a.register(fastifyMultipart);
            await nfRoutes(a, { driver, queue: makeQueue(() => null), storage: fakeStorage() });
        });
    }
    function multipart(content: string, filename = 'nota.xml') {
        const b = '----t';
        const body = `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/xml\r\n\r\n${content}\r\n--${b}--\r\n`;
        return { body, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
    }
    const fx = (name: string) => readFileSync(join(FIXTURES, name), 'utf8');

    it('422 INVALID_XML para XML que não passa no XSD', async () => {
        app = await buildWithMultipart();
        const { body, headers } = multipart(fx('nfe-invalida-schema.xml'), 'inv.xml');
        const res = await app.inject({ method: 'POST', url: '/nf/upload', payload: body, headers });
        expect(res.statusCode).toBe(422);
        expect(res.json().error).toBe('INVALID_XML');
    });

    it('422 UNSUPPORTED_SCHEMA_VERSION para versão não suportada', async () => {
        app = await buildWithMultipart();
        const { body, headers } = multipart(fx('nfe-versao-desconhecida.xml'), 'v3.xml');
        const res = await app.inject({ method: 'POST', url: '/nf/upload', payload: body, headers });
        expect(res.statusCode).toBe(422);
        expect(res.json().error).toBe('UNSUPPORTED_SCHEMA_VERSION');
    });
});

describe('POST /nf/upload (unit)', () => {
    async function buildWithMultipart(): Promise<FastifyInstance> {
        const driver = makeFakeDriver(() => []).driver;
        return buildTestApi(async (a) => {
            await a.register(fastifyMultipart);
            await nfRoutes(a, { driver, queue: makeQueue(() => null), storage: fakeStorage() });
        });
    }
    function multipart(content: string, filename = 'nota.xml') {
        const b = '----t';
        const body = `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/xml\r\n\r\n${content}\r\n--${b}--\r\n`;
        return { body, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
    }

    it('202 quando o XML é válido e não duplicado', async () => {
        g.getInvoice.mockResolvedValue(null); // checagem de duplicata no handler
        w.enqueueNFe.mockResolvedValue({ jobId: CHAVE, chaveAcesso: CHAVE });
        app = await buildWithMultipart();
        const { body, headers } = multipart(xml);
        const res = await app.inject({ method: 'POST', url: '/nf/upload', payload: body, headers });
        expect(res.statusCode).toBe(202);
        expect(res.json()).toMatchObject({ status: 'queued', arquivos: 1 });
    });

    it('409 quando a NF já existe no grafo (checagem atômica)', async () => {
        g.getInvoice.mockResolvedValue({ chaveAcesso: CHAVE });
        app = await buildWithMultipart();
        const { body, headers } = multipart(xml);
        const res = await app.inject({ method: 'POST', url: '/nf/upload', payload: body, headers });
        expect(res.statusCode).toBe(409);
        expect(res.json().error).toBe('DUPLICATE_NF');
    });
});

describe('POST /nf/upload com outros documentos (unit)', () => {
    const DOCS = join(FIXTURES, 'documentos');
    const doc = (nome: string) => readFileSync(join(DOCS, nome), 'utf8');
    const CHAVE_CTE = '51261223456789000195570010000000031300000010';

    async function buildWithMultipart(): Promise<FastifyInstance> {
        const driver = makeFakeDriver(() => []).driver;
        return buildTestApi(async (a) => {
            await a.register(fastifyMultipart);
            await nfRoutes(a, { driver, queue: makeQueue(() => null), storage: fakeStorage() });
        });
    }
    function multipart(content: string | Buffer, filename = 'doc.xml', type = 'application/xml') {
        const b = '----t';
        const head = Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`);
        const body = Buffer.concat([head, Buffer.isBuffer(content) ? content : Buffer.from(content), Buffer.from(`\r\n--${b}--\r\n`)]);
        return { body, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
    }
    function zip(entradas: Record<string, string>) {
        const z = new AdmZip();
        for (const [nome, conteudo] of Object.entries(entradas)) z.addFile(nome, Buffer.from(conteudo, 'utf8'));
        return multipart(z.toBuffer(), 'lote.zip', 'application/zip');
    }
    const enviar = async (m: { body: Buffer; headers: Record<string, string> }) =>
        app.inject({ method: 'POST', url: '/nf/upload', payload: m.body, headers: m.headers });

    it('202 para um CT-e novo, pelo caminho de documentos', async () => {
        g.getDocumento.mockResolvedValue(null);
        w.enqueueDocumento.mockResolvedValue({ jobId: CHAVE_CTE, chave: CHAVE_CTE, tipo: 'cte' });
        app = await buildWithMultipart();
        const res = await enviar(multipart(doc('cte-3-transporte.xml')));
        expect(res.statusCode).toBe(202);
        expect(res.json()).toMatchObject({ jobId: CHAVE_CTE, arquivos: 1, porTipo: { cte: 1 }, mensagem: 'CT-e enfileirado para processamento.' });
        expect(w.enqueueNFe).not.toHaveBeenCalled();
        expect(g.getInvoice).not.toHaveBeenCalled();
    });

    it('lote misto: NF-e vai por enqueueNFe e os outros por enqueueDocumento', async () => {
        g.getDocumento.mockResolvedValue(null);
        g.getInvoice.mockResolvedValue(null);
        w.enqueueNFe.mockImplementation(async () => ({ jobId: 'nf', chaveAcesso: 'nf' }));
        w.enqueueDocumento.mockImplementation(async () => ({ jobId: 'doc', chave: 'doc', tipo: 'cte' }));
        app = await buildWithMultipart();
        const res = await enviar(
            zip({
                'nfe.xml': doc('nfe-1042-venda.xml'),
                'nfce.xml': doc('nfce-20417-consumidor.xml'),
                'cte.xml': doc('cte-3-transporte.xml'),
                'mdfe.xml': doc('mdfe-51-viagem.xml'),
                'nfse.xml': doc('nfse-123-servico.xml'),
            }),
        );
        expect(res.statusCode).toBe(202);
        expect(res.json()).toMatchObject({ arquivos: 5, porTipo: { nfe: 1, nfce: 1, cte: 1, mdfe: 1, nfse: 1 }, mensagem: '5 documentos enfileirados para processamento.' });
        expect(w.enqueueNFe).toHaveBeenCalledTimes(2);
        expect(w.enqueueDocumento).toHaveBeenCalledTimes(3);
    });

    it('CT-e que só existe como pendente pode ser importado', async () => {
        g.getDocumento.mockResolvedValue({ chave: CHAVE_CTE, pendente: true });
        w.enqueueDocumento.mockResolvedValue({ jobId: CHAVE_CTE, chave: CHAVE_CTE, tipo: 'cte' });
        app = await buildWithMultipart();
        expect((await enviar(multipart(doc('cte-3-transporte.xml')))).statusCode).toBe(202);
    });

    it('409 DUPLICATE_DOCUMENT quando o CT-e já foi importado', async () => {
        g.getDocumento.mockResolvedValue({ chave: CHAVE_CTE, pendente: false });
        app = await buildWithMultipart();
        const res = await enviar(multipart(doc('cte-3-transporte.xml')));
        expect(res.statusCode).toBe(409);
        expect(res.json().error).toBe('DUPLICATE_DOCUMENT');
        expect(res.json().message).toContain('CT-e');
        expect(w.enqueueDocumento).not.toHaveBeenCalled();
    });

    it('409 quando o mesmo documento aparece duas vezes no ZIP', async () => {
        g.getDocumento.mockResolvedValue(null);
        app = await buildWithMultipart();
        const res = await enviar(zip({ 'a.xml': doc('mdfe-51-viagem.xml'), 'b.xml': doc('mdfe-51-viagem.xml') }));
        expect(res.statusCode).toBe(409);
        expect(res.json().message).toContain('mais de uma vez');
        expect(w.enqueueDocumento).not.toHaveBeenCalled();
    });

    it('409 se a duplicata aparece entre a checagem e o enqueue', async () => {
        g.getDocumento.mockResolvedValue(null);
        w.enqueueDocumento.mockRejectedValue(new w.DocumentoDuplicadoError(CHAVE_CTE, 'cte'));
        app = await buildWithMultipart();
        const res = await enviar(multipart(doc('cte-3-transporte.xml')));
        expect(res.statusCode).toBe(409);
        expect(res.json().error).toBe('DUPLICATE_DOCUMENT');
    });

    it('413 quando o enqueue recusa pelo tamanho', async () => {
        g.getDocumento.mockResolvedValue(null);
        w.enqueueDocumento.mockRejectedValue(new w.XmlMuitoGrandeError());
        app = await buildWithMultipart();
        expect((await enviar(multipart(doc('cte-3-transporte.xml')))).statusCode).toBe(413);
    });

    it('422 para XML bem formado de um tipo que não é suportado', async () => {
        app = await buildWithMultipart();
        const res = await enviar(multipart('<?xml version="1.0"?><Boleto/>'));
        expect(res.statusCode).toBe(422);
        expect(res.json().message).toContain('não é NF-e, NFC-e, CT-e, MDF-e nem NFS-e');
    });

    it('422 para CT-e sem a chave', async () => {
        app = await buildWithMultipart();
        const quebrado = doc('cte-3-transporte.xml').replace(/Id="CTe\d+"/, 'Id="x"');
        const res = await enviar(multipart(quebrado));
        expect(res.statusCode).toBe(422);
        expect(res.json().message).toContain('não pôde ser lido como CT-e');
    });
});

describe('mensagemDoLote', () => {
    it('mantém o texto antigo para lotes só de NF-e', () => {
        expect(mensagemDoLote(1, { nfe: 1 })).toBe('NFe enfileirada para processamento.');
        expect(mensagemDoLote(3, { nfe: 3 })).toBe('3 NFes enfileiradas para processamento.');
    });

    it('nomeia o tipo quando é um documento só', () => {
        expect(mensagemDoLote(1, { nfse: 1 })).toBe('NFS-e enfileirada para processamento.');
        expect(mensagemDoLote(1, { mdfe: 1 })).toBe('MDF-e enfileirado para processamento.');
    });
});
