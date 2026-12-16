/**
 * Em que modo o painel foi compilado. `VITE_MODO=local` gera o painel que roda
 * sem servidor (demo do GitHub Pages): sem login, com os documentos lidos no
 * navegador e guardados no localStorage. Qualquer outro valor usa a API.
 */
import type { FonteDeDocumentos } from './fonte.js';
import { criarFonteLocal, type FonteLocal } from './fonte.local.js';
import { criarFonteServidor } from './fonte.servidor.js';

export type ModoDoPainel = 'servidor' | 'local';

export function modoDoPainel(valor: string | undefined = import.meta.env.VITE_MODO): ModoDoPainel {
    return valor === 'local' ? 'local' : 'servidor';
}

export const MODO_LOCAL = modoDoPainel() === 'local';

let fonte: FonteDeDocumentos | undefined;

/** A fonte de documentos do painel, criada uma vez conforme o modo. */
export function fonteDeDocumentos(): FonteDeDocumentos {
    fonte ??= MODO_LOCAL ? criarFonteLocal() : criarFonteServidor();
    return fonte;
}

/** A fonte local, quando o painel roda sem servidor; undefined no modo servidor. */
export function fonteLocal(): FonteLocal | undefined {
    const f = fonteDeDocumentos();
    return f.modo === 'local' ? (f as FonteLocal) : undefined;
}
