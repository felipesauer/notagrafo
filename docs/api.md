# API

A API é um app Fastify (`@notagrafo/api`). Todas as rotas de negócio ficam sob o prefixo `/api/v1` e
pedem um token JWT no cabeçalho `Authorization: Bearer <token>`. A documentação interativa
(OpenAPI/Swagger) fica em `/docs` quando a API está no ar.

Fora do prefixo, sem autenticação:

| Rota | Para que serve |
|---|---|
| `GET /health` | confere Neo4j, Redis e o armazenamento de XML; responde `503` se algum estiver fora |
| `GET /metrics` | métricas no formato Prometheus |

## Autenticação

```bash
curl -s http://localhost:3000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"demo@notagrafo.local","password":"demo1234"}'
# { "token": "...", "user": { ... } }
```

| Rota | O que faz |
|---|---|
| `POST /auth/register` | cria uma conta |
| `POST /auth/login` | devolve o token |
| `POST /auth/refresh` | troca um token prestes a vencer por um novo |
| `POST /auth/logout` | encerra a sessão |
| `GET /auth/me` | dados de quem está logado |
| `PATCH /auth/me` | altera nome e e-mail (devolve um token novo) |
| `PATCH /auth/password` | troca a senha |

Em desenvolvimento a autenticação pode ser desligada (ver [Desenvolvimento](desenvolvimento.md#autenticação)).

## Importar documentos

`POST /api/v1/nf/upload` recebe um arquivo no campo `file` (multipart): um XML ou um ZIP com vários.
Aceita NF-e, NFC-e, CT-e, MDF-e e NFS-e no mesmo lote.

```bash
curl -s http://localhost:3000/api/v1/nf/upload \
  -H "authorization: Bearer $TOKEN" \
  -F file=@lote.zip
```

Resposta `202`:

```json
{
  "jobId": "123",
  "status": "queued",
  "arquivos": 7,
  "porTipo": { "nfe": 3, "nfce": 1, "cte": 1, "mdfe": 1, "nfse": 1 },
  "mensagem": "7 documentos enfileirados para processamento."
}
```

Antes de enfileirar qualquer coisa, a API confere o lote inteiro. Se um arquivo falhar, nenhum entra.

| Situação | Status | `error` |
|---|---|---|
| sem o campo `file`, ou ZIP sem XML | `400` | `BAD_REQUEST` |
| XML acima de `MAX_XML_BYTES` (5 MiB por padrão) | `413` | `XML_TOO_LARGE` |
| NF-e ou NFC-e fora do XSD, ou documento que não dá para ler | `422` | `INVALID_XML` |
| versão de schema da NF-e não suportada | `422` | `UNSUPPORTED_SCHEMA_VERSION` |
| chave já importada, ou repetida no mesmo lote | `409` | `DUPLICATE_NF` ou `DUPLICATE_DOCUMENT` |

Um documento que só existe como **pendente** (citado por outro e ainda sem XML) não conta como
duplicado: ao importar o XML dele, o pendente é completado.

Cada documento vira um job na fila; `jobId` é o do primeiro. `GET /api/v1/nf/jobs/:jobId` mostra o
andamento de um job: `processing`, `completed` (com `concluidoEm`) ou `failed` (com `erro` e
`tentativas`). Job que falha todas as tentativas vai para a fila de mortos (DLQ).

## Documentos e ligações

Rotas para todos os tipos de documento. Os campos seguem o modelo descrito em
[Documentos e ligações](documentos.md).

### `GET /documentos`

Lista paginada.

| Parâmetro | Tipo | Padrão | Observação |
|---|---|---|---|
| `tipo` | `nfe`, `nfce`, `cte`, `mdfe`, `nfse` | todos | |
| `busca` | texto, até 60 caracteres | | parte da chave, do número, da razão social ou do CNPJ |
| `pagina` | inteiro a partir de 1 | `1` | |
| `porPagina` | inteiro de 1 a 100 | `25` | |
| `incluirPendentes` | booleano | `false` | inclui os documentos citados e ainda sem XML |

```json
{
  "itens": [
    {
      "chave": "5126...0423",
      "tipo": "cte",
      "numero": "3",
      "serie": "1",
      "dataEmissao": "2026-03-11T08:00:00-04:00",
      "valorTotal": 1250,
      "pendente": false,
      "emitente": { "cnpj": "...", "razaoSocial": "..." },
      "destinatario": { "cnpj": "...", "razaoSocial": "..." },
      "ligacoes": 3
    }
  ],
  "total": 7,
  "pagina": 1,
  "porPagina": 25
}
```

### `GET /documentos/resumo`

Quantos documentos de cada tipo, quanto somam, quantos estão pendentes e quantas ligações de cada tipo
existem.

```json
{
  "porTipo": { "nfe": 3, "nfce": 1, "cte": 1, "mdfe": 1, "nfse": 1 },
  "valorPorTipo": { "nfe": 18600, "nfce": 41.3, "cte": 1250, "mdfe": 17700, "nfse": 2500 },
  "pendentes": 0,
  "ligacoes": { "transporta": 2, "manifesta": 1, "devolve": 1, "complementa": 0, "substitui": 0, "referencia": 0 }
}
```

### `GET /documentos/grafo`

O grafo dos documentos mais recentes, para a tela de Ligações. `limite` vai de 1 a 1000 (padrão 300).
Devolve `{ "nos": [...], "arestas": [{ "origem", "destino", "tipo" }] }`.

### `GET /documentos/:chave`

Um documento com as ligações vistas dele (`sentido` = `saindo` ou `chegando`) e, quando o XML foi
importado, o documento completo em `conteudo`. A chave tem 44 dígitos (ou 50 na NFS-e). Chave
desconhecida devolve `404 DOCUMENTO_NOT_FOUND`.

### `GET /documentos/:chave/cadeia`

Tudo o que está ligado ao documento, nas duas direções, até `profundidade` passos (de 1 a 8,
padrão 4). Mesmo formato de `nos` e `arestas` do grafo.

## Outras rotas

Estas rotas são das NF-e e alimentam as telas de BI do painel com servidor.

| Grupo | Rotas |
|---|---|
| NF-e | `GET /nf` (lista com filtros), `GET /nf/:chave` (detalhe fiscal com itens e tributos), `GET /nf/:chave/xml`, `GET /nf/:chave/events` |
| Empresas | `GET /empresa/:cnpj`, `GET /empresa/:cnpj/graph` (rede comercial a partir do CNPJ) |
| Estatísticas | `GET /stats/overview`, `/stats/comparison`, `/stats/anomalies`, `/stats/volume`, `/stats/top-empresas`, `/stats/top-produtos`, `/stats/produto/:idUnico/historico`, `/stats/produto/:idUnico/empresas`, `/stats/by-uf`, `/stats/impostos`, `/stats/flow`, `/stats/network`, `/stats/centrality`, `/stats/communities`, `/stats/events` |
| Exportação | `POST /export` (cria), `GET /export` (lista), `GET /export/:exportId`, `GET /export/:exportId/download` |
| Alertas | `GET /alerts`, `GET /alerts/count`, `POST /alerts/evaluate`, `POST /alerts/read-all`, `PATCH /alerts/:id`, `GET /alerts/config`, `PUT /alerts/config` |

Os parâmetros de cada uma estão no Swagger (`/docs`).

## Erros

Todo erro volta no mesmo formato:

```json
{ "error": "INVALID_XML", "message": "O XML nota.xml não passou na validação do XSD NFe v4.00.", "detalhes": ["..."] }
```

`429` indica que o limite de requisições foi atingido (`RATE_LIMIT_MAX` por `RATE_LIMIT_WINDOW`).
Erros internos (`500`) não expõem detalhes.

## Exportação

A exportação é assíncrona: `POST /export` cria um job, o arquivo (CSV, XLSX ou JSON) é gerado em
segundo plano e fica disponível em `GET /export/:exportId/download` até `EXPORT_TTL_HOURS` (24 horas
por padrão). Os metadados ficam no Redis e sobrevivem a um restart da API; o arquivo fica no disco do
nó que o gerou.
