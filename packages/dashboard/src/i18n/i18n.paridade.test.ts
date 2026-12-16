import { describe, it, expect } from 'vitest';
import { ptBR } from './pt-BR.js';
import { en } from './en.js';

/** Todas as chaves-folha, como "documentos.kpi.ligacoes". */
function chaves(obj: unknown, prefixo = ''): string[] {
    if (typeof obj !== 'object' || obj === null) return [prefixo];
    return Object.entries(obj).flatMap(([k, v]) => chaves(v, prefixo ? `${prefixo}.${k}` : k));
}

describe('traduções', () => {
    it('português e inglês têm exatamente as mesmas chaves', () => {
        const pt = new Set(chaves(ptBR));
        const ing = new Set(chaves(en));
        expect([...pt].filter((k) => !ing.has(k))).toEqual([]);
        expect([...ing].filter((k) => !pt.has(k))).toEqual([]);
    });

    it('nenhum texto vazio', () => {
        const valor = (obj: unknown, chave: string) =>
            chave.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], obj);
        for (const idioma of [ptBR, en]) {
            expect(chaves(idioma).filter((k) => valor(idioma, k) === '')).toEqual([]);
        }
    });
});
