import { type JSX, memo, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Background,
    BaseEdge,
    Controls,
    getBezierPath,
    Handle,
    Position,
    ReactFlow,
    ReactFlowProvider,
    getNodesBounds,
    getViewportForBounds,
    useReactFlow,
    useStore,
    type Edge,
    type EdgeProps,
    type FitViewOptions,
    type Node,
    type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CadeiaDocumento, DocumentoResumo, TipoLigacao } from '@notagrafo/core/documentos';
import { COR_DA_LIGACAO, formatarMoeda, tituloDoDocumento, visualDoDocumento } from '../../lib/documentos.js';
import { cn } from '../../lib/utils.js';
import { useThemeStore } from '../../stores/theme.store.js';
import { useIsMobile } from '../../hooks/use-mobile.js';
import { ALTURA_NO, LARGURA_NO, posicionar, vizinhanca } from './grafo.layout.js';
import { SeloTipo } from './SeloTipo.js';

interface DadosNo extends Record<string, unknown> {
    doc: DocumentoResumo;
    foco: boolean;
    apagado: boolean;
    vertical: boolean;
}

interface DadosAresta extends Record<string, unknown> {
    tipo: TipoLigacao;
    apagada: boolean;
}

type NoDoc = Node<DadosNo, 'documento'>;
type ArestaDoc = Edge<DadosAresta, 'ligacao'>;

const NoDocumento = memo(function NoDocumento({ data }: NodeProps<NoDoc>): JSX.Element {
    const { i18n } = useTranslation();
    const { doc, foco, apagado, vertical } = data;
    const v = visualDoDocumento(doc);
    return (
        <div
            className={cn(
                'relative flex h-full items-center gap-2.5 overflow-hidden rounded-lg border bg-card px-3 text-left shadow-sm transition-opacity',
                doc.pendente && 'border-dashed',
                foco && 'ring-2 ring-primary',
                apagado && 'opacity-30',
            )}
            style={{ width: LARGURA_NO, height: ALTURA_NO }}
        >
            <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', v.ponto)} />
            {foco && <span aria-hidden className="halo pointer-events-none absolute inset-0 rounded-lg ring-2 ring-primary/50" />}
            <Handle type="target" position={vertical ? Position.Top : Position.Left} className="!size-1.5 !border-0 !bg-transparent" />
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                    <SeloTipo doc={doc} />
                    <span className="truncate text-xs font-semibold">{tituloDoDocumento(doc)}</span>
                </div>
                <p className="mt-0.5 truncate text-2xs text-muted-foreground">
                    {doc.pendente ? '...' : (doc.emitente?.razaoSocial ?? '')}
                    {!doc.pendente && doc.valorTotal !== undefined && ` · ${formatarMoeda(doc.valorTotal, i18n.language)}`}
                </p>
            </div>
            <Handle type="source" position={vertical ? Position.Bottom : Position.Right} className="!size-1.5 !border-0 !bg-transparent" />
        </div>
    );
});

