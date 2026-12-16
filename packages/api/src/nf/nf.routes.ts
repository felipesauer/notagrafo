import type { FastifyInstance } from 'fastify';
import type { Driver } from 'neo4j-driver';
import type { Queue } from 'bullmq';
import {
    validateNFe,
    parseNFe,
    VersaoSchemaNaoSuportadaError,
    detectarTipo,
    lerDocumento,
    ROTULO_DOCUMENTO,
    type TipoDocumento,
} from '@notagrafo/core';
import {
    listInvoices,
    countInvoices,
    activeFilters,
    getInvoice,
    getDocumento,
    type NFFilters,
    type NFPageOptions,
} from '@notagrafo/graph';
import {
    enqueueNFe,
    enqueueDocumento,
    NotaFiscalDuplicadaError,
    DocumentoDuplicadoError,
    XmlMuitoGrandeError,
    type XmlStorage,
    type ProcessNFeJobData,
} from '@notagrafo/worker';
import { ApiError } from '../errors.js';
import { recordQuery } from './audit.hook.js';
import { extrairXmls } from './upload.utils.js';
import { formatInvoiceDetail } from './nf.detail.js';
import { nfListQuerySchema, nfUploadResponse, nfDetailResponse } from './nf.schemas.js';

export interface NFRouteDeps {
    driver: Driver;
    queue: Queue<ProcessNFeJobData>;
    storage: XmlStorage;
}

/** Prefixos de erro de NEGÓCIO seguros de expor (mensagem acionável ao usuário). */
const ERROS_NEGOCIO_SEGUROS = ['XmlMalformadoError', 'VersaoSchemaNaoSuportadaError', 'NFeParseError', 'DocumentoParseError'];

/** Um XML do upload já classificado, com a chave lida. */
interface XmlLido {
    nome: string;
    conteudo: string;
    tipo: TipoDocumento;
    chave: string;
}

/**
 * 409 de duplicata. NF-e e NFC-e mantêm o código DUPLICATE_NF de antes (o
 * dashboard já trata); os outros documentos usam DUPLICATE_DOCUMENT.
 */
function duplicado(ehNota: boolean, tipo: TipoDocumento, chave: string, motivo: string): ApiError {
    if (ehNota) {
        return new ApiError(409, 'DUPLICATE_NF', `NFe com chave de acesso ${chave} ${motivo}.`, [`chaveAcesso=${chave}`]);
    }
    return new ApiError(409, 'DUPLICATE_DOCUMENT', `${ROTULO_DOCUMENTO[tipo]} com chave ${chave} ${motivo}.`, [`chave=${chave}`, `tipo=${tipo}`]);
}

/** Mensagem do 202: mantém o texto antigo quando o lote só tem NF-e. */
export function mensagemDoLote(total: number, porTipo: Partial<Record<TipoDocumento, number>>): string {
    const tipos = Object.keys(porTipo) as TipoDocumento[];
    if (tipos.every((t) => t === 'nfe')) {
        return total === 1 ? 'NFe enfileirada para processamento.' : `${total} NFes enfileiradas para processamento.`;
    }
    if (total === 1) {
        const tipo = tipos[0]!;
        // CT-e e MDF-e são "o conhecimento", "o manifesto"; as notas são femininas
        const genero = tipo === 'cte' || tipo === 'mdfe' ? 'enfileirado' : 'enfileirada';
        return `${ROTULO_DOCUMENTO[tipo]} ${genero} para processamento.`;
    }
    return `${total} documentos enfileirados para processamento.`;
}

/**
 * Sanitiza o failedReason do job antes de devolvê-lo ao cliente: o texto cru do
 * BullMQ pode carregar detalhes internos (fragmentos de stack, infra). Só expomos
 * erros de negócio conhecidos (validação/parse da NF-e, úteis ao usuário); o resto
 * vira mensagem genérica e o detalhe fica no log do servidor (NOTA-205).
 */
