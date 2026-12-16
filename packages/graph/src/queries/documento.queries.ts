import neo4j, { type Driver } from 'neo4j-driver';
import {
    GRAFO_LIMITE_MAX,
    GRAFO_LIMITE_PADRAO,
    POR_PAGINA_PADRAO,
    POR_PAGINA_MAX,
    PROFUNDIDADE_PADRAO,
    PROFUNDIDADE_MAX,
    type CadeiaDocumento,
    type DocumentoDetalhe,
    type DocumentoFiltros,
    type DocumentoFiscal,
    type DocumentoPagina,
    type DocumentoResumo,
    type EmpresaResumo,
    type LigacaoDetalhe,
    type ResumoDocumentos,
    type TipoDocumento,
    type TipoLigacao,
} from '@notagrafo/core';
import { RELACAO_POR_LIGACAO, RELACOES_ENTRE_DOCUMENTOS } from '../documento.repository.js';

// Os tipos e limites são o contrato das rotas /documentos e moram no core, que o
// modo local do dashboard também usa. Reexportados aqui para quem já os importava do graph.
export {
    GRAFO_LIMITE_MAX,
    GRAFO_LIMITE_PADRAO,
    POR_PAGINA_PADRAO,
    POR_PAGINA_MAX,
    PROFUNDIDADE_PADRAO,
    PROFUNDIDADE_MAX,
    type CadeiaDocumento,
    type DocumentoDetalhe,
    type DocumentoFiltros,
    type DocumentoListaItem,
    type DocumentoPagina,
    type DocumentoResumo,
    type EmpresaResumo,
    type LigacaoDetalhe,
    type ResumoDocumentos,
} from '@notagrafo/core';

const LIGACAO_POR_RELACAO: Readonly<Record<string, TipoLigacao>> = Object.fromEntries(
    Object.entries(RELACAO_POR_LIGACAO).map(([lig, rel]) => [rel, lig as TipoLigacao]),
);
const TIPOS: readonly TipoDocumento[] = ['nfe', 'nfce', 'cte', 'mdfe', 'nfse'];
const RELS = RELACOES_ENTRE_DOCUMENTOS.join('|');

type Props = Record<string, unknown>;
type NoNeo = { properties: Props } | null;

function num(v: unknown): number {
    if (typeof v === 'number') return v;
    if (v && typeof v === 'object' && 'toNumber' in v) return (v as { toNumber(): number }).toNumber();
    return Number(v ?? 0);
}

function texto(v: unknown): string | undefined {
    return v === undefined || v === null ? undefined : String(v);
}

function empresa(n: NoNeo): EmpresaResumo | undefined {
    if (!n) return undefined;
    const uf = texto(n.properties.uf);
    return {
        cnpj: String(n.properties.cnpj ?? ''),
        razaoSocial: String(n.properties.razaoSocial ?? ''),
        ...(uf ? { uf } : {}),
    };
}

/** Converte o nó :Documento (e as empresas, se vierem) num resumo sem campos vazios. */
export function resumoDoNo(doc: NoNeo, emit: NoNeo = null, dest: NoNeo = null): DocumentoResumo {
    const p = doc?.properties ?? {};
    const tipo = texto(p.tipoDocumento) as TipoDocumento | undefined;
    const numero = texto(p.numero);
    const serie = texto(p.serie);
    // A data como veio no XML, com o fuso de quem emitiu; dataEmissao (UTC) é só para ordenar.
    const dataEmissao = texto(p.dataEmissaoOriginal) ?? texto(p.dataEmissao);
    const e = empresa(emit);
    const d = empresa(dest);
    return {
        chave: String(p.chave ?? p.chaveAcesso ?? ''),
        ...(tipo ? { tipo } : {}),
        ...(numero !== undefined ? { numero } : {}),
        ...(serie !== undefined ? { serie } : {}),
        ...(dataEmissao !== undefined ? { dataEmissao } : {}),
        ...(p.valorTotal !== undefined && p.valorTotal !== null ? { valorTotal: num(p.valorTotal) } : {}),
        pendente: p.pendente === true,
        ...(e ? { emitente: e } : {}),
        ...(d ? { destinatario: d } : {}),
    };
}

