import { type CSSProperties, type JSX, useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Coins, FileStack, FileUp, Link2, Sparkles, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { TIPOS_DOCUMENTO, TIPOS_LIGACAO, type CadeiaDocumento } from '@notagrafo/core/documentos';
import { KpiCard } from '../../components/KpiCard.js';
import { PageHeader } from '../../components/PageHeader.js';
import { EmptyState, InlineError, LoadingSkeleton } from '../../components/shared.js';
import { GrafoDocumentos } from '../../components/documentos/GrafoDocumentos.js';
import { JanelaDeImportacao } from '../../components/documentos/Importacao.js';
import { TabelaDocumentos } from '../../components/documentos/TabelaDocumentos.js';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { Button } from '../../components/ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card.js';
import {
    useCadeiaDocumento,
    useCarregarExemplos,
    useDocumentos,
    useGrafoDocumentos,
    useResumoDocumentos,
} from '../../dados/hooks.js';
import { MODO_LOCAL } from '../../dados/modo.js';
import { COR_DA_LIGACAO, formatarMoedaCurta, VISUAL_DO_TIPO } from '../../lib/documentos.js';

/** O documento importado com mais ligações: o ponto de partida mais interessante. */
export function documentoEmDestaque(grafo: CadeiaDocumento | undefined): string | undefined {
    if (!grafo) return undefined;
    const grau = new Map<string, number>();
    for (const a of grafo.arestas) {
        grau.set(a.origem, (grau.get(a.origem) ?? 0) + 1);
        grau.set(a.destino, (grau.get(a.destino) ?? 0) + 1);
    }
    let melhor: string | undefined;
    let maior = 0;
    for (const n of grafo.nos) {
        const g = grau.get(n.chave) ?? 0;
        if (!n.pendente && g > maior) {
            maior = g;
            melhor = n.chave;
        }
    }
    return melhor;
}

/**
 * Início dos documentos: números gerais, a cadeia mais ligada, a divisão por
 * tipo e o que foi emitido por último. No modo local também é onde a pessoa
 * carrega os exemplos da demo.
 */
export function InicioDocumentosPage(): JSX.Element {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [importando, setImportando] = useState(false);
    const resumo = useResumoDocumentos();
    const recentes = useDocumentos({}, 1, 6);
    const grafo = useGrafoDocumentos();
    const exemplos = useCarregarExemplos();

    const destaque = useMemo(() => documentoEmDestaque(grafo.data), [grafo.data]);
    const cadeia = useCadeiaDocumento(destaque, 3);

    const r = resumo.data;
    const total = r ? TIPOS_DOCUMENTO.reduce((s, tipo) => s + r.porTipo[tipo], 0) : 0;
    const ligacoes = r ? Object.values(r.ligacoes).reduce((s, n) => s + n, 0) : 0;
    const valorNotas = r ? r.valorPorTipo.nfe + r.valorPorTipo.nfce + r.valorPorTipo.nfse : 0;
    const maiorTipo = r ? Math.max(1, ...TIPOS_DOCUMENTO.map((tipo) => r.porTipo[tipo])) : 1;

    const carregarExemplos = () =>
        exemplos.mutate(undefined, {
            onSuccess: (res) => toast.success(t('documentos.local.exemplosCarregados', { count: res.aceitos })),
            onError: () => toast.error(t('comum.erro')),
        });

    const acoes = (
        <>
            {MODO_LOCAL && (
                <Button type="button" variant="outline" onClick={carregarExemplos} disabled={exemplos.isPending}>
                    <Sparkles /> {t('documentos.acoes.carregarExemplos')}
                </Button>
            )}
            <Button type="button" onClick={() => setImportando(true)}>
                <FileUp /> {t('documentos.acoes.importar')}
            </Button>
        </>
    );

    return (
        <PageContainer>
            <PageHeader title={t('documentos.inicio.titulo')} description={t('documentos.inicio.descricao')} actions={acoes} />
            <JanelaDeImportacao aberta={importando} onAberta={setImportando} />

            {resumo.isError ? (
                <InlineError onRetry={() => void resumo.refetch()} />
            ) : resumo.isLoading ? (
                <LoadingSkeleton variant="kpis" linhas={4} />
            ) : total === 0 && (r?.pendentes ?? 0) === 0 ? (
                <EmptyState
                    icon={FileStack}
                    titulo={t('documentos.vazio.titulo')}
                    descricao={t(MODO_LOCAL ? 'documentos.vazio.descricaoLocal' : 'documentos.vazio.descricaoServidor')}
                    action={<div className="flex flex-wrap justify-center gap-2">{acoes}</div>}
                />
            ) : (
                <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                        {[
                            { label: t('documentos.kpi.documentos'), value: total.toLocaleString(i18n.language), icon: <FileStack />, hint: t('documentos.kpi.documentosDica') },
                            { label: t('documentos.kpi.valorNotas'), value: formatarMoedaCurta(valorNotas, i18n.language), icon: <Coins />, hint: t('documentos.kpi.valorNotasDica') },
                            { label: t('documentos.kpi.ligacoes'), value: ligacoes.toLocaleString(i18n.language), icon: <Link2 />, hint: t('documentos.kpi.ligacoesDica') },
                            { label: t('documentos.kpi.pendentes'), value: (r?.pendentes ?? 0).toLocaleString(i18n.language), icon: <Unlink />, hint: t('documentos.kpi.pendentesDica') },
                        ].map((k, i) => (
                            <div key={k.label} className="subir" style={{ '--atraso': `${i * 60}ms` } as CSSProperties}>
                                <KpiCard label={k.label} value={k.value} icon={k.icon} hint={k.hint} semTendencia />
                            </div>
                        ))}
                    </div>

                    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
                        <Card className="subir gap-3 overflow-hidden" style={{ '--atraso': '200ms' } as CSSProperties}>
                            <CardHeader className="flex flex-row items-start justify-between gap-2">
                                <div className="space-y-1">
                                    <CardTitle>{t('documentos.destaque.titulo')}</CardTitle>
                                    <p className="text-sm text-muted-foreground">{t('documentos.destaque.descricao')}</p>
                                </div>
                                {destaque && (
                                    <Button asChild variant="ghost" size="sm">
                                        <Link to={'/documents/$chave' as string} params={{ chave: destaque } as never}>
                                            {t('documentos.destaque.abrir')} <ArrowRight />
                                        </Link>
                                    </Button>
                                )}
                            </CardHeader>
                            <CardContent>
                                {cadeia.data ? (
                                    <div className="h-80 rounded-lg border bg-background/40 md:h-72">
                                        <GrafoDocumentos
                                            cadeia={cadeia.data}
                                            foco={destaque}
                                            interativo={false}
                                            onSelecionar={(chave) =>
                                                chave && navigate({ to: '/documents/$chave' as string, params: { chave } as never })
                                            }
                                        />
                                    </div>
                                ) : grafo.isLoading || cadeia.isLoading ? (
                                    <LoadingSkeleton variant="card" />
                                ) : (
                                    <p className="py-10 text-center text-sm text-muted-foreground">{t('documentos.destaque.vazio')}</p>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="subir gap-3" style={{ '--atraso': '260ms' } as CSSProperties}>
                            <CardHeader>
                                <CardTitle>{t('documentos.porTipo.titulo')}</CardTitle>
                            </CardHeader>
                            <CardContent className="flex flex-1 flex-col gap-3">
                                {TIPOS_DOCUMENTO.map((tipo) => {
                                    const n = r?.porTipo[tipo] ?? 0;
                                    const v = VISUAL_DO_TIPO[tipo];
                                    return (
                                        <Link
                                            key={tipo}
                                            to={'/documents' as string}
                                            search={{ tipo } as never}
                                            className="group block space-y-1"
                                            data-testid={`por-tipo-${tipo}`}
                                        >
                                            <div className="flex items-center justify-between text-sm">
                                                <span className="font-medium group-hover:text-primary">{v.rotulo}</span>
                                                <span className="tabular-nums text-muted-foreground">
                                                    {n}
                                                    {n > 0 && r && r.valorPorTipo[tipo] > 0 && (
                                                        <span className="text-xs"> · {formatarMoedaCurta(r.valorPorTipo[tipo], i18n.language)}</span>
                                                    )}
                                                </span>
                                            </div>
                                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className={`h-full rounded-full ${v.ponto} transition-[width] duration-700`}
                                                    style={{ width: `${(n / maiorTipo) * 100}%` }}
                                                />
                                            </div>
                                        </Link>
                                    );
                                })}
                                {(r?.pendentes ?? 0) > 0 && (
                                    <p className="pt-1 text-xs text-muted-foreground">
                                        {t('documentos.porTipo.pendentes', { count: r?.pendentes ?? 0 })}
                                    </p>
                                )}
                                {ligacoes > 0 && r && (
                                    <div className="mt-auto border-t pt-3" data-testid="ligacoes-por-tipo">
                                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                            {t('documentos.porTipo.ligacoes')}
                                        </p>
                                        <ul className="flex flex-wrap gap-2">
                                            {TIPOS_LIGACAO.filter((tipo) => r.ligacoes[tipo] > 0).map((tipo) => (
                                                <li key={tipo}>
                                                    <Link
                                                        to={'/links' as string}
                                                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:bg-muted/50"
                                                    >
                                                        <span
                                                            aria-hidden
                                                            className="size-2 rounded-full"
                                                            style={{ backgroundColor: COR_DA_LIGACAO[tipo] }}
                                                        />
                                                        {t(`documentos.ligacao.nome.${tipo}`)}
                                                        <span className="tabular-nums text-muted-foreground">{r.ligacoes[tipo]}</span>
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>

                    <Card className="subir gap-0 overflow-hidden py-0" style={{ '--atraso': '320ms' } as CSSProperties}>
                        <CardHeader className="flex flex-row items-center justify-between border-b py-4">
                            <CardTitle>{t('documentos.recentes.titulo')}</CardTitle>
                            <Button asChild variant="ghost" size="sm">
                                <Link to={'/documents' as string}>
                                    {t('documentos.recentes.verTodos')} <ArrowRight />
                                </Link>
                            </Button>
                        </CardHeader>
                        <TabelaDocumentos itens={recentes.data?.itens ?? []} carregando={recentes.isLoading} compacta />
                    </Card>
                </div>
            )}
        </PageContainer>
    );
}
