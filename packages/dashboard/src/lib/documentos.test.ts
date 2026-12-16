import { describe, it, expect } from 'vitest';
import {
    chaveCurta,
    chaveDaLigacao,
    formatarBytes,
    formatarChave,
    formatarData,
    formatarDocumento,
    formatarMoeda,
    formatarMoedaCurta,
    tituloDoDocumento,
    validarBuscaDocumentos,
    validarBuscaLigacoes,
    visualDoDocumento,
    VISUAL_DO_TIPO,
} from './documentos.js';

const espacos = (s: string) => s.replace(/\s/g, ' ');

describe('visual dos documentos', () => {
    it('usa a cor do tipo e a de pendente quando falta o XML', () => {
        expect(visualDoDocumento({ tipo: 'cte', pendente: false })).toBe(VISUAL_DO_TIPO.cte);
        expect(visualDoDocumento({ pendente: true })).toBe(VISUAL_DO_TIPO.pendente);
        const pendenteConhecido = visualDoDocumento({ tipo: 'nfe', pendente: true });
        expect(pendenteConhecido.rotulo).toBe('NF-e');
        expect(pendenteConhecido.selo).toBe(VISUAL_DO_TIPO.pendente.selo);
        expect(visualDoDocumento({})).toBe(VISUAL_DO_TIPO.pendente);
    });

    it('monta a chave de tradução da ligação', () => {
        expect(chaveDaLigacao('transporta', 'chegando')).toBe('documentos.ligacao.transporta.chegando');
    });
});

describe('formatos', () => {
    it('chave em grupos de 4 e versão curta', () => {
        expect(formatarChave('51261212345678000195550010000010421104200015')).toBe(
            '5126 1212 3456 7800 0195 5500 1000 0010 4211 0420 0015',
        );
        expect(chaveCurta('51261212345678000195550010000010421104200015')).toBe('5126…200015');
        expect(chaveCurta('123')).toBe('123');
    });

    it('valor em reais, cheio e curto', () => {
        expect(espacos(formatarMoeda(1250))).toBe('R$ 1.250,00');
        expect(espacos(formatarMoeda(1250, 'en'))).toBe('R$1,250.00');
        expect(formatarMoeda(undefined)).toBe('-');
        expect(formatarMoeda(Number.NaN)).toBe('-');
        expect(espacos(formatarMoedaCurta(17700))).toBe('R$ 17,7 mil');
    });

    it('data no fuso do XML, com e sem hora', () => {
        expect(formatarData('2026-12-01T23:15:00-04:00')).toBe('01/12/2026');
        expect(formatarData('2026-12-01T23:15:00-04:00', 'pt-BR', true)).toBe('01/12/2026 23:15');
        expect(formatarData('2026-12-01', 'en', true)).toBe('12/01/2026');
        expect(formatarData(undefined)).toBe('-');
        expect(formatarData('ontem')).toBe('ontem');
    });

    it('CNPJ e CPF com pontuação', () => {
        expect(formatarDocumento('12345678000195')).toBe('12.345.678/0001-95');
        expect(formatarDocumento('12345678909')).toBe('123.456.789-09');
        expect(formatarDocumento('123')).toBe('123');
        expect(formatarDocumento(undefined)).toBe('-');
    });

    it('título com tipo e número, ou a chave quando não há número', () => {
        expect(tituloDoDocumento({ tipo: 'nfe', numero: '000001042', chave: 'x' })).toBe('NF-e 1042');
        expect(tituloDoDocumento({ tipo: 'nfse', numero: 'A12', chave: 'x' })).toBe('NFS-e A12');
        expect(tituloDoDocumento({ chave: '51261212345678000195550010000010421104200015' })).toBe('5126…200015');
    });

    it('bytes em B, KB e MB', () => {
        expect(formatarBytes(900)).toBe('900 B');
        expect(formatarBytes(2048)).toBe('2 KB');
        expect(formatarBytes(1.5 * 1024 * 1024)).toBe('1,5 MB');
    });
});

describe('filtros na URL', () => {
    it('aceita só tipos conhecidos, busca não vazia e pendentes verdadeiro', () => {
        expect(validarBuscaDocumentos({ tipo: 'cte', busca: 'soja', pendentes: 'true' })).toEqual({
            tipo: 'cte',
            busca: 'soja',
            pendentes: true,
        });
        expect(validarBuscaDocumentos({ tipo: 'xpto', busca: '  ', pendentes: 'sim' })).toEqual({
            tipo: undefined,
            busca: undefined,
            pendentes: undefined,
        });
    });

    it('foco do grafo só com chave de 44 a 50 dígitos', () => {
        expect(validarBuscaLigacoes({ foco: '5'.repeat(44) })).toEqual({ foco: '5'.repeat(44) });
        expect(validarBuscaLigacoes({ foco: 'abc' })).toEqual({ foco: undefined });
        expect(validarBuscaLigacoes({})).toEqual({ foco: undefined });
    });
});
