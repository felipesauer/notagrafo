import type { Driver } from 'neo4j-driver';

/**
 * Constraints de unicidade e índices do grafo (seção 3 do 01 schema dados.md).
 * Todos com IF NOT EXISTS — idempotentes, seguros para múltiplos containers.
 */
export const MIGRATIONS: readonly string[] = [
    // ── Constraints de unicidade ──────────────────────────────────
    'CREATE CONSTRAINT empresa_cnpj_unique IF NOT EXISTS FOR (e:Empresa) REQUIRE e.cnpj IS UNIQUE',
    'CREATE CONSTRAINT nf_chave_unique IF NOT EXISTS FOR (n:NotaFiscal) REQUIRE n.chaveAcesso IS UNIQUE',
    'CREATE CONSTRAINT produto_idUnico_unique IF NOT EXISTS FOR (p:Produto) REQUIRE p.idUnico IS UNIQUE',
    'CREATE CONSTRAINT cfop_codigo_unique IF NOT EXISTS FOR (c:CFOP) REQUIRE c.codigo IS UNIQUE',
    'CREATE CONSTRAINT ncm_codigo_unique IF NOT EXISTS FOR (n:NCM) REQUIRE n.codigo IS UNIQUE',
    // Documentos (NF-e, NFC-e, CT-e, MDF-e, NFS-e): identidade comum pela chave de acesso.
    'CREATE CONSTRAINT documento_chave_unique IF NOT EXISTS FOR (d:Documento) REQUIRE d.chave IS UNIQUE',
    // Alertas (EPIC-27): id único por alerta; fingerprint identifica o mesmo
    // alerta lógico entre reavaliações (upsert, sem duplicar).
    'CREATE CONSTRAINT alert_id_unique IF NOT EXISTS FOR (a:Alert) REQUIRE a.id IS UNIQUE',
    'CREATE CONSTRAINT alert_fingerprint_unique IF NOT EXISTS FOR (a:Alert) REQUIRE a.fingerprint IS UNIQUE',

    // ── Índices de texto completo para busca ──────────────────────
    'CREATE FULLTEXT INDEX empresa_search IF NOT EXISTS FOR (e:Empresa) ON EACH [e.cnpj, e.razaoSocial, e.nomeFantasia]',
    'CREATE FULLTEXT INDEX nf_search IF NOT EXISTS FOR (n:NotaFiscal) ON EACH [n.chaveAcesso, n.numero]',
    'CREATE FULLTEXT INDEX produto_search IF NOT EXISTS FOR (p:Produto) ON EACH [p.descricao, p.codigo, p.ean]',

    // ── Índices de range para filtros por data e valor ────────────
    'CREATE INDEX nf_dataEmissao IF NOT EXISTS FOR (n:NotaFiscal) ON (n.dataEmissao)',
    'CREATE INDEX nf_status IF NOT EXISTS FOR (n:NotaFiscal) ON (n.status)',
    'CREATE INDEX empresa_uf IF NOT EXISTS FOR (e:Empresa) ON (e.uf)',
    // valorTotal: filtro valorTotalMin/Max e ORDER BY na listagem (listInvoices).
    'CREATE INDEX nf_valorTotal IF NOT EXISTS FOR (n:NotaFiscal) ON (n.valorTotal)',
    // numero: filtro por igualdade na listagem (o fulltext nf_search não serve p/ '=').
    'CREATE INDEX nf_numero IF NOT EXISTS FOR (n:NotaFiscal) ON (n.numero)',
    // Nota: nf.finalidade NÃO ganha índice — o predicado F1
    // (coalesce(nf.finalidade,'') <> 'devolucao') usa função + negação, que o
    // planner não resolve por índice; um índice ali seria custo sem benefício.
    // Alertas: filtrar por lido/não-lido (badge) e ordenar por data.
    'CREATE INDEX alert_read IF NOT EXISTS FOR (a:Alert) ON (a.read)',
    'CREATE INDEX alert_createdAt IF NOT EXISTS FOR (a:Alert) ON (a.createdAt)',
    // Documentos: filtro por tipo e ordenação por data na listagem; busca por chave e número.
    'CREATE INDEX documento_tipo IF NOT EXISTS FOR (d:Documento) ON (d.tipoDocumento)',
    'CREATE INDEX documento_dataEmissao IF NOT EXISTS FOR (d:Documento) ON (d.dataEmissao)',
    'CREATE FULLTEXT INDEX documento_search IF NOT EXISTS FOR (d:Documento) ON EACH [d.chave, d.numero]',
];

/**
 * Ajustes de dados, rodados depois de MIGRATIONS. Cada um só toca o que ainda
 * não foi ajustado, então rodar de novo não muda nada.
 */
export const DATA_MIGRATIONS: readonly string[] = [
    // NF-e gravadas antes do suporte a vários documentos passam a ser também
    // :Documento (chave = chaveAcesso). Os stubs de DEVOLVE (sem status) viram
    // documentos pendentes.
    `MATCH (n:NotaFiscal) WHERE n.chave IS NULL AND n.chaveAcesso IS NOT NULL
     SET n:Documento,
         n.chave = n.chaveAcesso,
         n.tipoDocumento = coalesce(n.tipoDocumento, CASE substring(n.chaveAcesso, 20, 2) WHEN '65' THEN 'nfce' ELSE 'nfe' END),
         n.pendente = CASE WHEN n.status IS NULL THEN true ELSE null END`,
    // CT-e, MDF-e e NFS-e gravados com a data no fuso de quem emitiu passam a
    // guardá-la em dataEmissaoOriginal e a ter dataEmissao em UTC, no mesmo
    // formato da NF-e (toISOString), para a ordenação por data valer entre tipos.
    `MATCH (d:Documento)
     WHERE d.dataEmissao =~ '[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?[+-][0-9]{2}:[0-9]{2}'
     WITH d, datetime({epochMillis: datetime(d.dataEmissao).epochMillis}) AS u
     SET d.dataEmissaoOriginal = coalesce(d.dataEmissaoOriginal, d.dataEmissao),
         d.dataEmissao = toString(date(u)) + 'T' + right('0' + toString(u.hour), 2) + ':' +
             right('0' + toString(u.minute), 2) + ':' + right('0' + toString(u.second), 2) + '.' +
             right('00' + toString(u.millisecond), 3) + 'Z'`,
];

/**
 * Aplica todas as constraints e índices, e depois os ajustes de dados, no boot
 * da API e do worker.
 * Idempotente: rodar múltiplas vezes não gera erro.
 *
 * Faz retry com backoff: no boot (API/worker/seed) o Neo4j pode ainda não aceitar
 * conexões de aplicação mesmo já tendo passado o healthcheck — em vez de derrubar
 * o processo na 1ª falha, tenta algumas vezes antes de desistir. `attempts` e
 * `delayMs` são parametrizáveis (testes usam valores baixos).
 */
export async function runMigrations(
    driver: Driver,
    opts: { attempts?: number; delayMs?: number } = {},
): Promise<void> {
    const attempts = opts.attempts ?? 10;
    const delayMs = opts.delayMs ?? 3000;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        const session = driver.session();
        try {
            for (const stmt of [...MIGRATIONS, ...DATA_MIGRATIONS]) {
                await session.run(stmt);
            }
            return; // sucesso
        } catch (err) {
            if (attempt === attempts) throw err; // esgotou — propaga o erro real
            // eslint-disable-next-line no-console
            console.warn(`[migrations] tentativa ${attempt}/${attempts} falhou; retry em ${delayMs}ms…`);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        } finally {
            await session.close();
        }
    }
}
