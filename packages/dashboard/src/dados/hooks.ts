/**
 * Hooks do React Query sobre a fonte de documentos. As telas usam só estes
 * hooks e não sabem se os dados vêm da API ou do localStorage.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentoFiltros } from '@notagrafo/core/documentos';
import type { ArquivoParaImportar } from './fonte.js';
import { fonteDeDocumentos } from './modo.js';

export const CHAVE_DOCUMENTOS = 'documentos' as const;

export function useDocumentos(filtros: DocumentoFiltros = {}, pagina = 1, porPagina?: number) {
    return useQuery({
        queryKey: [CHAVE_DOCUMENTOS, 'lista', filtros, pagina, porPagina],
        queryFn: () => fonteDeDocumentos().listar(filtros, pagina, porPagina),
        placeholderData: keepPreviousData,
    });
}

export function useDocumento(chave: string | undefined) {
    return useQuery({
        queryKey: [CHAVE_DOCUMENTOS, 'detalhe', chave],
        queryFn: async () => (await fonteDeDocumentos().detalhe(chave as string)) ?? null,
        enabled: !!chave,
    });
}

export function useCadeiaDocumento(chave: string | undefined, profundidade?: number) {
    return useQuery({
        queryKey: [CHAVE_DOCUMENTOS, 'cadeia', chave, profundidade],
        queryFn: async () => (await fonteDeDocumentos().cadeia(chave as string, profundidade)) ?? null,
        enabled: !!chave,
    });
}

export function useResumoDocumentos() {
    return useQuery({
        queryKey: [CHAVE_DOCUMENTOS, 'resumo'],
        queryFn: () => fonteDeDocumentos().resumo(),
    });
}

/** Importa arquivos e, no fim, atualiza tudo o que depende dos documentos. */
export function useImportarDocumentos() {
    const cliente = useQueryClient();
    return useMutation({
        mutationFn: (arquivos: readonly ArquivoParaImportar[]) => fonteDeDocumentos().importar(arquivos),
        onSuccess: () => cliente.invalidateQueries({ queryKey: [CHAVE_DOCUMENTOS] }),
    });
}
