import { describe, it, expect } from 'vitest';
import { cadeiaDoDocumento, chaveValida, lerDocumento, montarGrafo } from '@notagrafo/core';
import { generateCTe, generateMDFe, TRANSPORTADORAS } from './documentos.generator.js';
import { generateNFe, makeRng, montarChave } from './generator.js';

describe('montarChave', () => {
    it('monta 44 dígitos com modelo, número e dígito verificador certos', () => {
        const chave = montarChave(TRANSPORTADORAS[0]!, new Date(2026, 4, 10), '57', 12, 345);
        expect(chave).toHaveLength(44);
        expect(chaveValida(chave)).toBe(true);
        expect(chave.slice(0, 6)).toBe('352605');
        expect(chave.slice(20, 22)).toBe('57');
        expect(chave.slice(25, 34)).toBe('000000012');
    });
});

describe('generateCTe e generateMDFe', () => {
    const rng = makeRng(7);
    const notas = [generateNFe(1, rng), generateNFe(2, rng)];
    const cte = generateCTe(1, rng, notas);
    const outro = generateCTe(2, rng, [generateNFe(3, rng)]);
    const mdfe = generateMDFe(1, rng, [cte, outro]);

    it('o CT-e é lido pelo núcleo e transporta as NF-e', () => {
        const doc = lerDocumento(cte.xml);
        expect(doc.tipo).toBe('cte');
        expect(doc.chave).toBe(cte.chave);
        expect(chaveValida(doc.chave)).toBe(true);
        expect(doc.valorTotal).toBeGreaterThanOrEqual(150);
        expect(doc.emitente.nome).toBe(cte.emitente.nome);
        expect(doc.ligacoes).toEqual(notas.map((n) => expect.objectContaining({ tipo: 'transporta', chave: n.chaveAcesso })));
    });

    it('o CT-e sai depois da nota mais nova', () => {
        const maisNova = Math.max(...notas.map((n) => n.emitidaEm.getTime()));
        expect(cte.emitidaEm.getTime()).toBeGreaterThan(maisNova);
    });

    it('o MDF-e é lido pelo núcleo e manifesta os CT-e', () => {
        const doc = lerDocumento(mdfe.xml);
        expect(doc.tipo).toBe('mdfe');
        expect(chaveValida(doc.chave)).toBe(true);
        expect(doc.ligacoes.map((l) => l.tipo)).toEqual(['manifesta', 'manifesta']);
        expect(doc.ligacoes.map((l) => l.chave).sort()).toEqual([cte.chave, outro.chave].sort());
    });

    it('venda, transporte e viagem formam uma cadeia só', () => {
        const docs = [...notas.map((n) => lerDocumento(n.xml)), lerDocumento(cte.xml), lerDocumento(mdfe.xml)];
        const cadeia = cadeiaDoDocumento(montarGrafo(docs), notas[0]!.chaveAcesso);
        const chaves = cadeia.nos.map((n) => n.chave);
        expect(chaves).toEqual(expect.arrayContaining([...notas.map((n) => n.chaveAcesso), cte.chave, mdfe.chave]));
    });

    it('é reproduzível pelo seed', () => {
        const a = makeRng(99);
        const b = makeRng(99);
        expect(generateCTe(5, a, [generateNFe(1, a)]).xml).toBe(generateCTe(5, b, [generateNFe(1, b)]).xml);
    });

    it('recusa transporte sem documentos', () => {
        expect(() => generateCTe(1, rng, [])).toThrow();
        expect(() => generateMDFe(1, rng, [])).toThrow();
    });
});
