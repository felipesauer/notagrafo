import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cadeiaDoDocumento, lerDocumento, ligacoesDoDocumento, montarGrafo, type DocumentoFiscal } from './index.js';

const PASTA = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__', 'documentos');
const todos = (): DocumentoFiscal[] =>
    readdirSync(PASTA)
        .filter((f) => f.endsWith('.xml'))
        .sort()
        .map((f) => lerDocumento(readFileSync(join(PASTA, f), 'utf8')));

const K = {
    nfe1042: '51261212345678000195550010000010421104200015',
    nfe1043: '51261212345678000195550010000010431104300017',
    nfe1088: '51261245678912000155550010000010881108800016',
    nfce: '51261256789123000108650010000204171204170013',
    cte: '51261223456789000195570010000000031300000010',
    mdfe: '51261223456789000195580010000000511510000017',
    nfse: '51034031234567891000184000000000012326129876543210',
};

describe('montarGrafo', () => {
    it('resolve as ligações do cenário de exemplo', () => {
        const g = montarGrafo(todos());
        expect(g.nos).toHaveLength(7);
        expect(g.nos.every((n) => n.documento !== undefined)).toBe(true);
        expect(g.arestas).toEqual(
            expect.arrayContaining([
                { origem: K.cte, destino: K.nfe1042, tipo: 'transporta' },
                { origem: K.cte, destino: K.nfe1043, tipo: 'transporta' },
                { origem: K.mdfe, destino: K.cte, tipo: 'manifesta' },
                { origem: K.nfe1088, destino: K.nfe1042, tipo: 'devolve' },
            ]),
        );
        expect(g.arestas).toHaveLength(4);
    });

    it('mantém como pendente a chave citada que ainda não foi importada', () => {
        const so = todos().filter((d) => d.tipo === 'mdfe');
        const g = montarGrafo(so);
        expect(g.nos).toEqual([
            expect.objectContaining({ chave: K.mdfe, tipo: 'mdfe' }),
            { chave: K.cte, tipo: 'cte' },
        ]);
    });

    it('deixa sem tipo a chave pendente que não dá para identificar', () => {
        const base = todos().find((d) => d.tipo === 'nfse');
        if (!base) throw new Error('fixture ausente');
        const g = montarGrafo([{ ...base, ligacoes: [{ tipo: 'referencia', chave: 'X1' }] }]);
        expect(g.nos[1]).toEqual({ chave: 'X1' });
    });

    it('trata documentos repetidos e arestas repetidas como um só', () => {
        const docs = todos();
        const mdfe = docs.find((d) => d.tipo === 'mdfe');
        if (!mdfe) throw new Error('fixture ausente');
        const repetido = { ...mdfe, ligacoes: [...mdfe.ligacoes, ...mdfe.ligacoes] };
        const g = montarGrafo([...docs, repetido]);
        expect(g.nos).toHaveLength(7);
        expect(g.arestas.filter((a) => a.origem === K.mdfe)).toHaveLength(1);
    });
});

describe('ligacoesDoDocumento', () => {
    it('separa o que sai e o que chega', () => {
        const g = montarGrafo(todos());
        const l = ligacoesDoDocumento(g, K.cte);
        expect(l.saindo.map((a) => a.destino)).toEqual([K.nfe1042, K.nfe1043]);
        expect(l.chegando).toEqual([{ origem: K.mdfe, destino: K.cte, tipo: 'manifesta' }]);
    });
});

describe('cadeiaDoDocumento', () => {
    it('segue as ligações nas duas direções', () => {
        const g = montarGrafo(todos());
        const c = cadeiaDoDocumento(g, K.nfe1043);
        expect(c.nos.map((n) => n.chave).sort()).toEqual([K.cte, K.mdfe, K.nfe1042, K.nfe1043, K.nfe1088].sort());
        expect(c.arestas).toHaveLength(4);
    });

    it('respeita a profundidade', () => {
        const g = montarGrafo(todos());
        const c = cadeiaDoDocumento(g, K.nfe1043, 1);
        expect(c.nos.map((n) => n.chave).sort()).toEqual([K.cte, K.nfe1043].sort());
        expect(c.arestas).toEqual([{ origem: K.cte, destino: K.nfe1043, tipo: 'transporta' }]);
    });

    it('devolve só o próprio documento quando ele não tem ligações', () => {
        const g = montarGrafo(todos());
        expect(cadeiaDoDocumento(g, K.nfce)).toEqual({
            nos: [expect.objectContaining({ chave: K.nfce })],
            arestas: [],
        });
    });

    it('devolve um grafo vazio para chave desconhecida', () => {
        expect(cadeiaDoDocumento(montarGrafo(todos()), '0')).toEqual({ nos: [], arestas: [] });
    });
});
