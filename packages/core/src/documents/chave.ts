/**
 * Leitura da chave de acesso de 44 dígitos (NF-e, NFC-e, CT-e, MDF-e).
 *
 * Layout: cUF(2) AAMM(4) CNPJ/CPF(14) modelo(2) série(3) número(9) tpEmis(1)
 * código numérico(8) DV(1). O DV é calculado em módulo 11 com pesos de 2 a 9.
 */
import type { TipoDocumento } from './types.js';

/** Partes de uma chave de 44 dígitos. */
export interface InfoChave {
    uf: string;
    anoMes: string;
    documentoEmitente: string;
    modelo: string;
    serie: string;
    numero: string;
    tipoEmissao: string;
    codigoNumerico: string;
    digito: string;
    tipo?: TipoDocumento;
}

const TIPO_POR_MODELO: Readonly<Record<string, TipoDocumento>> = {
    '55': 'nfe',
    '65': 'nfce',
    '57': 'cte',
    '58': 'mdfe',
};

/** Dígito verificador (módulo 11) dos primeiros 43 dígitos da chave. */
export function digitoVerificador(base: string): string {
    if (!/^\d+$/.test(base)) throw new Error('A base do dígito verificador deve ter só dígitos.');
    let soma = 0;
    let peso = 2;
    for (let i = base.length - 1; i >= 0; i--) {
        soma += Number(base[i]) * peso;
        peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    return resto < 2 ? '0' : String(11 - resto);
}

/** Separa as partes de uma chave de 44 dígitos. Retorna undefined se não for uma. */
export function lerChave(chave: string): InfoChave | undefined {
    if (!/^\d{44}$/.test(chave)) return undefined;
    const modelo = chave.slice(20, 22);
    const tipo = TIPO_POR_MODELO[modelo];
    return {
        uf: chave.slice(0, 2),
        anoMes: chave.slice(2, 6),
        documentoEmitente: chave.slice(6, 20),
        modelo,
        serie: chave.slice(22, 25),
        numero: chave.slice(25, 34),
        tipoEmissao: chave.slice(34, 35),
        codigoNumerico: chave.slice(35, 43),
        digito: chave.slice(43),
        ...(tipo ? { tipo } : {}),
    };
}

/** True quando a chave tem 44 dígitos e o dígito verificador confere. */
export function chaveValida(chave: string): boolean {
    return /^\d{44}$/.test(chave) && digitoVerificador(chave.slice(0, 43)) === chave.slice(43);
}

/**
 * Tipo do documento a partir da chave: pelo modelo (posições 21 e 22) numa chave
 * de 44 dígitos, ou NFS-e numa chave de 50 dígitos do padrão nacional.
 */
export function tipoPelaChave(chave: string): TipoDocumento | undefined {
    if (/^\d{50}$/.test(chave)) return 'nfse';
    return lerChave(chave)?.tipo;
}
