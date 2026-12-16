import { describe, it, expect } from 'vitest';
import { carregarExemplos } from './exemplos.js';

describe('carregarExemplos', () => {
    it('traz os sete XMLs fictícios, em ordem de nome', async () => {
        const exemplos = await carregarExemplos();
        expect(exemplos.map((e) => e.nome)).toEqual([
            'cte-3-transporte.xml',
            'mdfe-51-viagem.xml',
            'nfce-20417-consumidor.xml',
            'nfe-1042-venda.xml',
            'nfe-1043-venda.xml',
            'nfe-1088-devolucao.xml',
            'nfse-123-servico.xml',
        ]);
        expect(exemplos.every((e) => e.xml.trimStart().startsWith('<'))).toBe(true);
    });
});
