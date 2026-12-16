import { type CSSProperties, type JSX } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CornerDownRight } from 'lucide-react';
import type { CadeiaDocumento, DocumentoResumo } from '@notagrafo/core/documentos';
import { chaveDaLigacao, COR_DA_LIGACAO, formatarData, formatarMoeda, tituloDoDocumento, visualDoDocumento } from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';
import { Button } from '../ui/button.js';
import { SeloTipo } from './SeloTipo.js';

/** Emitidos primeiro, na ordem em que aconteceram; pendentes (sem data) por último. */
export function ordemDaCadeia(nos: readonly DocumentoResumo[]): DocumentoResumo[] {
    const instante = (d: DocumentoResumo) => (d.dataEmissao ? Date.parse(d.dataEmissao) : Number.NaN);
    return [...nos].sort((a, b) => {
        const ta = instante(a);
        const tb = instante(b);
        if (Number.isNaN(ta) !== Number.isNaN(tb)) return Number.isNaN(ta) ? 1 : -1;
        if (!Number.isNaN(ta) && ta !== tb) return ta - tb;
        return a.chave.localeCompare(b.chave);
    });
}

/**
 * A cadeia de um documento em lista vertical: cada documento com o que ele
 * aponta logo abaixo (transporta, manifesta, devolve...). O documento aberto
 * fica em destaque e os pendentes oferecem importar o XML que falta.
 */
export function CadeiaDocumentos({
    cadeia,
    atual,
    onImportar,
}: {
    cadeia: CadeiaDocumento;
    atual?: string;
    onImportar?: () => void;
}): JSX.Element {
    const { t, i18n } = useTranslation();
    const porChave = new Map(cadeia.nos.map((n) => [n.chave, n]));
    const nos = ordemDaCadeia(cadeia.nos);

    return (
        <ol className="relative space-y-2" data-testid="cadeia-documentos">
            {nos.map((doc, i) => {
                const saindo = cadeia.arestas.filter((a) => a.origem === doc.chave);
                const ehAtual = doc.chave === atual;
                const v = visualDoDocumento(doc);
                const quando = doc.pendente
                    ? undefined
                    : [
                          formatarData(doc.dataEmissao, i18n.language),
                          doc.valorTotal !== undefined ? formatarMoeda(doc.valorTotal, i18n.language) : undefined,
                      ]
                          .filter(Boolean)
                          .join(' · ');
                return (
                    <li
                        key={doc.chave}
                        className="subir"
                        style={{ '--atraso': `${Math.min(i, 10) * 50}ms` } as CSSProperties}
                    >
                        <div
                            className={cn(
                                'relative flex items-start gap-3 rounded-lg border bg-card px-3 py-2.5 transition-colors',
                                ehAtual ? 'border-primary/70 ring-1 ring-primary/40' : 'hover:border-border/80 hover:bg-muted/30',
                                doc.pendente && 'border-dashed',
                            )}
                        >
                            <span aria-hidden className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', v.ponto, ehAtual && 'halo')} />
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <SeloTipo doc={doc} />
                                    {ehAtual || doc.pendente ? (
                                        <span className="font-medium">{tituloDoDocumento(doc)}</span>
                                    ) : (
                                        <Link
                                            to={'/documents/$chave' as string}
                                            params={{ chave: doc.chave } as never}
                                            className="font-medium hover:text-primary hover:underline"
                                        >
                                            {tituloDoDocumento(doc)}
                                        </Link>
                                    )}
                                    {ehAtual && <span className="text-xs text-primary">{t('documentos.detalhe.este')}</span>}
                                    {quando && (
                                        <span className="ml-auto hidden text-xs tabular-nums text-muted-foreground sm:inline">{quando}</span>
                                    )}
                                </div>
                                {doc.pendente ? (
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                        <span>{t('documentos.detalhe.pendenteTexto')}</span>
                                        {onImportar && (
                                            <Button type="button" size="xs" variant="outline" onClick={onImportar}>
                                                {t('documentos.acoes.importarPendente')}
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        {doc.emitente && (
                                            <p className="mt-0.5 truncate text-xs text-muted-foreground">{doc.emitente.razaoSocial}</p>
                                        )}
                                        {/* No celular a data e o valor descem para uma linha só deles. */}
                                        {quando && <p className="mt-0.5 text-xs tabular-nums text-muted-foreground sm:hidden">{quando}</p>}
                                    </>
                                )}
                                {saindo.length > 0 && (
                                    <ul className="mt-1.5 space-y-0.5">
                                        {saindo.map((a) => {
                                            const alvo = porChave.get(a.destino);
                                            return (
                                                <li key={`${a.tipo}-${a.destino}`} className="flex items-center gap-1.5 text-xs">
                                                    <CornerDownRight className="size-3.5" style={{ color: COR_DA_LIGACAO[a.tipo] }} aria-hidden />
                                                    <span style={{ color: COR_DA_LIGACAO[a.tipo] }}>{t(chaveDaLigacao(a.tipo, 'saindo'))}</span>
                                                    <span className="text-muted-foreground">
                                                        {alvo ? tituloDoDocumento(alvo) : a.destino}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}
