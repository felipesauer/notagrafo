import { describe, it, expect, vi } from 'vitest';
import type { Driver } from 'neo4j-driver';

// Mocka graph: getDriver não usado (injetamos), runMigrations é no-op.
vi.mock('@notagrafo/graph', () => ({ getDriver: vi.fn(), runMigrations: vi.fn(async () => {}) }));

import { lerDocumento } from '@notagrafo/core';
import { runSeed } from './index.js';
import type { XmlStorage } from '../storage/xml.storage.js';

// driver fake: createDemoUser faz session().run() — devolvemos uma sessão no-op.
const fakeDriver = { session: () => ({ run: async () => ({ records: [] }), close: async () => {} }) } as unknown as Driver;
const fakeStorage = {} as XmlStorage;

describe('runSeed (unit)', () => {
    it('caminho feliz: todas processadas, sem erros reportados', async () => {
        const processFn = vi.fn(async () => undefined);
        const r = await runSeed({ count: 3, seed: 1 }, { driver: fakeDriver, storage: fakeStorage, processFn });
        // três vendas e o CT-e que as transporta
        expect(r.porTipo).toEqual({ nfe: 3, cte: 1, mdfe: 0 });
        expect(r.geradas).toBe(4);
        expect(r.processadas).toBe(4);
        expect(r.falhas).toBe(0);
        expect(r.primeiroErro).toBeNull();
        expect(r.errosPorTipo).toEqual({});
        expect(processFn).toHaveBeenCalledTimes(4);
    });

    it('sem transportes gera só as NF-e', async () => {
        const processFn = vi.fn(async () => undefined);
        const r = await runSeed(
            { count: 6, seed: 1, transportes: false },
            { driver: fakeDriver, storage: fakeStorage, processFn },
        );
        expect(r.porTipo).toEqual({ nfe: 6, cte: 0, mdfe: 0 });
        expect(processFn).toHaveBeenCalledTimes(6);
    });

    it('liga vendas, CT-e e MDF-e numa cadeia que o núcleo lê', async () => {
        const xmls: string[] = [];
        const processFn = vi.fn(async (data: { xml: string }) => {
            xmls.push(data.xml);
        });
        const r = await runSeed({ count: 12, seed: 3 }, { driver: fakeDriver, storage: fakeStorage, processFn });
        expect(r.porTipo.nfe).toBe(12);
        expect(r.porTipo.cte).toBe(4);
        expect(r.porTipo.mdfe).toBeGreaterThanOrEqual(1);

        const docs = xmls.map((x) => lerDocumento(x));
        const chaves = new Set(docs.map((d) => d.chave));
        expect(chaves.size).toBe(docs.length);
        // cada CT-e transporta NF-e já geradas e cada MDF-e manifesta CT-e já gerados
        for (const d of docs.filter((d) => d.tipo === 'cte' || d.tipo === 'mdfe')) {
            expect(d.ligacoes.length).toBeGreaterThanOrEqual(1);
            for (const l of d.ligacoes) {
                expect(l.tipo).toBe(d.tipo === 'cte' ? 'transporta' : 'manifesta');
                expect(chaves.has(l.chave), `${d.tipo} aponta para chave não gerada`).toBe(true);
                // o documento apontado veio antes no lote
                expect(docs.findIndex((o) => o.chave === l.chave)).toBeLessThan(docs.indexOf(d));
            }
        }
    });

    it('emite ao menos uma devolução (finNFe=4 com NFref) num lote >= 14', async () => {
        const xmls: string[] = [];
        const processFn = vi.fn(async (data: { xml: string }) => {
            xmls.push(data.xml);
        });
        const r = await runSeed({ count: 14, seed: 1 }, { driver: fakeDriver, storage: fakeStorage, processFn });
        expect(r.porTipo.nfe).toBe(14);
        expect(r.processadas).toBe(r.geradas);
        // i=14 cai na regra (i>7 && i%7===0) → uma devolução referenciando uma venda anterior
        const devolucoes = xmls.filter((x) => /<finNFe>4<\/finNFe>/.test(x) && /<refNFe>/.test(x));
        expect(devolucoes.length).toBeGreaterThanOrEqual(1);
    });

    it('reporta primeiroErro e agrega errosPorTipo sem engolir', async () => {
        let i = 0;
        const processFn = vi.fn(async () => {
            i++;
            if (i % 2 === 0) throw new TypeError(`boom #${i}`);
        });
        // ordem: NF-e 1, NF-e 2 (falha), NF-e 3, CT-e (falha), NF-e 4
        const r = await runSeed({ count: 4, seed: 1 }, { driver: fakeDriver, storage: fakeStorage, processFn });
        expect(r.geradas).toBe(5);
        expect(r.processadas).toBe(3);
        expect(r.falhas).toBe(2);
        expect(r.primeiroErro).toBe('boom #2');
        expect(r.errosPorTipo).toEqual({ TypeError: 2 });
    });
});
