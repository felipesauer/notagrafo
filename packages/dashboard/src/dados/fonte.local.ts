/**
 * Fonte de documentos que roda só no navegador: lê os XMLs aqui mesmo, com o
 * leitor do core, e guarda o resultado no localStorage. Nada sai do computador
 * da pessoa. É o modo da demo no GitHub Pages.
 *
 * Guarda o documento já lido (JSON do modelo comum), não o XML, para caber
 * mais coisa no limite de uns 5 MB que os navegadores dão ao localStorage.
 */
import {
    cadeiaResumida,
    consultarDocumentos,
    detalharDocumento,
    grafoResumido,
    lerDocumento,
    montarGrafo,
    resumirDocumentos,
    type DocumentoFiscal,
    type GrafoDocumentos,
} from '@notagrafo/core/documentos';
import { resultadoVazio, type ArquivoParaImportar, type FonteDeDocumentos, type ResultadoImportacao } from './fonte.js';

/** O pedaço do localStorage que a fonte usa (facilita os testes). */
export type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const CHAVE_ARMAZENAMENTO = 'notagrafo:documentos';
const VERSAO = 1;

interface Gravado {
    versao: number;
    documentos: DocumentoFiscal[];
}

export interface FonteLocal extends FonteDeDocumentos {
    readonly modo: 'local';
    /** Apaga tudo o que foi importado neste navegador. */
    limpar(): Promise<void>;
    /** Quanto do localStorage os documentos ocupam, para a pessoa saber quando vai encher. */
    uso(): { bytes: number; limite: number };
    /** Importa XMLs que já estão em memória (os exemplos da demo, por exemplo). */
    importarTextos(xmls: ReadonlyArray<{ nome: string; xml: string }>): Promise<ResultadoImportacao>;
}

/**
 * Limite usual do localStorage por site. Os navegadores contam caracteres em
 * UTF-16, por isso o uso conta 2 bytes por caractere.
 */
export const LIMITE_ARMAZENAMENTO = 5 * 1024 * 1024;

export const MENSAGEM_SO_XML = 'No modo local só dá para importar XML. Descompacte o ZIP e envie os arquivos .xml.';
export const MENSAGEM_SEM_ESPACO =
    'O navegador não tem mais espaço para guardar documentos. Apague alguns ou use a versão com servidor.';

function ehErroDeEspaco(e: unknown): boolean {
    return (
        e instanceof Error &&
        (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(e.message))
    );
}

export function criarFonteLocal(armazenamento: Armazenamento = localStorage): FonteLocal {
    let cache: { bruto: string | null; documentos: DocumentoFiscal[]; grafo: GrafoDocumentos } | undefined;

    function carregar(): { documentos: DocumentoFiscal[]; grafo: GrafoDocumentos } {
        const bruto = armazenamento.getItem(CHAVE_ARMAZENAMENTO);
        if (cache && cache.bruto === bruto) return cache;
        let documentos: DocumentoFiscal[] = [];
        if (bruto) {
            try {
                const lido = JSON.parse(bruto) as Partial<Gravado>;
                if (lido.versao === VERSAO && Array.isArray(lido.documentos)) documentos = lido.documentos;
            } catch {
                documentos = [];
            }
        }
        cache = { bruto, documentos, grafo: montarGrafo(documentos) };
        return cache;
    }

    function gravar(documentos: DocumentoFiscal[]): void {
        const gravado: Gravado = { versao: VERSAO, documentos };
        armazenamento.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(gravado));
    }

    async function importarTextos(
        xmls: ReadonlyArray<{ nome: string; xml: string }>,
    ): Promise<ResultadoImportacao> {
        const resultado = resultadoVazio();
        const atuais = carregar().documentos;
        const chaves = new Set(atuais.map((d) => d.chave));
        const novos: DocumentoFiscal[] = [];
        for (const { nome, xml } of xmls) {
            let doc: DocumentoFiscal;
            try {
                doc = lerDocumento(xml);
            } catch (e) {
                resultado.erros.push({ arquivo: nome, motivo: e instanceof Error ? e.message : String(e) });
                continue;
            }
            if (chaves.has(doc.chave)) {
                resultado.duplicados += 1;
                continue;
            }
            chaves.add(doc.chave);
            novos.push(doc);
            resultado.aceitos += 1;
            resultado.porTipo[doc.tipo] = (resultado.porTipo[doc.tipo] ?? 0) + 1;
        }
        if (novos.length === 0) return resultado;
        try {
            gravar([...atuais, ...novos]);
        } catch (e) {
            if (!ehErroDeEspaco(e)) throw e;
            const erros = novos.map((d) => ({ arquivo: d.chave, motivo: MENSAGEM_SEM_ESPACO }));
            return { ...resultadoVazio(), duplicados: resultado.duplicados, erros: [...resultado.erros, ...erros] };
        }
        return resultado;
    }

    return {
        modo: 'local',

        async listar(filtros = {}, pagina = 1, porPagina?: number) {
            return consultarDocumentos(carregar().grafo, filtros, pagina, porPagina);
        },

        async detalhe(chave: string) {
            return detalharDocumento(carregar().grafo, chave);
        },

        async cadeia(chave: string, profundidade?: number) {
            return cadeiaResumida(carregar().grafo, chave, profundidade);
        },

        async resumo() {
            return resumirDocumentos(carregar().grafo);
        },

        async grafo(limite?: number) {
            return grafoResumido(carregar().grafo, limite);
        },

        async importar(arquivos: readonly ArquivoParaImportar[]): Promise<ResultadoImportacao> {
            const textos: Array<{ nome: string; xml: string }> = [];
            const recusados: ResultadoImportacao['erros'] = [];
            for (const { nome, arquivo } of arquivos) {
                if (!/\.xml$/i.test(nome)) {
                    recusados.push({ arquivo: nome, motivo: MENSAGEM_SO_XML });
                    continue;
                }
                textos.push({ nome, xml: await arquivo.text() });
            }
            const resultado = await importarTextos(textos);
            return { ...resultado, erros: [...recusados, ...resultado.erros] };
        },

        importarTextos,

        uso() {
            const bruto = armazenamento.getItem(CHAVE_ARMAZENAMENTO);
            return { bytes: (bruto?.length ?? 0) * 2, limite: LIMITE_ARMAZENAMENTO };
        },

        async limpar() {
            armazenamento.removeItem(CHAVE_ARMAZENAMENTO);
        },
    };
}
