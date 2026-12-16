/**
 * Os documentos de exemplo da demo: os mesmos XMLs fictícios que os testes do
 * core usam (uma venda de soja com transporte, manifesto, devolução, venda no
 * balcão e um serviço). Ficam num pedaço separado do bundle e só carregam
 * quando a pessoa pede.
 */
const arquivos = import.meta.glob<string>('../../../core/src/__fixtures__/documentos/*.xml', {
    query: '?raw',
    import: 'default',
});

export interface XmlDeExemplo {
    nome: string;
    xml: string;
}

export async function carregarExemplos(): Promise<XmlDeExemplo[]> {
    const lidos = await Promise.all(
        Object.entries(arquivos).map(async ([caminho, carregar]) => ({
            nome: caminho.slice(caminho.lastIndexOf('/') + 1),
            xml: await carregar(),
        })),
    );
    return lidos.sort((a, b) => a.nome.localeCompare(b.nome));
}
