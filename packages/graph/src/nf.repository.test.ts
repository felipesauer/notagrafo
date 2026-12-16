import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { lerDocumento, parseNFe, type RawDataNode } from '@notagrafo/core';
import { makeFakeDriver } from './__test-helpers__/fake-driver.js';
import { mergeInvoice, type InvoiceToPersist } from './nf.repository.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'core', 'src', '__fixtures__');

function payloadFrom(arquivo: string): InvoiceToPersist {
    const conteudo = readFileSync(join(FIXTURES, arquivo), 'utf8');
    const parsed = parseNFe(conteudo, new Date('2026-06-26T12:00:00Z'));
    const raw: RawDataNode = {
        xmlGzip: gzipSync(Buffer.from(conteudo)),
        jsonCompleto: JSON.stringify(parsed),
        checksum: createHash('sha256').update(conteudo).digest('hex'),
        tamanhoBytes: Buffer.byteLength(conteudo),
        versaoSchema: '4.00',
    };
    return { ...parsed, raw };
}

function payload(): InvoiceToPersist {
    return payloadFrom('nfe-valida-v4.00.xml');
}

describe('mergeInvoice (unit, driver fake)', () => {
    it('grava emitente, NF, raw, relações, itens e evento numa transação', async () => {
        const fake = makeFakeDriver(() => []);
        const { driver, runs } = fake;
        const dados = payload();
        await mergeInvoice(driver, dados);

        const cyphers = runs.map((r) => r.cypher).join('\n---\n');
        // sequência essencial do padrão MERGE (01 schema dados §4)
        expect(cyphers).toContain('MERGE (emit:Empresa {cnpj: $cnpj})');
        expect(cyphers).toContain('MERGE (nf:Documento {chave: $chave})');
        expect(cyphers).toContain('SET nf:NotaFiscal:NFe');
        expect(cyphers).toContain('MERGE (nf)-[:TEM_RAW]->(raw:RawData)');
        expect(cyphers).toContain('MERGE (emit)-[:EMITIU]->(nf)');
        expect(cyphers).toContain("CREATE (ev:Evento {tipo: 'importada'");
        // pelo menos um item gravado (CONTÉM)
        expect(cyphers).toContain('MERGE (nf)-[c:CONTÉM {numeroItem: $numeroItem}]->(prod)');
        // datas serializadas como ISO string (não Date) no SET da NF
        const setNF = runs.find((r) => r.cypher.includes('MERGE (nf:Documento'))!;
        expect((setNF.params.dados as { dataEmissao: unknown }).dataEmissao).toEqual(expect.any(String));
        // a sessão foi fechada
        expect(fake.sessionsClosed).toBe(1);
    });

    it('guarda a data como veio no XML quando recebe o documento do modelo comum', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        const dados = payload();
        const xml = readFileSync(join(FIXTURES, 'nfe-valida-v4.00.xml'), 'utf8');
        const documento = lerDocumento(xml);
        await mergeInvoice(driver, { ...dados, documento });
        const setNF = runs.find((r) => r.cypher.includes('MERGE (nf:Documento'))!;
        const gravados = setNF.params.dados as { dataEmissao: string; dataEmissaoOriginal?: string };
        expect(gravados.dataEmissaoOriginal).toBe(documento.dataEmissao);
        expect(gravados.dataEmissao).toBe(new Date(documento.dataEmissao).toISOString());

        // sem o documento, nada muda no que era gravado
        const semDoc = makeFakeDriver(() => []);
        await mergeInvoice(semDoc.driver, dados);
        const antigo = semDoc.runs.find((r) => r.cypher.includes('MERGE (nf:Documento'))!;
        expect(antigo.params.dados).not.toHaveProperty('dataEmissaoOriginal');
    });

    it('grava destinatário e a relação DESTINADA_A quando presente', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        const dados = payload();
        expect(dados.destinatario).toBeTruthy(); // a fixture tem destinatário
        await mergeInvoice(driver, dados);
        const cyphers = runs.map((r) => r.cypher).join('\n');
        expect(cyphers).toContain('MERGE (dest:Empresa {cnpj: $cnpj})');
        expect(cyphers).toContain('MERGE (nf)-[:DESTINADA_A]->(dest)');
    });

    it('sem destinatário não emite as queries de destinatário', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        const dados = payload();
        delete (dados as { destinatario?: unknown }).destinatario;
        await mergeInvoice(driver, dados);
        const cyphers = runs.map((r) => r.cypher).join('\n');
        expect(cyphers).not.toContain('DESTINADA_A');
    });

    it('enriquece NCM e CFOP com o catálogo (SET incondicional)', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await mergeInvoice(driver, payload());
        const itemRun = runs.find((r) => r.cypher.includes('MERGE (ncm:NCM'))!;
        // SET incondicional (aplica catálogo até em nó pré-existente)
        expect(itemRun.cypher).toContain('MERGE (ncm:NCM {codigo: $codigoNcm}) SET ncm += $dadosNcm');
        expect(itemRun.cypher).toContain('MERGE (cfop:CFOP {codigo: $codigoCfop}) SET cfop += $dadosCfop');
        // NCM 61091000 → capítulo 61 (vestuário de malha); CFOP 5102 → saída interna
        expect(itemRun.params.dadosNcm).toMatchObject({ codigo: '61091000', capitulo: '61', descricao: expect.stringContaining('Vestuário') });
        expect(itemRun.params.dadosCfop).toMatchObject({ codigo: '5102', tipo: 'saida', natureza: 'interna', descricao: expect.any(String) });
    });

    it('achata os totais da NF como propriedades total_* no nó', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await mergeInvoice(driver, payloadFrom('nfe-tributada-v4.00.xml'));
        const setNF = runs.find((r) => r.cypher.includes('MERGE (nf:Documento'))!;
        const dados = setNF.params.dados as Record<string, unknown>;
        expect(dados.total_vNF).toBe(1373.5);
        expect(dados.total_vICMS).toBe(180);
        expect(dados.total_vICMSST ?? dados.total_vST).toBeDefined();
    });

    it('achata os totais da Reforma Tributária (IBS/CBS/IS) como total_* (EPIC-24)', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        // injeta totais da reforma no payload (o serializeInvoice é genérico:
        // achata todo campo de TotaisNF, então os novos fluem sem código extra).
        const dados = payload();
        dados.totais = { ...dados.totais, vIBS: 105, vIBSUF: 85, vIBSMun: 20, vCBS: 93, vIS: 10 };
        await mergeInvoice(driver, dados);
        const setNF = runs.find((r) => r.cypher.includes('MERGE (nf:Documento'))!;
        const p = setNF.params.dados as Record<string, unknown>;
        expect(p.total_vIBS).toBe(105);
        expect(p.total_vIBSUF).toBe(85);
        expect(p.total_vIBSMun).toBe(20);
        expect(p.total_vCBS).toBe(93);
        expect(p.total_vIS).toBe(10);
    });

    it('grava aresta DEVOLVE (idempotente) para a NF referenciada numa devolução', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await mergeInvoice(driver, payloadFrom('nfe-devolucao-ref-v4.00.xml'));
        const devolve = runs.find((r) => r.cypher.includes('DEVOLVE'));
        expect(devolve).toBeTruthy();
        expect(devolve!.cypher).toContain('MERGE (alvo:Documento {chave: $alvo})');
        expect(devolve!.cypher).toContain('SET alvo:NotaFiscal, alvo.chaveAcesso = $alvo');
        expect(devolve!.cypher).toContain('MERGE (doc)-[r:DEVOLVE]->(alvo)');
        expect(devolve!.cypher).toContain('r.chaveRefNF = $alvo');
        expect(devolve!.params.alvo).toBe('35200114200166000187550010000000071234567890');
    });

    it('não grava DEVOLVE quando a NF não é devolução', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await mergeInvoice(driver, payload()); // finNFe=1 (normal)
        expect(runs.some((r) => r.cypher.includes('DEVOLVE'))).toBe(false);
    });
});
