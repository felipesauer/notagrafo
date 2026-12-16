/** Montagem das ligações de saída de um documento. */
import { tipoPelaChave } from './chave.js';
import type { Ligacao, TipoDocumento, TipoLigacao } from './types.js';

/** Junta as ligações sem repetir o par tipo + chave, na ordem em que apareceram. */
export class ColetorDeLigacoes {
    private readonly vistas = new Set<string>();
    private readonly itens: Ligacao[] = [];

    constructor(private readonly chavePropria: string) {}

    /** Adiciona uma ligação. Chaves vazias ou iguais à do próprio documento são ignoradas. */
    add(tipo: TipoLigacao, chave: string | undefined, tipoAlvo?: TipoDocumento): void {
        if (chave === undefined || chave === '' || chave === this.chavePropria) return;
        const id = `${tipo}:${chave}`;
        if (this.vistas.has(id)) return;
        this.vistas.add(id);
        const alvo = tipoAlvo ?? tipoPelaChave(chave);
        this.itens.push(alvo ? { tipo, chave, tipoAlvo: alvo } : { tipo, chave });
    }

    lista(): Ligacao[] {
        return [...this.itens];
    }
}
