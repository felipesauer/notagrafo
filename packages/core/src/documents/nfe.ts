/** NF-e (modelo 55) e NFC-e (modelo 65) no modelo comum de documentos. */
import { parseNFeTree } from '../parser/nfe.parser.js';
import { ColetorDeLigacoes } from './ligacoes.js';
import { filho, lista, opt, texto, type XmlObj } from './xml.js';
import {
    DocumentoParseError,
    type DocumentoNFe,
    type ItemDocumento,
    type Participante,
} from './types.js';
import type { EmpresaNode } from '../types/nf.types.js';
import { NFeParseError } from '../parser/nfe.parser.js';

const SEM_DATA = new Date(0);

function participanteDaEmpresa(e: EmpresaNode): Participante {
    return {
        documento: e.cnpj,
        nome: e.razaoSocial,
        ...opt('nomeFantasia', e.nomeFantasia),
        ...opt('uf', e.uf === '' ? undefined : e.uf),
        ...opt('municipio', e.municipio === '' ? undefined : e.municipio),
        ...opt('ie', e.ie),
    };
}

/** Lê uma NF-e ou NFC-e a partir da árvore do XML. */
export function nfeDaArvore(raiz: XmlObj): DocumentoNFe {
    let lida;
    try {
        lida = parseNFeTree(raiz, SEM_DATA);
    } catch (err) {
        if (err instanceof NFeParseError) throw new DocumentoParseError(err.message);
        throw err;
    }
    const nfe = raiz.NFe ?? filho(raiz, 'nfeProc').NFe;
    const infNFe = filho(nfe as XmlObj, 'infNFe');
    const ide = filho(infNFe, 'ide');
    const dhEmi = texto(ide.dhEmi) ?? texto(ide.dEmi);
    if (dhEmi === undefined) throw new DocumentoParseError('ide/dhEmi ausente: NF-e sem data de emissão.');

    const { nota } = lida;
    const tipo = texto(ide.mod) === '65' ? 'nfce' : 'nfe';

    const ligacoes = new ColetorDeLigacoes(nota.chaveAcesso);
    for (const ref of lista(ide.NFref)) {
        const chaveNFe = texto(ref.refNFe) ?? texto(ref.refNFeSig);
        if (chaveNFe !== undefined) {
            const tipoLig =
                nota.finalidade === 'devolucao'
                    ? 'devolve'
                    : nota.finalidade === 'complementar'
                      ? 'complementa'
                      : 'referencia';
            ligacoes.add(tipoLig, chaveNFe);
        }
        const chaveCTe = texto(ref.refCTe);
        if (chaveCTe !== undefined) ligacoes.add('referencia', chaveCTe, 'cte');
    }

    const itens: ItemDocumento[] = lida.itens.map(({ produto, ncm, contem }) => ({
        numero: contem.numeroItem,
        codigo: produto.codigo,
        descricao: produto.descricao,
        quantidade: contem.quantidade,
        valorUnitario: contem.valorUnitario,
        valorTotal: contem.valorTotal,
        ...opt('unidade', produto.unidade),
        ...opt('ncm', ncm.codigo === '' ? undefined : ncm.codigo),
        ...opt('cfop', contem.cfop),
        ...opt('ean', produto.ean),
    }));

    return {
        tipo,
        chave: nota.chaveAcesso,
        numero: nota.numero,
        serie: nota.serie,
        dataEmissao: dhEmi,
        valorTotal: nota.valorTotal,
        emitente: participanteDaEmpresa(lida.emitente),
        ...(lida.destinatario ? { destinatario: participanteDaEmpresa(lida.destinatario) } : {}),
        ligacoes: ligacoes.lista(),
        operacao: nota.tipoNF,
        finalidade: nota.finalidade,
        ...opt('naturezaOperacao', nota.naturezaOp),
        itens,
    };
}
