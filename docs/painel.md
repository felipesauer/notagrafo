# Painel

O painel (`@notagrafo/dashboard`) é uma aplicação React que roda de dois jeitos, escolhidos na hora
do build pela variável `VITE_MODO`.

| | Painel local (`VITE_MODO=local`) | Com servidor (padrão) |
|---|---|---|
| Uso típico | a [demo no GitHub Pages](https://felipesauer.github.io/notagrafo/), testes rápidos | uso real, com volume |
| Onde os XMLs são lidos | no navegador, pelo `@notagrafo/core/documentos` | na API e no worker |
| Onde os dados ficam | `localStorage` do navegador (chave `notagrafo:documentos`) | Neo4j |
| Importação | um ou vários XMLs | XML avulso ou ZIP em lote |
| Login | não tem | JWT (pode ser desligado em desenvolvimento) |

As duas versões mostram as telas Documentos, Detalhe do documento e Ligações. O Início muda: no
painel local é o Início dos documentos, descrito abaixo; com servidor é a Visão geral com os
indicadores de BI das NF-e. A troca acontece numa camada só
(`src/dados/`): a fonte local e a fonte do servidor implementam a mesma interface, então as telas não
sabem de onde vêm os dados.

## Telas de documentos

### Início (painel local)

![Início com os números, a cadeia em destaque e os documentos por tipo](../assets/telas/inicio.png)

- Quatro números no topo: documentos importados, valor em notas (NF-e, NFC-e e NFS-e), ligações e
  documentos pendentes. O frete do CT-e e a carga do MDF-e ficam fora da soma, porque repetiriam o
  valor das notas que eles levam. As devoluções entram na soma como qualquer nota.
- **Cadeia em destaque:** o documento com mais ligações e tudo o que se liga a ele, em grafo.
- **Por tipo de documento:** quantos de cada tipo e o valor somado, com uma barra para comparar.
  Clicar num tipo abre a lista já filtrada. Embaixo, quantas ligações há de cada tipo, com atalho para
  a tela de Ligações.
- **Emitidos por último:** os documentos mais recentes, com atalho para a lista completa.
- Sem documentos, a tela oferece **Carregar exemplos** (no modo local) e **Importar XML**.

### Documentos

- Lista de todos os documentos, com filtro por tipo (os chips no topo), busca por chave, número,
  empresa ou CNPJ e a opção de mostrar os pendentes.
- Os filtros vão para a URL, então dá para guardar ou mandar o link de uma busca.
- Cada linha mostra tipo, número, emissão, emitente, para quem, valor e quantas ligações o documento tem.

### Detalhe do documento

![Detalhe da NF-e 1042 com a cadeia de documentos](../assets/telas/documento.png)

- Cabeçalho com tipo, número, série, chave (com botão para copiar) e o valor principal com o nome
  certo para o tipo: valor da nota, do frete, da carga ou do serviço.
- **Cadeia de documentos:** o grafo de tudo o que está ligado a ele, com o documento atual em destaque,
  e a mesma cadeia em lista logo abaixo. Um documento pendente na cadeia tem o botão **Importar**.
- **Ligações:** a lista do que ele cita e de quem o cita, em frases como "transportado por" e
  "devolvido por", cada uma com link para o outro documento.
- **Resumo:** os campos próprios do tipo, como percurso, modal e tomador no CT-e, municípios de
  carregamento e descarregamento no MDF-e, serviço e ISS na NFS-e, itens na NF-e.
- **Linha do tempo:** os documentos da cadeia em ordem de emissão.
- Um documento pendente mostra a chave e o tipo deduzido pela chave, e avisa que o XML ainda não foi
  importado.

### Ligações

![Tela de Ligações com o grafo dos documentos de exemplo](../assets/telas/ligacoes.png)

- O grafo de todos os documentos e ligações, com um filtro por tipo de documento.
- Clicar num documento abre um painel lateral com o resumo dele e o link para o detalhe. O documento
  escolhido vai para a URL (`?foco=`), então o link abre já com ele selecionado.
- No celular o grafo é desenhado de cima para baixo, para caber na tela em pé.

## Telas que só existem com servidor

- **Visão geral (o Início com servidor):** indicadores de BI das NF-e, volume e valor por período,
  composição tributária, maiores fornecedores e distribuição por UF.
- **Explorador:** NF-e, empresas, produtos, impostos e rede comercial, com busca, filtros avançados e
  prévia lateral.
- **Grafo de empresas:** a rede de quem vende para quem a partir de um CNPJ, com profundidade ajustável.
- **Eventos:** o histórico de cada nota (importada, processada, consultada, exportada, cancelada, erro), do mais recente para o mais antigo.
- **Exportações:** CSV, XLSX ou JSON das NF-e, geradas em segundo plano.
- **Configurações:** perfil, senha, aparência e estado dos serviços.

No painel local, as rotas dessas telas voltam para o Início.

## Design: Grafo noturno

O tema padrão é escuro, pensado para o grafo ser o centro da tela. O tema claro fica a um clique e a
escolha é guardada.

| Elemento | Escuro | Uso |
|---|---|---|
| Fundo | `#0A0F1C` | azul-marinho quase preto |
| Destaque | `#3DDC97` | ações principais e foco |
| NF-e | `#3DDC97` | verde |
| NFC-e | `#7DD3FC` | azul-claro |
| CT-e | `#F5A524` | âmbar |
| MDF-e | `#A78BFA` | violeta |
| NFS-e | `#FB7185` | rosa |
| Pendente | cinza | documento citado e ainda não importado |

- Fontes: **Space Grotesk** nos títulos, **Inter** no texto e **JetBrains Mono** em chaves e números.
- As cores de cada tipo são as mesmas no grafo, nos chips, nas listas e no detalhe, então o tipo é
  reconhecido antes de ler o rótulo.
- Movimento: os blocos entram em cascata, as arestas do grafo têm um tracejado que anda no sentido da
  ligação e o documento em foco tem um halo que pulsa. Com a preferência do sistema por menos
  movimento ligada, nada disso anima.
- `Ctrl K` (ou `⌘ K`) abre a busca rápida de telas e ações.
- Idiomas: português do Brasil e inglês.

As cores ficam em variáveis CSS (`--doc-nfe`, `--doc-cte` e assim por diante) em
`packages/dashboard/src/styles/globals.css`, nos dois temas.

## Limites do modo local

- O navegador costuma dar uns 5 MB de `localStorage` por site. O painel guarda o documento já lido
  (não o XML), o que dá espaço para algumas centenas de documentos. Quando enche, a importação avisa.
- ZIP não é aceito no modo local: descompacte e envie os `.xml`.
- Os dados ficam só naquele navegador. **Limpar dados** apaga tudo.
