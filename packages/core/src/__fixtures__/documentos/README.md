# Documentos de exemplo

Cenário fictício em Mato Grosso, dezembro de 2026, usado nos testes do módulo
`documents/` e como base da demo local. Os CNPJs são inventados (com dígitos
verificadores válidos) e as chaves de acesso têm DV correto em módulo 11.

| Arquivo | Documento | Ligações |
| --- | --- | --- |
| `nfe-1042-venda.xml` | NF-e 1042, Agro Sementes vende para Fazenda Boa Vista | |
| `nfe-1043-venda.xml` | NF-e 1043, mesma venda, segundo pedido | |
| `cte-3-transporte.xml` | CT-e 3, Rápido MT leva a carga de Cuiabá a Sorriso | transporta NF-e 1042 e 1043 |
| `mdfe-51-viagem.xml` | MDF-e 51, manifesto da viagem | manifesta o CT-e 3 |
| `nfe-1088-devolucao.xml` | NF-e 1088, a fazenda devolve 5 sacos | devolve a NF-e 1042 |
| `nfce-20417-consumidor.xml` | NFC-e 20417, venda no varejo sem destinatário | |
| `nfse-123-servico.xml` | NFS-e nacional 123, serviço contábil para a Agro Sementes | |

As NF-e e a NFC-e vêm no envelope `nfeProc` e o `NFe` de dentro passa no XSD
oficial v4.00. CT-e, MDF-e e NFS-e seguem os leiautes 4.00, 3.00 e 1.00, mas
ainda não há XSD desses tipos no repositório.
