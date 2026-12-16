import { type CSSProperties, type JSX } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { DocumentoListaItem } from '@notagrafo/core/documentos';
import { chaveCurta, formatarData, formatarMoeda, tituloDoDocumento } from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';
import { LoadingSkeleton } from '../shared.js';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table.js';
import { SeloTipo } from './SeloTipo.js';

/**
 * Tabela de documentos: tipo, número, emissão, emitente, para quem, valor e
 * quantas ligações. A linha inteira abre o documento (e Enter também, para
 * quem navega pelo teclado).
 */
export function TabelaDocumentos({
    itens,
    carregando = false,
    compacta = false,
}: {
    itens: readonly DocumentoListaItem[];
    carregando?: boolean;
    /** Sem a coluna "Para", para os quadros do Início. */
    compacta?: boolean;
}): JSX.Element {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const abrir = (chave: string) => void navigate({ to: '/documents/$chave' as string, params: { chave } as never });

    if (carregando) return <div className="p-4"><LoadingSkeleton variant="table" linhas={5} colunas={compacta ? 5 : 7} /></div>;
    if (itens.length === 0) {
        return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t('comum.vazio')}</p>;
    }

    return (
        <Table data-testid="tabela-documentos">
            <TableHeader>
                <TableRow>
                    <TableHead className="w-20 pl-4">{t('documentos.colunas.tipo')}</TableHead>
                    <TableHead>{t('documentos.colunas.numero')}</TableHead>
                    <TableHead>{t('documentos.colunas.emissao')}</TableHead>
                    <TableHead>{t('documentos.colunas.emitente')}</TableHead>
                    {!compacta && <TableHead className="hidden lg:table-cell">{t('documentos.colunas.para')}</TableHead>}
                    <TableHead className="text-right">{t('documentos.colunas.valor')}</TableHead>
                    <TableHead className="pr-4 text-right">{t('documentos.colunas.ligacoes')}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {itens.map((doc, i) => (
                    <TableRow
                        key={doc.chave}
                        tabIndex={0}
                        onClick={() => abrir(doc.chave)}
                        onKeyDown={(e) => e.key === 'Enter' && abrir(doc.chave)}
                        className="subir cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none"
                        style={{ '--atraso': `${Math.min(i, 12) * 30}ms` } as CSSProperties}
                        data-chave={doc.chave}
                    >
                        <TableCell className="pl-4"><SeloTipo doc={doc} /></TableCell>
                        <TableCell>
                            <span className="font-medium">{doc.pendente ? chaveCurta(doc.chave) : tituloDoDocumento({ ...doc, tipo: undefined })}</span>
                            {doc.serie && <span className="ml-1.5 text-xs text-muted-foreground">{t('documentos.detalhe.serieCurta', { serie: doc.serie })}</span>}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">{formatarData(doc.dataEmissao, i18n.language)}</TableCell>
                        <TableCell className="max-w-56 truncate">
                            {doc.pendente ? <span className="text-muted-foreground">{t('documentos.pendente')}</span> : doc.emitente?.razaoSocial}
                        </TableCell>
                        {!compacta && (
                            <TableCell className="hidden max-w-56 truncate text-muted-foreground lg:table-cell">{doc.destinatario?.razaoSocial ?? '-'}</TableCell>
                        )}
                        <TableCell className="text-right tabular-nums">{doc.pendente ? '-' : formatarMoeda(doc.valorTotal, i18n.language)}</TableCell>
                        <TableCell className="pr-4 text-right">
                            <span
                                className={cn(
                                    'inline-flex min-w-7 justify-center rounded-full px-2 py-0.5 text-xs tabular-nums',
                                    doc.ligacoes > 0 ? 'bg-primary/12 text-primary' : 'text-muted-foreground',
                                )}
                            >
                                {doc.ligacoes}
                            </span>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
