import type { Driver, ManagedTransaction } from 'neo4j-driver';
import {
    dataEmUtc,
    tipoPelaChave,
    type DocumentoFiscal,
    type Ligacao,
    type Participante,
    type RawDataNode,
    type TipoDocumento,
    type TipoLigacao,
} from '@notagrafo/core';

/**
 * Rótulo extra de cada tipo de documento. Todo documento tem o rótulo
 * :Documento (chave única em `chave`); NF-e e NFC-e também têm :NotaFiscal,
 * que é o rótulo histórico usado pelas consultas de NF-e.
 */
export const ROTULO_POR_TIPO: Readonly<Record<TipoDocumento, string>> = {
    nfe: 'NFe',
    nfce: 'NFCe',
    cte: 'CTe',
    mdfe: 'MDFe',
    nfse: 'NFSe',
};

/** Tipo de relação no grafo para cada tipo de ligação entre documentos. */
export const RELACAO_POR_LIGACAO: Readonly<Record<TipoLigacao, string>> = {
    transporta: 'TRANSPORTA',
    manifesta: 'MANIFESTA',
    devolve: 'DEVOLVE',
    complementa: 'COMPLEMENTA',
    substitui: 'SUBSTITUI',
    referencia: 'REFERENCIA',
};

/** Todas as relações entre documentos, para consultas que percorrem a cadeia. */
export const RELACOES_ENTRE_DOCUMENTOS: readonly string[] = Object.values(RELACAO_POR_LIGACAO);

const NOTA_FISCAL: ReadonlySet<TipoDocumento> = new Set(['nfe', 'nfce']);

/** Payload de um documento que não é NF-e/NFC-e (CT-e, MDF-e, NFS-e). */
export interface DocumentoToPersist {
    documento: DocumentoFiscal;
    raw: RawDataNode;
}

type Escalar = string | number | boolean | string[];

function limpar(obj: Record<string, Escalar | undefined>): Record<string, Escalar> {
    const out: Record<string, Escalar> = {};
    for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
    return out;
}

/**
 * Propriedades do nó :Documento. Só valores simples (texto, número, lista de
 * texto); participantes e itens ficam no RawData, com o documento completo em
 * JSON, e as empresas viram nós :Empresa.
 */
export function propriedadesDoDocumento(doc: DocumentoFiscal): Record<string, Escalar> {
    const base = {
        chave: doc.chave,
        tipoDocumento: doc.tipo,
        numero: doc.numero,
        serie: doc.serie,
        // Em UTC, como a NF-e (nf.repository), para a ordenação por data funcionar entre tipos.
        dataEmissao: dataEmUtc(doc.dataEmissao),
        // Como veio no XML, com o fuso de quem emitiu, para mostrar a data e a hora locais.
        dataEmissaoOriginal: doc.dataEmissao,
        valorTotal: doc.valorTotal,
    };
    switch (doc.tipo) {
        case 'cte':
            return limpar({
                ...base,
                finalidade: doc.finalidade,
                modal: doc.modal,
                ufOrigem: doc.origem.uf,
                municipioOrigem: doc.origem.municipio,
                ufDestino: doc.destino.uf,
                municipioDestino: doc.destino.municipio,
                tomador: doc.tomador,
                valorCarga: doc.valorCarga,
                produtoPredominante: doc.produtoPredominante,
            });
        case 'mdfe':
            return limpar({
                ...base,
                modal: doc.modal,
                ufInicio: doc.ufInicio,
                ufFim: doc.ufFim,
                municipiosCarregamento: doc.municipiosCarregamento,
                municipiosDescarregamento: doc.municipiosDescarregamento,
                quantidadeCTe: doc.quantidadeCTe,
                quantidadeNFe: doc.quantidadeNFe,
                pesoCarga: doc.pesoCarga,
            });
        case 'nfse':
            return limpar({
                ...base,
                codigoServico: doc.codigoServico,
                descricaoServico: doc.descricaoServico,
                municipioIncidencia: doc.municipioIncidencia,
                valorIss: doc.valorIss,
                valorLiquido: doc.valorLiquido,
            });
        default:
            return limpar({ ...base, finalidade: doc.finalidade, operacao: doc.operacao });
    }
}

function dadosDaEmpresa(p: Participante): Record<string, Escalar> {
    return limpar({
        cnpj: p.documento,
        razaoSocial: p.nome,
        nomeFantasia: p.nomeFantasia,
        uf: p.uf,
        municipio: p.municipio,
        ie: p.ie,
    });
}

/**
 * Grava as ligações de saída de um documento. O documento apontado é um MERGE
 * por chave: se ainda não foi importado, vira um nó pendente (`pendente: true`,
 * só chave e tipo), completado quando o XML dele chegar. NF-e e NFC-e pendentes
 * também ganham :NotaFiscal sem `status`, o mesmo stub que as consultas de NF-e
 * já ignoram. Idempotente: reprocessar não duplica arestas.
 */
