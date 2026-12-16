import { describe, it, expect } from 'vitest';
import neo4j from 'neo4j-driver';
import { fakeNode, fakeRecord, makeFakeDriver } from '../__test-helpers__/fake-driver.js';
import {
    getCadeiaDocumento,
    getDocumento,
    getGrafoDocumentos,
    listDocumentos,
    resumoDoNo,
    resumoDocumentos,
    POR_PAGINA_MAX,
} from './documento.queries.js';

const CTE = '51261223456789000195570010000000031300000010';
const NFE = '51261212345678000195550010000010421104200015';

const docCte = fakeNode({ chave: CTE, tipoDocumento: 'cte', numero: '3', serie: '1', dataEmissao: '2026-12-10T08:00:00.000Z', valorTotal: 1250 });
const empresa = (cnpj: string, uf?: string) => fakeNode({ cnpj, razaoSocial: `Empresa ${cnpj}`, ...(uf ? { uf } : {}) });

describe('resumoDoNo', () => {
    it('converte inteiros do driver e omite o que falta', () => {
        const r = resumoDoNo(fakeNode({ chaveAcesso: NFE, valorTotal: neo4j.int(10), pendente: true }));
        expect(r).toEqual({ chave: NFE, valorTotal: 10, pendente: true });
    });

    it('inclui emitente e destinatário quando vêm', () => {
        const r = resumoDoNo(docCte, empresa('1', 'MT'), empresa('2'));
        expect(r).toMatchObject({
            chave: CTE,
            tipo: 'cte',
            numero: '3',
            serie: '1',
            valorTotal: 1250,
            pendente: false,
            emitente: { cnpj: '1', razaoSocial: 'Empresa 1', uf: 'MT' },
            destinatario: { cnpj: '2', razaoSocial: 'Empresa 2' },
        });
    });

    it('nó nulo vira resumo vazio', () => {
        expect(resumoDoNo(null)).toEqual({ chave: '', pendente: false });
    });

    it('mostra a data como veio no XML quando o nó a guarda', () => {
        const no = fakeNode({ chave: CTE, dataEmissao: '2026-12-02T03:15:00.000Z', dataEmissaoOriginal: '2026-12-01T23:15:00-04:00' });
        expect(resumoDoNo(no).dataEmissao).toBe('2026-12-01T23:15:00-04:00');
        // nós antigos, sem a original, seguem com a data em UTC
        expect(resumoDoNo(fakeNode({ chave: CTE, dataEmissao: '2026-12-02T03:15:00.000Z' })).dataEmissao).toBe('2026-12-02T03:15:00.000Z');
    });

    it('valor em texto vira número', () => {
        expect(resumoDoNo(fakeNode({ chave: 'x', valorTotal: '12.5' })).valorTotal).toBe(12.5);
    });
});

describe('listDocumentos (unit)', () => {
    it('sem filtros esconde pendentes, pagina e conta as ligações', async () => {
        const fake = makeFakeDriver((cypher) =>
            cypher.includes('count(DISTINCT doc)')
                ? [fakeRecord({ total: neo4j.int(41) })]
                : [fakeRecord({ doc: docCte, emit: empresa('1'), dest: null, ligacoes: neo4j.int(2) })],
        );
        const pag = await listDocumentos(fake.driver, {}, 2, 20);
        expect(pag).toEqual({
            itens: [expect.objectContaining({ chave: CTE, tipo: 'cte', ligacoes: 2, emitente: { cnpj: '1', razaoSocial: 'Empresa 1' } })],
            total: 41,
            pagina: 2,
            porPagina: 20,
        });
        const [contagem, lista] = fake.runs;
        expect(contagem!.cypher).toContain('WHERE coalesce(doc.pendente, false) = false');
        expect(String(lista!.params.skip)).toBe('20');
        expect(String(lista!.params.limit)).toBe('20');
        expect(fake.sessionsClosed).toBe(1);
    });

    it('filtra por tipo e busca, e pode incluir pendentes', async () => {
        const fake = makeFakeDriver(() => []);
        const pag = await listDocumentos(fake.driver, { tipo: 'mdfe', busca: ' Agro ', incluirPendentes: true });
        expect(pag.total).toBe(0);
        const { cypher, params } = fake.runs[0]!;
        expect(cypher).not.toContain('doc.pendente');
        expect(cypher).toContain('doc.tipoDocumento = $tipo');
        expect(cypher).toContain('doc.chave CONTAINS $busca');
        expect(params).toEqual({ tipo: 'mdfe', busca: 'Agro' });
    });

    it('limita página e tamanho aos valores aceitos', async () => {
        const fake = makeFakeDriver(() => []);
        const pag = await listDocumentos(fake.driver, {}, 0, 10_000);
        expect(pag.pagina).toBe(1);
        expect(pag.porPagina).toBe(POR_PAGINA_MAX);
        expect(String(fake.runs[1]!.params.skip)).toBe('0');
    });
});