function filtros(f: DocumentoFiltros): { where: string; params: Props } {
    const clauses: string[] = [];
    const params: Props = {};
    if (!f.incluirPendentes) clauses.push('coalesce(doc.pendente, false) = false');
    if (f.tipo) {
        clauses.push('doc.tipoDocumento = $tipo');
        params.tipo = f.tipo;
    }
    const busca = f.busca?.trim();
    if (busca) {
        clauses.push(
            `(doc.chave CONTAINS $busca OR doc.numero = $busca
              OR toLower(coalesce(emit.razaoSocial, '')) CONTAINS toLower($busca) OR emit.cnpj CONTAINS $busca
              OR toLower(coalesce(dest.razaoSocial, '')) CONTAINS toLower($busca) OR dest.cnpj CONTAINS $busca)`,
        );
        params.busca = busca;
    }
    return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

/**
 * Lista documentos de todos os tipos, do mais recente para o mais antigo.
 * Pendentes (só a chave, XML não importado) ficam de fora, salvo pedido.
 */
export async function listDocumentos(
    driver: Driver,
    f: DocumentoFiltros = {},
    pagina = 1,
    porPagina = POR_PAGINA_PADRAO,
): Promise<DocumentoPagina> {
    const pag = Math.max(1, Math.floor(pagina));
    const tam = Math.min(Math.max(1, Math.floor(porPagina)), POR_PAGINA_MAX);
    const { where, params } = filtros(f);
    const base = `MATCH (doc:Documento)
         OPTIONAL MATCH (emit:Empresa)-[:EMITIU]->(doc)
         OPTIONAL MATCH (doc)-[:DESTINADA_A]->(dest:Empresa)
         WITH doc, emit, dest
         ${where}`;
    const session = driver.session();
    try {
        const total = await session.run(`${base} RETURN count(DISTINCT doc) AS total`, params);
        const res = await session.run(
            `${base}
             WITH DISTINCT doc, emit, dest
             ORDER BY doc.dataEmissao IS NULL, doc.dataEmissao DESC, doc.chave DESC
             SKIP $skip LIMIT $limit
             RETURN doc, emit, dest, COUNT { (doc)-[:${RELS}]-(:Documento) } AS ligacoes`,
            { ...params, skip: neo4j.int((pag - 1) * tam), limit: neo4j.int(tam) },
        );
        return {
            itens: res.records.map((r) => ({
                ...resumoDoNo(r.get('doc') as NoNeo, r.get('emit') as NoNeo, r.get('dest') as NoNeo),
                ligacoes: num(r.get('ligacoes')),
            })),
            total: num(total.records[0]?.get('total')),
            pagina: pag,
            porPagina: tam,
        };
    } finally {
        await session.close();
    }
}

/** Detalhe de um documento com as ligações nos dois sentidos. Null se a chave não existe. */
export async function getDocumento(driver: Driver, chave: string): Promise<DocumentoDetalhe | null> {
    const session = driver.session();
    try {
        const res = await session.run(
            `MATCH (doc:Documento {chave: $chave})
             OPTIONAL MATCH (emit:Empresa)-[:EMITIU]->(doc)
             OPTIONAL MATCH (doc)-[:DESTINADA_A]->(dest:Empresa)
             OPTIONAL MATCH (doc)-[:TEM_RAW]->(raw:RawData)
             WITH doc, emit, dest, raw
             OPTIONAL MATCH (doc)-[r:${RELS}]-(outro:Documento)
             OPTIONAL MATCH (oe:Empresa)-[:EMITIU]->(outro)
             RETURN doc, emit, dest, raw.documentoJson AS conteudo,
                    collect(CASE WHEN r IS NULL THEN NULL ELSE {
                        tipo: type(r), saindo: startNode(r) = doc, outro: outro, emit: oe
                    } END) AS ligacoes`,
            { chave },
        );
        const r = res.records[0];
        if (!r) return null;
        const ligacoes = (
            r.get('ligacoes') as Array<{ tipo: string; saindo: boolean; outro: NoNeo; emit: NoNeo }>
        ).flatMap((l): LigacaoDetalhe[] => {
            const tipo = LIGACAO_POR_RELACAO[l.tipo];
            if (!tipo) return [];
            return [{ tipo, sentido: l.saindo ? 'saindo' : 'chegando', documento: resumoDoNo(l.outro, l.emit) }];
        });
        const conteudoRaw = r.get('conteudo') as unknown;
        let conteudo: DocumentoFiscal | undefined;
        if (typeof conteudoRaw === 'string') {
            try {
                const lido = JSON.parse(conteudoRaw) as Partial<DocumentoFiscal>;
                if (lido && typeof lido === 'object' && typeof lido.tipo === 'string') conteudo = lido as DocumentoFiscal;
            } catch {
                conteudo = undefined;
            }
        }
        return {
            ...resumoDoNo(r.get('doc') as NoNeo, r.get('emit') as NoNeo, r.get('dest') as NoNeo),
            ligacoes,
            ...(conteudo ? { conteudo } : {}),
        };
    } finally {
        await session.close();
    }
}

/**
 * Cadeia de um documento: tudo o que está ligado a ele, em qualquer sentido,
 * até `profundidade` passos (1 a 8). Null se a chave não existe.
 */
export async function getCadeiaDocumento(
    driver: Driver,
    chave: string,
    profundidade = PROFUNDIDADE_PADRAO,
): Promise<CadeiaDocumento | null> {
    const prof = Math.min(Math.max(1, Math.floor(profundidade)), PROFUNDIDADE_MAX);
    const session = driver.session();
    try {
        const res = await session.run(
            `MATCH (inicio:Documento {chave: $chave})
             OPTIONAL MATCH (inicio)-[:${RELS}*1..${prof}]-(outro:Documento)
             WITH inicio, collect(DISTINCT outro) AS outros
             WITH [inicio] + outros AS docs
             UNWIND docs AS doc
             OPTIONAL MATCH (emit:Empresa)-[:EMITIU]->(doc)
             WITH docs, collect({doc: doc, emit: emit}) AS nos
             UNWIND docs AS a
             OPTIONAL MATCH (a)-[r:${RELS}]->(b:Documento)
             WHERE b IN docs
             RETURN nos, collect(DISTINCT CASE WHEN r IS NULL THEN NULL ELSE
                 {origem: a.chave, destino: b.chave, tipo: type(r)} END) AS arestas`,
            { chave },
        );
        const r = res.records[0];
        if (!r) return null;
        const nos = (r.get('nos') as Array<{ doc: NoNeo; emit: NoNeo }>).map((n) => resumoDoNo(n.doc, n.emit));
        const arestas = (r.get('arestas') as Array<{ origem: string; destino: string; tipo: string }>).flatMap((a) => {
            const tipo = LIGACAO_POR_RELACAO[a.tipo];
            return tipo ? [{ origem: a.origem, destino: a.destino, tipo }] : [];
        });
        return { nos, arestas };
    } finally {
        await session.close();
    }
}

/**
 * Grafo para o explorador: os `limite` documentos importados mais recentes
 * (1 a 1000), os documentos ligados a eles (importados ou pendentes) e as
 * ligações entre todos esses. Mesmo recorte do grafoResumido do core.
 */
export async function getGrafoDocumentos(driver: Driver, limite = GRAFO_LIMITE_PADRAO): Promise<CadeiaDocumento> {
    const lim = Math.min(Math.max(1, Math.floor(limite)), GRAFO_LIMITE_MAX);
    const session = driver.session();
    try {
        const res = await session.run(
            `MATCH (doc:Documento)
             WHERE coalesce(doc.pendente, false) = false
             WITH doc ORDER BY doc.dataEmissao IS NULL, doc.dataEmissao DESC, doc.chave DESC LIMIT $limite
             WITH collect(doc) AS recentes
             UNWIND recentes AS r
             OPTIONAL MATCH (r)-[:${RELS}]-(vizinho:Documento)
             WITH recentes, collect(DISTINCT vizinho) AS vizinhos
             WITH recentes + [v IN vizinhos WHERE NOT v IN recentes] AS docs
             UNWIND docs AS doc
             OPTIONAL MATCH (emit:Empresa)-[:EMITIU]->(doc)
             WITH docs, collect({doc: doc, emit: emit}) AS nos
             UNWIND docs AS a
             OPTIONAL MATCH (a)-[rel:${RELS}]->(b:Documento)
             WHERE b IN docs
             RETURN nos, collect(DISTINCT CASE WHEN rel IS NULL THEN NULL ELSE
                 {origem: a.chave, destino: b.chave, tipo: type(rel)} END) AS arestas`,
            { limite: neo4j.int(lim) },
        );
        const r = res.records[0];
        if (!r) return { nos: [], arestas: [] };
        const nos = (r.get('nos') as Array<{ doc: NoNeo; emit: NoNeo }>).map((n) => resumoDoNo(n.doc, n.emit));
        const arestas = (r.get('arestas') as Array<{ origem: string; destino: string; tipo: string }>).flatMap((a) => {
            const tipo = LIGACAO_POR_RELACAO[a.tipo];
            return tipo ? [{ origem: a.origem, destino: a.destino, tipo }] : [];
        });
        return { nos, arestas };
    } finally {
        await session.close();
    }
}

/** Quantos documentos há de cada tipo, quantos estão pendentes e quantas ligações de cada tipo. */
export async function resumoDocumentos(driver: Driver): Promise<ResumoDocumentos> {
    const session = driver.session();
    try {
        const docs = await session.run(
            `MATCH (doc:Documento)
             RETURN doc.tipoDocumento AS tipo, coalesce(doc.pendente, false) AS pendente, count(*) AS n,
                    sum(coalesce(doc.valorTotal, 0)) AS valor`,
        );
        const rels = await session.run(
            `MATCH (:Documento)-[r:${RELS}]->(:Documento) RETURN type(r) AS rel, count(*) AS n`,
        );
        const porTipo = Object.fromEntries(TIPOS.map((t) => [t, 0])) as Record<TipoDocumento, number>;
        const valorPorTipo = Object.fromEntries(TIPOS.map((t) => [t, 0])) as Record<TipoDocumento, number>;
        let pendentes = 0;
        for (const rec of docs.records) {
            const n = num(rec.get('n'));
            if (rec.get('pendente') === true) {
                pendentes += n;
                continue;
            }
            const tipo = rec.get('tipo') as TipoDocumento | null;
            if (tipo && tipo in porTipo) {
                porTipo[tipo] += n;
                valorPorTipo[tipo] = Math.round((valorPorTipo[tipo] + num(rec.get('valor') ?? 0)) * 100) / 100;
            }
        }
        const ligacoes = Object.fromEntries(
            Object.keys(RELACAO_POR_LIGACAO).map((t) => [t, 0]),
        ) as Record<TipoLigacao, number>;
        for (const rec of rels.records) {
            const tipo = LIGACAO_POR_RELACAO[String(rec.get('rel'))];
            if (tipo) ligacoes[tipo] += num(rec.get('n'));
        }
        return { porTipo, valorPorTipo, pendentes, ligacoes };
    } finally {
        await session.close();
    }
}
