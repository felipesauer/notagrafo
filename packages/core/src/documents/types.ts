/**
 * Modelo comum dos documentos fiscais eletrônicos suportados pelo notagrafo.
 *
 * Diferente dos nós do grafo (`types/nf.types.ts`), este modelo é serializável em
 * JSON (datas como texto ISO 8601, sem `Date` nem `Buffer`) e não depende de nada
 * do Node. Assim ele serve tanto ao servidor quanto ao modo local do dashboard,
 * que lê os XMLs no navegador e guarda o resultado no localStorage.
 */
import type { NFFinalidade, NFTipo } from '../types/nf.types.js';

/** Tipos de documento suportados. */
export type TipoDocumento = 'nfe' | 'nfce' | 'cte' | 'mdfe' | 'nfse';

/** Todos os tipos, na ordem em que aparecem na interface. */
export const TIPOS_DOCUMENTO: readonly TipoDocumento[] = ['nfe', 'nfce', 'cte', 'mdfe', 'nfse'];

/** Nome curto de cada tipo, como aparece na interface. */
export const ROTULO_DOCUMENTO: Readonly<Record<TipoDocumento, string>> = {
    nfe: 'NF-e',
    nfce: 'NFC-e',
    cte: 'CT-e',
    mdfe: 'MDF-e',
    nfse: 'NFS-e',
};

/**
 * Como um documento aponta para outro.
 *
 * - `transporta`: o CT-e leva a carga da NF-e/NFC-e citada em infDoc.
 * - `manifesta`: o MDF-e lista o CT-e ou a NF-e no manifesto da viagem.
 * - `devolve`: NF-e de devolução (finNFe 4) apontando para a nota original.
 * - `complementa`: documento complementar (NF-e finNFe 2 ou CT-e de complemento).
 * - `substitui`: CT-e substituto ou NFS-e que substitui outra.
 * - `referencia`: qualquer outra referência por chave (NFref, refCTe...).
 */
export type TipoLigacao =
    | 'transporta'
    | 'manifesta'
    | 'devolve'
    | 'complementa'
    | 'substitui'
    | 'referencia';

/** Uma ligação de saída: deste documento para a chave de outro. */
export interface Ligacao {
    tipo: TipoLigacao;
    /** Chave de acesso do documento apontado (44 dígitos; 50 para NFS-e). */
    chave: string;
    /** Tipo do documento apontado, quando dá para saber pela chave ou pelo grupo do XML. */
    tipoAlvo?: TipoDocumento;
}

/** Pessoa ou empresa que aparece no documento (emitente, destinatário, tomador...). */
export interface Participante {
    /** CNPJ ou CPF, só dígitos. Vazio quando o XML não traz nenhum dos dois. */
    documento: string;
    nome: string;
    nomeFantasia?: string;
    uf?: string;
    municipio?: string;
    ie?: string;
}

/** Cidade e UF de origem ou destino de uma prestação. */
export interface Local {
    uf: string;
    municipio?: string;
}

/** Item de mercadoria de uma NF-e ou NFC-e. */
export interface ItemDocumento {
    numero: number;
    codigo: string;
    descricao: string;
    quantidade: number;
    unidade?: string;
    valorUnitario: number;
    valorTotal: number;
    ncm?: string;
    cfop?: string;
    ean?: string;
}

/** Campos que todo documento tem. */
export interface DocumentoBase {
    tipo: TipoDocumento;
    /** Chave de acesso: 44 dígitos (NF-e, NFC-e, CT-e, MDF-e) ou 50 (NFS-e nacional). */
    chave: string;
    numero: string;
    serie: string;
    /** Data e hora de emissão, como veio no XML (ISO 8601, normalmente com fuso). */
    dataEmissao: string;
    /** Valor principal do documento (vNF, vTPrest, vCarga ou vServ, conforme o tipo). */
    valorTotal: number;
    emitente: Participante;
    destinatario?: Participante;
    /** Ligações de saída, sem repetição. */
    ligacoes: Ligacao[];
}

/** NF-e (modelo 55) ou NFC-e (modelo 65). */
export interface DocumentoNFe extends DocumentoBase {
    tipo: 'nfe' | 'nfce';
    operacao: NFTipo;
    finalidade: NFFinalidade;
    naturezaOperacao?: string;
    itens: ItemDocumento[];
}

/** Modal de transporte do CT-e e do MDF-e. */
export type ModalTransporte =
    | 'rodoviario'
    | 'aereo'
    | 'aquaviario'
    | 'ferroviario'
    | 'dutoviario'
    | 'multimodal';

/** Quem paga o frete do CT-e. */
export type PapelTomador = 'remetente' | 'expedidor' | 'recebedor' | 'destinatario' | 'outro';

/** Finalidade do CT-e (ide/tpCTe). */
export type FinalidadeCTe = 'normal' | 'complemento' | 'anulacao' | 'substituto';

/** CT-e (modelo 57). `valorTotal` é o valor da prestação (vTPrest). */
export interface DocumentoCTe extends DocumentoBase {
    tipo: 'cte';
    finalidade: FinalidadeCTe;
    modal?: ModalTransporte;
    origem: Local;
    destino: Local;
    remetente?: Participante;
    expedidor?: Participante;
    recebedor?: Participante;
    tomador?: PapelTomador;
    valorCarga?: number;
    produtoPredominante?: string;
}

/** MDF-e (modelo 58). `valorTotal` é o valor total da carga (tot/vCarga). */
export interface DocumentoMDFe extends DocumentoBase {
    tipo: 'mdfe';
    modal?: ModalTransporte;
    ufInicio: string;
    ufFim: string;
    municipiosCarregamento: string[];
    municipiosDescarregamento: string[];
    quantidadeCTe?: number;
    quantidadeNFe?: number;
    /** Peso total da carga, na unidade de tot/cUnid (01 = kg, 02 = t). */
    pesoCarga?: number;
}

/** NFS-e no padrão nacional. `valorTotal` é o valor do serviço (vServ). */
export interface DocumentoNFSe extends DocumentoBase {
    tipo: 'nfse';
    codigoServico?: string;
    descricaoServico?: string;
    municipioIncidencia?: string;
    valorIss?: number;
    valorLiquido?: number;
}

/** Qualquer documento suportado. Use `tipo` para diferenciar. */
export type DocumentoFiscal = DocumentoNFe | DocumentoCTe | DocumentoMDFe | DocumentoNFSe;

/** Erro lançado quando o XML não é um documento suportado ou falta algo essencial. */
export class DocumentoParseError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DocumentoParseError';
    }
}
