import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerDocumento, type DocumentoCTe, type DocumentoFiscal, type RawDataNode } from '@notagrafo/core';
import { makeFakeDriver } from './__test-helpers__/fake-driver.js';
import {
    gravarLigacoes,
    mergeDocumento,
    propriedadesDoDocumento,
    RELACOES_ENTRE_DOCUMENTOS,
    ROTULO_POR_TIPO,
} from './documento.repository.js';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'core', 'src', '__fixtures__', 'documentos');
const ler = (nome: string): DocumentoFiscal => lerDocumento(readFileSync(join(DOCS, nome), 'utf8'));

const RAW: RawDataNode = {
    xmlGzip: Buffer.from('x'),
    jsonCompleto: '{"a":1}',
    checksum: 'c',
    tamanhoBytes: 1,
    versaoSchema: '4.00',
};

const K = {
    nfe1042: '51261212345678000195550010000010421104200015',
    nfe1043: '51261212345678000195550010000010431104300017',
    cte: '51261223456789000195570010000000031300000010',
    mdfe: '51261223456789000195580010000000511510000017',
};

describe('constantes', () => {
    it('um rótulo por tipo e uma relação por ligação', () => {
        expect(ROTULO_POR_TIPO).toEqual({ nfe: 'NFe', nfce: 'NFCe', cte: 'CTe', mdfe: 'MDFe', nfse: 'NFSe' });
        expect(RELACOES_ENTRE_DOCUMENTOS).toEqual(['TRANSPORTA', 'MANIFESTA', 'DEVOLVE', 'COMPLEMENTA', 'SUBSTITUI', 'REFERENCIA']);
    });
});

describe('propriedadesDoDocumento', () => {
    it('CT-e leva origem, destino, modal e carga, sem campos vazios', () => {
        const p = propriedadesDoDocumento(ler('cte-3-transporte.xml'));
        expect(p).toMatchObject({
            chave: K.cte,
            tipoDocumento: 'cte',
            numero: '3',
            valorTotal: 1250,
            finalidade: 'normal',
            modal: 'rodoviario',
            valorCarga: 17700,
        });
        expect(typeof p.ufOrigem).toBe('string');
        expect(Object.values(p).every((v) => v !== undefined)).toBe(true);
    });

    it('grava a data de emissão em UTC, como a NF-e, para ordenar entre tipos', () => {
        // o XML traz 2026-12-01T10:05:00-04:00
        expect(propriedadesDoDocumento(ler('cte-3-transporte.xml')).dataEmissao).toBe('2026-12-01T14:05:00.000Z');
    });

    it('guarda também a data como veio no XML, para mostrar no fuso de quem emitiu', () => {
        expect(propriedadesDoDocumento(ler('cte-3-transporte.xml')).dataEmissaoOriginal).toBe('2026-12-01T10:05:00-04:00');
    });

    it('MDF-e leva UFs, municípios e totais', () => {
        const p = propriedadesDoDocumento(ler('mdfe-51-viagem.xml'));
        expect(p).toMatchObject({ tipoDocumento: 'mdfe', ufInicio: 'MT', ufFim: 'MT', quantidadeCTe: 1, pesoCarga: 2150 });
        expect(Array.isArray(p.municipiosCarregamento)).toBe(true);
    });

    it('NFS-e leva serviço e ISS', () => {
        const p = propriedadesDoDocumento(ler('nfse-123-servico.xml'));
        expect(p).toMatchObject({ tipoDocumento: 'nfse', valorTotal: 2500, valorIss: 50 });
    });

    it('NF-e leva finalidade e operação', () => {
        const p = propriedadesDoDocumento(ler('nfe-1088-devolucao.xml'));
        expect(p).toMatchObject({ tipoDocumento: 'nfe', finalidade: 'devolucao' });
        expect(p.operacao).toBeDefined();
    });

    it('omite opcionais ausentes', () => {
        const cte = ler('cte-3-transporte.xml') as DocumentoCTe;
        const semExtras: DocumentoCTe = { ...cte, modal: undefined, valorCarga: undefined, produtoPredominante: undefined, tomador: undefined };
        const p = propriedadesDoDocumento(semExtras);
        expect('modal' in p).toBe(false);
        expect('valorCarga' in p).toBe(false);
        expect('tomador' in p).toBe(false);
    });
});

