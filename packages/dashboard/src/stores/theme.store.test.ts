import { describe, it, expect, beforeEach } from 'vitest';
import { temaInicial } from './theme.store.js';

const store = new Map<string, string>();
beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
    };
});

describe('temaInicial', () => {
    it('começa no escuro quando nada foi salvo', () => {
        expect(temaInicial()).toBe('escuro');
    });

    it('usa o tema salvo', () => {
        store.set('nfp_tema', 'claro');
        expect(temaInicial()).toBe('claro');
    });

    it('ignora valor salvo desconhecido', () => {
        store.set('nfp_tema', 'roxo');
        expect(temaInicial()).toBe('escuro');
    });
});
