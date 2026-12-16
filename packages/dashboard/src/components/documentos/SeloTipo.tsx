import { type JSX } from 'react';
import type { TipoDocumento } from '@notagrafo/core/documentos';
import { visualDoDocumento } from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';

/** Selo com o nome curto do tipo (NF-e, CT-e...) na cor do tipo; cinza quando pendente. */
export function SeloTipo({
    doc,
    className,
}: {
    doc: { tipo?: TipoDocumento; pendente?: boolean };
    className?: string;
}): JSX.Element {
    const v = visualDoDocumento(doc);
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-2xs font-semibold tracking-tight',
                v.selo,
                className,
            )}
        >
            {v.rotulo}
        </span>
    );
}
