import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { detectarTipo, lerDocumento, type RawDataNode, type TipoDocumento } from '@notagrafo/core';
import { mergeDocumento } from '@notagrafo/graph';
import { processNFe, type ProcessNFeDeps } from './process-nfe.job.js';

/** Payload de um job de processamento de qualquer documento suportado. */
export interface ProcessDocumentoJobData {
    xml: string;
    /** Origem do upload (nome do arquivo, usuário), opcional para auditoria. */
    origem?: string;
}

export interface ProcessDocumentoResult {
    tipo: TipoDocumento;
    chave: string;
    versao: string;
    storageRef: string;
}

/** Lê o primeiro atributo versao="..." do XML (versão do leiaute). */
export function versaoDoXml(xml: string): string {
    return /\bversao\s*=\s*["']([^"']+)["']/.exec(xml)?.[1] ?? 'desconhecida';
}

/**
 * Pipeline de um documento fiscal qualquer. NF-e e NFC-e seguem o caminho
 * completo da NF (XSD, itens, impostos). CT-e, MDF-e e NFS-e são lidos para o
 * modelo comum e gravados como Documento, com as ligações para os documentos
 * que citam. Idempotente pela chave. Lança em qualquer falha para o BullMQ
 * reagir (retry, backoff, DLQ).
 */
export async function processDocumento(
    data: ProcessDocumentoJobData,
    deps: ProcessNFeDeps,
): Promise<ProcessDocumentoResult> {
    const { xml } = data;
    const tipo = detectarTipo(xml);

    if (tipo === 'nfe' || tipo === 'nfce') {
        const res = await processNFe(data, deps);
        return { tipo, chave: res.chaveAcesso, versao: res.versao, storageRef: res.storageRef };
    }

    const report = async (pct: number): Promise<void> => {
        await deps.onProgress?.(pct);
    };

    // lerDocumento lança DocumentoParseError para tipo desconhecido ou XML incompleto
    const documento = lerDocumento(xml);
    await report(25);

    const versao = versaoDoXml(xml);
    const json = JSON.stringify(documento);
    const raw: RawDataNode = {
        xmlGzip: gzipSync(Buffer.from(xml)),
        jsonCompleto: json,
        documentoJson: json,
        checksum: createHash('sha256').update(xml).digest('hex'),
        tamanhoBytes: Buffer.byteLength(xml),
        versaoSchema: versao,
    };
    await report(50);

    await mergeDocumento(deps.driver, { documento, raw });
    await report(75);

    const storageRef = await deps.storage.save(documento.chave, xml);
    await report(100);

    return { tipo: documento.tipo, chave: documento.chave, versao, storageRef };
}
