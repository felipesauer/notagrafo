/** NFS-e do padrão nacional (leiaute 1.00) no modelo comum de documentos. */
import { ColetorDeLigacoes } from './ligacoes.js';
import { chaveDoId, filho, filhoOpcional, numero, opt, participante, texto, type XmlObj } from './xml.js';
import { DocumentoParseError, type DocumentoNFSe, type Participante } from './types.js';

/** Prestador da NFS-e: o grupo emit da nota, ou o prest da DPS quando emit falta. */
function prestador(inf: XmlObj, dps: XmlObj): Participante | undefined {
    return (
        participante(filhoOpcional(inf, 'emit'), ['enderNac']) ??
        participante(filhoOpcional(dps, 'prest'), ['end'])
    );
}

/** Lê uma NFS-e nacional a partir da árvore do XML (raiz NFSe). */
export function nfseDaArvore(raiz: XmlObj): DocumentoNFSe {
    const inf = filhoOpcional(filho(raiz, 'NFSe'), 'infNFSe');
    if (!inf) throw new DocumentoParseError('Estrutura infNFSe não encontrada no XML.');

    const chave = chaveDoId(texto(inf['@_Id']), 'NFS', 50);
    const dps = filho(filho(inf, 'DPS'), 'infDPS');
    const dhEmi = texto(dps.dhEmi) ?? texto(inf.dhProc);
    if (dhEmi === undefined) throw new DocumentoParseError('infDPS/dhEmi ausente: NFS-e sem data de emissão.');

    const emitente = prestador(inf, dps);
    if (!emitente) throw new DocumentoParseError('Prestador ausente na NFS-e.');
    const tomador = participante(filhoOpcional(dps, 'toma'), ['end']);

    const serv = filho(dps, 'serv');
    const cServ = filho(serv, 'cServ');
    const valoresDps = filho(filho(dps, 'valores'), 'vServPrest');
    const valoresNota = filho(inf, 'valores');

    const ligacoes = new ColetorDeLigacoes(chave);
    ligacoes.add('substitui', texto(filho(dps, 'subst').chSubstda), 'nfse');

    return {
        tipo: 'nfse',
        chave,
        numero: texto(inf.nNFSe) ?? texto(dps.nDPS) ?? '',
        serie: texto(dps.serie) ?? '',
        dataEmissao: dhEmi,
        valorTotal: numero(valoresDps.vServ) ?? numero(valoresNota.vLiq) ?? 0,
        emitente,
        ...opt('destinatario', tomador),
        ligacoes: ligacoes.lista(),
        ...opt('codigoServico', texto(cServ.cTribNac)),
        ...opt('descricaoServico', texto(cServ.xDescServ)),
        ...opt('municipioIncidencia', texto(inf.xLocIncid)),
        ...opt('valorIss', numero(valoresNota.vISSQN)),
        ...opt('valorLiquido', numero(valoresNota.vLiq)),
    };
}
