import { describe, it, expect } from 'vitest';
import { chaveValida, digitoVerificador, lerChave, tipoPelaChave } from './chave.js';

const NFE = '51261212345678000195550010000010421104200015';
const CTE = '51261223456789000195570010000000031300000010';
const MDFE = '51261223456789000195580010000000511510000017';
const NFCE = '51261256789123000108650010000204171204170013';
const NFSE = '51034031234567891000184000000000012326129876543210';

describe('digitoVerificador', () => {
    it('calcula o módulo 11 com pesos de 2 a 9', () => {
        expect(digitoVerificador(NFE.slice(0, 43))).toBe('5');
        expect(digitoVerificador(CTE.slice(0, 43))).toBe('0');
    });

    it('usa 0 quando o resto é 0 ou 1', () => {
        // soma 11 → resto 0; soma 12 → resto 1
        expect(digitoVerificador('0000000000000000000000000000000000000000014')).toBe('0');
        expect(digitoVerificador('0000000000000000000000000000000000000000006')).toBe('0');
    });

    it('recusa base com caracteres que não são dígitos', () => {
        expect(() => digitoVerificador('12a')).toThrow(/só dígitos/);
    });
});

describe('lerChave', () => {
    it('separa as partes de uma chave de NF-e', () => {
        expect(lerChave(NFE)).toEqual({
            uf: '51',
            anoMes: '2612',
            documentoEmitente: '12345678000195',
            modelo: '55',
            serie: '001',
            numero: '000001042',
            tipoEmissao: '1',
            codigoNumerico: '10420001',
            digito: '5',
            tipo: 'nfe',
        });
    });

    it('não define tipo para um modelo desconhecido', () => {
        const info = lerChave(`${NFE.slice(0, 20)}99${NFE.slice(22)}`);
        expect(info?.modelo).toBe('99');
        expect(info && 'tipo' in info).toBe(false);
    });

    it('retorna undefined para o que não é uma chave de 44 dígitos', () => {
        expect(lerChave('123')).toBeUndefined();
        expect(lerChave(NFSE)).toBeUndefined();
    });
});

describe('chaveValida', () => {
    it('aceita chaves com DV correto', () => {
        for (const c of [NFE, CTE, MDFE, NFCE]) expect(chaveValida(c)).toBe(true);
    });

    it('recusa DV errado e tamanho errado', () => {
        expect(chaveValida(`${NFE.slice(0, 43)}9`)).toBe(false);
        expect(chaveValida(NFE.slice(1))).toBe(false);
    });
});

describe('tipoPelaChave', () => {
    it('descobre o tipo pelo modelo ou pelo tamanho', () => {
        expect(tipoPelaChave(NFE)).toBe('nfe');
        expect(tipoPelaChave(NFCE)).toBe('nfce');
        expect(tipoPelaChave(CTE)).toBe('cte');
        expect(tipoPelaChave(MDFE)).toBe('mdfe');
        expect(tipoPelaChave(NFSE)).toBe('nfse');
        expect(tipoPelaChave('abc')).toBeUndefined();
    });
});
