import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import type { Driver } from 'neo4j-driver';
import type { DocumentoToPersist } from '@notagrafo/graph';

// Mocka a gravação no grafo (vi.hoisted: o factory é içado ao topo).
const { mergeInvoice, mergeDocumento } = vi.hoisted(() => ({
    mergeInvoice: vi.fn(async (_driver: unknown, _payload: unknown): Promise<void> => {}),
    mergeDocumento: vi.fn(async (_driver: unknown, _payload: unknown): Promise<void> => {}),
}));
vi.mock('@notagrafo/graph', () => ({ mergeInvoice, mergeDocumento }));

import { processDocumento, versaoDoXml } from './process-documento.job.js';
import type { XmlStorage } from '../storage/xml.storage.js';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'core', 'src', '__fixtures__', 'documentos');
const xml = (nome: string): string => readFileSync(join(DOCS, nome), 'utf8');

const fakeStorage = (): XmlStorage => ({ save: vi.fn(async (chave: string) => `local://${chave}`) }) as unknown as XmlStorage;
const fakeDriver = {} as Driver;

beforeEach(() => {
    mergeInvoice.mockClear();
    mergeDocumento.mockClear();
});

describe('processDocumento (unit)', () => {
    it('CT-e vira Documento com as ligações e o XML vai para o storage', async () => {
        const storage = fakeStorage();
        const onProgress = vi.fn(async (_pct: number) => {});
        const conteudo = xml('cte-3-transporte.xml');
        const res = await processDocumento({ xml: conteudo }, { driver: fakeDriver, storage, onProgress });

        expect(res).toEqual({
            tipo: 'cte',
            chave: '51261223456789000195570010000000031300000010',
            versao: '4.00',
            storageRef: 'local://51261223456789000195570010000000031300000010',
        });
        expect(mergeInvoice).not.toHaveBeenCalled();
        expect(mergeDocumento).toHaveBeenCalledTimes(1);
        const payload = mergeDocumento.mock.calls[0]![1] as DocumentoToPersist;
        expect(payload.documento.tipo).toBe('cte');
        expect(payload.documento.ligacoes.map((l) => l.tipo)).toEqual(['transporta', 'transporta']);
        expect(payload.raw.versaoSchema).toBe('4.00');
        expect(JSON.parse(payload.raw.documentoJson!).chave).toBe(res.chave);
        expect(gunzipSync(payload.raw.xmlGzip).toString('utf8')).toBe(conteudo);
        expect(storage.save).toHaveBeenCalledWith(res.chave, conteudo);
        expect(onProgress.mock.calls.map((c) => c[0])).toEqual([25, 50, 75, 100]);
    });

    it.each([
        ['mdfe-51-viagem.xml', 'mdfe'],
        ['nfse-123-servico.xml', 'nfse'],
    ])('%s grava como %s', async (arquivo, tipo) => {
        const res = await processDocumento({ xml: xml(arquivo) }, { driver: fakeDriver, storage: fakeStorage() });
        expect(res.tipo).toBe(tipo);
        expect(mergeDocumento).toHaveBeenCalledTimes(1);
    });

    it('NF-e segue o pipeline da NF (XSD, itens) e leva o documento comum junto', async () => {
        const res = await processDocumento({ xml: xml('nfe-1088-devolucao.xml') }, { driver: fakeDriver, storage: fakeStorage() });
        expect(res.tipo).toBe('nfe');
        expect(res.chave).toBe('51261245678912000155550010000010881108800016');
        expect(mergeDocumento).not.toHaveBeenCalled();
        expect(mergeInvoice).toHaveBeenCalledTimes(1);
        const payload = mergeInvoice.mock.calls[0]![1] as { documento: { ligacoes: { tipo: string }[] }; raw: { documentoJson: string } };
        expect(payload.documento.ligacoes).toEqual([
            expect.objectContaining({ tipo: 'devolve', chave: '51261212345678000195550010000010421104200015' }),
        ]);
        expect(JSON.parse(payload.raw.documentoJson).tipo).toBe('nfe');
    });

    it('NFC-e também vai pelo pipeline da NF', async () => {
        const res = await processDocumento({ xml: xml('nfce-20417-consumidor.xml') }, { driver: fakeDriver, storage: fakeStorage() });
        expect(res.tipo).toBe('nfce');
        expect(mergeInvoice).toHaveBeenCalledTimes(1);
    });

    it('XML de tipo desconhecido lança e não grava nada', async () => {
        await expect(
            processDocumento({ xml: '<?xml version="1.0"?><Outro/>' }, { driver: fakeDriver, storage: fakeStorage() }),
        ).rejects.toThrow(/não reconhecido/);
        expect(mergeDocumento).not.toHaveBeenCalled();
        expect(mergeInvoice).not.toHaveBeenCalled();
    });
});

describe('versaoDoXml', () => {
    it('pega o primeiro atributo versao e cai em desconhecida sem ele', () => {
        expect(versaoDoXml('<CTe><infCte versao="4.00" Id="x"/></CTe>')).toBe('4.00');
        expect(versaoDoXml("<a versao='1.01'/>")).toBe('1.01');
        expect(versaoDoXml('<a/>')).toBe('desconhecida');
    });
});
