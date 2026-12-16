/**
 * Documentos fiscais eletrônicos: NF-e, NFC-e, CT-e, MDF-e e NFS-e nacional,
 * num modelo comum e com as ligações entre eles.
 *
 * Este módulo não usa nada do Node (só fast-xml-parser), então pode ser
 * importado no navegador pelo subcaminho `@notagrafo/core/documentos`. A
 * validação contra o XSD continua no servidor (`validateNFe`).
 */
import { cteDaArvore } from './cte.js';
import { mdfeDaArvore } from './mdfe.js';
import { nfeDaArvore } from './nfe.js';
import { nfseDaArvore } from './nfse.js';
import { filho, filhoOpcional, lerXml, texto, type XmlObj } from './xml.js';
import { DocumentoParseError, type DocumentoFiscal, type TipoDocumento } from './types.js';

export * from './types.js';
export * from './chave.js';
export * from './grafo.js';
export * from './consulta.js';

function tipoDaArvore(raiz: XmlObj): TipoDocumento | undefined {
    const nfe = filhoOpcional(raiz, 'NFe') ?? filhoOpcional(filho(raiz, 'nfeProc'), 'NFe');
    if (nfe) {
        const mod = texto(filho(filho(nfe, 'infNFe'), 'ide').mod);
        return mod === '65' ? 'nfce' : 'nfe';
    }
    if (filhoOpcional(raiz, 'CTe') ?? filhoOpcional(filho(raiz, 'cteProc'), 'CTe')) return 'cte';
    if (filhoOpcional(raiz, 'MDFe') ?? filhoOpcional(filho(raiz, 'mdfeProc'), 'MDFe')) return 'mdfe';
    if (filhoOpcional(raiz, 'NFSe')) return 'nfse';
    return undefined;
}

/**
 * Descobre o tipo do documento pelo elemento raiz do XML (com ou sem o
 * envelope de autorização, como nfeProc ou cteProc). Retorna undefined quando
 * o XML não é de nenhum tipo suportado. Lança DocumentoParseError só para XML
 * vazio ou mal formado.
 */
export function detectarTipo(xml: string): TipoDocumento | undefined {
    return tipoDaArvore(lerXml(xml));
}

/**
 * Lê qualquer documento suportado para o modelo comum.
 *
 * @throws {DocumentoParseError} se o XML estiver mal formado, não for de um tipo
 * suportado ou faltar algo essencial (chave, data de emissão, emitente).
 */
export function lerDocumento(xml: string): DocumentoFiscal {
    const raiz = lerXml(xml);
    switch (tipoDaArvore(raiz)) {
        case 'nfe':
        case 'nfce':
            return nfeDaArvore(raiz);
        case 'cte':
            return cteDaArvore(raiz);
        case 'mdfe':
            return mdfeDaArvore(raiz);
        case 'nfse':
            return nfseDaArvore(raiz);
        default:
            throw new DocumentoParseError(
                'Documento não reconhecido: esperado NF-e, NFC-e, CT-e, MDF-e ou NFS-e nacional.',
            );
    }
}
