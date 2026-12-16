import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Driver } from 'neo4j-driver';
import { getDriver, runMigrations } from '@notagrafo/graph';
import { processDocumento } from '../jobs/process-documento.job.js';
import { createXmlStorage } from '../storage/factory.js';
import type { XmlStorage } from '../storage/xml.storage.js';
import { generateCTe, generateMDFe, type GeneratedCTe } from './documentos.generator.js';
import { generateNFe, makeRng, type GeneratedNFe } from './generator.js';

/** Cria (idempotente) o usuário de demonstração usado no login do profile demo. */
async function createDemoUser(driver: Driver): Promise<void> {
    const email = process.env.DEMO_USER_EMAIL ?? 'demo@notagrafo.local';
    const password = process.env.DEMO_USER_SENHA ?? 'demo1234';
    const senhaHash = await bcrypt.hash(password, 10);
    const session = driver.session();
    try {
        await session.run(
            `MERGE (u:Usuario {email: $email})
             ON CREATE SET u.id = $id, u.nome = $nome, u.senhaHash = $senhaHash, u.criadoEm = $criadoEm`,
            { email, id: randomUUID(), nome: 'Demo', senhaHash, criadoEm: new Date().toISOString() },
        );
    } finally {
        await session.close();
    }
}

export interface SeedOptions {
    /** Quantidade de NF-e. CT-e e MDF-e vêm a mais, ligados a elas. */
    count: number;
    seed?: number;
    /** Gera CT-e e MDF-e ligados às vendas (padrão true). */
    transportes?: boolean;
}

/** A cada quantas vendas sai um CT-e, e a cada quantos CT-e sai um MDF-e. */
export const VENDAS_POR_CTE = 3;
export const CTES_POR_MDFE = 2;

/** Dependências injetáveis (testes). Em produção, derivadas do ambiente. */
export interface SeedDeps {
    driver?: Driver;
    storage?: XmlStorage;
    processFn?: (data: { xml: string; origem?: string }, deps: { driver: Driver; storage: XmlStorage }) => Promise<unknown>;
}

export interface SeedResult {
    /** Total de documentos gerados (NF-e, CT-e e MDF-e). */
    geradas: number;
    /** Documentos gerados por tipo. */
    porTipo: { nfe: number; cte: number; mdfe: number };
    processadas: number;
    falhas: number;
    /** Mensagem do primeiro erro observado (null se não houve falha). */
    primeiroErro: string | null;
    /** Contagem de falhas agrupada por nome do erro (ex.: { Error: 3 }). */
    errosPorTipo: Record<string, number>;
}

/**
 * Gera `count` NF-e fictícias e as processa pelo pipeline normal (validação XSD,
 * leitura, grafo e storage). A cada sete notas sai uma devolução. A cada três
 * vendas sai um CT-e com a primeira delas e as outras do mesmo remetente e
 * destinatário; as demais ficam sem transporte, como uma venda que o cliente
 * retira. A cada dois CT-e sai um MDF-e que os manifesta. Assim o grafo da demo
 * tem cadeias venda, transporte e viagem. Reproduzível pelo `seed`.
 */
