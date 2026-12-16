/** MDF-e (modelo 58, leiaute 3.00) no modelo comum de documentos. */
import { modalDe } from './cte.js';
import { ColetorDeLigacoes } from './ligacoes.js';
import { chaveDoId, filho, filhoOpcional, lista, numero, opt, participante, texto, type XmlObj } from './xml.js';
import { DocumentoParseError, type DocumentoMDFe } from './types.js';

/** Lê um MDF-e a partir da árvore do XML (raiz mdfeProc ou MDFe). */
export function mdfeDaArvore(raiz: XmlObj): DocumentoMDFe {
    const mdfe = filhoOpcional(raiz, 'MDFe') ?? filho(filho(raiz, 'mdfeProc'), 'MDFe');
    const inf = filhoOpcional(mdfe, 'infMDFe');
    if (!inf) throw new DocumentoParseError('Estrutura infMDFe não encontrada no XML.');

    const chave = chaveDoId(texto(inf['@_Id']), 'MDFe', 44);
    const ide = filho(inf, 'ide');
    const dhEmi = texto(ide.dhEmi);
    if (dhEmi === undefined) throw new DocumentoParseError('ide/dhEmi ausente: MDF-e sem data de emissão.');

    const emitente = participante(filhoOpcional(inf, 'emit'), ['enderEmit']);
    if (!emitente) throw new DocumentoParseError('Grupo emit ausente no MDF-e.');

    const ligacoes = new ColetorDeLigacoes(chave);
    const descarga = lista(filho(inf, 'infDoc').infMunDescarga);
    const municipiosDescarregamento: string[] = [];
    for (const mun of descarga) {
        const nome = texto(mun.xMunDescarga);
        if (nome !== undefined && !municipiosDescarregamento.includes(nome)) municipiosDescarregamento.push(nome);
        for (const c of lista(mun.infCTe)) ligacoes.add('manifesta', texto(c.chCTe), 'cte');
        for (const n of lista(mun.infNFe)) ligacoes.add('manifesta', texto(n.chNFe));
    }

    const municipiosCarregamento: string[] = [];
    for (const mun of lista(ide.infMunCarrega)) {
        const nome = texto(mun.xMunCarrega);
        if (nome !== undefined && !municipiosCarregamento.includes(nome)) municipiosCarregamento.push(nome);
    }

    const tot = filho(inf, 'tot');

    return {
        tipo: 'mdfe',
        chave,
        numero: texto(ide.nMDF) ?? '',
        serie: texto(ide.serie) ?? '',
        dataEmissao: dhEmi,
        valorTotal: numero(tot.vCarga) ?? 0,
        emitente,
        ligacoes: ligacoes.lista(),
        ...opt('modal', modalDe(texto(ide.modal))),
        ufInicio: texto(ide.UFIni) ?? '',
        ufFim: texto(ide.UFFim) ?? '',
        municipiosCarregamento,
        municipiosDescarregamento,
        ...opt('quantidadeCTe', numero(tot.qCTe)),
        ...opt('quantidadeNFe', numero(tot.qNFe)),
        ...opt('pesoCarga', numero(tot.qCarga)),
    };
}
