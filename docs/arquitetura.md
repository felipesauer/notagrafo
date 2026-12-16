# Arquitetura

O notagrafo é um monorepo pnpm com cinco pacotes. Quatro são bibliotecas publicadas no npm; o painel
é uma aplicação React servida por nginx (imagem Docker) ou pelo GitHub Pages (demo).

```mermaid
flowchart LR
    XML[/"XML ou ZIP<br/>NF-e, NFC-e, CT-e, MDF-e, NFS-e"/] --> API

    subgraph importacao["Importação (em fila)"]
        direction TB
        API["api · Fastify"] -->|classifica, valida, enfileira| Q["worker · BullMQ"]
        Q -->|lê o documento| CORE["core"]
        CORE --> GRAVA["graph · grava no Neo4j"]
        Q -->|XML original| ST[("armazenamento<br/>local ou S3")]
    end

    GRAVA --> NEO[("Neo4j")]
    NEO -->|consultas| API
    API -->|REST /api/v1| PAINEL["dashboard · React"]

    subgraph navegador["Demo no navegador"]
        LOCAL["dashboard (VITE_MODO=local)"] -->|lê o XML| CORE2["core/documentos"]
        CORE2 --> LS[("localStorage")]
    end
```

## Pacotes

| Pacote | Responsabilidade |
|---|---|
| `@notagrafo/core` | modelo comum dos documentos, leitores de cada tipo, ligações, chave de acesso, consultas em memória (`consultarDocumentos`, `cadeiaResumida`...), validador XSD e parser completo da NF-e, catálogos de NCM e CFOP |
| `@notagrafo/graph` | driver e migrações do Neo4j, gravação idempotente de documentos e NF-e, consultas de documentos, cadeias, empresas, produtos, impostos e métricas de rede |
| `@notagrafo/worker` | filas BullMQ, o job que processa cada documento, armazenamento do XML original, heartbeat e seed de demonstração |
| `@notagrafo/api` | rotas Fastify, autenticação JWT, OpenAPI, rate limit, métricas Prometheus e OpenTelemetry |
| `@notagrafo/dashboard` | o painel React, nos modos local e com servidor |

Dependências entre eles: `graph` usa `core`; `worker` usa `core` e `graph`; `api` usa os três;
`dashboard` usa só `core/documentos` (o subcaminho que não depende do Node).

### O subcaminho `@notagrafo/core/documentos`

Tudo o que o painel precisa para trabalhar sem servidor: `lerDocumento`, `detectarTipo`,
`montarGrafo`, `cadeiaDoDocumento`, as funções de chave e as consultas em memória. Nada ali importa
módulos do Node, e um teste do core garante isso. As consultas em memória devolvem os mesmos formatos
da API, por isso a fonte local e a fonte do servidor do painel são intercambiáveis.

## Fluxo de importação (com servidor)

1. `POST /api/v1/nf/upload` recebe um XML ou um ZIP e extrai os XMLs.
2. Para cada XML, a API descobre o tipo. NF-e e NFC-e passam pelo XSD oficial; CT-e, MDF-e e NFS-e
   passam pelo leitor do core.
3. A API confere duplicatas no próprio lote e no grafo. Se qualquer arquivo falhar, nada é enfileirado.
4. Cada documento vira um job. A resposta `202` sai na hora.
5. O worker lê o documento, guarda o XML original no armazenamento e grava no Neo4j numa transação.
6. As ligações são gravadas apontando para o documento citado. Se ele ainda não existe, é criado como
   pendente e completado quando o XML dele chegar.

## Modelo no Neo4j

| Nó | Rótulos | Chave |
|---|---|---|
| Documento | `:Documento` e o do tipo (`:NFe`, `:NFCe`, `:CTe`, `:MDFe`, `:NFSe`); NF-e e NFC-e também têm `:NotaFiscal` | `chave` |
| Empresa | `:Empresa` | `cnpj` |
| XML lido | `:RawData` | ligado ao documento |
| Evento | `:Evento` | histórico do documento |
| Produto, NCM, CFOP | `:Produto`, `:NCM`, `:CFOP` | só nas NF-e, para as telas de BI |

| Relação | De → para |
|---|---|
| `EMITIU` | Empresa → Documento |
| `DESTINADA_A` | Documento → Empresa |
| `TRANSPORTA`, `MANIFESTA`, `DEVOLVE`, `COMPLEMENTA`, `SUBSTITUI`, `REFERENCIA` | Documento → Documento (uma para cada tipo de [ligação](documentos.md#ligações)) |
| `TEM_RAW` | Documento → RawData |
| `TEM_EVENTO` | Documento → Evento |
| `CONTÉM`, `CLASSIFICADO_EM`, `USA_CFOP` | itens das NF-e com produtos, NCM e CFOP |

A data de emissão é gravada em UTC (`dataEmissao`), para que a ordenação por data funcione entre
documentos de fusos diferentes. A data como veio no XML, com o fuso de quem emitiu, fica em
`dataEmissaoOriginal`, e é ela que a API devolve.

Um documento pendente é um `:Documento` com `pendente = true` e o tipo deduzido pela chave, sem
dados. Gravar o documento de verdade preenche o mesmo nó, então as ligações que já apontavam para ele
continuam valendo.

## Painel: uma interface, duas fontes

O painel conversa com os dados por uma interface só, `FonteDeDocumentos` (`src/dados/fonte.ts`):

- `fonte.servidor.ts` chama a API.
- `fonte.local.ts` lê os XMLs com o `core/documentos` e guarda os documentos lidos no `localStorage`.

O modo é decidido no build (`VITE_MODO`). As telas usam os hooks de `src/dados/hooks.ts` e não sabem
de onde vêm os dados.

## Robustez

- **Saúde de verdade:** `GET /health` testa Neo4j, Redis e o armazenamento e responde `503` se algum
  estiver fora. O worker não tem porta HTTP: grava um heartbeat no Redis a cada 10 segundos (chave
  `worker:heartbeat`, validade de 30 segundos), e o healthcheck do container lê esse heartbeat.
- **Fila resiliente:** os jobs têm novas tentativas com espera crescente (`JOB_MAX_RETRIES`,
  `JOB_BACKOFF_DELAY`) e vão para uma fila de mortos quando esgotam.
- **Idempotência:** a gravação é por chave de acesso. Reenviar o mesmo documento não duplica nada.
- **Teto de tamanho:** XML acima de `MAX_XML_BYTES` é recusado com `413` antes de entrar na fila.
- **LGPD:** com `LGPD_MASK_CPF=true`, CPFs de MEI aparecem pseudonimizados nos logs. Com
  `VITE_LGPD_MASK_CPF=true` no build, o painel faz o mesmo na tela.
