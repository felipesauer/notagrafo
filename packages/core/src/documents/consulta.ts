/**
 * Consultas sobre um conjunto de documentos em memória: lista com filtros e
 * paginação, detalhe com as ligações, cadeia e resumo.
 *
 * Os tipos daqui são o contrato das rotas /documentos da API. O pacote graph
 * responde com eles a partir do Neo4j e o modo local do dashboard responde com
 * as funções abaixo, a partir do que está no localStorage. Assim a interface
 * não precisa saber de onde vêm os dados.
 */
import { cadeiaDoDocumento, montarGrafo, type GrafoDocumentos, type NoDocumento } from './grafo.js';
import {
    TIPOS_DOCUMENTO,
    type DocumentoFiscal,
    type Participante,
    type TipoDocumento,
    type TipoLigacao,
} from './types.js';

/** Empresa resumida, como aparece nas listas. */
export interface EmpresaResumo {
    cnpj: string;
    razaoSocial: string;
    uf?: string;
}

/** O essencial de um documento. Pendente quando só a chave é conhecida (XML não importado). */
export interface DocumentoResumo {
    chave: string;
    tipo?: TipoDocumento;
    numero?: string;
    serie?: string;
    dataEmissao?: string;
    valorTotal?: number;
    pendente: boolean;
    emitente?: EmpresaResumo;
    destinatario?: EmpresaResumo;
}

export interface DocumentoListaItem extends DocumentoResumo {
    /** Quantas ligações o documento tem (saindo e chegando). */
    ligacoes: number;
}

export interface DocumentoFiltros {
    tipo?: TipoDocumento;
    /** Parte da chave, do número ou do nome/CNPJ do emitente ou destinatário. */
    busca?: string;
    incluirPendentes?: boolean;
}

export interface DocumentoPagina {
    itens: DocumentoListaItem[];
    total: number;
    pagina: number;
    porPagina: number;
}

/** Uma ligação vista de um documento: o outro documento e o sentido. */
export interface LigacaoDetalhe {
    tipo: TipoLigacao;
    sentido: 'saindo' | 'chegando';
    documento: DocumentoResumo;
}

export interface DocumentoDetalhe extends DocumentoResumo {
    ligacoes: LigacaoDetalhe[];
    /** O documento completo no modelo comum, quando o XML foi importado. */
    conteudo?: DocumentoFiscal;
}

export interface CadeiaDocumento {
    nos: DocumentoResumo[];
    arestas: Array<{ origem: string; destino: string; tipo: TipoLigacao }>;
}

export interface ResumoDocumentos {
    porTipo: Record<TipoDocumento, number>;
    pendentes: number;
    ligacoes: Record<TipoLigacao, number>;
}

export const POR_PAGINA_PADRAO = 25;
export const POR_PAGINA_MAX = 100;
export const PROFUNDIDADE_PADRAO = 4;
export const PROFUNDIDADE_MAX = 8;

/** Todos os tipos de ligação, na ordem em que aparecem na interface. */
export const TIPOS_LIGACAO: readonly TipoLigacao[] = [
    'transporta',
    'manifesta',
    'devolve',
    'complementa',
    'substitui',
    'referencia',
];

function empresa(p: Participante | undefined): EmpresaResumo | undefined {
    if (!p) return undefined;
    return { cnpj: p.documento, razaoSocial: p.nome, ...(p.uf ? { uf: p.uf } : {}) };
}

/** Resumo de um nó do grafo. Nó sem documento vira um resumo pendente. */
export function resumoDoDocumento(no: NoDocumento): DocumentoResumo {
    const doc = no.documento;
    if (!doc) return { chave: no.chave, ...(no.tipo ? { tipo: no.tipo } : {}), pendente: true };
    const emitente = empresa(doc.emitente);
    const destinatario = empresa(doc.destinatario);
    return {
        chave: doc.chave,
        tipo: doc.tipo,
        numero: doc.numero,
        serie: doc.serie,
        dataEmissao: doc.dataEmissao,
        valorTotal: doc.valorTotal,
        pendente: false,
        ...(emitente ? { emitente } : {}),
        ...(destinatario ? { destinatario } : {}),
    };
}

function grafoDe(entrada: readonly DocumentoFiscal[] | GrafoDocumentos): GrafoDocumentos {
    return 'nos' in entrada ? entrada : montarGrafo(entrada);
}

function casaBusca(r: DocumentoResumo, busca: string): boolean {
    const b = busca.toLowerCase();
    const empresaCasa = (e?: EmpresaResumo): boolean =>
        !!e && (e.razaoSocial.toLowerCase().includes(b) || e.cnpj.includes(busca));
    return r.chave.includes(busca) || r.numero === busca || empresaCasa(r.emitente) || empresaCasa(r.destinatario);
}

