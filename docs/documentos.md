# Documentos e ligações

Todo documento que entra no notagrafo vira o mesmo **modelo comum** (`DocumentoFiscal`, em
`@notagrafo/core/documentos`). É esse modelo que o painel mostra, que o grafo guarda e que a API
devolve. Cada tipo acrescenta os campos que só ele tem.

## Tipos suportados

| Tipo | `tipo` | Modelo | Chave | Valor principal (`valorTotal`) |
|---|---|---|---|---|
| NF-e | `nfe` | 55 | 44 dígitos | total da nota, `vNF` |
| NFC-e | `nfce` | 65 | 44 dígitos | total da nota, `vNF` |
| CT-e | `cte` | 57 | 44 dígitos | valor da prestação, `vTPrest` |
| MDF-e | `mdfe` | 58 | 44 dígitos | valor da carga, `vCarga` |
| NFS-e | `nfse` | padrão nacional | 50 dígitos | valor do serviço, `vServ` |

O XML pode vir com ou sem o envelope de autorização (`nfeProc`, `cteProc`, `mdfeProc`). O tipo é
descoberto pelo elemento raiz e, na NF-e, pelo campo `mod` (55 ou 65).

## Campos comuns

Todo documento tem:

| Campo | O que é |
|---|---|
| `tipo` | `nfe`, `nfce`, `cte`, `mdfe` ou `nfse` |
| `chave` | chave de acesso |
| `numero`, `serie` | número e série |
| `dataEmissao` | data e hora de emissão, como vieram no XML (ISO 8601) |
| `valorTotal` | o valor principal do tipo (tabela acima) |
| `emitente` | CNPJ ou CPF, razão social, UF, município, IE |
| `destinatario` | quem recebe, quando o documento informa |
| `ligacoes` | ligações de saída, sem repetição |

Campos próprios de cada tipo:

- **NF-e e NFC-e:** `operacao` (entrada ou saída), `finalidade` (normal, complementar, ajuste, devolução), `naturezaOperacao`, `itens` (código, descrição, quantidade, valores, NCM, CFOP, EAN).
- **CT-e:** `finalidade` (normal, complemento, anulação, substituto), `modal`, `origem`, `destino`, `remetente`, `expedidor`, `recebedor`, `tomador`, `valorCarga`, `produtoPredominante`.
- **MDF-e:** `modal`, `ufInicio`, `ufFim`, municípios de carregamento e de descarregamento, quantidade de CT-e e NF-e, `pesoCarga`.
- **NFS-e:** `codigoServico`, `descricaoServico`, `municipioIncidencia`, `valorIss`, `valorLiquido`.

## Chave de acesso

A chave de 44 dígitos tem o mesmo desenho nos quatro modelos:

```
cUF(2) AAMM(4) CNPJ/CPF(14) modelo(2) série(3) número(9) tpEmis(1) código(8) DV(1)
```

O dígito verificador é o módulo 11 com pesos de 2 a 9. O core expõe:

- `lerChave(chave)`: separa as partes (UF, ano e mês, emitente, modelo, série, número...).
- `chaveValida(chave)`: confere tamanho e dígito verificador.
- `tipoPelaChave(chave)`: descobre o tipo pelo modelo, ou NFS-e quando a chave tem 50 dígitos.

É o `tipoPelaChave` que permite mostrar o tipo de um documento **pendente**, que foi citado por outro
mas ainda não foi importado.

## Ligações

Uma ligação sai sempre do documento que cita para o documento citado.

| Ligação | Quem cita | O que é citado | Regra |
|---|---|---|---|
| `transporta` | CT-e | NF-e | cada `infCTeNorm/infDoc/infNFe/chave` |
| `manifesta` | MDF-e | CT-e e NF-e | cada `infMunDescarga/infCTe/chCTe` e `infMunDescarga/infNFe/chNFe` |
| `devolve` | NF-e de devolução | NF-e | `ide/NFref/refNFe` quando a finalidade é devolução |
| `complementa` | NF-e complementar | NF-e | `ide/NFref/refNFe` quando a finalidade é complementar |
| `complementa` | CT-e | CT-e | cada `infCteComp/chCTe` |
| `substitui` | CT-e | CT-e | `infCTeNorm/infCteSub/chCte` |
| `substitui` | NFS-e | NFS-e | `infNFSe/DPS/infDPS/subst/chSubstda` |
| `referencia` | NF-e | NF-e | `ide/NFref/refNFe` nas demais finalidades |
| `referencia` | NF-e | CT-e | `ide/NFref/refCTe` |
| `referencia` | CT-e | CT-e | documentos anteriores, `docAnt/.../idDocAntEle/chCTe` |

Regras gerais:

- A mesma ligação (tipo e chave) aparece uma vez só, mesmo que o XML repita a chave.
- Um documento nunca se liga a ele mesmo.
- Quando o documento citado não foi importado, o destino fica **pendente**: aparece no grafo com o
  tipo deduzido pela chave, sem dados. Ao importar o documento, ele assume o lugar do pendente e as
  ligações já existentes passam a apontar para ele.

## Cadeia de um documento

A **cadeia** é tudo o que está ligado a um documento, direta ou indiretamente, nas duas direções.
Na demo, a cadeia da NF-e 1042 traz o CT-e 3 (que a transporta), a NF-e 1043 (que viaja no mesmo
CT-e), o MDF-e 51 (que manifesta o CT-e) e a NF-e 1088 (que a devolve).

```ts
import { lerDocumento, montarGrafo, cadeiaDoDocumento, ligacoesDoDocumento } from '@notagrafo/core/documentos';

const grafo = montarGrafo(xmls.map(lerDocumento));
const { saindo, chegando } = ligacoesDoDocumento(grafo, chave);
const cadeia = cadeiaDoDocumento(grafo, chave, 4); // até 4 passos
```

No servidor, a mesma consulta é `GET /api/v1/documentos/:chave/cadeia?profundidade=4` (ver
[API](api.md)). A profundidade padrão é 4 e a máxima é 8.

## Validação

- No servidor, **NF-e e NFC-e** passam pelo XSD oficial (versão 4.00) antes de entrar na fila. Um XML
  fora do schema volta com `422` e a lista de erros.
- **CT-e, MDF-e e NFS-e** passam pelo leitor do core. Se faltar algo essencial (chave, data de
  emissão, emitente), o upload volta com `422`.
- No painel local não há validação por XSD: o navegador usa só o leitor do core.
