import { type JSX, useMemo, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Waypoints, X } from 'lucide-react';
import { GRAFO_LIMITE_PADRAO, TIPOS_DOCUMENTO, TIPOS_LIGACAO, type TipoDocumento } from '@notagrafo/core/documentos';
import { EmptyState, InlineError, LoadingSkeleton } from '../../components/shared.js';
import { GrafoDocumentos } from '../../components/documentos/GrafoDocumentos.js';
import { filtrarPorTipo } from '../../components/documentos/grafo.layout.js';
import { SeloTipo } from '../../components/documentos/SeloTipo.js';
import { Button } from '../../components/ui/button.js';
import { useDocumento, useGrafoDocumentos, useResumoDocumentos } from '../../dados/hooks.js';
import {
    chaveDaLigacao,
    COR_DA_LIGACAO,
    formatarData,
    formatarMoeda,
    tituloDoDocumento,
    VISUAL_DO_TIPO,
} from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';

/**
 * Explorador das ligações: todos os documentos recentes e o que se liga a
 * eles num grafo só. Dá para esconder tipos e clicar num documento para ver
 * as ligações dele ao lado. `?foco=chave` abre já com um documento escolhido.
 */
export function LigacoesPage(): JSX.Element {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { foco } = useSearch({ strict: false }) as { foco?: string };
    const grafo = useGrafoDocumentos(GRAFO_LIMITE_PADRAO);
    const resumo = useResumoDocumentos();
    // O grafo foi cortado só quando há mais documentos importados que o limite;
    // contar os nós não serve, porque eles incluem os ligados e os pendentes.
    const importados = resumo.data ? TIPOS_DOCUMENTO.reduce((s, tipo) => s + resumo.data.porTipo[tipo], 0) : 0;
    const [visiveis, setVisiveis] = useState<ReadonlySet<TipoDocumento>>(() => new Set(TIPOS_DOCUMENTO));

    const filtrado = useMemo(() => (grafo.data ? filtrarPorTipo(grafo.data, visiveis) : undefined), [grafo.data, visiveis]);
    const selecionar = (chave: string | undefined) =>
        void navigate({ to: '/links' as string, search: { foco: chave } as never, replace: true });
    const alternar = (tipo: TipoDocumento) =>
        setVisiveis((atual) => {
            const novo = new Set(atual);
            if (novo.has(tipo)) novo.delete(tipo);
            else novo.add(tipo);
            return novo;
        });

    return (
        <div className="relative flex h-full min-h-0 flex-col">
            <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 md:px-6">
                <div className="flex items-center gap-2">
                    <Waypoints className="size-5 text-primary" aria-hidden />
                    <h2 className="text-lg font-semibold tracking-tight">{t('documentos.grafo.titulo')}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('documentos.grafo.tipos')}>
                    {TIPOS_DOCUMENTO.map((tipo) => {
                        const ligado = visiveis.has(tipo);
                        return (
                            <button
                                key={tipo}
                                type="button"
                                aria-pressed={ligado}
                                onClick={() => alternar(tipo)}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                                    ligado ? 'text-foreground' : 'text-muted-foreground line-through opacity-60',
                                )}
                            >
                                <span aria-hidden className={cn('size-2 rounded-full', VISUAL_DO_TIPO[tipo].ponto)} />
                                {VISUAL_DO_TIPO[tipo].rotulo}
                            </button>
                        );
                    })}
                </div>
                <ul className="ml-auto hidden flex-wrap items-center gap-3 text-xs text-muted-foreground lg:flex" aria-label={t('documentos.grafo.legenda')}>
                    {TIPOS_LIGACAO.map((tipo) => (
                        <li key={tipo} className="flex items-center gap-1.5">
                            <svg width="18" height="6" aria-hidden>
                                <line x1="0" y1="3" x2="18" y2="3" stroke={COR_DA_LIGACAO[tipo]} strokeWidth="2" strokeDasharray="4 3" />
                            </svg>
                            {t(`documentos.ligacao.nome.${tipo}`)}
                        </li>
                    ))}
                </ul>
            </div>

            <div className="relative min-h-0 flex-1">
                {grafo.isError ? (
                    <div className="p-6"><InlineError onRetry={() => void grafo.refetch()} /></div>
                ) : grafo.isLoading || !filtrado ? (
                    <div className="p-6"><LoadingSkeleton variant="card" /></div>
                ) : filtrado.nos.length === 0 ? (
                    <div className="p-6">
                        <EmptyState
                            icon={Waypoints}
                            titulo={t('documentos.grafo.vazio')}
                            descricao={t('documentos.grafo.vazioDescricao')}
                            action={
                                <Button asChild>
                                    <Link to={'/documents' as string}>{t('documentos.titulo')}</Link>
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <>
                        <GrafoDocumentos cadeia={filtrado} foco={foco} onSelecionar={selecionar} painelDireita={300} />
                        {importados > GRAFO_LIMITE_PADRAO && (
                            <p className="pointer-events-none absolute bottom-3 left-4 text-xs text-muted-foreground">
                                {t('documentos.grafo.limite', { n: GRAFO_LIMITE_PADRAO })}
                            </p>
                        )}
                        {foco && <PainelSelecionado chave={foco} onFechar={() => selecionar(undefined)} onSelecionar={selecionar} />}
                    </>
                )}
            </div>
        </div>
    );
}

