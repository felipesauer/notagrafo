import { type CSSProperties, type JSX, type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Download, FileQuestion, Waypoints } from 'lucide-react';
import type { DocumentoDetalhe, DocumentoFiscal, DocumentoResumo } from '@notagrafo/core/documentos';
import { PageHeader } from '../../components/PageHeader.js';
import { EmptyState, InlineError, LoadingSkeleton } from '../../components/shared.js';
import { CadeiaDocumentos, ordemDaCadeia } from '../../components/documentos/CadeiaDocumentos.js';
import { GrafoDocumentos } from '../../components/documentos/GrafoDocumentos.js';
import { JanelaDeImportacao } from '../../components/documentos/Importacao.js';
import { SeloTipo } from '../../components/documentos/SeloTipo.js';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { Button } from '../../components/ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card.js';
import { useCadeiaDocumento, useDocumento } from '../../dados/hooks.js';
import {
    chaveDaLigacao,
    COR_DA_LIGACAO,
    formatarChave,
    formatarData,
    formatarDocumento,
    formatarMoeda,
    MODELO_DO_TIPO,
    tituloDoDocumento,
    visualDoDocumento,
} from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';

/** Baixa o documento lido, no modelo comum, como JSON. */
function baixarJson(doc: DocumentoFiscal): void {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.tipo}-${doc.chave}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Um documento: cabeçalho com a chave, a cadeia de documentos ligados (em
 * lista e em grafo), o resumo do que o XML diz e a linha do tempo da cadeia.
 */
export function DocumentoPage(): JSX.Element {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { chave } = useParams({ strict: false }) as { chave: string };
    const detalhe = useDocumento(chave);
    const cadeia = useCadeiaDocumento(chave);
    const [importando, setImportando] = useState(false);
    const voltar = () => void navigate({ to: '/documents' as string });

    if (detalhe.isLoading) return <PageContainer><LoadingSkeleton variant="card" /></PageContainer>;
    if (detalhe.isError) return <PageContainer><InlineError onRetry={() => void detalhe.refetch()} /></PageContainer>;
    const doc = detalhe.data;
    if (!doc) {
        return (
            <PageContainer>
                <PageHeader title={t('documentos.naoEncontrado.titulo')} onBack={voltar} />
                <EmptyState icon={FileQuestion} titulo={t('documentos.naoEncontrado.titulo')} descricao={t('documentos.naoEncontrado.descricao')} />
            </PageContainer>
        );
    }

    return (
        <PageContainer>
            <JanelaDeImportacao aberta={importando} onAberta={setImportando} />
            <PageHeader
                onBack={voltar}
                title={
                    <span className="flex flex-wrap items-center gap-3">
                        <SeloTipo doc={doc} className="text-xs" />
                        {tituloDoDocumento(doc)}
                    </span>
                }
                description={<Subtitulo doc={doc} />}
                actions={
                    <>
                        <Button asChild variant="outline" size="sm">
                            <Link to={'/links' as string} search={{ foco: doc.chave } as never}>
                                <Waypoints /> {t('documentos.acoes.verNoGrafo')}
                            </Link>
                        </Button>
                        {doc.conteudo && (
                            <Button type="button" variant="outline" size="sm" onClick={() => baixarJson(doc.conteudo as DocumentoFiscal)}>
                                <Download /> {t('documentos.acoes.baixarJson')}
                            </Button>
                        )}
                    </>
                }
            />

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:min-w-0">
                <div className="space-y-6">
                    <Card className="subir gap-3">
                        <CardHeader>
                            <CardTitle>{t('documentos.detalhe.cadeia')}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {cadeia.data && cadeia.data.nos.length > 1 ? (
                                <>
                                    <div className="h-56 rounded-lg border bg-background/40">
                                        <GrafoDocumentos
                                            cadeia={cadeia.data}
                                            foco={doc.chave}
                                            interativo={false}
                                            onSelecionar={(c) => c && c !== doc.chave && navigate({ to: '/documents/$chave' as string, params: { chave: c } as never })}
                                        />
                                    </div>
                                    <CadeiaDocumentos cadeia={cadeia.data} atual={doc.chave} onImportar={() => setImportando(true)} />
                                </>
                            ) : cadeia.isLoading ? (
                                <LoadingSkeleton variant="lines" />
                            ) : (
                                <p className="text-sm text-muted-foreground">{t('documentos.detalhe.semLigacoes')}</p>
                            )}
                        </CardContent>
                    </Card>
                    {doc.conteudo && (doc.conteudo.tipo === 'nfe' || doc.conteudo.tipo === 'nfce') && doc.conteudo.itens.length > 0 && (
                        <Itens doc={doc.conteudo} />
                    )}
                </div>

                <div className="space-y-6">
                    <Card className="subir gap-3" style={{ '--atraso': '80ms' } as CSSProperties}>
                        <CardHeader>
                            <CardTitle>{t('documentos.detalhe.resumo')}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Resumo doc={doc} />
                        </CardContent>
                    </Card>
                    {doc.ligacoes.length > 0 && (
                        <Card className="subir gap-3" style={{ '--atraso': '140ms' } as CSSProperties}>
                            <CardHeader>
                                <CardTitle>{t('documentos.detalhe.ligacoes')}</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ul className="space-y-2 text-sm">
                                    {doc.ligacoes.map((l) => (
                                        <li key={`${l.sentido}-${l.tipo}-${l.documento.chave}`} className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-medium" style={{ color: COR_DA_LIGACAO[l.tipo] }}>
                                                {t(chaveDaLigacao(l.tipo, l.sentido))}
                                            </span>
                                            <SeloTipo doc={l.documento} />
                                            <LinkDocumento doc={l.documento} />
                                        </li>
                                    ))}
                                </ul>
                            </CardContent>
                        </Card>
                    )}
                    {cadeia.data && cadeia.data.nos.length > 1 && (
                        <Card className="subir gap-3" style={{ '--atraso': '200ms' } as CSSProperties}>
                            <CardHeader>
                                <CardTitle>{t('documentos.detalhe.linhaDoTempo')}</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <LinhaDoTempo nos={cadeia.data.nos} atual={doc.chave} />
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>
        </PageContainer>
    );
}

function Subtitulo({ doc }: { doc: DocumentoDetalhe }): JSX.Element {
    const { t } = useTranslation();
    const [copiado, setCopiado] = useState(false);
    const copiar = () => {
        void navigator.clipboard?.writeText(doc.chave).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
        });
    };
    return (
        <span className="flex flex-col gap-1">
            <span>
                {doc.tipo && t('documentos.detalhe.modelo', { modelo: MODELO_DO_TIPO[doc.tipo] })}
                {doc.pendente && ` · ${t('documentos.pendente')}`}
            </span>
            <span className="flex items-center gap-1.5">
                <span className="font-mono text-xs tracking-wide text-foreground/80" aria-label={t('documentos.detalhe.chave')}>
                    {formatarChave(doc.chave)}
                </span>
                <button
                    type="button"
                    onClick={copiar}
                    aria-label={t('documentos.detalhe.copiarChave')}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                    {copiado ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
                </button>
            </span>
        </span>
    );
}

function LinkDocumento({ doc }: { doc: DocumentoResumo }): JSX.Element {
    if (doc.pendente) return <span className="text-muted-foreground">{tituloDoDocumento(doc)}</span>;
    return (
        <Link to={'/documents/$chave' as string} params={{ chave: doc.chave } as never} className="hover:text-primary hover:underline">
            {tituloDoDocumento(doc)}
        </Link>
    );
}

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }): JSX.Element {
    return (
        <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 py-1.5 text-sm">
            <dt className="text-muted-foreground">{rotulo}</dt>
            <dd className="min-w-0 break-words">{children}</dd>
        </div>
    );
}

