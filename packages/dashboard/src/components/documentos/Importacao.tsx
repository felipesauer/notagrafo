import { type DragEvent, type JSX, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, FileUp, Loader2 } from 'lucide-react';
import { ROTULO_DOCUMENTO, TIPOS_DOCUMENTO } from '@notagrafo/core/documentos';
import type { ArquivoParaImportar, ResultadoImportacao } from '../../dados/fonte.js';
import { useImportarDocumentos } from '../../dados/hooks.js';
import { MODO_LOCAL } from '../../dados/modo.js';
import { cn } from '../../lib/utils.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog.js';

/** No modo local só XML; com servidor também ZIP, que o worker abre. */
const ACEITOS = MODO_LOCAL ? '.xml' : '.xml,.zip';

function paraImportar(lista: FileList | null): ArquivoParaImportar[] {
    return Array.from(lista ?? []).map((f) => ({ nome: f.name, arquivo: f }));
}

/**
 * Área de soltar arquivos: arrastar ou clicar para escolher. Mostra o
 * resultado da última importação logo abaixo.
 */
export function ZonaDeImportacao({
    compacta = false,
    className,
    onUsada,
}: {
    compacta?: boolean;
    className?: string;
    /** Avisa a tela de que houve uma importação, para ela manter o relatório à vista. */
    onUsada?: () => void;
}): JSX.Element {
    const { t } = useTranslation();
    const importar = useImportarDocumentos();
    const entrada = useRef<HTMLInputElement>(null);
    const id = useId();
    const [arrastando, setArrastando] = useState(false);

    const enviar = (arquivos: ArquivoParaImportar[]) => {
        if (arquivos.length === 0) return;
        onUsada?.();
        importar.mutate(arquivos);
    };
    const soltar = (e: DragEvent<HTMLLabelElement>) => {
        e.preventDefault();
        setArrastando(false);
        enviar(paraImportar(e.dataTransfer.files));
    };

    return (
        <div className={cn('space-y-3', className)}>
            <label
                htmlFor={id}
                onDragOver={(e) => {
                    e.preventDefault();
                    setArrastando(true);
                }}
                onDragLeave={() => setArrastando(false)}
                onDrop={soltar}
                data-testid="zona-importacao"
                className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center transition-colors',
                    compacta ? 'px-4 py-5' : 'px-6 py-10',
                    arrastando ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/60 hover:bg-muted/40',
                )}
            >
                {importar.isPending ? (
                    <Loader2 className="size-6 animate-spin text-primary" aria-hidden />
                ) : (
                    <FileUp className="size-6 text-primary" aria-hidden />
                )}
                <span className="text-sm font-medium">
                    {importar.isPending
                        ? t('documentos.importar.lendo')
                        : t(MODO_LOCAL ? 'documentos.importar.soltarLocal' : 'documentos.importar.soltar')}
                </span>
                {!importar.isPending && <span className="text-xs text-muted-foreground">{t('documentos.importar.escolher')}</span>}
                <input
                    id={id}
                    ref={entrada}
                    type="file"
                    multiple
                    accept={ACEITOS}
                    className="sr-only"
                    onChange={(e) => {
                        enviar(paraImportar(e.target.files));
                        if (entrada.current) entrada.current.value = '';
                    }}
                />
            </label>
            {importar.data && <RelatorioDeImportacao resultado={importar.data} />}
            {importar.isError && (
                <p role="alert" className="text-sm text-destructive">
                    {importar.error instanceof Error ? importar.error.message : t('comum.erro')}
                </p>
            )}
        </div>
    );
}

/** O que entrou, o que já existia e o que deu problema, arquivo por arquivo. */
export function RelatorioDeImportacao({ resultado }: { resultado: ResultadoImportacao }): JSX.Element {
    const { t } = useTranslation();
    const tipos = TIPOS_DOCUMENTO.filter((tipo) => (resultado.porTipo[tipo] ?? 0) > 0);
    return (
        <div role="status" className="space-y-2 rounded-lg border bg-card px-4 py-3 text-sm subir">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {resultado.aceitos > 0 && (
                    <span className="flex items-center gap-1.5 text-primary">
                        <CheckCircle2 className="size-4" aria-hidden />
                        {t(MODO_LOCAL ? 'documentos.importar.aceitos' : 'documentos.importar.enviados', { count: resultado.aceitos })}
                    </span>
                )}
                {resultado.duplicados > 0 && (
                    <span className="text-muted-foreground">{t('documentos.importar.duplicados', { count: resultado.duplicados })}</span>
                )}
                {resultado.erros.length > 0 && (
                    <span className="flex items-center gap-1.5 text-destructive">
                        <AlertTriangle className="size-4" aria-hidden />
                        {t('documentos.importar.erros', { count: resultado.erros.length })}
                    </span>
                )}
                {resultado.aceitos === 0 && resultado.duplicados === 0 && resultado.erros.length === 0 && (
                    <span className="text-muted-foreground">{t('documentos.importar.nada')}</span>
                )}
            </div>
            {tipos.length > 0 && (
                <p className="text-xs text-muted-foreground">
                    {tipos.map((tipo) => `${resultado.porTipo[tipo]} ${ROTULO_DOCUMENTO[tipo]}`).join(' · ')}
                </p>
            )}
            {!MODO_LOCAL && resultado.jobs.length > 0 && (
                <p className="text-xs text-muted-foreground">{t('documentos.importar.processando')}</p>
            )}
            {resultado.erros.length > 0 && (
                <ul className="max-h-32 space-y-1 overflow-auto text-xs">
                    {resultado.erros.map((e, i) => (
                        <li key={`${e.arquivo}-${i}`}>
                            <span className="font-mono">{e.arquivo}</span>: <span className="text-muted-foreground">{e.motivo}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/** Janela de importação, aberta pelos botões "Importar XML". */
export function JanelaDeImportacao({ aberta, onAberta }: { aberta: boolean; onAberta: (v: boolean) => void }): JSX.Element {
    const { t } = useTranslation();
    return (
        <Dialog open={aberta} onOpenChange={onAberta}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t('documentos.importar.titulo')}</DialogTitle>
                    <DialogDescription>
                        {t(MODO_LOCAL ? 'documentos.importar.descricaoLocal' : 'documentos.importar.descricaoServidor')}
                    </DialogDescription>
                </DialogHeader>
                <ZonaDeImportacao />
            </DialogContent>
        </Dialog>
    );
}