describe('getDocumento (unit)', () => {
    it('null quando a chave não existe', async () => {
        const fake = makeFakeDriver(() => []);
        expect(await getDocumento(fake.driver, CTE)).toBeNull();
        expect(fake.sessionsClosed).toBe(1);
    });

    it('monta as ligações nos dois sentidos e lê o conteúdo', async () => {
        const fake = makeFakeDriver(() => [
            fakeRecord({
                doc: docCte,
                emit: empresa('1'),
                dest: null,
                conteudo: JSON.stringify({ tipo: 'cte', chave: CTE }),
                ligacoes: [
                    { tipo: 'TRANSPORTA', saindo: true, outro: fakeNode({ chave: NFE, tipoDocumento: 'nfe' }), emit: empresa('9') },
                    { tipo: 'MANIFESTA', saindo: false, outro: fakeNode({ chave: 'm', tipoDocumento: 'mdfe' }), emit: null },
                    { tipo: 'OUTRA', saindo: true, outro: null, emit: null },
                    null,
                ].filter((l) => l !== null),
            }),
        ]);
        const doc = await getDocumento(fake.driver, CTE);
        expect(doc!.ligacoes).toEqual([
            { tipo: 'transporta', sentido: 'saindo', documento: expect.objectContaining({ chave: NFE, emitente: { cnpj: '9', razaoSocial: 'Empresa 9' } }) },
            { tipo: 'manifesta', sentido: 'chegando', documento: expect.objectContaining({ chave: 'm', tipo: 'mdfe' }) },
        ]);
        expect(doc!.conteudo).toEqual({ tipo: 'cte', chave: CTE });
    });

    it.each([
        ['JSON quebrado', '{nao'],
        ['JSON sem tipo (formato antigo de NF)', '{"nota":{}}'],
        ['ausente', null],
    ])('sem conteudo quando o raw está %s', async (_caso, conteudo) => {
        const fake = makeFakeDriver(() => [fakeRecord({ doc: docCte, emit: null, dest: null, conteudo, ligacoes: [] })]);
        const doc = await getDocumento(fake.driver, CTE);
        expect(doc).not.toHaveProperty('conteudo');
        expect(doc!.ligacoes).toEqual([]);
    });
});

describe('getCadeiaDocumento (unit)', () => {
    it('null quando a chave não existe', async () => {
        expect(await getCadeiaDocumento(makeFakeDriver(() => []).driver, CTE)).toBeNull();
    });

    it('devolve nós e arestas e ignora relações desconhecidas', async () => {
        const fake = makeFakeDriver(() => [
            fakeRecord({
                nos: [{ doc: docCte, emit: empresa('1') }, { doc: fakeNode({ chave: NFE, pendente: true }), emit: null }],
                arestas: [
                    { origem: CTE, destino: NFE, tipo: 'TRANSPORTA' },
                    { origem: CTE, destino: NFE, tipo: 'OUTRA' },
                ],
            }),
        ]);
        const cadeia = await getCadeiaDocumento(fake.driver, CTE, 2);
        expect(cadeia!.nos.map((n) => [n.chave, n.pendente])).toEqual([[CTE, false], [NFE, true]]);
        expect(cadeia!.arestas).toEqual([{ origem: CTE, destino: NFE, tipo: 'transporta' }]);
        expect(fake.runs[0]!.cypher).toContain('*1..2]');
    });

    it.each([
        [0, '*1..1]'],
        [99, '*1..8]'],
        [undefined, '*1..4]'],
    ])('profundidade %s vira %s', async (prof, esperado) => {
        const fake = makeFakeDriver(() => []);
        await getCadeiaDocumento(fake.driver, CTE, prof);
        expect(fake.runs[0]!.cypher).toContain(esperado);
    });
});

