import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    cadeiaResumida,
    consultarDocumentos,
    dataEmUtc,
    detalharDocumento,
    grafoResumido,
    lerDocumento,
    montarGrafo,
    resumirDocumentos,
    resumoDoDocumento,
    type DocumentoFiscal,
} from './index.js';

const PASTA = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__', 'documentos');
const ler = (f: string): DocumentoFiscal => lerDocumento(readFileSync(join(PASTA, f), 'utf8'));
const todos = (): DocumentoFiscal[] =>
    readdirSync(PASTA)
        .filter((f) => f.endsWith('.xml'))
        .sort()
        .map(ler);

const K = {
    nfe1042: '51261212345678000195550010000010421104200015',
    nfe1043: '51261212345678000195550010000010431104300017',
    nfe1088: '51261245678912000155550010000010881108800016',
    nfce: '51261256789123000108650010000204171204170013',
    cte: '51261223456789000195570010000000031300000010',
    mdfe: '51261223456789000195580010000000511510000017',
    nfse: '51034031234567891000184000000000012326129876543210',
};

describe('resumoDoDocumento', () => {
    it('resume um documento importado com emitente e destinatário', () => {
        const r = resumoDoDocumento({ chave: K.nfe1042, tipo: 'nfe', documento: ler('nfe-1042-venda.xml') });
        expect(r).toMatchObject({
            chave: K.nfe1042,
            tipo: 'nfe',
            numero: '1042',
            pendente: false,
            emitente: { cnpj: '12345678000195', razaoSocial: 'Agro Sementes Cuiaba LTDA' },
            destinatario: { razaoSocial: 'Fazenda Boa Vista LTDA' },
        });
        expect(r.dataEmissao).toBe('2026-12-01T08:15:00-04:00');
        expect(r.valorTotal).toBeGreaterThan(0);
    });

    it('marca como pendente o nó que só tem a chave', () => {
        expect(resumoDoDocumento({ chave: K.cte, tipo: 'cte' })).toEqual({ chave: K.cte, tipo: 'cte', pendente: true });
        expect(resumoDoDocumento({ chave: '123' })).toEqual({ chave: '123', pendente: true });
    });

    it('deixa de fora o destinatário que o documento não tem', () => {
        const r = resumoDoDocumento({ chave: K.nfce, tipo: 'nfce', documento: ler('nfce-20417-consumidor.xml') });
        expect(r.destinatario).toBeUndefined();
        expect(r.emitente?.uf).toBe('MT');
    });
});

describe('consultarDocumentos', () => {
    it('lista do mais recente para o mais antigo, com a contagem de ligações', () => {
        const p = consultarDocumentos(todos());
        expect(p.total).toBe(7);
        expect(p.pagina).toBe(1);
        expect(p.porPagina).toBe(25);
        expect(p.itens.map((i) => i.chave)).toEqual([
            K.nfse,
            K.nfce,
            K.nfe1088,
            K.mdfe,
            K.cte,
            K.nfe1043,
            K.nfe1042,
        ]);
        const ligacoes = Object.fromEntries(p.itens.map((i) => [i.chave, i.ligacoes]));
        expect(ligacoes[K.nfe1042]).toBe(2); // CT-e transporta e a devolução aponta
        expect(ligacoes[K.cte]).toBe(3);
        expect(ligacoes[K.nfse]).toBe(0);
    });

    it('aceita um grafo já montado', () => {
        expect(consultarDocumentos(montarGrafo(todos())).total).toBe(7);
    });

    it('filtra por tipo', () => {
        const p = consultarDocumentos(todos(), { tipo: 'nfe' });
        expect(p.itens.map((i) => i.chave)).toEqual([K.nfe1088, K.nfe1043, K.nfe1042]);
    });

    it('busca por parte da chave, pelo número exato e pelo nome ou CNPJ das empresas', () => {
        const docs = todos();
        expect(consultarDocumentos(docs, { busca: '0000000031300' }).itens.map((i) => i.chave)).toEqual([K.cte]);
        expect(consultarDocumentos(docs, { busca: '1043' }).itens.map((i) => i.chave)).toEqual([K.nfe1043]);
        expect(consultarDocumentos(docs, { busca: '  fazenda boa  ' }).total).toBe(4);
        expect(consultarDocumentos(docs, { busca: '23456789000195' }).total).toBe(2);
        expect(consultarDocumentos(docs, { busca: 'nada disso' }).total).toBe(0);
    });

    it('esconde as chaves pendentes, salvo pedido, e as põe no fim', () => {
        const docs = [ler('mdfe-51-viagem.xml')];
        expect(consultarDocumentos(docs).itens.map((i) => i.chave)).toEqual([K.mdfe]);
        const comPendentes = consultarDocumentos(docs, { incluirPendentes: true });
        expect(comPendentes.itens.map((i) => [i.chave, i.pendente])).toEqual([
            [K.mdfe, false],
            [K.cte, true],
        ]);
    });

    it('pagina e limita o tamanho da página', () => {
        const docs = todos();
        const p2 = consultarDocumentos(docs, {}, 2, 3);
        expect(p2.itens.map((i) => i.chave)).toEqual([K.mdfe, K.cte, K.nfe1043]);
        expect(p2.total).toBe(7);
        expect(consultarDocumentos(docs, {}, 0, 1000)).toMatchObject({ pagina: 1, porPagina: 100 });
        expect(consultarDocumentos(docs, {}, 1, 0).porPagina).toBe(1);
        expect(consultarDocumentos(docs, {}, 9).itens).toEqual([]);
    });

    it('desempata pela chave quando a data é igual', () => {
        const a = ler('nfe-1042-venda.xml');
        const b = { ...a, chave: `${a.chave.slice(0, -1)}9` };
        expect(consultarDocumentos([a, b]).itens.map((i) => i.chave)).toEqual([b.chave, a.chave]);
        expect(consultarDocumentos([b, a]).itens.map((i) => i.chave)).toEqual([b.chave, a.chave]);
    });
});

