/** Utilitários de leitura de XML compartilhados pelos parsers de documentos. */
import { XMLParser } from 'fast-xml-parser';
import { DocumentoParseError, type Participante } from './types.js';

export type XmlObj = Record<string, unknown>;

const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false, // tudo como texto; convertemos explicitamente
    trimValues: true,
    // Entidades externas e DOCTYPE não são expandidos pelo fast-xml-parser;
    // processEntities fica ligado só para as entidades padrão (&amp; etc.).
});

/** Lê o XML para uma árvore de objetos. Erros de sintaxe viram DocumentoParseError. */
export function lerXml(xml: string): XmlObj {
    if (typeof xml !== 'string' || xml.trim() === '') {
        throw new DocumentoParseError('XML vazio.');
    }
    let tree: unknown;
    try {
        tree = parser.parse(xml, true);
    } catch (err) {
        const motivo = err instanceof Error ? err.message : String(err);
        throw new DocumentoParseError(`XML mal formado: ${motivo}`);
    }
    return isObj(tree) ? tree : {};
}

export function isObj(v: unknown): v is XmlObj {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Texto do nó, ou undefined quando ausente ou vazio. */
export function texto(v: unknown): string | undefined {
    if (v === undefined || v === null || isObj(v) || Array.isArray(v)) return undefined;
    const s = String(v).trim();
    return s === '' ? undefined : s;
}

/** Número do nó, ou undefined quando ausente, vazio ou não numérico. */
export function numero(v: unknown): number | undefined {
    const s = texto(v);
    if (s === undefined) return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
}

/** Sempre um array de objetos, venha o nó como objeto único, array ou nada. */
export function lista(v: unknown): XmlObj[] {
    if (v === undefined || v === null) return [];
    return (Array.isArray(v) ? v : [v]).filter(isObj);
}

/** Sempre um array de textos não vazios. */
export function listaTexto(v: unknown): string[] {
    if (v === undefined || v === null) return [];
    const arr = Array.isArray(v) ? v : [v];
    const out: string[] = [];
    for (const item of arr) {
        const s = texto(item);
        if (s !== undefined) out.push(s);
    }
    return out;
}

/** Filho que é objeto, ou um objeto vazio. */
export function filho(v: XmlObj | undefined, nome: string): XmlObj {
    const c = v?.[nome];
    return isObj(c) ? c : {};
}

/** Filho que é objeto, ou undefined. */
export function filhoOpcional(v: XmlObj | undefined, nome: string): XmlObj | undefined {
    const c = v?.[nome];
    return isObj(c) ? c : undefined;
}

/** Inclui a chave só quando o valor existe (campos opcionais nunca viram undefined). */
export function opt<K extends string, V>(chave: K, valor: V | undefined): { [P in K]?: V } {
    return valor === undefined ? {} : ({ [chave]: valor } as { [P in K]?: V });
}

/**
 * Extrai a chave de acesso do atributo Id do grupo principal (ex.: "CTe" + 44
 * dígitos). Exige só dígitos e o tamanho esperado; o dígito verificador não é
 * conferido aqui (os documentos analisados já foram autorizados na origem).
 */
export function chaveDoId(id: string | undefined, prefixo: string, tamanho: number): string {
    if (!id) throw new DocumentoParseError(`Atributo Id ausente: sem chave de acesso (${prefixo}).`);
    const chave = id.startsWith(prefixo) ? id.slice(prefixo.length) : id;
    if (!new RegExp(`^\\d{${tamanho}}$`).test(chave)) {
        throw new DocumentoParseError(
            `Id inválido: a chave de ${prefixo} deve ter ${tamanho} dígitos (recebido: "${chave}").`,
        );
    }
    return chave;
}

/**
 * Monta um participante a partir de um grupo como emit, dest, rem ou toma.
 * `enderecos` lista os nomes possíveis do grupo de endereço, em ordem.
 */
export function participante(no: XmlObj | undefined, enderecos: string[]): Participante | undefined {
    if (!no) return undefined;
    let ender: XmlObj | undefined;
    for (const nome of enderecos) {
        ender = filhoOpcional(no, nome);
        if (ender) break;
    }
    const documento = texto(no.CNPJ) ?? texto(no.CPF) ?? texto(no.NIF) ?? '';
    const nome = texto(no.xNome) ?? '';
    if (documento === '' && nome === '') return undefined;
    return {
        documento,
        nome,
        ...opt('nomeFantasia', texto(no.xFant)),
        ...opt('uf', texto(ender?.UF)),
        ...opt('municipio', texto(ender?.xMun)),
        ...opt('ie', texto(no.IE)),
    };
}
