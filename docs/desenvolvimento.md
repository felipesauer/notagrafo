# Desenvolvimento

Como rodar o notagrafo na sua máquina, testar e configurar: os modos de execução, as suítes de teste,
as variáveis de ambiente e a autenticação.

## Pré-requisitos

- **Node.js 22 ou mais novo** e **pnpm** (`corepack enable`)
- **Docker** e **Docker Compose**, para a infraestrutura, os testes de integração e a stack completa

## Modos de execução

| Comando | O que sobe | Quando usar |
|---|---|---|
| `pnpm dev` | infraestrutura no Docker e a aplicação no host, com hot-reload | dia a dia |
| `pnpm stack` | a aplicação inteira em containers | conferir como em produção |
| `pnpm demo` | a stack e o seed de demonstração | ver tudo pronto com dados |
| `pnpm infra` | só Neo4j, Redis e Mailpit | rodar os serviços na mão |
| `pnpm down` | para tudo e libera as portas | ao terminar |

### `pnpm dev`

```bash
pnpm install
cp .env.example .env
pnpm dev
```

1. Sobe Neo4j, Redis e Mailpit e espera ficarem prontos (`pnpm infra`).
2. Compila as bibliotecas internas (`core` e `graph`).
3. Roda o seed de demonstração (se falhar, o `dev` continua).
4. Sobe API, worker e painel em modo watch.

| Serviço | Endereço |
|---|---|
| Painel (Vite) | http://localhost:5173 |
| API (Swagger) | http://localhost:3000/docs |
| Neo4j Browser | http://localhost:7474 |
| Mailpit | http://localhost:8025 |

A porta `8080` só existe nos modos em container (`pnpm stack` e `pnpm demo`), onde o nginx serve o
painel compilado.

Passo a passo, se preferir:

```bash
pnpm infra          # neo4j, redis e mailpit
pnpm dev:libs       # compila core e graph
pnpm dev:seed       # popula o grafo (opcional)
pnpm dev:packages   # api, worker e painel em watch
```

### Painel local, sem servidor

```bash
pnpm --filter @notagrafo/core build
VITE_MODO=local pnpm --filter @notagrafo/dashboard dev
```

Para compilar como a demo do GitHub Pages, numa subpasta:

```bash
VITE_MODO=local VITE_BASE=/notagrafo/ pnpm --filter @notagrafo/dashboard build
```

### Portas ocupadas

As portas do host podem ser trocadas no `.env` (`REDIS_PORT`, `NEO4J_BROWSER_PORT`, `API_PORT`,
`DASHBOARD_PORT` e as outras listadas no `.env.example`). Os containers usam `restart: "no"`, então
não voltam sozinhos quando a máquina reinicia.

## Testes

| Comando | O que roda | Precisa de |
|---|---|---|
| `pnpm lint` | ESLint | nada |
| `pnpm typecheck` | `tsc --noEmit` | `core` e `graph` compilados |
| `pnpm test:unit` | Vitest, unitários de todos os pacotes e dos scripts | nada |
| `pnpm test:integration` | Vitest com Testcontainers (Neo4j, Redis e S3Mock reais) | Docker |
| `pnpm test:e2e` | Playwright contra a stack em containers | a stack no ar (`pnpm stack`) |
| `pnpm test:e2e:local` | Playwright contra o painel local compilado | o painel compilado com `VITE_MODO=local` |
| `pnpm test:coverage` | unitários com cobertura | nada |

A suíte de integração roda em série, porque sobe containers de verdade. Em CI, use
`TESTCONTAINERS_RYUK_DISABLED=true`.

O `test:e2e:local` roda em duas telas (computador e celular) e percorre a demo inteira: carregar os
exemplos, filtrar, abrir a cadeia, navegar pelo grafo, recarregar a página e limpar os dados.

```bash
pnpm --filter @notagrafo/core build
VITE_MODO=local pnpm --filter @notagrafo/dashboard build
pnpm test:e2e:local
```