export async function runSeed(opts: SeedOptions, deps: SeedDeps = {}): Promise<SeedResult> {
    const rng = makeRng(opts.seed ?? 42);
    const driver = deps.driver ?? getDriver();
    const storage = deps.storage ?? createXmlStorage();
    const processFn = deps.processFn ?? processDocumento;
    const transportes = opts.transportes ?? true;
    await runMigrations(driver);

    // Usuário de demonstração para o login (e2e / exploração do profile demo).
    // MERGE por e-mail → idempotente. Senha via bcrypt; não importa a API (evita ciclo).
    await createDemoUser(driver);

    let processadas = 0;
    let falhas = 0;
    let primeiroErro: string | null = null;
    const errosPorTipo: Record<string, number> = {};
    const porTipo = { nfe: 0, cte: 0, mdfe: 0 };

    const processar = async (xml: string, rotulo: string): Promise<void> => {
        try {
            await processFn({ xml, origem: 'demo-seed' }, { driver, storage });
            processadas++;
        } catch (err) {
            falhas++;
            const e = err as Error;
            const tipo = e?.name ?? 'Error';
            errosPorTipo[tipo] = (errosPorTipo[tipo] ?? 0) + 1;
            if (primeiroErro === null) {
                primeiroErro = e?.message ?? String(err);
                // Loga o primeiro erro com stack para diagnóstico (não engole).
                // eslint-disable-next-line no-console
                console.error(`[seed] falha em ${rotulo}:`, err);
            }
        }
    };

    // Chaves de vendas já emitidas, alvo das devoluções (aresta DEVOLVE).
    const chavesVenda: string[] = [];
    // Vendas da rodada atual (até três) e CT-e ainda sem manifesto.
    let semTransporte: GeneratedNFe[] = [];
    let semManifesto: GeneratedCTe[] = [];
    for (let i = 1; i <= opts.count; i++) {
        // A cada 7 notas (a partir da 8ª), emite uma devolução de uma venda anterior.
        const ehDevolucao = i > 7 && i % 7 === 0 && chavesVenda.length > 0;
        const ref = ehDevolucao ? chavesVenda[Math.floor(rng() * chavesVenda.length)]! : undefined;
        const nota = generateNFe(i, rng, ref ? { devolucaoRef: ref } : {});
        porTipo.nfe++;
        await processar(nota.xml, `NF-e #${i}`);
        if (ehDevolucao || !transportes) {
            if (!ehDevolucao) chavesVenda.push(nota.chaveAcesso);
            continue;
        }
        chavesVenda.push(nota.chaveAcesso);
        semTransporte.push(nota);

        // O CT-e leva as vendas do mesmo remetente e destinatário da primeira; as outras
        // ficam sem transporte (retiradas pelo cliente) e a próxima rodada começa do zero.
        if (semTransporte.length >= VENDAS_POR_CTE) {
            const primeira = semTransporte[0]!;
            const carga = semTransporte.filter(
                (n) => n.emitente.cnpj === primeira.emitente.cnpj && n.destinatario.cnpj === primeira.destinatario.cnpj,
            );
            semTransporte = [];
            porTipo.cte++;
            const cte = generateCTe(porTipo.cte, rng, carga);
            await processar(cte.xml, `CT-e #${porTipo.cte}`);
            semManifesto.push(cte);

            // O MDF-e leva os CT-e da mesma transportadora do primeiro.
            if (semManifesto.length >= CTES_POR_MDFE) {
                const transportadora = semManifesto[0]!.emitente.cnpj;
                const viagem = semManifesto.filter((c) => c.emitente.cnpj === transportadora);
                semManifesto = semManifesto.filter((c) => c.emitente.cnpj !== transportadora);
                porTipo.mdfe++;
                const mdfe = generateMDFe(porTipo.mdfe, rng, viagem);
                await processar(mdfe.xml, `MDF-e #${porTipo.mdfe}`);
            }
        }
    }

    const geradas = porTipo.nfe + porTipo.cte + porTipo.mdfe;
    return { geradas, porTipo, processadas, falhas, primeiroErro, errosPorTipo };
}

// Entry point do serviço `seed` (profile demo). Roda uma vez e encerra.
if (process.argv[1] && /seed[/\\]index\.(js|ts)$/.test(process.argv[1])) {
    if (process.env.DEMO !== 'true') {
        // eslint-disable-next-line no-console
        console.error('[seed] DEMO != true — nada a fazer.');
        process.exit(0);
    }
    const count = Number(process.env.DEMO_NF_COUNT ?? '500');
    runSeed({ count })
        .then((r) => {
            // eslint-disable-next-line no-console
            console.warn(
                `[seed] ${r.processadas}/${r.geradas} documentos processados (${r.porTipo.nfe} NF-e, ${r.porTipo.cte} CT-e, ${r.porTipo.mdfe} MDF-e; ${r.falhas} falhas).`,
            );
            if (r.falhas > 0) {
                const resumo = Object.entries(r.errosPorTipo)
                    .map(([tipo, n]) => `${tipo}: ${n}`)
                    .join(', ');
                // eslint-disable-next-line no-console
                console.error(`[seed] falhas por tipo → ${resumo}. Primeiro erro: ${r.primeiroErro}`);
            }
            process.exit(r.falhas > 0 ? 1 : 0);
        })
        .catch((err) => {
            // eslint-disable-next-line no-console
            console.error('[seed] erro:', err);
            process.exit(1);
        });
}