describe('getGrafoDocumentos (unit)', () => {
    it('vazio quando não há registro', async () => {
        expect(await getGrafoDocumentos(makeFakeDriver(() => []).driver)).toEqual({ nos: [], arestas: [] });
    });

    it('devolve nós e arestas, ignora relações desconhecidas e limita o tamanho', async () => {
        const fake = makeFakeDriver(() => [
            fakeRecord({
                nos: [{ doc: docCte, emit: empresa('1') }, { doc: fakeNode({ chave: NFE, pendente: true }), emit: null }],
                arestas: [
                    { origem: CTE, destino: NFE, tipo: 'TRANSPORTA' },
                    { origem: CTE, destino: NFE, tipo: 'OUTRA' },
                ],
            }),
        ]);
        const g = await getGrafoDocumentos(fake.driver, 5000);
        expect(g.nos.map((n) => [n.chave, n.pendente])).toEqual([[CTE, false], [NFE, true]]);
        expect(g.arestas).toEqual([{ origem: CTE, destino: NFE, tipo: 'transporta' }]);
        expect((fake.runs[0]!.params as { limite: { toNumber(): number } }).limite.toNumber()).toBe(1000);
    });

    it('busca os vizinhos a partir de cada recente e deixa os sem data por último', async () => {
        const fake = makeFakeDriver(() => []);
        await getGrafoDocumentos(fake.driver);
        const cypher = fake.runs[0]!.cypher;
        expect(cypher).toContain('UNWIND recentes AS r');
        expect(cypher).toContain('OPTIONAL MATCH (r)-[');
        expect(cypher).toContain('ORDER BY doc.dataEmissao IS NULL, doc.dataEmissao DESC');
    });

    it.each([
        [0, 1],
        [undefined, 300],
        [42.7, 42],
    ])('limite %s vira %s', async (lim, esperado) => {
        const fake = makeFakeDriver(() => []);
        await getGrafoDocumentos(fake.driver, lim);
        expect((fake.runs[0]!.params as { limite: { toNumber(): number } }).limite.toNumber()).toBe(esperado);
    });
});

describe('resumoDocumentos (unit)', () => {
    it('soma por tipo, separa pendentes e conta as ligações', async () => {
        const fake = makeFakeDriver((cypher) =>
            cypher.includes('type(r) AS rel')
                ? [fakeRecord({ rel: 'TRANSPORTA', n: neo4j.int(2) }), fakeRecord({ rel: 'X', n: 1 })]
                : [
                      fakeRecord({ tipo: 'nfe', pendente: false, n: neo4j.int(3), valor: 100.1 }),
                      fakeRecord({ tipo: 'cte', pendente: false, n: 1, valor: neo4j.int(50) }),
                      fakeRecord({ tipo: 'nfe', pendente: true, n: 2 }),
                      fakeRecord({ tipo: null, pendente: false, n: 1 }),
                  ],
        );
        expect(await resumoDocumentos(fake.driver)).toEqual({
            porTipo: { nfe: 3, nfce: 0, cte: 1, mdfe: 0, nfse: 0 },
            valorPorTipo: { nfe: 100.1, nfce: 0, cte: 50, mdfe: 0, nfse: 0 },
            pendentes: 2,
            ligacoes: { transporta: 2, manifesta: 0, devolve: 0, complementa: 0, substitui: 0, referencia: 0 },
        });
        expect(fake.sessionsClosed).toBe(1);
    });
});
