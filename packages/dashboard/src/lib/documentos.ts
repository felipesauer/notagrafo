/**
 * Como os documentos aparecem na tela: cor de cada tipo, nome das ligações e
 * formatos de chave, valor e data. As classes ficam escritas por extenso para o
 * Tailwind encontrá-las no código.
 */
import { ROTULO_DOCUMENTO, TIPOS_DOCUMENTO, type TipoDocumento, type TipoLigacao } from '@notagrafo/core/documentos';

export type TipoOuPendente = TipoDocumento | 'pendente';

export interface VisualDoTipo {
    /** Nome curto (NF-e, CT-e...). */
    rotulo: string;
    /** Classes do selo: texto e fundo na cor do tipo. */
    selo: string;
    /** Classe do ponto ou barra na cor do tipo. */
    ponto: string;
    /** Cor para SVG e canvas (variável CSS, acompanha o tema). */
    cor: string;
}

export const VISUAL_DO_TIPO: Readonly<Record<TipoOuPendente, VisualDoTipo>> = {
    nfe: { rotulo: ROTULO_DOCUMENTO.nfe, selo: 'bg-doc-nfe-bg text-doc-nfe', ponto: 'bg-doc-nfe', cor: 'var(--doc-nfe)' },
    nfce: { rotulo: ROTULO_DOCUMENTO.nfce, selo: 'bg-doc-nfce-bg text-doc-nfce', ponto: 'bg-doc-nfce', cor: 'var(--doc-nfce)' },
    cte: { rotulo: ROTULO_DOCUMENTO.cte, selo: 'bg-doc-cte-bg text-doc-cte', ponto: 'bg-doc-cte', cor: 'var(--doc-cte)' },
    mdfe: { rotulo: ROTULO_DOCUMENTO.mdfe, selo: 'bg-doc-mdfe-bg text-doc-mdfe', ponto: 'bg-doc-mdfe', cor: 'var(--doc-mdfe)' },
    nfse: { rotulo: ROTULO_DOCUMENTO.nfse, selo: 'bg-doc-nfse-bg text-doc-nfse', ponto: 'bg-doc-nfse', cor: 'var(--doc-nfse)' },
    pendente: { rotulo: '?', selo: 'bg-doc-pendente-bg text-doc-pendente', ponto: 'bg-doc-pendente', cor: 'var(--doc-pendente)' },
};

/** Visual de um documento; sem tipo conhecido ou ainda não importado, o visual de pendente. */
export function visualDoDocumento(doc: { tipo?: TipoDocumento; pendente?: boolean }): VisualDoTipo {
    if (doc.pendente || !doc.tipo) {
        return doc.tipo ? { ...VISUAL_DO_TIPO.pendente, rotulo: ROTULO_DOCUMENTO[doc.tipo] } : VISUAL_DO_TIPO.pendente;
    }
    return VISUAL_DO_TIPO[doc.tipo];
}

/** Modelo fiscal de cada tipo, como aparece no cabeçalho do documento. */
export const MODELO_DO_TIPO: Readonly<Record<TipoDocumento, string>> = {
    nfe: '55',
    nfce: '65',
    cte: '57',
    mdfe: '58',
    nfse: 'nacional',
};

/** Chave da tradução de cada tipo de ligação, no sentido de quem aponta e de quem é apontado. */
export function chaveDaLigacao(tipo: TipoLigacao, sentido: 'saindo' | 'chegando'): string {
    return `documentos.ligacao.${tipo}.${sentido}`;
}

/** Chave de acesso em grupos de 4 dígitos, como no DANFE. */
export function formatarChave(chave: string): string {
    return chave.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** Começo e fim da chave, para caber numa célula. */
export function chaveCurta(chave: string): string {
    return chave.length <= 12 ? chave : `${chave.slice(0, 4)}…${chave.slice(-6)}`;
}

/** Valor em reais no idioma da interface. */
export function formatarMoeda(valor: number | undefined, idioma = 'pt-BR'): string {
    if (valor === undefined || Number.isNaN(valor)) return '-';
    return new Intl.NumberFormat(idioma, { style: 'currency', currency: 'BRL' }).format(valor);
}

/** Valor curto para os indicadores: R$ 1,2 mil, R$ 3,4 mi. */
export function formatarMoedaCurta(valor: number, idioma = 'pt-BR'): string {
    return new Intl.NumberFormat(idioma, {
        style: 'currency',
        currency: 'BRL',
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(valor);
}

/**
 * Data da emissão no fuso de quem emitiu, como está no XML. Sem isso, um
 * documento emitido às 23h em Cuiabá apareceria no dia seguinte para quem abre
 * o painel em outro fuso.
 */
export function formatarData(iso: string | undefined, idioma = 'pt-BR', comHora = false): string {
    if (!iso) return '-';
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
    if (!m) return iso;
    const [, ano, mes, dia, hora, minuto] = m;
    const data = idioma.startsWith('en') ? `${mes}/${dia}/${ano}` : `${dia}/${mes}/${ano}`;
    return comHora && hora ? `${data} ${hora}:${minuto}` : data;
}

/** CNPJ (14 dígitos) ou CPF (11) com pontuação; outro tamanho volta como veio. */
export function formatarDocumento(doc: string | undefined): string {
    if (!doc) return '-';
    const d = doc.replace(/\D/g, '');
    if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    return doc;
}

/** Título do documento: "NF-e 1042", "CT-e 3"; pendente sem número usa a chave curta. */
export function tituloDoDocumento(doc: { tipo?: TipoDocumento; numero?: string; chave: string }): string {
    const rotulo = doc.tipo ? ROTULO_DOCUMENTO[doc.tipo] : '';
    const numero = doc.numero ? String(Number(doc.numero) || doc.numero) : chaveCurta(doc.chave);
    return rotulo ? `${rotulo} ${numero}` : numero;
}

/** Bytes em KB ou MB, para o uso do armazenamento local. */
export function formatarBytes(bytes: number, idioma = 'pt-BR'): string {
    const f = (n: number) => new Intl.NumberFormat(idioma, { maximumFractionDigits: 1 }).format(n);
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${f(bytes / 1024)} KB`;
    return `${f(bytes / (1024 * 1024))} MB`;
}

/** Cor de cada tipo de ligação nas arestas e na legenda do grafo. */
export const COR_DA_LIGACAO: Readonly<Record<TipoLigacao, string>> = {
    transporta: 'var(--doc-cte)',
    manifesta: 'var(--doc-mdfe)',
    devolve: 'var(--doc-nfse)',
    complementa: 'var(--doc-nfce)',
    substitui: 'var(--primary)',
    referencia: 'var(--muted-foreground)',
};

/** Filtros da lista de documentos que ficam na URL. */
export interface BuscaDocumentos {
    tipo?: TipoDocumento;
    busca?: string;
    pendentes?: boolean;
}

/** Lê os filtros da URL, descartando o que não faz sentido. */
export function validarBuscaDocumentos(search: Record<string, unknown>): BuscaDocumentos {
    return {
        tipo: TIPOS_DOCUMENTO.find((t) => t === search.tipo),
        busca: typeof search.busca === 'string' && search.busca.trim() ? search.busca : undefined,
        pendentes: search.pendentes === true || search.pendentes === 'true' ? true : undefined,
    };
}

/** Documento em foco no explorador de ligações (`/links?foco=chave`). */
export function validarBuscaLigacoes(search: Record<string, unknown>): { foco?: string } {
    return { foco: typeof search.foco === 'string' && /^\d{44,50}$/.test(search.foco) ? search.foco : undefined };
}
