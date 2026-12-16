import { describe, it, expect } from 'vitest';
import { fonteDeDocumentos, fonteLocal, MODO_LOCAL, modoDoPainel } from './modo.js';

describe('modoDoPainel', () => {
    it('só é local com VITE_MODO=local', () => {
        expect(modoDoPainel('local')).toBe('local');
        expect(modoDoPainel('servidor')).toBe('servidor');
        expect(modoDoPainel('')).toBe('servidor');
        expect(modoDoPainel(undefined)).toBe('servidor');
    });

    it('cria a fonte uma vez, conforme o modo do build', () => {
        expect(MODO_LOCAL).toBe(false);
        const f = fonteDeDocumentos();
        expect(f.modo).toBe('servidor');
        expect(fonteDeDocumentos()).toBe(f);
        expect(fonteLocal()).toBeUndefined();
    });
});
