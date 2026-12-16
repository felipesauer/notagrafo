import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Neo4jContainer, type StartedNeo4jContainer } from '@testcontainers/neo4j';
import neo4j, { type Driver } from 'neo4j-driver';
import { lerDocumento, parseNFe, type RawDataNode } from '@notagrafo/core';
import { runMigrations } from './migrations.js';
import { mergeInvoice } from './nf.repository.js';
import { mergeDocumento } from './documento.repository.js';
import {
    getCadeiaDocumento,
    getDocumento,
    getGrafoDocumentos,
    listDocumentos,
    resumoDocumentos,
} from './queries/documento.queries.js';
import { getInvoice } from './queries/nf.queries.js';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'core', 'src', '__fixtures__', 'documentos');

const K = {
    nfe1042: '51261212345678000195550010000010421104200015',
    nfe1043: '51261212345678000195550010000010431104300017',
    nfe1088: '51261245678912000155550010000010881108800016',
    nfce: '51261256789123000108650010000204171204170013',
    cte: '51261223456789000195570010000000031300000010',
    mdfe: '51261223456789000195580010000000511510000017',
    nfse: '51034031234567891000184000000000012326129876543210',
};

let container: StartedNeo4jContainer;
let driver: Driver;

beforeAll(async () => {
    container = await new Neo4jContainer('neo4j:5-community').withPassword('testpassword').start();
    driver = neo4j.driver(container.getBoltUri(), neo4j.auth.basic(container.getUsername(), container.getPassword()));
    await runMigrations(driver);
}, 120_000);

afterAll(async () => {
    await driver?.close();
    await container?.stop();
});

beforeEach(async () => {
    await consulta('MATCH (n) DETACH DELETE n');
});

async function consulta(cypher: string, params: Record<string, unknown> = {}): Promise<Array<Record<string, unknown>>> {
    const session = driver.session();
    try {
        const res = await session.run(cypher, params);
        return res.records.map((r) => r.toObject() as Record<string, unknown>);
    } finally {
        await session.close();
    }
}

async function contar(cypher: string, params: Record<string, unknown> = {}): Promise<number> {
    const [linha] = await consulta(cypher, params);
    const n = linha?.n;
    return neo4j.isInt(n) ? n.toNumber() : Number(n);
}

/** Importa uma fixture pelo mesmo caminho do worker: NF-e/NFC-e via mergeInvoice, o resto via mergeDocumento. */
async function importar(arquivo: string): Promise<void> {
    const xml = readFileSync(join(DOCS, arquivo), 'utf8');
    const documento = lerDocumento(xml);
    const raw: RawDataNode = {
        xmlGzip: gzipSync(Buffer.from(xml)),
        jsonCompleto: JSON.stringify(documento),
        documentoJson: JSON.stringify(documento),
        checksum: 'c',
        tamanhoBytes: xml.length,
        versaoSchema: '4.00',
    };
    if (documento.tipo === 'nfe' || documento.tipo === 'nfce') {
        await mergeInvoice(driver, { ...parseNFe(xml, new Date('2026-12-16T12:00:00Z')), raw, documento });
    } else {
        await mergeDocumento(driver, { documento, raw });
    }
}

const TODOS = [
    // ordem "errada" de propósito: quem cita chega antes de quem é citado
    'mdfe-51-viagem.xml',
    'cte-3-transporte.xml',
    'nfe-1088-devolucao.xml',
    'nfe-1042-venda.xml',
    'nfe-1043-venda.xml',
    'nfce-20417-consumidor.xml',
    'nfse-123-servico.xml',
];