function Empresa({ nome, documento, uf }: { nome?: string; documento?: string; uf?: string }): JSX.Element {
    return (
        <span className="flex flex-col">
            <span>{nome ?? '-'}</span>
            {documento && (
                <span className="font-mono text-xs text-muted-foreground">
                    {formatarDocumento(documento)}
                    {uf && ` · ${uf}`}
                </span>
            )}
        </span>
    );
}

/** O que o XML diz, com os campos que importam para cada tipo. */
function Resumo({ doc }: { doc: DocumentoDetalhe }): JSX.Element {
    const { t, i18n } = useTranslation();
    if (doc.pendente || !doc.conteudo) return <p className="text-sm text-muted-foreground">{t('documentos.detalhe.pendenteTexto')}</p>;
    const c = doc.conteudo;
    const lang = i18n.language;
    return (
        <dl className="divide-y divide-border/60">
            <Campo rotulo={t('documentos.detalhe.emitente')}>
                <Empresa nome={c.emitente.nome} documento={c.emitente.documento} uf={c.emitente.uf} />
            </Campo>
            {c.destinatario && (
                <Campo rotulo={t('documentos.detalhe.destinatario')}>
                    <Empresa nome={c.destinatario.nome} documento={c.destinatario.documento} uf={c.destinatario.uf} />
                </Campo>
            )}
            <Campo rotulo={t('documentos.detalhe.emissao')}>{formatarData(c.dataEmissao, lang, true)}</Campo>
            <Campo rotulo={t('documentos.detalhe.numeroSerie')}>
                {c.numero} / {c.serie}
            </Campo>
            <Campo rotulo={t(`documentos.detalhe.valor.${c.tipo}`)}>
                <span className="font-semibold tabular-nums">{formatarMoeda(c.valorTotal, lang)}</span>
            </Campo>
            {(c.tipo === 'nfe' || c.tipo === 'nfce') && c.naturezaOperacao && (
                <Campo rotulo={t('documentos.detalhe.natureza')}>{c.naturezaOperacao}</Campo>
            )}
            {c.tipo === 'cte' && (
                <>
                    <Campo rotulo={t('documentos.detalhe.percurso')}>
                        {[c.origem.municipio, c.origem.uf].filter(Boolean).join('/')} → {[c.destino.municipio, c.destino.uf].filter(Boolean).join('/')}
                    </Campo>
                    {c.modal && <Campo rotulo={t('documentos.detalhe.modal')}>{t(`documentos.modal.${c.modal}`)}</Campo>}
                    {c.tomador && <Campo rotulo={t('documentos.detalhe.tomador')}>{t(`documentos.tomador.${c.tomador}`)}</Campo>}
                    {c.valorCarga !== undefined && <Campo rotulo={t('documentos.detalhe.valorCarga')}>{formatarMoeda(c.valorCarga, lang)}</Campo>}
                    {c.produtoPredominante && <Campo rotulo={t('documentos.detalhe.produto')}>{c.produtoPredominante}</Campo>}
                </>
            )}
            {c.tipo === 'mdfe' && (
                <>
                    <Campo rotulo={t('documentos.detalhe.percurso')}>
                        {c.ufInicio} → {c.ufFim}
                    </Campo>
                    {c.modal && <Campo rotulo={t('documentos.detalhe.modal')}>{t(`documentos.modal.${c.modal}`)}</Campo>}
                    {c.municipiosCarregamento.length > 0 && (
                        <Campo rotulo={t('documentos.detalhe.carregamento')}>{c.municipiosCarregamento.join(', ')}</Campo>
                    )}
                    {c.municipiosDescarregamento.length > 0 && (
                        <Campo rotulo={t('documentos.detalhe.descarregamento')}>{c.municipiosDescarregamento.join(', ')}</Campo>
                    )}
                    {c.pesoCarga !== undefined && (
                        <Campo rotulo={t('documentos.detalhe.peso')}>{c.pesoCarga.toLocaleString(lang)}</Campo>
                    )}
                </>
            )}
            {c.tipo === 'nfse' && (
                <>
                    {c.descricaoServico && <Campo rotulo={t('documentos.detalhe.servico')}>{c.descricaoServico}</Campo>}
                    {c.codigoServico && <Campo rotulo={t('documentos.detalhe.codigoServico')}>{c.codigoServico}</Campo>}
                    {c.municipioIncidencia && <Campo rotulo={t('documentos.detalhe.municipio')}>{c.municipioIncidencia}</Campo>}
                    {c.valorIss !== undefined && <Campo rotulo={t('documentos.detalhe.iss')}>{formatarMoeda(c.valorIss, lang)}</Campo>}
                </>
            )}
        </dl>
    );
}

