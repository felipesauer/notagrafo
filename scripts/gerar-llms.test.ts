import { describe, expect, it } from 'vitest';
// @ts-expect-error script em JavaScript puro, sem declarações de tipo
import { listarDocumentos, montarCompleto, montarIndice, resumirMarkdown } from './gerar-llms.mjs';

describe('gerar-llms', () => {
    it('pega o título e a primeira frase sem Markdown, pulando selos e código', () => {
        const md = '# notagrafo\n\n[![CI](x)](y)\n\n```bash\npnpm i\n```\n\nLê **NF-e** e [CT-e](z). Depois liga tudo.\n';
        expect(resumirMarkdown(md, 'r.md')).toEqual({ titulo: 'notagrafo', descricao: 'Lê NF-e e CT-e.' });
        expect(resumirMarkdown('sem título', 'r.md').titulo).toBe('r.md');
        const html = '<p align="center"><img src="x" /></p>\n<h1 align="center">notagrafo</h1>\n<p>Analisa <strong>NF-e</strong>.<br /></p>\n\n```bash\n# 1. Clone\n```\n';
        expect(resumirMarkdown(html, 'r.md')).toEqual({ titulo: 'notagrafo', descricao: 'Analisa NF-e.' });
    });

    it('monta o índice com links para o site e o arquivo completo', () => {
        const docs = [
            { caminho: 'README.md', titulo: 'notagrafo', descricao: 'Lê documentos.', texto: '# notagrafo\n' },
            { caminho: 'docs/api.md', titulo: 'API', descricao: '', texto: '# API\n' },
        ];
        const indice = montarIndice(docs, 'https://exemplo.dev/notagrafo');
        expect(indice.startsWith('# notagrafo\n\n> ')).toBe(true);
        expect(indice).toContain('- [notagrafo](https://exemplo.dev/notagrafo/README.md): Lê documentos.');
        expect(indice).toContain('- [API](https://exemplo.dev/notagrafo/docs/api.md)\n');
        expect(indice).toContain('(https://exemplo.dev/notagrafo/llms-full.txt)');
        const completo = montarCompleto(docs);
        expect(completo).toContain('<!-- docs/api.md -->');
        expect(completo.indexOf('README.md')).toBeLessThan(completo.indexOf('docs/api.md'));
    });

    it('acha o README primeiro e os .md do repositório', () => {
        const docs = listarDocumentos();
        expect(docs[0]).toBe('README.md');
        expect(docs).toContain('CONTRIBUTING.md');
    });
});