describe('gravarLigacoes', () => {
    it('cria o alvo pendente com tipo e a aresta, uma por ligação', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        const tx = driver.session();
        await gravarLigacoes(tx, K.mdfe, [{ tipo: 'manifesta', chave: K.cte, tipoAlvo: 'cte' }]);
        expect(runs).toHaveLength(1);
        const { cypher, params } = runs[0]!;
        expect(cypher).toContain('MERGE (alvo:Documento {chave: $alvo})');
        expect(cypher).toContain('ON CREATE SET alvo.pendente = true, alvo.tipoDocumento = $tipoAlvo');
        expect(cypher).toContain('MERGE (doc)-[r:MANIFESTA]->(alvo)');
        expect(cypher).not.toContain('NotaFiscal');
        expect(params).toEqual({ chave: K.mdfe, alvo: K.cte, tipoAlvo: 'cte' });
    });

    it('alvo NF-e ganha :NotaFiscal e o tipo vem da chave quando falta', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await gravarLigacoes(driver.session(), K.cte, [{ tipo: 'transporta', chave: K.nfe1042 }]);
        expect(runs[0]!.cypher).toContain('SET alvo:NotaFiscal, alvo.chaveAcesso = $alvo');
        expect(runs[0]!.params.tipoAlvo).toBe('nfe');
    });

    it('devolução também grava chaveRefNF (compatível com as consultas de NF)', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await gravarLigacoes(driver.session(), K.nfe1043, [{ tipo: 'devolve', chave: K.nfe1042 }]);
        expect(runs[0]!.cypher).toContain('r.chaveRefNF = $alvo');
    });

    it('chave que não diz o tipo vira alvo sem tipoDocumento', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await gravarLigacoes(driver.session(), K.cte, [{ tipo: 'referencia', chave: '123' }]);
        expect(runs[0]!.cypher).toContain('ON CREATE SET alvo.pendente = true\n');
        expect(runs[0]!.params).toEqual({ chave: K.cte, alvo: '123' });
    });

    it('ignora ligação para a própria chave', async () => {
        const { driver, runs } = makeFakeDriver(() => []);
        await gravarLigacoes(driver.session(), K.cte, [{ tipo: 'referencia', chave: K.cte }]);
        expect(runs).toHaveLength(0);
    });
});

describe('mergeDocumento (unit, driver fake)', () => {
    it('CT-e: nó com rótulo, empresas, raw, evento e as duas ligações', async () => {
        const fake = makeFakeDriver(() => []);
        await mergeDocumento(fake.driver, { documento: ler('cte-3-transporte.xml'), raw: RAW });
        const cyphers = fake.runs.map((r) => r.cypher);

        expect(cyphers[0]).toContain('MERGE (doc:Documento {chave: $chave})');
        expect(cyphers[0]).toContain('SET doc:CTe');
        expect(cyphers[0]).toContain('REMOVE doc.pendente');
        expect(cyphers.filter((c) => c.includes('MERGE (e:Empresa {cnpj: $cnpj})'))).toHaveLength(2);
        expect(cyphers.some((c) => c.includes('MERGE (e)-[:EMITIU]->(doc)'))).toBe(true);
        expect(cyphers.some((c) => c.includes('MERGE (doc)-[:DESTINADA_A]->(e)'))).toBe(true);

        const raw = fake.runs.find((r) => r.cypher.includes('TEM_RAW'))!;
        // sem documentoJson próprio, usa o jsonCompleto
        expect((raw.params.dados as { documentoJson: string }).documentoJson).toBe('{"a":1}');
        expect(cyphers.some((c) => c.includes("Evento {tipo: 'importada'"))).toBe(true);
        expect(fake.runs.filter((r) => r.cypher.includes('[r:TRANSPORTA]')).map((r) => r.params.alvo)).toEqual([K.nfe1042, K.nfe1043]);
        expect(fake.sessionsClosed).toBe(1);
    });

    it('usa o documentoJson quando vem no raw', async () => {
        const fake = makeFakeDriver(() => []);
        await mergeDocumento(fake.driver, { documento: ler('mdfe-51-viagem.xml'), raw: { ...RAW, documentoJson: '{"tipo":"mdfe"}' } });
        const raw = fake.runs.find((r) => r.cypher.includes('TEM_RAW'))!;
        expect((raw.params.dados as { documentoJson: string }).documentoJson).toBe('{"tipo":"mdfe"}');
        expect(fake.runs[0]!.cypher).toContain('SET doc:MDFe');
    });

    it('sem destinatário não cria DESTINADA_A; emitente sem documento é pulado', async () => {
        const fake = makeFakeDriver(() => []);
        const doc = ler('mdfe-51-viagem.xml');
        await mergeDocumento(fake.driver, { documento: { ...doc, emitente: { ...doc.emitente, documento: '' }, destinatario: undefined }, raw: RAW });
        expect(fake.runs.some((r) => r.cypher.includes('Empresa'))).toBe(false);
    });

    it('recusa NF-e e NFC-e (vão por mergeInvoice) sem abrir sessão', async () => {
        const fake = makeFakeDriver(() => []);
        await expect(mergeDocumento(fake.driver, { documento: ler('nfe-1042-venda.xml'), raw: RAW })).rejects.toThrow(/mergeInvoice/);
        expect(fake.runs).toHaveLength(0);
    });
});
