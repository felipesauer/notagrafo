/**
 * Fonte dos documentos que o painel mostra.
 *
 * O painel roda de dois jeitos:
 * - servidor: lê e envia pela API (Neo4j, fila e armazenamento de XML);
 * - local: lê os XMLs no próprio navegador e guarda tudo no localStorage. É o
 *   modo da demo no GitHub Pages, que não tem servidor nenhum.
 *
 * As telas só conversam com esta interface, então funcionam igual nos dois.
 * As respostas seguem o contrato das rotas /documentos (tipos do core).
 */
import type {
    CadeiaDocumento,
    DocumentoDetalhe,
    DocumentoFiltros,
    DocumentoPagina,
    ResumoDocumentos,
    TipoDocumento,
} from '@notagrafo/core/documentos';

/** Um arquivo escolhido pela pessoa para importar. */
export interface ArquivoParaImportar {
    nome: string;
    /** Conteúdo do arquivo. No modo local só XML é aceito. */
    arquivo: Blob;
}

/** Um arquivo que não entrou, e por quê. */
export interface ErroDeImportacao {
    arquivo: string;
    motivo: string;
}

/** Como terminou uma importação. */
export interface ResultadoImportacao {
    /** Documentos guardados (modo local) ou enfileirados (servidor). */
    aceitos: number;
    /** Documentos que já existiam e foram ignorados. */
    duplicados: number;
    erros: ErroDeImportacao[];
    porTipo: Partial<Record<TipoDocumento, number>>;
    /** Servidor: jobs a acompanhar, um por arquivo enviado. */
    jobs: string[];
}

export interface FonteDeDocumentos {
    /** `local` quando os dados ficam só neste navegador. */
    readonly modo: 'servidor' | 'local';
    listar(filtros?: DocumentoFiltros, pagina?: number, porPagina?: number): Promise<DocumentoPagina>;
    /** Undefined quando a chave não existe. */
    detalhe(chave: string): Promise<DocumentoDetalhe | undefined>;
    /** Undefined quando a chave não existe. */
    cadeia(chave: string, profundidade?: number): Promise<CadeiaDocumento | undefined>;
    resumo(): Promise<ResumoDocumentos>;
    /** Os documentos mais recentes e tudo o que está ligado a eles, para o explorador. */
    grafo(limite?: number): Promise<CadeiaDocumento>;
    importar(arquivos: readonly ArquivoParaImportar[]): Promise<ResultadoImportacao>;
}

/** Resultado vazio, ponto de partida das importações. */
export function resultadoVazio(): ResultadoImportacao {
    return { aceitos: 0, duplicados: 0, erros: [], porTipo: {}, jobs: [] };
}