function sanitizarErroJob(failedReason: string | undefined, request: { log: { warn: (o: unknown, m: string) => void } }): string {
    if (!failedReason) return 'Falha desconhecida no processamento.';
    if (ERROS_NEGOCIO_SEGUROS.some((nome) => failedReason.startsWith(nome))) {
        return failedReason;
    }
    request.log.warn({ failedReason }, 'job de NF-e falhou por erro interno');
    return 'Falha interna ao processar a NF-e. Consulte os logs do servidor.';
}

export async function nfRoutes(app: FastifyInstance, deps: NFRouteDeps): Promise<void> {
    const { driver, queue, storage } = deps;

    // POST /nf/upload: XML único ou ZIP com qualquer documento suportado; valida tudo antes de enfileirar.
    app.post(
        '/nf/upload',
        {
            preHandler: app.authenticate,
            schema: { tags: ['nf'], summary: 'Upload de documentos fiscais (XML ou ZIP): NF-e, NFC-e, CT-e, MDF-e e NFS-e', consumes: ['multipart/form-data'], security: [{ bearerAuth: [] }], response: { 202: nfUploadResponse } },
        },
        async (request, reply) => {
            const file = await request.file();
            if (!file) throw ApiError.badRequest('Campo "file" obrigatório (multipart).');
            const buffer = await file.toBuffer();
            const xmls = extrairXmls(buffer, file.filename);
            if (xmls.length === 0) throw ApiError.badRequest('Nenhum XML encontrado no upload.');

            // 1. Classifica e valida todos antes de enfileirar qualquer um. NF-e e
            // NFC-e passam pelo XSD; CT-e, MDF-e e NFS-e são lidos para o modelo
            // comum (falha de leitura vira 422). XML que nem dá para classificar
            // segue pelo caminho da NF-e, que já devolve o erro certo (XSD ou versão).
            const lidos: XmlLido[] = [];
            for (const x of xmls) {
                let tipo: TipoDocumento | undefined;
                let classificou = true;
                try {
                    tipo = detectarTipo(x.conteudo);
                } catch {
                    classificou = false;
                }
                if (classificou && tipo === undefined) {
                    throw ApiError.invalidXml(`O XML ${x.nome} não é NF-e, NFC-e, CT-e, MDF-e nem NFS-e nacional.`);
                }
                if (tipo === 'cte' || tipo === 'mdfe' || tipo === 'nfse') {
                    try {
                        lidos.push({ ...x, tipo, chave: lerDocumento(x.conteudo).chave });
                    } catch (err) {
                        throw ApiError.invalidXml(`O XML ${x.nome} não pôde ser lido como ${ROTULO_DOCUMENTO[tipo]}.`, [String((err as Error).message)]);
                    }
                    continue;
                }
                let res;
                try {
                    res = validateNFe(x.conteudo);
                } catch (err) {
                    if (err instanceof VersaoSchemaNaoSuportadaError) throw ApiError.unsupportedSchema(err.message);
                    throw ApiError.invalidXml(`Falha ao validar ${x.nome}.`, [String((err as Error).message)]);
                }
                if (!res.valid) {
                    throw ApiError.invalidXml(`O XML ${x.nome} não passou na validação do XSD NFe v${res.versao}.`, res.errors);
                }
                lidos.push({ ...x, tipo: tipo ?? 'nfe', chave: parseNFe(x.conteudo, new Date()).nota.chaveAcesso });
            }

            // 2. Atomicidade: detecta duplicata intra-lote e checa o grafo de TODOS
            // antes de enfileirar qualquer um, sem enfileiramento parcial em caso de
            // duplicata (achado #8 da auditoria). Documento só pendente (citado por
            // outro e ainda não importado) não conta como duplicata.
            const seen = new Set<string>();
            for (const x of lidos) {
                const ehNota = x.tipo === 'nfe' || x.tipo === 'nfce';
                if (seen.has(x.chave)) {
                    throw duplicado(ehNota, x.tipo, x.chave, 'aparece mais de uma vez no upload');
                }
                seen.add(x.chave);
                const existe = ehNota ? Boolean(await getInvoice(driver, x.chave)) : Boolean((await getDocumento(driver, x.chave))?.pendente === false);
                if (existe) throw duplicado(ehNota, x.tipo, x.chave, 'já foi processada');
            }

            // 3. Todos validados e sem duplicata: enfileira o lote inteiro.
            let primeiroJobId = '';
            let enfileiradas = 0;
            const porTipo: Partial<Record<TipoDocumento, number>> = {};
            for (const x of lidos) {
                const ehNota = x.tipo === 'nfe' || x.tipo === 'nfce';
                try {
                    const r = ehNota
                        ? await enqueueNFe(queue, driver, x.conteudo, { origem: file.filename })
                        : await enqueueDocumento(queue, driver, x.conteudo, { origem: file.filename });
                    primeiroJobId ||= r.jobId;
                    enfileiradas++;
                    porTipo[x.tipo] = (porTipo[x.tipo] ?? 0) + 1;
                } catch (err) {
                    if (err instanceof NotaFiscalDuplicadaError) {
                        // Corrida rara (duplicata entre a checagem e o enqueue): reporta 409.
                        throw duplicado(true, x.tipo, err.chaveAcesso, 'já foi processada');
                    }
                    if (err instanceof DocumentoDuplicadoError) {
                        throw duplicado(false, err.tipo, err.chave, 'já foi processada');
                    }
                    if (err instanceof XmlMuitoGrandeError) {
                        throw ApiError.payloadTooLarge(`O XML ${x.nome} excede o limite de tamanho.`, [`bytes=${err.bytes}`, `maxBytes=${err.maxBytes}`]);
                    }
                    throw err;
                }
            }

            reply.status(202).send({
                jobId: primeiroJobId,
                status: 'queued',
                arquivos: enfileiradas,
                porTipo,
                mensagem: mensagemDoLote(enfileiradas, porTipo),
            });
        },
    );

    // GET /nf/jobs/:jobId — status do job.
    app.get<{ Params: { jobId: string } }>(
        '/nf/jobs/:jobId',
        { preHandler: app.authenticate, schema: { tags: ['nf'], summary: 'Status de um job', params: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] }, security: [{ bearerAuth: [] }] } },
        async (request) => {
            const job = await queue.getJob(request.params.jobId);
            if (!job) throw ApiError.notFound('JOB_NOT_FOUND', 'Job não encontrado.');
            const state = await job.getState();
            const progresso = typeof job.progress === 'number' ? job.progress : 0;

            // Job com falha (DLQ): só erro + tentativas (contrato seção 3).
            if (state === 'failed') {
                return {
                    jobId: job.id,
                    status: 'failed',
                    erro: sanitizarErroJob(job.failedReason, request),
                    tentativas: job.attemptsMade,
                };
            }

            // Cada job processa exatamente 1 NFe (enqueueNFe enfileira 1 XML por job;
            // duplicatas são bloqueadas antes de enfileirar). Logo total = 1.
            const total = 1;

            // Concluído: inclui concluidoEm + resultado{processadas,duplicatas,erros}.
            if (state === 'completed') {
                return {
                    jobId: job.id,
                    status: 'completed',
                    progresso,
                    total,
                    ...(job.processedOn ? { iniciadoEm: new Date(job.processedOn).toISOString() } : {}),
                    ...(job.finishedOn ? { concluidoEm: new Date(job.finishedOn).toISOString() } : {}),
                    resultado: { processadas: 1, duplicatas: 0, erros: 0 },
                };
            }

            // Demais estados do BullMQ (waiting/active/delayed/paused/...) → 'processing'
            // no contrato §3, que só define processing | completed | failed.
            return {
                jobId: job.id,
                status: 'processing',
                progresso,
                total,
                ...(job.processedOn ? { iniciadoEm: new Date(job.processedOn).toISOString() } : {}),
            };
        },
    );

    // GET /nf — listagem com filtros + paginação cursor-based.
    app.get<{ Querystring: NFFilters & NFPageOptions }>(
        '/nf',
        { preHandler: app.authenticate, schema: { tags: ['nf'], summary: 'Lista NFes', querystring: nfListQuerySchema, security: [{ bearerAuth: [] }] } },
        async (request) => {
            const { cursor, limit, orderBy, order, ...filters } = request.query;
            const [page, total] = await Promise.all([
                listInvoices(driver, filters as NFFilters, {
                    ...(cursor ? { cursor } : {}),
                    ...(limit ? { limit: Number(limit) } : {}),
                    ...(orderBy ? { orderBy } : {}),
                    ...(order ? { order } : {}),
                }),
                countInvoices(driver, filters as NFFilters),
            ]);
            return {
                data: page.data,
                pagination: { nextCursor: page.nextCursor, limit: page.limit, hasMore: page.hasMore },
                meta: { total, filtrosAtivos: activeFilters(filters as NFFilters) },
            };
        },
    );

    // GET /nf/:chave — detalhe com itens; cria evento 'consultada' assíncrono.
    app.get<{ Params: { chave: string } }>(
        '/nf/:chave',
        { preHandler: app.authenticate, schema: { tags: ['nf'], summary: 'Detalhe de uma NFe', params: { type: 'object', properties: { chave: { type: 'string' } }, required: ['chave'] }, security: [{ bearerAuth: [] }], response: { 200: nfDetailResponse } },
        },
        async (request) => {
            const nf = await getInvoice(driver, request.params.chave);
            if (!nf) throw ApiError.notFound('NF_NOT_FOUND', 'NFe não encontrada.');
            recordQuery(driver, request.params.chave, { autor: request.user?.email, ipOrigem: request.ip }, (err) => request.log.warn({ err }, 'falha ao registrar evento consultada'));
            // Reformata para o contrato (.plan/02 §4): tributos por item, totais e cfop.
            return formatInvoiceDetail(nf);
        },
    );

    // GET /nf/:chave/xml — XML original do storage.
    app.get<{ Params: { chave: string } }>(
        '/nf/:chave/xml',
        { preHandler: app.authenticate, schema: { tags: ['nf'], summary: 'XML original da NFe', params: { type: 'object', properties: { chave: { type: 'string' } }, required: ['chave'] }, security: [{ bearerAuth: [] }] } },
        async (request, reply) => {
            if (!(await storage.exists(request.params.chave))) {
                throw ApiError.notFound('NF_NOT_FOUND', 'XML da NFe não encontrado.');
            }
            const xml = await storage.get(request.params.chave);
            reply.header('Content-Type', 'application/xml');
            return xml;
        },
    );

    // GET /nf/:chave/events — auditoria da NF.
    app.get<{ Params: { chave: string } }>(
        '/nf/:chave/events',
        { preHandler: app.authenticate, schema: { tags: ['nf'], summary: 'Eventos de auditoria da NFe', params: { type: 'object', properties: { chave: { type: 'string' } }, required: ['chave'] }, security: [{ bearerAuth: [] }] } },
        async (request) => {
            const session = driver.session();
            try {
                // MATCH na NF + OPTIONAL nos eventos: distingue "NF inexistente" (0 linhas)
                // de "NF sem eventos" (1 linha com ev = null).
                const res = await session.run(
                    `MATCH (nf:NotaFiscal {chaveAcesso: $chave})
                     OPTIONAL MATCH (nf)-[:TEM_EVENTO]->(ev:Evento)
                     RETURN ev.tipo AS tipo, toString(ev.timestamp) AS timestamp, ev.autor AS autor, ev.ipOrigem AS ipOrigem
                     ORDER BY ev.timestamp DESC`,
                    { chave: request.params.chave },
                );
                if (res.records.length === 0) {
                    throw ApiError.notFound('NF_NOT_FOUND', 'NFe não encontrada.');
                }
                return {
                    chaveAcesso: request.params.chave,
                    // Filtra a linha sentinela quando a NF existe mas não tem eventos (ev = null).
                    eventos: res.records
                        .filter((r) => r.get('tipo') !== null)
                        .map((r) => ({
                            tipo: r.get('tipo'),
                            // Neo4j datetime → ISO8601 com milissegundos (contrato §4).
                            timestamp: new Date(r.get('timestamp')).toISOString(),
                            autor: r.get('autor'),
                            ...(r.get('ipOrigem') ? { ipOrigem: r.get('ipOrigem') } : {}),
                        })),
                };
            } finally {
                await session.close();
            }
        },
    );
}
