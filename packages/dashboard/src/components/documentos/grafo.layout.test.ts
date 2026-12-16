import { describe, it, expect } from 'vitest';
import type { CadeiaDocumento } from '@notagrafo/core/documentos';
import { filtrarPorTipo, LARGURA_NO, posicionar, vizinhanca } from './grafo.layout.js';

const cadeia: CadeiaDocumento = {
    nos: [
        { chave: 'nfe', tipo: 'nfe', pendente: false },
        { chave: 'cte', tipo: 'cte', pendente: false },
        { chave: 'mdfe', tipo: 'mdfe', pendente: false },
        { chave: 'x', pendente: true },
    ],
    arestas: [
        { origem: 'cte', destino: 'nfe', tipo: 'transporta' },
        { origem: 'mdfe', destino: 'cte', tipo: 'manifesta' },
        { origem: 'mdfe', destino: 'x', tipo: 'referencia' },
    ],
};

describe('grafo de documentos', () => {
    it('põe quem aponta à esquerda de quem é apontado', () => {
        const { nos, arestas } = posicionar(cadeia);
        const x = Object.fromEntries(nos.map((n) => [n.doc.chave, n.x]));
        expect(x.mdfe).toBeLessThan(x.cte!);
        expect(x.cte).toBeLessThan(x.nfe!);
        expect(x.cte! - x.mdfe!).toBeGreaterThanOrEqual(LARGURA_NO);
        expect(arestas.map((a) => a.id)).toContain('cte-transporta-nfe');
    });

    it('no celular empilha de cima para baixo', () => {
        const { nos } = posicionar(cadeia, 'TB');
        const y = Object.fromEntries(nos.map((n) => [n.doc.chave, n.y]));
        expect(y.mdfe).toBeLessThan(y.cte!);
        expect(y.cte).toBeLessThan(y.nfe!);
    });

    it('esconde os tipos desligados e as ligações que ficaram soltas, mantendo pendentes', () => {
        const f = filtrarPorTipo(cadeia, new Set(['nfe', 'mdfe']));
        expect(f.nos.map((n) => n.chave)).toEqual(['nfe', 'mdfe', 'x']);
        expect(f.arestas).toEqual([{ origem: 'mdfe', destino: 'x', tipo: 'referencia' }]);
    });

    it('acha os vizinhos diretos nos dois sentidos', () => {
        expect([...vizinhanca(cadeia, 'cte')].sort()).toEqual(['cte', 'mdfe', 'nfe']);
    });
});
