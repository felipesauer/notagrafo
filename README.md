<div align="center">

<img src="assets/notagrafo-logo.png" alt="notagrafo" width="360" />

<p>
  <a href="https://felipesauer.github.io/notagrafo/"><img alt="Demo" src="https://img.shields.io/badge/demo-GitHub%20Pages-3DDC97?logo=github" /></a>
  <a href="https://www.npmjs.com/package/@notagrafo/core"><img alt="npm version" src="https://img.shields.io/npm/v/@notagrafo/core?logo=npm&label=%40notagrafo%2Fcore" /></a>
  <a href="https://github.com/felipesauer/notagrafo/pkgs/container/notagrafo-api"><img alt="GHCR images" src="https://img.shields.io/badge/GHCR-images-2496ED?logo=docker&logoColor=white" /></a>
  <a href="https://github.com/felipesauer/notagrafo/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/felipesauer/notagrafo/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
</p>

<p>
Documentos fiscais eletrônicos em grafo.<br />
O notagrafo lê <strong>NF-e, NFC-e, CT-e, MDF-e e NFS-e</strong>, descobre as ligações entre eles<br />
(a nota que o CT-e transporta, o MDF-e da viagem, a devolução, a substituição)<br />
e mostra tudo num painel onde você segue a cadeia de um documento até o fim.
</p>

<p>
<a href="https://felipesauer.github.io/notagrafo/"><strong>Abrir a demo</strong></a>
·
<a href="docs/README.md">Documentação</a>
·
<a href="docs/api.md">API</a>
</p>

<img src="assets/telas/documento.png" alt="Detalhe da NF-e 1042 com a cadeia de documentos: o CT-e que a transporta, o MDF-e da viagem e a NF-e de devolução" width="900" />

</div>

---

## Experimente em 10 segundos