/** Painel do documento escolhido no grafo, com as ligações dele. */
function PainelSelecionado({
    chave,
    onFechar,
    onSelecionar,
}: {
    chave: string;
    onFechar: () => void;
    onSelecionar: (chave: string) => void;
}): JSX.Element {
    const { t, i18n } = useTranslation();
    const doc = useDocumento(chave);
    const d = doc.data;
    return (
        <aside
            className="subir absolute right-4 top-4 w-[300px] max-w-[calc(100%-2rem)] space-y-3 rounded-xl border bg-card/95 p-4 shadow-lg backdrop-blur"
            aria-label={t('documentos.grafo.selecionado')}
            data-testid="painel-selecionado"
        >
            <div className="flex items-start justify-between gap-2">
                <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">{t('documentos.grafo.selecionado')}</p>
                <button type="button" onClick={onFechar} aria-label={t('comum.fechar')} className="rounded p-0.5 text-muted-foreground hover:bg-muted">
                    <X className="size-4" />
                </button>
            </div>
            {!d ? (
                doc.isLoading ? <LoadingSkeleton variant="lines" linhas={3} /> : <p className="text-sm text-muted-foreground">{t('documentos.naoEncontrado.titulo')}</p>
            ) : (
                <>
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <SeloTipo doc={d} />
                            <span className="font-semibold">{tituloDoDocumento(d)}</span>
                        </div>
                        {d.pendente ? (
                            <p className="text-xs text-muted-foreground">{t('documentos.detalhe.pendenteTexto')}</p>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                {d.emitente?.razaoSocial} · {formatarData(d.dataEmissao, i18n.language)} · {formatarMoeda(d.valorTotal, i18n.language)}
                            </p>
                        )}
                    </div>
                    {d.ligacoes.length > 0 && (
                        <ul className="space-y-1 text-xs">
                            {d.ligacoes.map((l) => (
                                <li key={`${l.sentido}-${l.tipo}-${l.documento.chave}`} className="flex items-center gap-1.5">
                                    <span style={{ color: COR_DA_LIGACAO[l.tipo] }}>{t(chaveDaLigacao(l.tipo, l.sentido))}</span>
                                    <button
                                        type="button"
                                        className="truncate text-left hover:text-primary hover:underline"
                                        onClick={() => onSelecionar(l.documento.chave)}
                                    >
                                        {tituloDoDocumento(l.documento)}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {!d.pendente && (
                        <Button asChild size="sm" className="w-full">
                            <Link to={'/documents/$chave' as string} params={{ chave: d.chave } as never}>
                                {t('documentos.acoes.abrir')} <ArrowRight />
                            </Link>
                        </Button>
                    )}
                </>
            )}
        </aside>
    );
}
