/**
 * Posições do grafo de documentos: dagre da esquerda para a direita (ou de cima
 * para baixo no celular), seguindo o
 * sentido das ligações (o CT-e à esquerda da NF-e que ele transporta, o MDF-e à
 * esquerda do CT-e). Fica separado do componente para ser testado sem React.
 */
import Dagre from '@dagrejs/dagre';
import type { CadeiaDocumento, DocumentoResumo, TipoDocumento, TipoLigacao } from '@notagrafo/core/documentos';

export const LARGURA_NO = 196;
export const ALTURA_NO = 60;

export interface NoPosicionado {
    doc: DocumentoResumo;
    x: number;
    y: number;
}

export interface ArestaDoGrafo {
    id: string;
    origem: string;
    destino: string;
    tipo: TipoLigacao;
}

/** Tira os documentos dos tipos escondidos e as ligações que ficaram soltas. */
export function filtrarPorTipo(cadeia: CadeiaDocumento, visiveis: ReadonlySet<TipoDocumento>): CadeiaDocumento {
    const fica = (d: DocumentoResumo) => !d.tipo || visiveis.has(d.tipo);
    const nos = cadeia.nos.filter(fica);
    const chaves = new Set(nos.map((n) => n.chave));
    return { nos, arestas: cadeia.arestas.filter((a) => chaves.has(a.origem) && chaves.has(a.destino)) };
}

/** Os vizinhos diretos de um documento (para esmaecer o resto quando ele está em foco). */
export function vizinhanca(cadeia: CadeiaDocumento, chave: string): Set<string> {
    const perto = new Set([chave]);
    for (const a of cadeia.arestas) {
        if (a.origem === chave) perto.add(a.destino);
        if (a.destino === chave) perto.add(a.origem);
    }
    return perto;
}

/** LR (padrão) na tela larga; TB no celular, para o grafo caber em pé. */
export type DirecaoDoGrafo = 'LR' | 'TB';

export function posicionar(
    cadeia: CadeiaDocumento,
    direcao: DirecaoDoGrafo = 'LR',
): { nos: NoPosicionado[]; arestas: ArestaDoGrafo[] } {
    const g = new Dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
    g.setGraph(
        direcao === 'LR'
            ? { rankdir: 'LR', nodesep: 36, ranksep: 110, marginx: 24, marginy: 24 }
            : { rankdir: 'TB', nodesep: 24, ranksep: 70, marginx: 16, marginy: 16 },
    );
    for (const n of cadeia.nos) g.setNode(n.chave, { width: LARGURA_NO, height: ALTURA_NO });
    for (const a of cadeia.arestas) g.setEdge(a.origem, a.destino);
    Dagre.layout(g);
    return {
        nos: cadeia.nos.map((doc) => {
            const p = g.node(doc.chave);
            return { doc, x: p.x - LARGURA_NO / 2, y: p.y - ALTURA_NO / 2 };
        }),
        arestas: cadeia.arestas.map((a) => ({ id: `${a.origem}-${a.tipo}-${a.destino}`, ...a })),
    };
}
