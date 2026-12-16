import { type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HardDrive, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLimparDocumentos, useUsoLocal } from '../../dados/hooks.js';
import { formatarBytes } from '../../lib/documentos.js';
import { Button } from '../ui/button.js';
import { Progress } from '../ui/progress.js';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip.js';

/**
 * Quadro do modo demo no menu lateral: avisa que os dados ficam só neste
 * navegador, mostra quanto do espaço já foi usado e deixa apagar tudo. Apagar
 * pede um segundo clique para confirmar.
 */
export function ModoDemoLocal({ expandido }: { expandido: boolean }): JSX.Element {
    const { t, i18n } = useTranslation();
    const uso = useUsoLocal();
    const limpar = useLimparDocumentos();
    const [confirmando, setConfirmando] = useState(false);

    useEffect(() => {
        if (!confirmando) return;
        const id = setTimeout(() => setConfirmando(false), 4000);
        return () => clearTimeout(id);
    }, [confirmando]);

    if (!expandido) {
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    <span className="mx-auto flex size-9 items-center justify-center rounded-[10px] text-primary" aria-label={t('documentos.local.titulo')}>
                        <HardDrive className="size-[18px]" />
                    </span>
                </TooltipTrigger>
                <TooltipContent side="right">{t('documentos.local.titulo')}</TooltipContent>
            </Tooltip>
        );
    }

    const bytes = uso.data?.bytes ?? 0;
    const limite = uso.data?.limite ?? 1;
    const apagar = () => {
        if (!confirmando) {
            setConfirmando(true);
            return;
        }
        setConfirmando(false);
        limpar.mutate(undefined, { onSuccess: () => toast.success(t('documentos.local.limpos')) });
    };

    return (
        <div className="space-y-2 rounded-xl border bg-sidebar-accent/40 p-3" data-testid="modo-demo-local">
            <div className="flex items-center gap-2 text-xs font-semibold text-sidebar-foreground">
                <span className="size-2 rounded-full bg-primary halo" aria-hidden />
                {t('documentos.local.titulo')}
            </div>
            <p className="text-2xs leading-snug text-sidebar-foreground/60">{t('documentos.local.descricao')}</p>
            <Progress value={Math.min(100, (bytes / limite) * 100)} className="h-1.5" aria-label={t('documentos.local.espaco')} />
            <p className="text-2xs tabular-nums text-sidebar-foreground/60">
                {t('documentos.local.uso', { usado: formatarBytes(bytes, i18n.language), limite: formatarBytes(limite, i18n.language) })}
            </p>
            <Button
                type="button"
                variant={confirmando ? 'destructive' : 'ghost'}
                size="xs"
                className="w-full justify-start"
                onClick={apagar}
                disabled={limpar.isPending || bytes === 0}
            >
                <Trash2 />
                {t(confirmando ? 'documentos.local.confirmarLimpar' : 'documentos.acoes.limpar')}
            </Button>
        </div>
    );
}