describe('documentos e ligações no grafo (integration, Neo4j real)', () => {
    it('importa os cinco tipos em qualquer ordem, sem duplicar nós', async () => {
        for (const f of TODOS) await importar(f);

        expect(await contar('MATCH (d:Documento) RETURN count(d) AS n')).toBe(7);
        expect(await contar('MATCH (d:Documento) WHERE d.pendente IS NOT NULL RETURN count(d) AS n')).toBe(0);
        expect(await contar('MATCH (d:Documento:NotaFiscal:NFe) RETURN count(d) AS n')).toBe(3);
        expect(await contar('MATCH (d:Documento:NotaFiscal:NFCe) RETURN count(d) AS n')).toBe(1);
        expect(await contar('MATCH (d:Documento:CTe) RETURN count(d) AS n')).toBe(1);
        expect(await contar('MATCH (d:Documento:MDFe) RETURN count(d) AS n')).toBe(1);
        expect(await contar('MATCH (d:Documento:NFSe) RETURN count(d) AS n')).toBe(1);
        expect(await contar('MATCH (n:NotaFiscal {chaveAcesso: $c}) RETURN count(n) AS n', { c: K.nfe1042 })).toBe(1);

        const resumo = await resumoDocumentos(driver);
        expect(resumo.porTipo).toEqual({ nfe: 3, nfce: 1, cte: 1, mdfe: 1, nfse: 1 });
        expect(resumo.valorPorTipo).toEqual({ nfe: 18600, nfce: 41.3, cte: 1250, mdfe: 17700, nfse: 2500 });
        expect(resumo.pendentes).toBe(0);
        expect(resumo.ligacoes).toMatchObject({ transporta: 2, manifesta: 1, devolve: 1 });

        // a NF-e que chegou depois de virar pendente continua funcionando nas consultas de NF
        const nf = await getInvoice(driver, K.nfe1042);
        expect(nf).not.toBeNull();
    });

    it('documento citado e ainda não importado fica pendente e some da lista', async () => {
        await importar('mdfe-51-viagem.xml');

        const cte = await getDocumento(driver, K.cte);
        expect(cte).toMatchObject({ chave: K.cte, tipo: 'cte', pendente: true });
        expect(cte!.ligacoes).toEqual([{ tipo: 'manifesta', sentido: 'chegando', documento: expect.objectContaining({ chave: K.mdfe }) }]);

        const lista = await listDocumentos(driver);
        expect(lista.itens.map((d) => d.chave)).toEqual([K.mdfe]);
        expect((await listDocumentos(driver, { incluirPendentes: true })).total).toBe(2);
        expect((await resumoDocumentos(driver)).pendentes).toBe(1);

        // quando o CT-e chega, o mesmo nó é completado
        await importar('cte-3-transporte.xml');
        expect((await getDocumento(driver, K.cte))!.pendente).toBe(false);
        expect(await contar('MATCH (d:Documento {chave: $c}) RETURN count(d) AS n', { c: K.cte })).toBe(1);
    });

    it('detalhe do CT-e traz as ligações nos dois sentidos e o conteúdo', async () => {
        for (const f of TODOS) await importar(f);
        const cte = await getDocumento(driver, K.cte);
        expect(cte!.emitente?.cnpj).toBe('23456789000195');
        expect(cte!.conteudo?.tipo).toBe('cte');
        const resumo = cte!.ligacoes.map((l) => `${l.tipo}:${l.sentido}:${l.documento.chave}`).sort();
        expect(resumo).toEqual([`manifesta:chegando:${K.mdfe}`, `transporta:saindo:${K.nfe1042}`, `transporta:saindo:${K.nfe1043}`].sort());
    });

    it('a cadeia do MDF-e chega até a devolução e respeita a profundidade', async () => {
        for (const f of TODOS) await importar(f);

        const completa = await getCadeiaDocumento(driver, K.mdfe, 4);
        expect(completa!.nos.map((n) => n.chave).sort()).toEqual([K.mdfe, K.cte, K.nfe1042, K.nfe1043, K.nfe1088].sort());
        expect(completa!.arestas).toHaveLength(4);
        expect(completa!.arestas).toContainEqual({ origem: K.nfe1088, destino: K.nfe1042, tipo: 'devolve' });

        const curta = await getCadeiaDocumento(driver, K.mdfe, 1);
        expect(curta!.nos.map((n) => n.chave).sort()).toEqual([K.mdfe, K.cte].sort());
        expect(curta!.arestas).toEqual([{ origem: K.mdfe, destino: K.cte, tipo: 'manifesta' }]);

        const sozinha = await getCadeiaDocumento(driver, K.nfse);
        expect(sozinha).toEqual({ nos: [expect.objectContaining({ chave: K.nfse })], arestas: [] });
        expect(await getCadeiaDocumento(driver, '0'.repeat(44))).toBeNull();
    });

    it('o grafo do explorador pega os mais recentes e completa com os ligados', async () => {
        for (const f of TODOS) await importar(f);
        const tudo = await getGrafoDocumentos(driver);
        expect(tudo.nos).toHaveLength(7);
        expect(tudo.arestas).toHaveLength(4);

        // os 4 mais recentes: NFS-e, NFC-e, NF-e 1088 e MDF-e; a 1088 puxa a 1042 e o MDF-e puxa o CT-e
        const recorte = await getGrafoDocumentos(driver, 4);
        expect(recorte.nos.map((n) => n.chave).sort()).toEqual(
            [K.nfse, K.nfce, K.nfe1088, K.mdfe, K.nfe1042, K.cte].sort(),
        );
        expect(recorte.arestas).toHaveLength(3);
        expect(recorte.nos.find((n) => n.chave === K.cte)?.emitente?.cnpj).toBe('23456789000195');
    });

    it('o grafo do explorador inclui a chave pendente citada', async () => {
        await importar('mdfe-51-viagem.xml');
        const g = await getGrafoDocumentos(driver);
        expect(g.nos.map((n) => [n.chave, n.pendente]).sort()).toEqual([[K.cte, true], [K.mdfe, false]].sort());
        expect(g.arestas).toEqual([{ origem: K.mdfe, destino: K.cte, tipo: 'manifesta' }]);
    });

    it('reimportar não duplica arestas nem eventos', async () => {
        await importar('cte-3-transporte.xml');
        await importar('cte-3-transporte.xml');
        expect(await contar('MATCH (:CTe)-[r:TRANSPORTA]->() RETURN count(r) AS n')).toBe(2);
        expect(await contar("MATCH (:CTe)-[:TEM_EVENTO]->(e:Evento {tipo: 'importada'}) RETURN count(e) AS n")).toBe(1);
        expect(await contar('MATCH (:CTe)-[:TEM_RAW]->(r:RawData) RETURN count(r) AS n')).toBe(1);
    });

    it('lista filtra por tipo e busca pelo nome da empresa', async () => {
        for (const f of TODOS) await importar(f);
        expect((await listDocumentos(driver, { tipo: 'nfe' })).total).toBe(3);
        const agro = await listDocumentos(driver, { busca: 'agro sementes' });
        expect(agro.total).toBeGreaterThan(0);
        expect(agro.itens.every((d) => [d.emitente?.razaoSocial, d.destinatario?.razaoSocial].some((n) => /agro sementes/i.test(n ?? '')))).toBe(true);
        expect((await listDocumentos(driver, { busca: K.nfse.slice(0, 20) })).itens.map((d) => d.chave)).toEqual([K.nfse]);
    });

    it('migração de dados: NF antiga ganha :Documento e chave, stub antigo vira pendente', async () => {
        await consulta(
            `CREATE (:NotaFiscal {chaveAcesso: $nf, status: 'autorizada'})
             CREATE (:NotaFiscal {chaveAcesso: $stub})
             CREATE (:NotaFiscal {chaveAcesso: $nfce, status: 'autorizada'})`,
            { nf: K.nfe1042, stub: K.nfe1043, nfce: K.nfce },
        );
        await runMigrations(driver);

        const linhas = await consulta(
            `MATCH (n:Documento) RETURN n.chave AS chave, n.tipoDocumento AS tipo, n.pendente AS pendente ORDER BY chave`,
        );
        expect(linhas).toEqual(
            [
                { chave: K.nfe1042, tipo: 'nfe', pendente: null },
                { chave: K.nfe1043, tipo: 'nfe', pendente: true },
                { chave: K.nfce, tipo: 'nfce', pendente: null },
            ].sort((a, b) => a.chave.localeCompare(b.chave)),
        );

        // o stub antigo é completado pela importação, sem violar as constraints
        await importar('nfe-1043-venda.xml');
        expect(await contar('MATCH (n:NotaFiscal {chaveAcesso: $c}) RETURN count(n) AS n', { c: K.nfe1043 })).toBe(1);
        expect((await getDocumento(driver, K.nfe1043))!.pendente).toBe(false);
    });

    it('migração de dados: data com fuso vira UTC e a original fica guardada', async () => {
        await consulta(
            `CREATE (:Documento {chave: 'a', tipoDocumento: 'cte', dataEmissao: '2026-12-01T22:00:00-04:00'})
             CREATE (:Documento {chave: 'b', tipoDocumento: 'mdfe', dataEmissao: '2026-12-01T23:05:07.25-03:00'})
             CREATE (:Documento {chave: 'c', tipoDocumento: 'nfe', dataEmissao: '2026-12-01T12:00:00.000Z'})
             CREATE (:Documento {chave: 'd', tipoDocumento: 'nfse', dataEmissao: 'ontem'})`,
        );
        await runMigrations(driver);
        // de novo: não muda nada
        await runMigrations(driver);

        const linhas = await consulta(
            `MATCH (n:Documento) WHERE n.chave IN ['a', 'b', 'c', 'd']
             RETURN n.chave AS chave, n.dataEmissao AS utc, n.dataEmissaoOriginal AS original ORDER BY chave`,
        );
        expect(linhas).toEqual([
            { chave: 'a', utc: '2026-12-02T02:00:00.000Z', original: '2026-12-01T22:00:00-04:00' },
            { chave: 'b', utc: '2026-12-02T02:05:07.250Z', original: '2026-12-01T23:05:07.25-03:00' },
            { chave: 'c', utc: '2026-12-01T12:00:00.000Z', original: null },
            { chave: 'd', utc: 'ontem', original: null },
        ]);
    });
});
