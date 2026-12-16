# Changelog

## [0.3.0](https://github.com/felipesauer/notagrafo/compare/core-v0.2.0...core-v0.3.0) (2026-12-16)


### Features

* **core:** ler NF-e, NFC-e, CT-e, MDF-e e NFS-e com ligações entre eles ([#108](https://github.com/felipesauer/notagrafo/issues/108)) ([608ec36](https://github.com/felipesauer/notagrafo/commit/608ec3683b11e5720dbd552412274d4ec3c79c3e))
* **dashboard:** telas de Início, Documentos, Documento e Ligações ([#114](https://github.com/felipesauer/notagrafo/issues/114)) ([06eb7c1](https://github.com/felipesauer/notagrafo/commit/06eb7c1b37aea13030922fadd486be75a2e68f97))
* **dashboard:** visual Grafo noturno e fonte de documentos que roda no navegador ([#115](https://github.com/felipesauer/notagrafo/issues/115)) ([2d4afcd](https://github.com/felipesauer/notagrafo/commit/2d4afcdd7de277e880768fba05cf83d2fb8ffd09))
* gravar CT-e, MDF-e, NFS-e e as ligações entre documentos no grafo, no worker e na API ([#113](https://github.com/felipesauer/notagrafo/issues/113)) ([a1c2222](https://github.com/felipesauer/notagrafo/commit/a1c2222f2d94494077bf28056c815e412eb6397b))

## [0.2.0](https://github.com/felipesauer/notagrafo/compare/core-v0.1.0...core-v0.2.0) (2026-07-10)


### Features

* **core:** parser de NFe v4.00 (NOTA-8) ([49f19dc](https://github.com/felipesauer/notagrafo/commit/49f19dc3559c974722fd4fdac950181746cd631e))
* **core:** resolveIdUnico() e utils de produto (NOTA-6) ([754cb7a](https://github.com/felipesauer/notagrafo/commit/754cb7a10c34205d3155745d55b69cbd6d9db4bb))
* **core:** tipos TypeScript do schema de NF (NOTA-5) ([3631759](https://github.com/felipesauer/notagrafo/commit/363175947f8c3c398f764ed0c2f70031ca390dd6))
* **core:** validador XSD da NFe (NOTA-7) ([829398b](https://github.com/felipesauer/notagrafo/commit/829398b475d1bd5811b7ac18e08a1b4f07a82b95))
* **core:** XSDs oficiais da NFe v4.00 (NOTA-9) ([e03ca82](https://github.com/felipesauer/notagrafo/commit/e03ca82608c46f1f4a583e0947617f6d38db2b86))
* enriquecimento das ligações fiscais do grafo (EPIC-11) ([e62cdf5](https://github.com/felipesauer/notagrafo/commit/e62cdf593856dde310572069e472b06828c24a18))
* **fiscal:** suporte à Reforma Tributária — leitura de IBS, CBS e IS (EPIC-24) ([#64](https://github.com/felipesauer/notagrafo/issues/64)) ([2ceff65](https://github.com/felipesauer/notagrafo/commit/2ceff65766cf21ed594a6dcd091f257f0b206011))
* **monorepo:** setup base do workspace pnpm (NOTA-1) ([1c46335](https://github.com/felipesauer/notagrafo/commit/1c46335de763f6624440a05e55a892640c0c4b2c))
* sprint-1-foundation ([5ea2fb8](https://github.com/felipesauer/notagrafo/commit/5ea2fb8127f2657453c648557b820f9472a0bc74))
* **ts:** configuração TypeScript base do monorepo (NOTA-2) ([d7ed432](https://github.com/felipesauer/notagrafo/commit/d7ed432ddf40df6f7ca55b8bae8ebe44284fc415))
* **worker:** filas BullMQ e job de processamento de NFe (NOTA-14) ([0ff7204](https://github.com/felipesauer/notagrafo/commit/0ff720440a5d6fd08be929f15b77b50bdba03b5f))


### Bug Fixes

* achados residuais A2/A3/A4 da auditoria (relacao do grafo, tipo DevolveEdge, teste NFref) ([#22](https://github.com/felipesauer/notagrafo/issues/22)) ([e2dc655](https://github.com/felipesauer/notagrafo/commit/e2dc65532878cca5b49981b7c2510fe8d360fe06))
* **auditoria-3:** corrige os 10 achados da auditoria de integridade ([#26](https://github.com/felipesauer/notagrafo/issues/26)) ([95cc5c5](https://github.com/felipesauer/notagrafo/commit/95cc5c56b56d4cf73fb5c9cb2a3d56c37793eda5))
* **core:** validate access-key structure (44 digits) in the NF-e parser (NOTA-202) ([#82](https://github.com/felipesauer/notagrafo/issues/82)) ([e76f717](https://github.com/felipesauer/notagrafo/commit/e76f71772fcbcc1e0eb49c4adbf4cb00875fcfb0))
