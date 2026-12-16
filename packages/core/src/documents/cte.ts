/** CT-e (modelo 57, leiaute 4.00) no modelo comum de documentos. */
import { ColetorDeLigacoes } from './ligacoes.js';
import {
    chaveDoId,
    filho,
    filhoOpcional,
    lista,
    numero,
    opt,
    participante,
    texto,
    type XmlObj,
} from './xml.js';
import {
    DocumentoParseError,
    type DocumentoCTe,
    type FinalidadeCTe,
    type ModalTransporte,
    type PapelTomador,
} from './types.js';

/** Modal do CT-e e do MDF-e. O CT-e usa dois dígitos ("01"); o MDF-e, um ("1"). */
export function modalDe(codigo: string | undefined): ModalTransporte | undefined {
    switch (codigo?.padStart(2, '0')) {
        case '01':
            return 'rodoviario';
        case '02':
            return 'aereo';
        case '03':
            return 'aquaviario';
        case '04':
            return 'ferroviario';
        case '05':
            return 'dutoviario';
        case '06':
            return 'multimodal';
        default:
            return undefined;
    }
}

function finalidadeDe(tpCTe: string | undefined): FinalidadeCTe {
    switch (tpCTe) {
        case '1':
            return 'complemento';
        case '2':
            return 'anulacao';
        case '3':
            return 'substituto';
        default:
            return 'normal';
    }
}

function tomadorDe(ide: XmlObj): PapelTomador | undefined {
    if (filhoOpcional(ide, 'toma4')) return 'outro';
    const toma = texto(filho(ide, 'toma3').toma) ?? texto(filho(ide, 'toma').toma);
    switch (toma) {
        case '0':
            return 'remetente';
        case '1':
            return 'expedidor';
        case '2':
            return 'recebedor';
        case '3':
            return 'destinatario';
        case '4':
            return 'outro';
        default:
            return undefined;
    }
}

/** Lê um CT-e a partir da árvore do XML (raiz cteProc ou CTe). */
export function cteDaArvore(raiz: XmlObj): DocumentoCTe {
    const cte = filhoOpcional(raiz, 'CTe') ?? filho(filho(raiz, 'cteProc'), 'CTe');
    const inf = filhoOpcional(cte, 'infCte');
    if (!inf) throw new DocumentoParseError('Estrutura infCte não encontrada no XML.');

    const chave = chaveDoId(texto(inf['@_Id']), 'CTe', 44);
    const ide = filho(inf, 'ide');
    const dhEmi = texto(ide.dhEmi);
    if (dhEmi === undefined) throw new DocumentoParseError('ide/dhEmi ausente: CT-e sem data de emissão.');

    const emitente = participante(filhoOpcional(inf, 'emit'), ['enderEmit']);
    if (!emitente) throw new DocumentoParseError('Grupo emit ausente no CT-e.');

    const remetente = participante(filhoOpcional(inf, 'rem'), ['enderReme']);
    const expedidor = participante(filhoOpcional(inf, 'exped'), ['enderExped']);
    const recebedor = participante(filhoOpcional(inf, 'receb'), ['enderReceb']);
    const destinatario = participante(filhoOpcional(inf, 'dest'), ['enderDest']);

    const norm = filho(inf, 'infCTeNorm');
    const carga = filho(norm, 'infCarga');

    const ligacoes = new ColetorDeLigacoes(chave);
    const infDoc = filho(norm, 'infDoc');
    for (const nf of lista(infDoc.infNFe)) ligacoes.add('transporta', texto(nf.chave));
    for (const comp of lista(inf.infCteComp)) ligacoes.add('complementa', texto(comp.chCTe), 'cte');
    ligacoes.add('substitui', texto(filho(norm, 'infCteSub').chCte), 'cte');
    for (const ant of lista(filho(norm, 'docAnt').emiDocAnt)) {
        for (const id of lista(ant.idDocAnt)) {
            for (const ele of lista(id.idDocAntEle)) ligacoes.add('referencia', texto(ele.chCTe), 'cte');
        }
    }

    const tomador = tomadorDe(ide);
    const prest = filho(inf, 'vPrest');

    return {
        tipo: 'cte',
        chave,
        numero: texto(ide.nCT) ?? '',
        serie: texto(ide.serie) ?? '',
        dataEmissao: dhEmi,
        valorTotal: numero(prest.vTPrest) ?? 0,
        emitente,
        ...opt('destinatario', destinatario),
        ligacoes: ligacoes.lista(),
        finalidade: finalidadeDe(texto(ide.tpCTe)),
        ...opt('modal', modalDe(texto(ide.modal))),
        origem: { uf: texto(ide.UFIni) ?? '', ...opt('municipio', texto(ide.xMunIni)) },
        destino: { uf: texto(ide.UFFim) ?? '', ...opt('municipio', texto(ide.xMunFim)) },
        ...opt('remetente', remetente),
        ...opt('expedidor', expedidor),
        ...opt('recebedor', recebedor),
        ...opt('tomador', tomador),
        ...opt('valorCarga', numero(carga.vCarga)),
        ...opt('produtoPredominante', texto(carga.proPred)),
    };
}