describe('detalharDocumento', () => {
    it('traz as ligações nos dois sentidos e o conteúdo completo', () => {
        const d = detalharDocumento(todos(), K.cte);
        expect(d?.tipo).toBe('cte');
        expect(d?.conteudo?.tipo).toBe('cte');
        expect(d?.ligacoes.map((l) => [l.tipo, l.sentido, l.documento.chave])).toEqual(
            expect.arrayContaining([
                ['transporta', 'saindo', K.nfe1042],
                ['transporta', 'saindo', K.nfe1043],
                ['manifesta', 'chegando', K.mdfe],
            ]),
        );
        expect(d?.ligacoes).toHaveLength(3);
    });

    it('detalha uma chave pendente, sem conteúdo', () => {
        const d = detalharDocumento([ler('mdfe-51-viagem.xml')], K.cte);
        expect(d).toEqual({
            chave: K.cte,
            tipo: 'cte',
            pendente: true,
            ligacoes: [
                {
                    tipo: 'manifesta',
                    sentido: 'chegando',
                    documento: expect.objectContaining({ chave: K.mdfe, pendente: false }),
                },
            ],
        });
    });

    it('retorna undefined para chave desconhecida', () => {
        expect(detalharDocumento(todos(), '0'.repeat(44))).toBeUndefined();
    });
});

describe('cadeiaResumida', () => {
    it('segue as ligações em qualquer sentido até a profundidade pedida', () => {
        const docs = todos();
        const perto = cadeiaResumida(docs, K.mdfe, 1);
        expect(perto?.nos.map((n) => n.chave).sort()).toEqual([K.cte, K.mdfe].sort());
        expect(perto?.arestas).toEqual([{ origem: K.mdfe, destino: K.cte, tipo: 'manifesta' }]);

        const longe = cadeiaResumida(docs, K.mdfe);
        expect(longe?.nos.map((n) => n.chave).sort()).toEqual([K.cte, K.mdfe, K.nfe1042, K.nfe1043, K.nfe1088].sort());
        expect(longe?.arestas).toHaveLength(4);
    });

    it('limita a profundidade entre 1 e 8', () => {
        const docs = todos();
        expect(cadeiaResumida(docs, K.mdfe, 0)?.nos).toHaveLength(2);
        expect(cadeiaResumida(docs, K.mdfe, 50)?.nos).toHaveLength(5);
    });

    it('retorna undefined para chave desconhecida', () => {
        expect(cadeiaResumida(todos(), '0'.repeat(44))).toBeUndefined();
    });
});