## Variáveis de ambiente

A referência completa, comentada, está no [`.env.example`](../.env.example). As principais:

| Variável | Padrão | Para que serve |
|---|---|---|
| `DEMO`, `DEMO_NF_COUNT` | `false`, `500` | gerar NF-e fictícias no boot, com devoluções, os CT-e que as transportam e os MDF-e das viagens |
| `DEMO_USER_EMAIL`, `DEMO_USER_SENHA` | `demo@notagrafo.local`, `demo1234` | usuário criado pelo seed |
| `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | `bolt://localhost:7687`, `neo4j`, `changeme` | conexão com o Neo4j |
| `REDIS_URL` | `redis://localhost:6379` | fila BullMQ |
| `WORKER_CONCURRENCY`, `JOB_MAX_RETRIES`, `JOB_BACKOFF_DELAY` | `4`, `3`, `5000` | processamento no worker |
| `MAX_XML_BYTES` | `5242880` (5 MiB) | tamanho máximo de cada XML no upload |
| `XML_STORAGE_DRIVER` | `local` no `.env.example` e no compose; `minio` se a variável faltar | onde guardar o XML original: `local`, `s3` ou `minio` (qualquer servidor compatível com S3) |
| `PORT`, `NODE_ENV` | `3000`, `development` | API |
| `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW` | `100`, `60000` | limite de requisições por janela (ms) |
| `AUTH_ENABLED`, `DEMO_AUTH_ENABLED` | `true`, `true` | liga ou desliga a autenticação |
| `AUTH_SECRET`, `AUTH_JWT_EXPIRES_IN` | (troque), `7d` | assinatura e validade do JWT |
| `EXPORT_TTL_HOURS` | `24` | validade dos arquivos exportados |
| `LGPD_MASK_CPF` | `false` | pseudonimiza CPFs de MEI nos logs |
| `VITE_LGPD_MASK_CPF` | `false` | pseudonimiza CPFs de MEI na tela do painel |
| `OTEL_EXPORTER`, `OTEL_ENDPOINT` | `none` | `console`, `otlp` ou `none` |
| `VITE_MODO` | servidor | `local` compila o painel sem servidor |
| `VITE_BASE` | `/` | subpasta onde o painel é servido |

As variáveis `VITE_*` são lidas na hora do build do painel, não quando ele roda.

## Autenticação

A API usa JWT Bearer (`@fastify/jwt`). O seed de demonstração cria o usuário
`demo@notagrafo.local` com a senha `demo1234`.

- `AUTH_ENABLED` liga ou desliga a autenticação na API e no painel.
- `DEMO_AUTH_ENABLED` tem prioridade sobre `AUTH_ENABLED` quando `DEMO=true`.
- `VITE_AUTH_ENABLED` e `VITE_DEMO_AUTH_ENABLED` repetem essas flags no build do painel.

> **Nunca rode em produção com a autenticação desligada.** Com ela desligada, todas as rotas ficam
> abertas para leitura, envio e exportação. Se a API subir com `NODE_ENV=production` e a
> autenticação desligada, ela mostra um aviso em nível de erro no boot.

O painel local (`VITE_MODO=local`) não tem login, porque não há servidor nem dados de ninguém além
de quem está usando o navegador.

## Organização do código

- Imports entre pacotes usam o nome do pacote (`@notagrafo/core`); dentro de um pacote, caminhos relativos.
- O painel guarda as telas em `src/pages`, os componentes em `src/components`, o acesso a dados em
  `src/dados` e os textos em `src/i18n` (português e inglês, com as mesmas chaves).
- Os documentos de exemplo da demo são os mesmos XMLs fictícios que os testes do core usam, em
  `packages/core/src/__fixtures__/documentos/`. O painel os carrega por `src/dados/exemplos.ts`.

Padrão de commits, fluxo de PR e releases estão no [CONTRIBUTING.md](../CONTRIBUTING.md).