A [demo no GitHub Pages](https://felipesauer.github.io/notagrafo/) roda inteira no seu navegador:
não tem servidor, não pede login e guarda os documentos no `localStorage`.

1. Abra a demo e clique em **Carregar exemplos**: entram 7 documentos dos 5 tipos, já ligados entre si.
2. Em **Documentos**, abra a NF-e 1042 e veja a cadeia dela: o CT-e que a transporta, a NF-e 1043 que viaja no mesmo CT-e, o MDF-e da viagem e a NF-e que a devolve.
3. Em **Ligações**, explore o grafo inteiro, filtre por tipo e clique num documento para ver o resumo.
4. Envie os seus próprios XMLs por **Importar XML**. Nada sai do seu computador.

Os dados ficam só naquele navegador, e **Limpar dados** apaga tudo.

<table>
  <tr>
    <td width="50%"><img src="assets/telas/inicio.png" alt="Início com os números, a cadeia em destaque e os documentos por tipo" /></td>
    <td width="50%"><img src="assets/telas/ligacoes.png" alt="Tela de Ligações com o grafo dos sete documentos de exemplo" /></td>
  </tr>
  <tr>
    <td align="center">Início</td>
    <td align="center">Ligações</td>
  </tr>
</table>

## Documentos suportados

| Documento | Modelo | O que o notagrafo lê | Valor mostrado |
|---|---|---|---|
| **NF-e** | 55 | emitente, destinatário, itens, totais, notas referenciadas | total da nota (`vNF`) |
| **NFC-e** | 65 | emitente, consumidor quando informado, itens, totais | total da nota (`vNF`) |
| **CT-e** | 57 | emitente, remetente, destinatário, tomador, modal, NF-e transportadas | valor da prestação (`vTPrest`) |
| **MDF-e** | 58 | emitente, UFs de início e fim, CT-e e NF-e de cada descarga | valor da carga (`vCarga`) |
| **NFS-e** | padrão nacional | prestador, tomador, serviço, nota substituída | valor do serviço (`vServ`) |

NF-e e NFC-e passam pelo XSD oficial antes de entrar no servidor. Os outros tipos passam pelo leitor
comum do `@notagrafo/core`. Detalhes em [docs/documentos.md](docs/documentos.md).

## Ligações entre documentos

| Ligação | De → para | De onde vem |
|---|---|---|
| **transporta** | CT-e → NF-e | `infDoc/infNFe` do CT-e |
| **manifesta** | MDF-e → CT-e ou NF-e | `infMunDescarga` do MDF-e |
| **devolve** | NF-e → NF-e | `NFref` de uma nota de devolução |
| **complementa** | NF-e → NF-e, CT-e → CT-e | `NFref` de uma nota complementar, `infCteComp` |
| **substitui** | CT-e → CT-e, NFS-e → NFS-e | `infCteSub`, `subst/chSubstda` |
| **referencia** | NF-e ou CT-e → outro documento | demais `NFref`, `refCTe` e documentos anteriores do CT-e |

Quando um documento cita outro que ainda não foi importado, a ligação aparece assim mesmo, com o
destino marcado como **pendente**. Quando o documento citado chega, ele ocupa o lugar do pendente.

## Duas formas de rodar

| | Painel local (a demo) | Com servidor |
|---|---|---|
| Onde roda | só no navegador | API, worker, Neo4j e Redis (Docker) |
| Onde guarda | `localStorage` (cerca de 5 MB) | Neo4j, com o XML original em disco ou num S3 |
| Importação | XMLs avulsos | XML avulso ou ZIP em lote, processado em fila |
| Login | não tem | JWT |
| Telas | Início dos documentos, Documentos, Ligações | Documentos e Ligações, com a visão de BI no Início, mais explorador, grafo de empresas, eventos, exportações e alertas |

### Com servidor, em 5 minutos

Precisa só de **Docker** e **Docker Compose**.

```bash
git clone https://github.com/felipesauer/notagrafo.git
cd notagrafo
cp .env.example .env
pnpm demo        # = docker compose --profile app --profile demo up --build
```

| Serviço | Endereço |
|---|---|
| Painel | http://localhost:8080 |
| API (Swagger) | http://localhost:3000/docs |
| Neo4j Browser | http://localhost:7474 |

Entre com `demo@notagrafo.local` e a senha `demo1234`. Para desenvolver com hot-reload, veja
[docs/desenvolvimento.md](docs/desenvolvimento.md).

### Só o painel local

```bash
pnpm install
pnpm --filter @notagrafo/core build
VITE_MODO=local pnpm --filter @notagrafo/dashboard dev
```

## Usar como biblioteca

```bash
pnpm add @notagrafo/core
```

```ts
import { lerDocumento, montarGrafo, cadeiaDoDocumento } from '@notagrafo/core/documentos';

const docs = xmls.map((xml) => lerDocumento(xml)); // NF-e, NFC-e, CT-e, MDF-e ou NFS-e
const grafo = montarGrafo(docs);
const cadeia = cadeiaDoDocumento(grafo, docs[0].chave); // tudo o que está ligado ao primeiro
```

O caminho `@notagrafo/core/documentos` não usa nada do Node, então roda no navegador (é ele que a
demo usa). O pacote principal traz também o validador XSD e o parser completo da NF-e.

| Pacote | Para que serve |
|---|---|
| [`@notagrafo/core`](https://www.npmjs.com/package/@notagrafo/core) | modelo comum dos documentos, leitores, ligações, chave de acesso, validador XSD da NF-e |
| [`@notagrafo/graph`](https://www.npmjs.com/package/@notagrafo/graph) | camada Neo4j: esquema, gravação idempotente, consultas de documentos e cadeias |
| [`@notagrafo/worker`](https://www.npmjs.com/package/@notagrafo/worker) | filas BullMQ, processamento dos documentos, armazenamento do XML e seed |
| [`@notagrafo/api`](https://www.npmjs.com/package/@notagrafo/api) | API Fastify: upload, documentos, cadeias, empresas, estatísticas, exportação e auth |

O painel (`@notagrafo/dashboard`) não vai para o npm: use a imagem Docker ou a demo. As imagens
`notagrafo-api`, `notagrafo-worker` e `notagrafo-dashboard` saem no GitHub Container Registry a cada
release.

## Documentação

| Guia | Conteúdo |
|---|---|
| [Documentos e ligações](docs/documentos.md) | o modelo comum, cada tipo, a chave de acesso e como cada ligação é descoberta |
| [Painel](docs/painel.md) | as telas, os dois modos e o design |
| [API](docs/api.md) | rotas, parâmetros, limites e exemplos |
| [Arquitetura](docs/arquitetura.md) | pacotes, fluxo de importação, modelo no Neo4j e robustez |
| [Desenvolvimento](docs/desenvolvimento.md) | setup, comandos, testes, variáveis de ambiente e autenticação |
| [Demo e llms.txt](docs/demo.md) | como a demo é publicada no GitHub Pages e os arquivos para LLMs |

Para contribuir, veja o [CONTRIBUTING.md](CONTRIBUTING.md). Para relatar uma falha de segurança, o
[SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE) © Felipe Sauer
