/**
 * Grafo de documentos: junta vários documentos lidos e resolve as ligações entre
 * eles pela chave de acesso. Uma ligação para uma chave que ainda não foi
 * importada continua no grafo, com o nó marcado como pendente, para a interface
 * mostrar que falta aquele XML.
 */
import { tipoPelaChave } from './chave.js';
import type { DocumentoFiscal, TipoDocumento, TipoLigacao } from './types.js';

/** Nó do grafo. Sem `documento` quando só conhecemos a chave (XML não importado). */
export interface NoDocumento {
    chave: string;
    tipo?: TipoDocumento;
    documento?: DocumentoFiscal;
}

/** Aresta dirigida: `origem` aponta para `destino` (ex.: CT-e transporta NF-e). */
export interface ArestaDocumento {
    origem: string;
    destino: string;
    tipo: TipoLigacao;
}

export interface GrafoDocumentos {
    nos: NoDocumento[];
    arestas: ArestaDocumento[];
}

/**
 * Monta o grafo a partir dos documentos. Documentos com a mesma chave são
 * tratados como um só (vale o último da lista). A ordem dos nós segue a ordem
 * dos documentos, com as chaves pendentes no fim.
 */
export function montarGrafo(documentos: readonly DocumentoFiscal[]): GrafoDocumentos {
    const porChave = new Map<string, DocumentoFiscal>();
    for (const doc of documentos) porChave.set(doc.chave, doc);

    const nos = new Map<string, NoDocumento>();
    for (const doc of porChave.values()) nos.set(doc.chave, { chave: doc.chave, tipo: doc.tipo, documento: doc });

    const arestas: ArestaDocumento[] = [];
    const vistas = new Set<string>();
    for (const doc of porChave.values()) {
        for (const lig of doc.ligacoes) {
            const id = `${doc.chave}>${lig.tipo}>${lig.chave}`;
            if (vistas.has(id)) continue;
            vistas.add(id);
            arestas.push({ origem: doc.chave, destino: lig.chave, tipo: lig.tipo });
            if (!nos.has(lig.chave)) {
                const tipo = lig.tipoAlvo ?? tipoPelaChave(lig.chave);
                nos.set(lig.chave, tipo ? { chave: lig.chave, tipo } : { chave: lig.chave });
            }
        }
    }
    return { nos: [...nos.values()], arestas };
}

/** Ligações de um documento: as que saem dele e as que chegam nele. */
export function ligacoesDoDocumento(
    grafo: GrafoDocumentos,
    chave: string,
): { saindo: ArestaDocumento[]; chegando: ArestaDocumento[] } {
    return {
        saindo: grafo.arestas.filter((a) => a.origem === chave),
        chegando: grafo.arestas.filter((a) => a.destino === chave),
    };
}

/**
 * Cadeia de um documento: tudo o que está ligado a ele, direta ou indiretamente,
 * em qualquer direção (ex.: a NF-e, o CT-e que a transporta e o MDF-e da viagem).
 * `profundidade` limita quantos passos seguir; sem limite, segue até o fim.
 * Retorna um grafo vazio quando a chave não está no grafo.
 */
export function cadeiaDoDocumento(
    grafo: GrafoDocumentos,
    chave: string,
    profundidade = Number.POSITIVE_INFINITY,
): GrafoDocumentos {
    const indice = new Map(grafo.nos.map((n) => [n.chave, n]));
    if (!indice.has(chave)) return { nos: [], arestas: [] };

    const vizinhos = new Map<string, string[]>();
    for (const a of grafo.arestas) {
        vizinhos.set(a.origem, [...(vizinhos.get(a.origem) ?? []), a.destino]);
        vizinhos.set(a.destino, [...(vizinhos.get(a.destino) ?? []), a.origem]);
    }

    const distancia = new Map<string, number>([[chave, 0]]);
    const fila = [chave];
    while (fila.length > 0) {
        const atual = fila.shift() as string;
        const d = distancia.get(atual) ?? 0;
        if (d >= profundidade) continue;
        for (const v of vizinhos.get(atual) ?? []) {
            if (distancia.has(v)) continue;
            distancia.set(v, d + 1);
            fila.push(v);
        }
    }

    return {
        nos: grafo.nos.filter((n) => distancia.has(n.chave)),
        arestas: grafo.arestas.filter((a) => distancia.has(a.origem) && distancia.has(a.destino)),
    };
}