/**
 * Lista os documentos do mais recente para o mais antigo, como a rota
 * GET /documentos. Pendentes ficam de fora, salvo pedido, e vão para o fim.
 * Aceita a lista de documentos ou um grafo já montado.
 */
export function consultarDocumentos(
    entrada: readonly DocumentoFiscal[] | GrafoDocumentos,
    f: DocumentoFiltros = {},
    pagina = 1,
    porPagina = POR_PAGINA_PADRAO,
): DocumentoPagina {
    const grafo = grafoDe(entrada);
    const pag = Math.max(1, Math.floor(pagina));
    const tam = Math.min(Math.max(1, Math.floor(porPagina)), POR_PAGINA_MAX);
    const busca = f.busca?.trim();

    const contagem = new Map<string, number>();
    for (const a of grafo.arestas) {
        contagem.set(a.origem, (contagem.get(a.origem) ?? 0) + 1);
        contagem.set(a.destino, (contagem.get(a.destino) ?? 0) + 1);
    }

    const itens = grafo.nos
        .map((no) => resumoDoDocumento(no))
        .filter((r) => f.incluirPendentes || !r.pendente)
        .filter((r) => !f.tipo || r.tipo === f.tipo)
        .filter((r) => !busca || casaBusca(r, busca))
        .sort((a, b) => {
            const da = a.dataEmissao ?? '';
            const db = b.dataEmissao ?? '';
            if (da !== db) return da < db ? 1 : -1;
            return a.chave < b.chave ? 1 : a.chave > b.chave ? -1 : 0;
        });

    return {
        itens: itens
            .slice((pag - 1) * tam, pag * tam)
            .map((r) => ({ ...r, ligacoes: contagem.get(r.chave) ?? 0 })),
        total: itens.length,
        pagina: pag,
        porPagina: tam,
    };
}

/** Detalhe de um documento com as ligações nos dois sentidos. Undefined se a chave não está no grafo. */
export function detalharDocumento(
    entrada: readonly DocumentoFiscal[] | GrafoDocumentos,
    chave: string,
): DocumentoDetalhe | undefined {
    const grafo = grafoDe(entrada);
    const indice = new Map(grafo.nos.map((n) => [n.chave, n]));
    const no = indice.get(chave);
    if (!no) return undefined;
    const ligacoes: LigacaoDetalhe[] = [];
    for (const a of grafo.arestas) {
        if (a.origem === chave) {
            const outro = indice.get(a.destino);
            if (outro) ligacoes.push({ tipo: a.tipo, sentido: 'saindo', documento: resumoDoDocumento(outro) });
        } else if (a.destino === chave) {
            const outro = indice.get(a.origem);
            if (outro) ligacoes.push({ tipo: a.tipo, sentido: 'chegando', documento: resumoDoDocumento(outro) });
        }
    }
    return { ...resumoDoDocumento(no), ligacoes, ...(no.documento ? { conteudo: no.documento } : {}) };
}

/**
 * Cadeia de um documento até `profundidade` passos (1 a 8), como a rota
 * GET /documentos/:chave/cadeia. Undefined se a chave não está no grafo.
 */
export function cadeiaResumida(
    entrada: readonly DocumentoFiscal[] | GrafoDocumentos,
    chave: string,
    profundidade = PROFUNDIDADE_PADRAO,
): CadeiaDocumento | undefined {
    const grafo = grafoDe(entrada);
    if (!grafo.nos.some((n) => n.chave === chave)) return undefined;
    const prof = Math.min(Math.max(1, Math.floor(profundidade)), PROFUNDIDADE_MAX);
    const cadeia = cadeiaDoDocumento(grafo, chave, prof);
    return { nos: cadeia.nos.map((n) => resumoDoDocumento(n)), arestas: cadeia.arestas };
}

/** Quantos documentos há de cada tipo, quantos estão pendentes e quantas ligações de cada tipo. */
export function resumirDocumentos(entrada: readonly DocumentoFiscal[] | GrafoDocumentos): ResumoDocumentos {
    const grafo = grafoDe(entrada);
    const porTipo = Object.fromEntries(TIPOS_DOCUMENTO.map((t) => [t, 0])) as Record<TipoDocumento, number>;
    const ligacoes = Object.fromEntries(TIPOS_LIGACAO.map((t) => [t, 0])) as Record<TipoLigacao, number>;
    let pendentes = 0;
    for (const no of grafo.nos) {
        if (!no.documento) pendentes += 1;
        else porTipo[no.documento.tipo] += 1;
    }
    for (const a of grafo.arestas) ligacoes[a.tipo] += 1;
    return { porTipo, pendentes, ligacoes };
}