function Itens({ doc }: { doc: Extract<DocumentoFiscal, { tipo: 'nfe' | 'nfce' }> }): JSX.Element {
    const { t, i18n } = useTranslation();
    return (
        <Card className="subir gap-3" style={{ '--atraso': '120ms' } as CSSProperties}>
            <CardHeader>
                <CardTitle>{t('documentos.detalhe.itens', { count: doc.itens.length })}</CardTitle>
            </CardHeader>
            <CardContent>
                <ul className="divide-y divide-border/60 text-sm">
                    {doc.itens.map((item) => (
                        <li key={item.numero} className="flex items-baseline justify-between gap-3 py-2">
                            <span className="min-w-0">
                                <span className="block truncate">{item.descricao}</span>
                                <span className="text-xs text-muted-foreground">
                                    {item.quantidade.toLocaleString(i18n.language)} {item.unidade ?? ''} × {formatarMoeda(item.valorUnitario, i18n.language)}
                                    {item.ncm && ` · NCM ${item.ncm}`}
                                </span>
                            </span>
                            <span className="shrink-0 tabular-nums">{formatarMoeda(item.valorTotal, i18n.language)}</span>
                        </li>
                    ))}
                </ul>
            </CardContent>
        </Card>
    );
}

/** A cadeia na ordem em que os documentos foram emitidos. */
function LinhaDoTempo({ nos, atual }: { nos: readonly DocumentoResumo[]; atual: string }): JSX.Element {
    const { t, i18n } = useTranslation();
    const emitidos = ordemDaCadeia(nos).filter((n) => !n.pendente);
    return (
        <ol className="relative ml-1.5 space-y-4 border-l pl-5">
            {emitidos.map((n) => (
                <li key={n.chave} className="relative">
                    <span
                        aria-hidden
                        className={cn('absolute -left-[26px] top-1 size-2.5 rounded-full ring-4 ring-card', visualDoDocumento(n).ponto)}
                    />
                    <p className="text-xs tabular-nums text-muted-foreground">{formatarData(n.dataEmissao, i18n.language, true)}</p>
                    <p className={cn('text-sm', n.chave === atual && 'font-semibold text-primary')}>
                        {tituloDoDocumento(n)}
                        {n.emitente && <span className="font-normal text-muted-foreground"> · {n.emitente.razaoSocial}</span>}
                    </p>
                </li>
            ))}
            {emitidos.length < nos.length && (
                <li className="text-xs text-muted-foreground">{t('documentos.detalhe.pendentesNaCadeia', { count: nos.length - emitidos.length })}</li>
            )}
        </ol>
    );
}
