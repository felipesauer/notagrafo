import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Segue os imports relativos a partir de um arquivo e devolve todos os imports externos. */
function importsExternos(entrada: string): Set<string> {
    const vistos = new Set<string>();
    const externos = new Set<string>();
    const fila = [entrada];
    while (fila.length > 0) {
        const arquivo = fila.pop() as string;
        if (vistos.has(arquivo)) continue;
        vistos.add(arquivo);
        const fonte = readFileSync(arquivo, 'utf8');
        for (const m of fonte.matchAll(/^(?:import|export)\s[^;]*?from\s+'([^']+)'/gms)) {
            const alvo = m[1] as string;
            if (alvo.startsWith('.')) fila.push(resolve(dirname(arquivo), alvo.replace(/\.js$/, '.ts')));
            else externos.add(alvo);
        }
    }
    return externos;
}

describe('@notagrafo/core/documentos no navegador', () => {
    it('só depende de fast-xml-parser, sem nada do Node', () => {
        expect([...importsExternos(join(AQUI, 'index.ts'))]).toEqual(['fast-xml-parser']);
    });
});
