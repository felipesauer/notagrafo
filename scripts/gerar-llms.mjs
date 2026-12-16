#!/usr/bin/env node
/**
 * Gera llms.txt e llms-full.txt para a demo do GitHub Pages, seguindo a
 * proposta de https://llmstxt.org: um índice curto em Markdown com links para a
 * documentação, e um arquivo único com toda a documentação junta.
 *
 * Os .md do repositório (README, docs/, CONTRIBUTING, SECURITY) são copiados
 * para dentro do site, então os links do índice apontam para o próprio site.
 *
 * Uso: node scripts/gerar-llms.mjs <pasta-do-site> <url-publica>
 *   ex.: node scripts/gerar-llms.mjs packages/dashboard/dist https://felipesauer.github.io/notagrafo/
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Os .md que entram, na ordem em que aparecem no índice. */
export function listarDocumentos(raiz = RAIZ) {
    const docs = [];
    const docsDir = join(raiz, 'docs');
    const andar = (dir) => {
        for (const nome of readdirSync(dir).sort()) {
            const caminho = join(dir, nome);
            if (statSync(caminho).isDirectory()) andar(caminho);
            else if (nome.endsWith('.md')) docs.push(relative(raiz, caminho).split(sep).join('/'));
        }
    };
    const principais = ['README.md'].filter((f) => existsSync(join(raiz, f)));
    if (existsSync(docsDir)) andar(docsDir);
    const extras = ['CONTRIBUTING.md', 'SECURITY.md'].filter((f) => existsSync(join(raiz, f)));
    return [...principais, ...docs, ...extras];
}

/** Título (primeiro "# ") e a primeira frase de texto corrido, sem Markdown. */
export function resumirMarkdown(texto, reserva) {
    // Tira os blocos de código antes de tudo: um "# comentário" de shell não é título.
    const linhas = texto.replace(/^```[\s\S]*?^```/gm, '').split(/\r?\n/);
    const semHtml = (t) => t.replace(/<[^>]+>/g, '');
    const h1Html = texto.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    const titulo =
        linhas.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '').trim() ||
        (h1Html && semHtml(h1Html).replace(/\s+/g, ' ').trim()) ||
        reserva;
    // A descrição é o primeiro parágrafo de texto corrido (linhas juntas até a
    // linha em branco), pulando títulos, listas, tabelas, citações e selos.
    const paragrafos = linhas.join('\n').split(/\n\s*\n/);
    let descricao = '';
    for (const p of paragrafos) {
        const primeira = p.trim().split('\n')[0] ?? '';
        if (/^(#|!\[|\||>|-{3,}|[-*+]\s|\d+\.\s|\[!\[)/.test(primeira) || /^<h1/i.test(primeira)) continue;
        descricao = p
            .replace(/<h1[^>]*>[\s\S]*?<\/h1>/gi, '')
            .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
            .replace(/<[^>]+>/g, '')
            .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/[*`]/g, '')
            .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s.,;:!?)]|$)/g, '$1$2')
            .replace(/\s+/g, ' ')
            .trim();
        if (descricao) break;
    }
    const frase = descricao.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? descricao;
    return { titulo, descricao: frase.length > 200 ? `${frase.slice(0, 197)}...` : frase };
}

export function montarIndice(docs, urlBase) {
    const base = urlBase.endsWith('/') ? urlBase : `${urlBase}/`;
    const linhas = [
        '# notagrafo',
        '',
        '> Lê documentos fiscais eletrônicos brasileiros (NF-e, NFC-e, CT-e, MDF-e e NFS-e), liga uns aos outros pelas chaves que eles citam e mostra a cadeia em um grafo.',
        '',
        `A demo roda inteira no navegador e guarda os documentos só no localStorage: ${base}`,
        '',
        '## Documentação',
        '',
    ];
    for (const d of docs) linhas.push(`- [${d.titulo}](${base}${d.caminho})${d.descricao ? `: ${d.descricao}` : ''}`);
    linhas.push('', '## Optional', '', `- [Toda a documentação em um arquivo](${base}llms-full.txt)`, '');
    return linhas.join('\n');
}

export function montarCompleto(docs) {
    return docs.map((d) => `<!-- ${d.caminho} -->\n\n${d.texto.trim()}\n`).join('\n---\n\n');
}

function principal() {
    const [saida, url] = process.argv.slice(2);
    if (!saida || !url) {
        console.error('Uso: node scripts/gerar-llms.mjs <pasta-do-site> <url-publica>');
        process.exit(1);
    }
    const docs = listarDocumentos().map((caminho) => {
        const texto = readFileSync(join(RAIZ, caminho), 'utf8');
        const destino = join(saida, caminho);
        mkdirSync(dirname(destino), { recursive: true });
        copyFileSync(join(RAIZ, caminho), destino);
        return { caminho, texto, ...resumirMarkdown(texto, caminho === 'README.md' ? 'notagrafo' : caminho) };
    });
    writeFileSync(join(saida, 'llms.txt'), montarIndice(docs, url));
    writeFileSync(join(saida, 'llms-full.txt'), montarCompleto(docs));
    console.log(`llms.txt e llms-full.txt gerados com ${docs.length} documentos.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal();
