import type { FastifyInstance } from 'fastify';
import type { Driver } from 'neo4j-driver';
import {
    listDocumentos,
    getDocumento,
    getCadeiaDocumento,
    getGrafoDocumentos,
    resumoDocumentos,
    GRAFO_LIMITE_MAX,
    POR_PAGINA_MAX,
    PROFUNDIDADE_MAX,
    type DocumentoFiltros,
} from '@notagrafo/graph';
import { TIPOS_DOCUMENTO, type TipoDocumento } from '@notagrafo/core';
import { ApiError } from '../errors.js';

const chaveParams = {
    type: 'object',
    properties: { chave: { type: 'string', pattern: '^[0-9]{44}$|^[0-9]{50}$' } },
    required: ['chave'],
} as const;

interface ListaQuery {
    tipo?: TipoDocumento;
    busca?: string;
    pagina?: number;
    porPagina?: number;
    incluirPendentes?: boolean;
}

/**
 * Rotas dos documentos fiscais de qualquer tipo (NF-e, NFC-e, CT-e, MDF-e e
 * NFS-e) e das ligações entre eles. As rotas /nf continuam para o detalhe
 * fiscal completo da NF-e (itens, impostos).
 */
export async function documentoRoutes(app: FastifyInstance, driver: Driver): Promise<void> {
    // GET /documentos: lista paginada com filtro por tipo e busca por chave ou número
    app.get<{ Querystring: ListaQuery }>(
        '/documentos',
        {
            preHandler: app.authenticate,
            schema: {
                tags: ['documentos'],
                summary: 'Lista os documentos fiscais de todos os tipos',
                querystring: {
                    type: 'object',
                    properties: {
                        tipo: { type: 'string', enum: [...TIPOS_DOCUMENTO] },
                        busca: { type: 'string', maxLength: 60 },
                        pagina: { type: 'integer', minimum: 1, default: 1 },
                        porPagina: { type: 'integer', minimum: 1, maximum: POR_PAGINA_MAX },
                        incluirPendentes: { type: 'boolean', default: false },
                    },
                },
                security: [{ bearerAuth: [] }],
            },
        },
        async (request) => {
            const { tipo, busca, pagina, porPagina, incluirPendentes } = request.query;
            const filtros: DocumentoFiltros = {
                ...(tipo ? { tipo } : {}),
                ...(busca?.trim() ? { busca: busca.trim() } : {}),
                ...(incluirPendentes ? { incluirPendentes } : {}),
            };
            return listDocumentos(driver, filtros, pagina ?? 1, porPagina);
        },
    );

    // GET /documentos/resumo: quantos documentos de cada tipo e quantas ligações
    app.get(
        '/documentos/resumo',
        {
            preHandler: app.authenticate,
            schema: { tags: ['documentos'], summary: 'Totais por tipo de documento e de ligação', security: [{ bearerAuth: [] }] },
        },
        async () => resumoDocumentos(driver),
    );

    // GET /documentos/grafo: o grafo dos documentos mais recentes, para o explorador
    app.get<{ Querystring: { limite?: number } }>(
        '/documentos/grafo',
        {
            preHandler: app.authenticate,
            schema: {
                tags: ['documentos'],
                summary: 'Grafo dos documentos mais recentes e das ligações entre eles',
                querystring: {
                    type: 'object',
                    properties: { limite: { type: 'integer', minimum: 1, maximum: GRAFO_LIMITE_MAX } },
                },
                security: [{ bearerAuth: [] }],
            },
        },
        async (request) => getGrafoDocumentos(driver, request.query.limite),
    );

    // GET /documentos/:chave: o documento com as ligações nos dois sentidos
    app.get<{ Params: { chave: string } }>(
        '/documentos/:chave',
        {
            preHandler: app.authenticate,
            schema: { tags: ['documentos'], summary: 'Detalhe de um documento e suas ligações', params: chaveParams, security: [{ bearerAuth: [] }] },
        },
        async (request) => {
            const doc = await getDocumento(driver, request.params.chave);
            if (!doc) throw ApiError.notFound('DOCUMENTO_NOT_FOUND', 'Documento não encontrado.');
            return doc;
        },
    );

    // GET /documentos/:chave/cadeia: todos os documentos ligados até a profundidade pedida
    app.get<{ Params: { chave: string }; Querystring: { profundidade?: number } }>(
        '/documentos/:chave/cadeia',
        {
            preHandler: app.authenticate,
            schema: {
                tags: ['documentos'],
                summary: 'Cadeia de documentos ligados (CT-e, MDF-e, devoluções…)',
                params: chaveParams,
                querystring: {
                    type: 'object',
                    properties: { profundidade: { type: 'integer', minimum: 1, maximum: PROFUNDIDADE_MAX } },
                },
                security: [{ bearerAuth: [] }],
            },
        },
        async (request) => {
            const cadeia = await getCadeiaDocumento(driver, request.params.chave, request.query.profundidade);
            if (!cadeia) throw ApiError.notFound('DOCUMENTO_NOT_FOUND', 'Documento não encontrado.');
            return cadeia;
        },
    );
}