/** Aresta com o tracejado andando de quem aponta para quem é apontado. */
function ArestaLigacao({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<ArestaDoc>): JSX.Element {
    const [caminho] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
    const cor = data ? COR_DA_LIGACAO[data.tipo] : 'var(--muted-foreground)';
    return (
        <BaseEdge
            id={id}
            path={caminho}
            className="aresta-fluindo"
            style={{ stroke: cor, strokeWidth: 1.8, opacity: data?.apagada ? 0.15 : 0.9 }}
        />
    );
}

const tiposDeNo = { documento: NoDocumento };
const tiposDeAresta = { ligacao: ArestaLigacao };

/**
 * Grafo dos documentos com React Flow. Cada nó é um documento na cor do tipo;
 * cada aresta é uma ligação, na cor do tipo de ligação, com o tracejado
 * andando no sentido dela. Com `foco`, o resto fica apagado.
 */
export function GrafoDocumentos({
    cadeia,
    foco,
    onSelecionar,
    className,
    interativo = true,
    painelDireita,
}: {
    cadeia: CadeiaDocumento;
    foco?: string;
    onSelecionar?: (chave: string | undefined) => void;
    className?: string;
    /** Sem zoom nem arrasto, para os quadros pequenos do Início. */
    interativo?: boolean;
    /**
     * Largura em px de um painel que cobre a lateral direita quando há foco.
     * O grafo se reenquadra para o documento escolhido não ficar embaixo dele.
     */
    painelDireita?: number;
}): JSX.Element {
    const tema = useThemeStore((s) => s.tema);
    const vertical = useIsMobile();
    const { nos, arestas } = useMemo(() => {
        const pos = posicionar(cadeia, vertical ? 'TB' : 'LR');
        const perto = foco ? vizinhanca(cadeia, foco) : undefined;
        const nos: NoDoc[] = pos.nos.map((n) => ({
            id: n.doc.chave,
            type: 'documento',
            position: { x: n.x, y: n.y },
            width: LARGURA_NO,
            height: ALTURA_NO,
            data: { doc: n.doc, foco: n.doc.chave === foco, apagado: !!perto && !perto.has(n.doc.chave), vertical },
            draggable: false,
            connectable: false,
        }));
        const arestas: ArestaDoc[] = pos.arestas.map((a) => ({
            id: a.id,
            source: a.origem,
            target: a.destino,
            type: 'ligacao',
            data: { tipo: a.tipo, apagada: !!perto && !(perto.has(a.origem) && perto.has(a.destino)) },
        }));
        return { nos, arestas };
    }, [cadeia, foco, vertical]);

    return (
        <div className={cn('h-full w-full', className)} data-testid="grafo-documentos">
            <ReactFlowProvider>
                <ReactFlow
                    nodes={nos}
                    edges={arestas}
                    nodeTypes={tiposDeNo}
                    edgeTypes={tiposDeAresta}
                    colorMode={tema === 'escuro' ? 'dark' : 'light'}
                    fitView
                    fitViewOptions={ENQUADRAR}
                    minZoom={0.2}
                    nodesConnectable={false}
                    nodesDraggable={false}
                    zoomOnScroll={interativo}
                    panOnDrag={interativo}
                    zoomOnDoubleClick={interativo}
                    preventScrolling={interativo}
                    onNodeClick={(_, n) => onSelecionar?.(n.id)}
                    onPaneClick={() => onSelecionar?.(undefined)}
                    style={{ background: 'transparent' }}
                >
                    <Background gap={22} size={1} color="var(--border)" bgColor="transparent" />
                    {interativo && <Controls showInteractive={false} position="bottom-right" />}
                    {painelDireita !== undefined && !vertical && <Reenquadrar foco={foco} painel={painelDireita} />}
                </ReactFlow>
            </ReactFlowProvider>
        </div>
    );
}

/** Enquadramento inicial. Fora do componente para o React Flow não o reaplicar a cada render. */
const ENQUADRAR: FitViewOptions = { padding: 0.2, maxZoom: 1.2 };

/** Reenquadra o grafo quando o foco muda, deixando livre a faixa do painel. */
function Reenquadrar({ foco, painel }: { foco?: string; painel: number }): null {
    const { getNodes, setViewport } = useReactFlow();
    const largura = useStore((s) => s.width);
    const altura = useStore((s) => s.height);
    const mexeu = useRef(false);
    useEffect(() => {
        if (!foco && !mexeu.current) return;
        mexeu.current = true;
        // espera o React Flow aplicar os nós novos antes de enquadrar
        const espera = setTimeout(() => {
            const nos = getNodes();
            if (nos.length === 0 || largura === 0 || altura === 0) return;
            // com foco, o grafo cabe só na faixa à esquerda do painel
            const livre = foco ? Math.max(largura - painel - 32, largura * 0.4) : largura;
            const vista = getViewportForBounds(getNodesBounds(nos), livre, altura, 0.2, 1.2, foco ? 0.1 : 0.2);
            void setViewport(vista, { duration: 300 });
        }, 60);
        return () => clearTimeout(espera);
    }, [foco, painel, largura, altura, getNodes, setViewport]);
    return null;
}
