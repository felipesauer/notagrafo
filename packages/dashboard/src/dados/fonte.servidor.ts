/**
 * Fonte de documentos que fala com a API do notagrafo.
 */
import type {
    CadeiaDocumento,
    DocumentoDetalhe,
    DocumentoFiltros,
    DocumentoPagina,
    ResumoDocumentos,
    TipoDocumento,
} from '@notagrafo/core/documentos';
import { ApiError, apiFetch } from '../api/api.client.js';
import { resultadoVazio, type ArquivoParaImportar, type FonteDeDocumentos, type ResultadoImportacao } from './fonte.js';

type Requisicao = typeof apiFetch;

interface RespostaUpload {
    jobId?: string;
    porTipo?: Partial<Record<TipoDocumento, number>>;
    arquivos?: number;
}

function consulta(params: Record<string, string | number | boolean | undefined>): string {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === '' || v === false) continue;
        q.set(k, String(v));
    }
    const s = q.toString();
    return s ? `?${s}` : '';
}

/** Null quando a API responde 404, para a tela mostrar "não encontrado". */
async function ou404<T>(promessa: Promise<T>): Promise<T | undefined> {
    try {
        return await promessa;
    } catch (e) {
        if (e instanceof ApiError && e.status === 404) return undefined;
        throw e;
    }
}

export function criarFonteServidor(requisicao: Requisicao = apiFetch): FonteDeDocumentos {
    return {
        modo: 'servidor',

        listar(filtros: DocumentoFiltros = {}, pagina = 1, porPagina?: number): Promise<DocumentoPagina> {
            return requisicao<DocumentoPagina>(
                `/documentos${consulta({
                    tipo: filtros.tipo,
                    busca: filtros.busca?.trim(),
                    incluirPendentes: filtros.incluirPendentes,
                    pagina,
                    porPagina,
                })}`,
            );
        },

        detalhe(chave: string) {
            return ou404(requisicao<DocumentoDetalhe>(`/documentos/${encodeURIComponent(chave)}`));
        },

        cadeia(chave: string, profundidade?: number) {
            return ou404(
                requisicao<CadeiaDocumento>(
                    `/documentos/${encodeURIComponent(chave)}/cadeia${consulta({ profundidade })}`,
                ),
            );
        },

        resumo() {
            return requisicao<ResumoDocumentos>('/documentos/resumo');
        },

        grafo(limite?: number) {
            return requisicao<CadeiaDocumento>(`/documentos/grafo${consulta({ limite })}`);
        },

        /**
         * Envia um arquivo por vez (XML ou ZIP) para POST /nf/upload. Cada um vira
         * um job na fila; a tela acompanha o processamento pelos ids devolvidos.
         */
        async importar(arquivos: readonly ArquivoParaImportar[]): Promise<ResultadoImportacao> {
            const resultado = resultadoVazio();
            for (const { nome, arquivo } of arquivos) {
                const form = new FormData();
                form.append('file', arquivo, nome);
                try {
                    const r = await requisicao<RespostaUpload>('/nf/upload', { method: 'POST', body: form });
                    if (r.jobId) resultado.jobs.push(r.jobId);
                    const porTipo = r.porTipo ?? {};
                    let aceitos = 0;
                    for (const [tipo, n] of Object.entries(porTipo) as Array<[TipoDocumento, number]>) {
                        resultado.porTipo[tipo] = (resultado.porTipo[tipo] ?? 0) + n;
                        aceitos += n;
                    }
                    resultado.aceitos += aceitos || r.arquivos || 1;
                } catch (e) {
                    if (e instanceof ApiError && e.status === 409) {
                        resultado.duplicados += 1;
                        continue;
                    }
                    resultado.erros.push({ arquivo: nome, motivo: e instanceof Error ? e.message : String(e) });
                }
            }
            return resultado;
        },
    };
}