export async function gravarLigacoes(
    tx: Pick<ManagedTransaction, 'run'>,
    chave: string,
    ligacoes: readonly Ligacao[],
): Promise<void> {
    for (const lig of ligacoes) {
        if (lig.chave === chave) continue;
        const relacao = RELACAO_POR_LIGACAO[lig.tipo];
        const tipoAlvo = lig.tipoAlvo ?? tipoPelaChave(lig.chave);
        const notaFiscal = tipoAlvo !== undefined && NOTA_FISCAL.has(tipoAlvo);
        await tx.run(
            `MATCH (doc:Documento {chave: $chave})
             MERGE (alvo:Documento {chave: $alvo})
             ON CREATE SET alvo.pendente = true${tipoAlvo ? ', alvo.tipoDocumento = $tipoAlvo' : ''}
             ${notaFiscal ? 'SET alvo:NotaFiscal, alvo.chaveAcesso = $alvo' : ''}
             MERGE (doc)-[r:${relacao}]->(alvo)
             SET r.chaveRef = $alvo${lig.tipo === 'devolve' ? ', r.chaveRefNF = $alvo' : ''}`,
            { chave, alvo: lig.chave, ...(tipoAlvo ? { tipoAlvo } : {}) },
        );
    }
}

async function mergeEmpresa(
    tx: Pick<ManagedTransaction, 'run'>,
    chave: string,
    p: Participante | undefined,
    papel: 'EMITIU' | 'DESTINADA_A',
): Promise<void> {
    if (!p || p.documento === '') return;
    await tx.run(
        `MERGE (e:Empresa {cnpj: $cnpj})
         ON CREATE SET e += $dados
         ON MATCH SET e += $dados`,
        { cnpj: p.documento, dados: dadosDaEmpresa(p) },
    );
    await tx.run(
        papel === 'EMITIU'
            ? `MATCH (e:Empresa {cnpj: $cnpj}), (doc:Documento {chave: $chave}) MERGE (e)-[:EMITIU]->(doc)`
            : `MATCH (e:Empresa {cnpj: $cnpj}), (doc:Documento {chave: $chave}) MERGE (doc)-[:DESTINADA_A]->(e)`,
        { cnpj: p.documento, chave },
    );
}

/**
 * Grava um CT-e, MDF-e ou NFS-e no grafo: o nó :Documento com o rótulo do
 * tipo, emitente e destinatário como :Empresa, o RawData, o evento de
 * importação e as ligações para outros documentos. Idempotente por chave.
 *
 * NF-e e NFC-e passam por `mergeInvoice`, que também grava itens, NCM e CFOP.
 *
 * @throws {Error} se receber uma NF-e ou NFC-e.
 */
export async function mergeDocumento(driver: Driver, data: DocumentoToPersist): Promise<void> {
    const { documento: doc, raw } = data;
    if (NOTA_FISCAL.has(doc.tipo)) {
        throw new Error('NF-e e NFC-e são gravadas por mergeInvoice, que também grava os itens.');
    }
    const rotulo = ROTULO_POR_TIPO[doc.tipo];
    const session = driver.session();
    try {
        await session.executeWrite(async (tx) => {
            await tx.run(
                `MERGE (doc:Documento {chave: $chave})
                 SET doc:${rotulo}
                 SET doc += $dados
                 REMOVE doc.pendente`,
                { chave: doc.chave, dados: propriedadesDoDocumento(doc) },
            );

            await mergeEmpresa(tx, doc.chave, doc.emitente, 'EMITIU');
            await mergeEmpresa(tx, doc.chave, doc.destinatario, 'DESTINADA_A');

            await tx.run(
                `MATCH (doc:Documento {chave: $chave})
                 MERGE (doc)-[:TEM_RAW]->(raw:RawData)
                 SET raw = $dados`,
                {
                    chave: doc.chave,
                    dados: {
                        xmlGzip: raw.xmlGzip,
                        jsonCompleto: raw.jsonCompleto,
                        checksum: raw.checksum,
                        tamanhoBytes: raw.tamanhoBytes,
                        versaoSchema: raw.versaoSchema,
                        documentoJson: raw.documentoJson ?? raw.jsonCompleto,
                    },
                },
            );

            await tx.run(
                `MATCH (doc:Documento {chave: $chave})
                 WHERE NOT EXISTS { (doc)-[:TEM_EVENTO]->(:Evento {tipo: 'importada'}) }
                 CREATE (ev:Evento {tipo: 'importada', timestamp: datetime(), autor: 'sistema'})
                 MERGE (doc)-[:TEM_EVENTO]->(ev)`,
                { chave: doc.chave },
            );

            await gravarLigacoes(tx, doc.chave, doc.ligacoes);
        });
    } finally {
        await session.close();
    }
}
