# Demo e llms.txt

## A demo

A demo em <https://felipesauer.github.io/notagrafo/> é o painel compilado com `VITE_MODO=local`:
roda inteira no navegador, sem servidor e sem login, e guarda os documentos no `localStorage`.

### Como ela é publicada

O workflow [`pages.yml`](../.github/workflows/pages.yml) roda a cada push na `main` (e pode ser
disparado à mão):

1. Compila o `core` e o painel com `VITE_MODO=local` e `VITE_BASE` igual à subpasta do Pages.
2. Copia o `index.html` para `404.html`, para que um link direto como `/notagrafo/documents` abra o
   painel em vez de um erro do GitHub.
3. Gera o `llms.txt` e o `llms-full.txt` (abaixo) e copia os `.md` da documentação para o site.
4. Publica com `actions/deploy-pages`.

Para funcionar, o repositório precisa do GitHub Pages ligado com a origem **GitHub Actions**
(Settings > Pages > Build and deployment > Source).

### Rodar a demo localmente

```bash
pnpm install
pnpm --filter @notagrafo/core build
VITE_MODO=local VITE_BASE=/notagrafo/ pnpm --filter @notagrafo/dashboard build
node scripts/gerar-llms.mjs packages/dashboard/dist http://localhost:4173/notagrafo/
pnpm --filter @notagrafo/dashboard exec vite preview --port 4173
# abra http://localhost:4173/notagrafo/
```

### Os exemplos

**Carregar exemplos** importa sete documentos que contam uma história só:

| Documento | Papel |
|---|---|
| NF-e 1042 e NF-e 1043 | duas vendas |
| CT-e 3 | transporta as duas notas |
| MDF-e 51 | manifesta o CT-e na viagem |
| NF-e 1088 | devolve a NF-e 1042 |
| NFC-e 20417 | uma venda ao consumidor, sem ligações |
| NFS-e 123 | um serviço, sem ligações |

### Imagens do repositório

As capturas do README e do [Painel](painel.md) ficam em `assets/telas/`, e a imagem de prévia do
repositório (social preview, 1280x640) em `assets/social-preview.png`. Todas são da demo com os
exemplos carregados, no tema escuro. A prévia é enviada à mão em Settings > General > Social preview.

## llms.txt

O site publica dois arquivos no formato proposto em [llmstxt.org](https://llmstxt.org/), para que
assistentes e ferramentas de IA encontrem a documentação sem raspar o painel:

- `llms.txt`: um índice curto, com um link e uma frase para cada documento.
- `llms-full.txt`: o texto completo de todos os documentos, um depois do outro.

Os dois são gerados por [`scripts/gerar-llms.mjs`](../scripts/gerar-llms.mjs) a partir do
`README.md`, de tudo em `docs/`, do `CONTRIBUTING.md` e do `SECURITY.md`. Um documento novo em
`docs/` entra sozinho na próxima publicação.

```bash
node scripts/gerar-llms.mjs <pasta-do-site> <endereço-base>
```
