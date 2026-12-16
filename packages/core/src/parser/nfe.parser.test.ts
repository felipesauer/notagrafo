import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNFe, parseNFeTree, NFeParseError } from './nfe.parser.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__');
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
const IMPORTADO_EM = new Date('2026-06-26T12:00:00Z');

describe('parseNFe', () => {
    it('extrai uma NFe completa para os tipos do core', () => {
        const nf = parseNFe(fixture('nfe-valida-v4.00.xml'), IMPORTADO_EM);

        expect(nf.nota.chaveAcesso).toBe('35200114200166000187550010000000071234567890');
        expect(nf.nota.numero).toBe('7');
        expect(nf.nota.serie).toBe('1');
        expect(nf.nota.tipoNF).toBe('saida');
        expect(nf.nota.finalidade).toBe('normal');
        expect(nf.nota.valorTotal).toBe(10);
        expect(nf.nota.importadaEm).toBe(IMPORTADO_EM);

        expect(nf.emitente.cnpj).toBe('14200166000187');
        expect(nf.emitente.regimeTributario).toBe('normal'); // CRT=3
        expect(nf.destinatario?.cnpj).toBe('99999999000191');

        expect(nf.itens).toHaveLength(1);
        const item = nf.itens[0]!;
        expect(item.produto.codigo).toBe('PROD001');
        // EAN 'SEM GTIN' → idUnico cai no fallback codigo::cnpj
        expect(item.produto.idUnico).toBe('PROD001::14200166000187');
        expect(item.ncm.codigo).toBe('61091000');
        expect(item.cfop.codigo).toBe('5102');
        expect(item.contem.numeroItem).toBe(1);
        expect(item.contem.valorTotal).toBe(10);
    });

    it('não gera chaves null/undefined para opcionais ausentes (regra 6)', () => {
        const nf = parseNFe(fixture('nfe-valida-v4.00.xml'), IMPORTADO_EM);

        // a fixture não tem infAdic nem xFant — as chaves não devem existir
        expect('infCpl' in nf.nota).toBe(false);
        expect('infAdFisco' in nf.nota).toBe(false);
        expect('nomeFantasia' in nf.emitente).toBe(false);
        expect('im' in nf.emitente).toBe(false);

        // EAN 'SEM GTIN' é sentinela → não vira propriedade ean
        expect('ean' in nf.itens[0]!.produto).toBe(false);

        // nenhum valor das propriedades presentes é null/undefined
        for (const v of Object.values(nf.nota)) {
            expect(v).not.toBeNull();
            expect(v).not.toBeUndefined();
        }
    });

    it('mapeia finNFe=4 para finalidade "devolucao"', () => {
        const nf = parseNFe(fixture('nfe-devolucao-v4.00.xml'), IMPORTADO_EM);
        expect(nf.nota.finalidade).toBe('devolucao');
    });

    it('importa toda NF com status "ativa" — cancelamento é evento posterior (regra 5)', () => {
        // O parser nunca produz status 'cancelada': isso é estado do grafo
        // aplicado por um evento de cancelamento, não pela importação do XML.
        const nf = parseNFe(fixture('nfe-valida-v4.00.xml'), IMPORTADO_EM);
        expect(nf.nota.status).toBe('ativa');
        const dev = parseNFe(fixture('nfe-devolucao-v4.00.xml'), IMPORTADO_EM);
        expect(dev.nota.status).toBe('ativa');
    });

    it('lança NFeParseError quando não há infNFe', () => {
        expect(() => parseNFe('<NFe></NFe>', IMPORTADO_EM)).toThrow(NFeParseError);
    });

    // Variações do XML base para cobrir os mapeamentos de finalidade/regime/chave.
    const base = () => fixture('nfe-valida-v4.00.xml');

    it.each([
        ['2', 'complementar'],
        ['3', 'ajuste'],
        ['1', 'normal'],
    ])('mapeia finNFe=%s para finalidade "%s"', (finNFe, esperado) => {
        const xml = base().replace(/<finNFe>\d<\/finNFe>/, `<finNFe>${finNFe}</finNFe>`);
        expect(parseNFe(xml, IMPORTADO_EM).nota.finalidade).toBe(esperado);
    });

    it.each([
        ['1', 'simples'],
        ['2', 'simplesExcesso'],
    ])('mapeia CRT=%s para regime "%s"', (crt, esperado) => {
        const xml = base().replace(/<CRT>\d<\/CRT>/, `<CRT>${crt}</CRT>`);
        expect(parseNFe(xml, IMPORTADO_EM).emitente.regimeTributario).toBe(esperado);
    });

    it('CRT desconhecido → regimeTributario ausente', () => {
        const xml = base().replace(/<CRT>\d<\/CRT>/, '<CRT>9</CRT>');
        const nf = parseNFe(xml, IMPORTADO_EM);
        expect('regimeTributario' in nf.emitente).toBe(false);
    });

    it('lança NFeParseError quando o Id (chave de acesso) está ausente', () => {
        const xml = base().replace(/Id="NFe\d+"/, 'versao="4.00"');
        expect(() => parseNFe(xml, IMPORTADO_EM)).toThrow(NFeParseError);
    });

    it('lança NFeParseError quando a chave de acesso não tem 44 dígitos (NOTA-202)', () => {
        // @Id lixo (curto) antes gerava chaveAcesso="ABC" e seguia adiante como identidade.
        const curto = base().replace(/Id="NFe\d+"/, 'Id="NFeABC"');
        expect(() => parseNFe(curto, IMPORTADO_EM)).toThrow(/44 dígitos numéricos/);
        // não-numérico com 44 posições
        const naoNumerico = base().replace(/Id="NFe\d+"/, `Id="NFe${'X'.repeat(44)}"`);
        expect(() => parseNFe(naoNumerico, IMPORTADO_EM)).toThrow(NFeParseError);
        // 43 dígitos (um a menos)
        const curto43 = base().replace(/Id="NFe\d+"/, `Id="NFe${'1'.repeat(43)}"`);
        expect(() => parseNFe(curto43, IMPORTADO_EM)).toThrow(/44 dígitos/);
    });

    it('aceita chave de acesso com exatamente 44 dígitos, sem exigir DV mod-11 (NOTA-202)', () => {
        // 44 dígitos com DV arbitrário: o parser valida só a estrutura (coerente
        // com o XSD e com o escopo de analisar NF-e já autorizadas pela SEFAZ).
        const chave44 = '9'.repeat(44);
        const xml = base().replace(/Id="NFe\d+"/, `Id="NFe${chave44}"`);
        expect(parseNFe(xml, IMPORTADO_EM).nota.chaveAcesso).toBe(chave44);
    });

    describe('tributos ampliados e totais (NOTA-56)', () => {
        const tributada = () => parseNFe(fixture('nfe-tributada-v4.00.xml'), IMPORTADO_EM);

        it('extrai CST, CEST, ICMS-ST e FCP do item', () => {
            const item = tributada().itens[0]!.contem;
            expect(item.cst).toBe('10'); // CST do ICMS10 (string, preserva zero)
            expect(item.cest).toBe('2104700');
            expect(item.vICMS).toBe(180);
            expect(item.vBCICMS).toBe(1000);
            expect(item.pICMS).toBe(18);
            expect(item.vBCST).toBe(1400);
            expect(item.vICMSST).toBe(72);
            expect(item.vFCP).toBe(20);
        });

        it('extrai IPI, PIS e COFINS do item', () => {
            const item = tributada().itens[0]!.contem;
            expect(item.vIPI).toBe(50);
            expect(item.vPIS).toBe(16.5);
            expect(item.vCOFINS).toBe(76);
        });

        it('extrai os totais da NF (grupo total/ICMSTot)', () => {
            const { totais } = tributada();
            expect(totais.vNF).toBe(1373.5);
            expect(totais.vProd).toBe(1000);
            expect(totais.vICMS).toBe(180);
            expect(totais.vST).toBe(72);
            expect(totais.vFCP).toBe(20);
            expect(totais.vIPI).toBe(50);
            expect(totais.vPIS).toBe(16.5);
            expect(totais.vCOFINS).toBe(76);
            expect(totais.vFrete).toBe(30);
            expect(totais.vSeg).toBe(10);
            expect(totais.vOutro).toBe(5);
        });

        it('extrai CSOSN como cst em NF do Simples Nacional', () => {
            // fixture base usa ICMSSN102 → CSOSN 102
            const item = parseNFe(base(), IMPORTADO_EM).itens[0]!.contem;
            expect(item.cst).toBe('102');
        });

        it('não cria campos fiscais ausentes (Simples sem ST/FCP/IPI)', () => {
            const item = parseNFe(base(), IMPORTADO_EM).itens[0]!.contem;
            expect('vICMSST' in item).toBe(false);
            expect('vFCP' in item).toBe(false);
            expect('vIPI' in item).toBe(false);
            expect('cest' in item).toBe(false);
        });
    });

    describe('referências NFref (NOTA-56)', () => {
        it('extrai as chaves de ide/NFref/refNFe', () => {
            const nf = parseNFe(fixture('nfe-devolucao-ref-v4.00.xml'), IMPORTADO_EM);
            expect(nf.nota.finalidade).toBe('devolucao');
            expect(nf.referencias).toEqual(['35200114200166000187550010000000071234567890']);
        });

        it('retorna referencias vazio quando não há NFref', () => {
            expect(parseNFe(base(), IMPORTADO_EM).referencias).toEqual([]);
        });

        it('extrai todas as chaves quando há múltiplos NFref (array)', () => {
            // o fast-xml-parser NÃO força NFref como array; com 2+ <NFref> ele
            // vira array — extractReferences precisa preservar todas as chaves.
            const chave2 = '35200114200166000187550010000000081234567890';
            const xml = fixture('nfe-devolucao-ref-v4.00.xml').replace(
                '</NFref>',
                `</NFref>\n      <NFref>\n        <refNFe>${chave2}</refNFe>\n      </NFref>`,
            );
            const nf = parseNFe(xml, IMPORTADO_EM);
            expect(nf.referencias).toEqual([
                '35200114200166000187550010000000071234567890',
                chave2,
            ]);
        });
    });

    describe('Reforma Tributária — IBS/CBS/IS (EPIC-24 / ADR-18)', () => {
        const base = () => fixture('nfe-valida-v4.00.xml');

        // Injeta o grupo gIBSCBS no <imposto> do item e os totais IBSCBSTot/ISTot
        // no <total>. Sobrepõe o leiaute real da NT 2025.002 (por leitura).
        function comReforma(): string {
            let xml = base();
            xml = xml.replace(
                '</imposto>',
                `  <IBSCBS>
                    <gIBSCBS>
                      <CST>000</CST>
                      <cClassTrib>000001</cClassTrib>
                      <vBCIBSCBS>1000.00</vBCIBSCBS>
                      <gIBS>
                        <gIBSUF><pIBSUF>8.50</pIBSUF><vIBSUF>85.00</vIBSUF></gIBSUF>
                        <gIBSMun><pIBSMun>2.00</pIBSMun><vIBSMun>20.00</vIBSMun></gIBSMun>
                      </gIBS>
                      <gCBS><pCBS>9.30</pCBS><vCBS>93.00</vCBS></gCBS>
                      <gIS><pIS>1.00</pIS><vIS>10.00</vIS></gIS>
                    </gIBSCBS>
                  </IBSCBS>\n        </imposto>`,
            );
            xml = xml.replace(
                '</total>',
                `  <IBSCBSTot>
                    <vBCIBSCBS>1000.00</vBCIBSCBS>
                    <gIBS><vIBS>105.00</vIBS><vIBSUF>85.00</vIBSUF><vIBSMun>20.00</vIBSMun></gIBS>
                    <gCBS><vCBS>93.00</vCBS></gCBS>
                  </IBSCBSTot>
                  <ISTot><vIS>10.00</vIS></ISTot>\n      </total>`,
            );
            return xml;
        }

        it('extrai IBS (UF+Mun), CBS e IS do item', () => {
            const item = parseNFe(comReforma(), IMPORTADO_EM).itens[0]!.contem;
            expect(item.cstIBSCBS).toBe('000');
            expect(item.cClassTrib).toBe('000001');
            expect(item.vBCIBSCBS).toBe(1000);
            expect(item.vIBSUF).toBe(85);
            expect(item.pIBSUF).toBe(8.5);
            expect(item.vIBSMun).toBe(20);
            expect(item.vCBS).toBe(93);
            expect(item.vIS).toBe(10);
            // vIBS consolidado = UF + Mun quando não vem explícito
            expect(item.vIBS).toBe(105);
        });

        it('extrai os totais da reforma (IBSCBSTot + ISTot)', () => {
            const { totais } = parseNFe(comReforma(), IMPORTADO_EM);
            expect(totais.vIBS).toBe(105);
            expect(totais.vIBSUF).toBe(85);
            expect(totais.vIBSMun).toBe(20);
            expect(totais.vCBS).toBe(93);
            expect(totais.vIS).toBe(10);
        });

        it('NF-e pré-reforma (sem gIBSCBS) não cria campos IBS/CBS/IS (tolerante)', () => {
            const item = parseNFe(base(), IMPORTADO_EM).itens[0]!.contem;
            const { totais } = parseNFe(base(), IMPORTADO_EM);
            for (const k of ['vIBS', 'vCBS', 'vIS', 'cstIBSCBS', 'cClassTrib'] as const) {
                expect(k in item).toBe(false);
            }
            expect('vIBS' in totais).toBe(false);
            expect('vCBS' in totais).toBe(false);
            expect('vIS' in totais).toBe(false);
        });
    });
});

describe('parseNFeTree', () => {
    it('aceita a árvore já lida, com det como objeto único', () => {
        const tree = {
            NFe: {
                infNFe: {
                    '@_Id': 'NFe35200114200166000187550010000000071234567890',
                    ide: { nNF: '7', serie: '1', dhEmi: '2026-06-26T10:00:00-03:00' },
                    emit: { CNPJ: '14200166000187', xNome: 'Emitente' },
                    det: { '@_nItem': '1', prod: { cProd: 'P1', xProd: 'Item', NCM: '61091000', CFOP: '5102' } },
                },
            },
        };
        const nf = parseNFeTree(tree, IMPORTADO_EM);
        expect(nf.itens).toHaveLength(1);
        expect(nf.itens[0]?.produto.codigo).toBe('P1');
    });

    it('lança NFeParseError para uma árvore que não é NF-e', () => {
        expect(() => parseNFeTree('texto', IMPORTADO_EM)).toThrow(NFeParseError);
        expect(() => parseNFeTree({ NFe: { infNFe: { '@_Id': 'NFe1' } } }, IMPORTADO_EM)).toThrow(NFeParseError);
    });
});
