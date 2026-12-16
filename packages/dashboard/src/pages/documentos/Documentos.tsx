import { type JSX, useEffect, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { FileText, FileUp, Search } from 'lucide-react';
import { TIPOS_DOCUMENTO } from '@notagrafo/core/documentos';
import { PageHeader } from '../../components/PageHeader.js';
import { InlineError } from '../../components/shared.js';
import { TablePagination } from '../../components/TablePagination.js';
import { JanelaDeImportacao, ZonaDeImportacao } from '../../components/documentos/Importacao.js';
import { TabelaDocumentos } from '../../components/documentos/TabelaDocumentos.js';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { Input } from '../../components/ui/input.js';
import { Label } from '../../components/ui/label.js';
import { Switch } from '../../components/ui/switch.js';
import { useDocumentos, useResumoDocumentos } from '../../dados/hooks.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { VISUAL_DO_TIPO, type BuscaDocumentos } from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';

/**
 * Lista de documentos: filtro por tipo (com a contagem de cada um), busca por
 * chave, número, empresa ou CNPJ, e a opção de ver também os pendentes. Os
 * filtros ficam na URL, então dá para guardar e compartilhar a lista.
 */
export function DocumentosPage(): JSX.Element {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const filtros = useSearch({ strict: false }) as BuscaDocumentos;
    const [texto, setTexto] = useState(filtros.busca ?? '');
    const busca = useDebouncedValue(texto.trim(), 300);
    const [pagina, setPagina] = useState(0);
    const [porPagina, setPorPagina] = useState(25);
    const [importando, setImportando] = useState(false);
    const [zonaUsada, setZonaUsada] = useState(false);

    const mudar = (novo: Partial<BuscaDocumentos>) =>
        void navigate({ to: '/documents' as string, search: { ...filtros, ...novo } as never, replace: true });

    useEffect(() => {
        if ((filtros.busca ?? '') !== busca) mudar({ busca: busca || undefined });
        // só reage à busca digitada; os outros filtros já estão na URL
    }, [busca]);
    useEffect(() => setPagina(0), [filtros.tipo, filtros.busca, filtros.pendentes, porPagina]);

    const resumo = useResumoDocumentos();
    const lista = useDocumentos(
        { tipo: filtros.tipo, busca: filtros.busca, incluirPendentes: filtros.pendentes },
        pagina + 1,
        porPagina,
    );
    const contagem = resumo.data?.porTipo;
    const total = contagem ? TIPOS_DOCUMENTO.reduce((s, tipo) => s + contagem[tipo], 0) : undefined;

    return (
        <PageContainer>
            <PageHeader
                icon={FileText}
                title={t('documentos.titulo')}
                description={t('documentos.descricao')}
                actions={
                    <Button type="button" onClick={() => setImportando(true)}>
                        <FileUp /> {t('documentos.acoes.importar')}
                    </Button>
                }
            />
            <JanelaDeImportacao aberta={importando} onAberta={setImportando} />

            <div className="space-y-4">
                {/* A zona fica depois da primeira importação, senão o relatório some junto com ela. */}
                {(total === 0 || zonaUsada) && <ZonaDeImportacao compacta={(total ?? 0) > 0} onUsada={() => setZonaUsada(true)} />}

                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('documentos.colunas.tipo')}>
                    <Chip ativo={!filtros.tipo} onClick={() => mudar({ tipo: undefined })} rotulo={t('documentos.filtros.todos')} n={total} />
                    {TIPOS_DOCUMENTO.map((tipo) => (
                        <Chip
                            key={tipo}
                            ativo={filtros.tipo === tipo}
                            onClick={() => mudar({ tipo: filtros.tipo === tipo ? undefined : tipo })}
                            rotulo={VISUAL_DO_TIPO[tipo].rotulo}
                            n={contagem?.[tipo]}
                            ponto={VISUAL_DO_TIPO[tipo].ponto}
                        />
                    ))}
                    <div className="ml-auto flex items-center gap-2">
                        <Switch
                            id="docs-pendentes"
                            checked={!!filtros.pendentes}
                            onCheckedChange={(v) => mudar({ pendentes: v || undefined })}
                        />
                        <Label htmlFor="docs-pendentes" className="text-sm font-normal text-muted-foreground">
                            {t('documentos.filtros.pendentes')}
                            {(resumo.data?.pendentes ?? 0) > 0 && ` (${resumo.data?.pendentes})`}
                        </Label>
                    </div>
                </div>

                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input
                        value={texto}
                        onChange={(e) => setTexto(e.target.value)}
                        placeholder={t('documentos.filtros.busca')}
                        aria-label={t('documentos.filtros.busca')}
                        className="pl-9"
                    />
                </div>

                {lista.isError ? (
                    <InlineError onRetry={() => void lista.refetch()} />
                ) : (
                    <Card className="gap-0 overflow-hidden py-0">
                        <TabelaDocumentos itens={lista.data?.itens ?? []} carregando={lista.isLoading} />
                        <TablePagination
                            page={pagina}
                            pageSize={porPagina}
                            total={lista.data?.total}
                            hasPrev={pagina > 0}
                            hasNext={!!lista.data && (pagina + 1) * porPagina < lista.data.total}
                            onPrev={() => setPagina((p) => Math.max(0, p - 1))}
                            onNext={() => setPagina((p) => p + 1)}
                            onPageSize={setPorPagina}
                        />
                    </Card>
                )}
            </div>
        </PageContainer>
    );
}

function Chip({
    ativo,
    onClick,
    rotulo,
    n,
    ponto,
}: {
    ativo: boolean;
    onClick: () => void;
    rotulo: string;
    n?: number;
    ponto?: string;
}): JSX.Element {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={ativo}
            className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition-colors',
                ativo ? 'border-primary bg-primary/12 text-primary' : 'text-muted-foreground hover:border-primary/50 hover:text-foreground',
            )}
        >
            {ponto && <span aria-hidden className={cn('size-2 rounded-full', ponto)} />}
            {rotulo}
            {n !== undefined && <span className="tabular-nums text-xs opacity-70">{n}</span>}
        </button>
    );
}