describe('resumirDocumentos', () => {
    it('conta documentos por tipo, soma os valores, pendentes e ligações por tipo', () => {
        expect(resumirDocumentos(todos())).toEqual({
            porTipo: { nfe: 3, nfce: 1, cte: 1, mdfe: 1, nfse: 1 },
            valorPorTipo: { nfe: 18600, nfce: 41.3, cte: 1250, mdfe: 17700, nfse: 2500 },
            pendentes: 0,
            ligacoes: { transporta: 2, manifesta: 1, devolve: 1, complementa: 0, substitui: 0, referencia: 0 },
        });
    });

    it('conta como pendente a chave citada e não importada', () => {
        const r = resumirDocumentos([ler('cte-3-transporte.xml')]);
        expect(r.porTipo.cte).toBe(1);
        expect(r.valorPorTipo).toMatchObject({ cte: 1250, nfe: 0 });
        expect(r.pendentes).toBe(2);
    });
});

describe('grafoResumido', () => {
    it('traz todos os documentos e ligações quando cabem no limite', () => {
        const g = grafoResumido(todos());
        expect(g.nos).toHaveLength(7);
        expect(g.arestas).toHaveLength(4);
    });

    it('pega os mais recentes e completa com os documentos ligados a eles', () => {
        const docs = todos();
        // os 4 mais recentes: nfse, nfce, nfe1088 e mdfe; a 1088 puxa a 1042 e o MDF-e puxa o CT-e
        const g = grafoResumido(docs, 4);
        expect(g.nos.map((n) => n.chave).sort()).toEqual([K.nfse, K.nfce, K.nfe1088, K.mdfe, K.nfe1042, K.cte].sort());
        expect(g.arestas).toEqual(
            expect.arrayContaining([
                { origem: K.mdfe, destino: K.cte, tipo: 'manifesta' },
                { origem: K.nfe1088, destino: K.nfe1042, tipo: 'devolve' },
                { origem: K.cte, destino: K.nfe1042, tipo: 'transporta' },
            ]),
        );
        expect(g.arestas).toHaveLength(3);
    });

    it('inclui as chaves pendentes citadas e limita entre 1 e 1000', () => {
        const g = grafoResumido([ler('mdfe-51-viagem.xml')], 0);
        expect(g.nos.map((n) => [n.chave, n.pendente])).toEqual([
            [K.mdfe, false],
            [K.cte, true],
        ]);
        expect(grafoResumido(todos(), 5000).nos).toHaveLength(7);
    });

    it('desempata pela chave quando a data é igual', () => {
        const a = ler('nfe-1042-venda.xml');
        const b = { ...a, chave: `${a.chave.slice(0, -1)}9` };
        expect(grafoResumido([a, b], 1).nos.map((n) => n.chave)).toEqual([b.chave]);
        expect(grafoResumido([b, a], 1).nos.map((n) => n.chave)).toEqual([b.chave]);
    });
});

describe('dataEmUtc', () => {
    it('converte a data com fuso para UTC', () => {
        expect(dataEmUtc('2026-12-01T08:15:00-04:00')).toBe('2026-12-01T12:15:00.000Z');
        expect(dataEmUtc('2026-12-01T12:15:00.000Z')).toBe('2026-12-01T12:15:00.000Z');
    });

    it('devolve como veio o que não é data', () => {
        expect(dataEmUtc('ontem')).toBe('ontem');
    });
});

describe('ordem por data com fusos diferentes', () => {
    it('compara o momento, não o texto', () => {
        const a = ler('nfe-1042-venda.xml'); // 2026-12-01T08:15:00-04:00 = 12:15 UTC
        const b = { ...a, chave: `${a.chave.slice(0, -1)}9`, dataEmissao: '2026-12-01T11:00:00-03:00' }; // 14:00 UTC
        const c = { ...a, chave: `${a.chave.slice(0, -1)}8`, dataEmissao: '2026-12-01T13:00:00.000Z' };
        expect(consultarDocumentos([a, b, c]).itens.map((i) => i.chave)).toEqual([b.chave, c.chave, a.chave]);
        expect(grafoResumido([a, b, c], 1).nos.map((n) => n.chave)).toEqual([b.chave]);
    });

    it('data inválida vai para o fim, como pendente', () => {
        const a = ler('nfe-1042-venda.xml');
        const b = { ...a, chave: `${a.chave.slice(0, -1)}9`, dataEmissao: 'sem data' };
        expect(consultarDocumentos([b, a]).itens.map((i) => i.chave)).toEqual([a.chave, b.chave]);
    });
});
