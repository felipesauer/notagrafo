import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    detectarTipo,
    lerDocumento,
    DocumentoParseError,
    type DocumentoCTe,
    type DocumentoMDFe,
    type DocumentoNFe,
    type DocumentoNFSe,
} from './index.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__');
const doc = (nome: string): string => readFileSync(join(RAIZ, 'documentos', nome), 'utf8');
const antiga = (nome: string): string => readFileSync(join(RAIZ, nome), 'utf8');

const K = {
    nfe1042: '51261212345678000195550010000010421104200015',
    nfe1043: '51261212345678000195550010000010431104300017',
    nfe1088: '51261245678912000155550010000010881108800016',
    nfce: '51261256789123000108650010000204171204170013',
    cte: '51261223456789000195570010000000031300000010',
    mdfe: '51261223456789000195580010000000511510000017',
    nfse: '51034031234567891000184000000000012326129876543210',
};

const nfe = (xml: string): DocumentoNFe => lerDocumento(xml) as DocumentoNFe;
const cte = (xml: string): DocumentoCTe => lerDocumento(xml) as DocumentoCTe;
const mdfe = (xml: string): DocumentoMDFe => lerDocumento(xml) as DocumentoMDFe;
const nfse = (xml: string): DocumentoNFSe => lerDocumento(xml) as DocumentoNFSe;

/** Nenhum valor undefined ou null em nenhum nível (campos opcionais ausentes não viram chave). */
function semVazios(v: unknown, caminho = '$'): string[] {
    if (v === undefined || v === null) return [caminho];
    if (Array.isArray(v)) return v.flatMap((x, i) => semVazios(x, `${caminho}[${i}]`));
    if (typeof v === 'object') {
        return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => semVazios(x, `${caminho}.${k}`));
    }
    return [];
}

describe('detectarTipo', () => {
    it.each([
        ['nfe-1042-venda.xml', 'nfe'],
        ['nfce-20417-consumidor.xml', 'nfce'],
        ['cte-3-transporte.xml', 'cte'],
        ['mdfe-51-viagem.xml', 'mdfe'],
        ['nfse-123-servico.xml', 'nfse'],
    ])('reconhece %s como %s', (nome, tipo) => {
        expect(detectarTipo(doc(nome))).toBe(tipo);
    });

    it('reconhece NF-e sem o envelope nfeProc', () => {
        expect(detectarTipo(antiga('nfe-valida-v4.00.xml'))).toBe('nfe');
    });

    it('reconhece CT-e e MDF-e sem o envelope de autorização', () => {
        const xmlCte = doc('cte-3-transporte.xml');
        const soCte = xmlCte.slice(xmlCte.indexOf('<CTe '), xmlCte.indexOf('</CTe>') + 6);
        expect(detectarTipo(soCte)).toBe('cte');
        const xmlMdfe = doc('mdfe-51-viagem.xml');
        const soMdfe = xmlMdfe.slice(xmlMdfe.indexOf('<MDFe '), xmlMdfe.indexOf('</MDFe>') + 7);
        expect(detectarTipo(soMdfe)).toBe('mdfe');
        expect(mdfe(soMdfe).chave).toBe(K.mdfe);
        expect(cte(soCte).chave).toBe(K.cte);
    });

    it('retorna undefined para um XML de outro tipo', () => {
        expect(detectarTipo('<pedido><id>1</id></pedido>')).toBeUndefined();
    });

    it('lança DocumentoParseError para XML vazio ou mal formado', () => {
        expect(() => detectarTipo('')).toThrow(DocumentoParseError);
        expect(() => detectarTipo('   ')).toThrow(/vazio/);
        expect(() => detectarTipo('<NFe><infNFe></NFe>')).toThrow(/mal formado/);
    });
});

describe('lerDocumento', () => {
    it('recusa um XML que não é documento suportado', () => {
        expect(() => lerDocumento('<pedido/>')).toThrow(DocumentoParseError);
        expect(() => lerDocumento('<pedido/>')).toThrow(/não reconhecido/);
    });

    it.each([
        'nfe-1042-venda.xml',
        'nfe-1088-devolucao.xml',
        'nfce-20417-consumidor.xml',
        'cte-3-transporte.xml',
        'mdfe-51-viagem.xml',
        'nfse-123-servico.xml',
    ])('gera um objeto JSON puro, sem campos vazios (%s)', (nome) => {
        const lido = lerDocumento(doc(nome));
        expect(semVazios(lido)).toEqual([]);
        expect(JSON.parse(JSON.stringify(lido))).toEqual(lido);
    });
});

describe('NF-e e NFC-e', () => {
    it('lê a NF-e de venda com itens e participantes', () => {
        const d = nfe(doc('nfe-1042-venda.xml'));
        expect(d).toMatchObject({
            tipo: 'nfe',
            chave: K.nfe1042,
            numero: '1042',
            serie: '1',
            dataEmissao: '2026-12-01T08:15:00-04:00',
            valorTotal: 8100,
            operacao: 'saida',
            finalidade: 'normal',
            naturezaOperacao: 'VENDA DE MERCADORIA',
            ligacoes: [],
        });
        expect(d.emitente).toEqual({
            documento: '12345678000195',
            nome: 'Agro Sementes Cuiaba LTDA',
            nomeFantasia: 'Agro Sementes',
            uf: 'MT',
            municipio: 'Cuiaba',
            ie: '131234567',
        });
        expect(d.destinatario?.documento).toBe('45678912000155');
        expect(d.itens).toHaveLength(2);
        expect(d.itens[0]).toEqual({
            numero: 1,
            codigo: 'SOJ-M8372',
            descricao: 'Semente de soja M8372 IPRO saco 40 kg',
            quantidade: 40,
            unidade: 'SC',
            valorUnitario: 180,
            valorTotal: 7200,
            ncm: '12019000',
            cfop: '5101',
        });
    });

    it('liga a devolução à nota original', () => {
        const d = nfe(doc('nfe-1088-devolucao.xml'));
        expect(d.finalidade).toBe('devolucao');
        expect(d.ligacoes).toEqual([{ tipo: 'devolve', chave: K.nfe1042, tipoAlvo: 'nfe' }]);
    });

    it('lê a NFC-e sem destinatário', () => {
        const d = nfe(doc('nfce-20417-consumidor.xml'));
        expect(d.tipo).toBe('nfce');
        expect(d.chave).toBe(K.nfce);
        expect('destinatario' in d).toBe(false);
        expect(d.valorTotal).toBeCloseTo(41.3);
        expect(d.itens.map((i) => i.codigo)).toEqual(['7891000', '7892000']);
    });

    it('lê a NF-e sem envelope e com um único det', () => {
        const d = nfe(antiga('nfe-valida-v4.00.xml'));
        expect(d.chave).toBe('35200114200166000187550010000000071234567890');
        expect(d.itens).toHaveLength(1);
        expect(d.itens[0]?.ncm).toBe('61091000');
    });

    it('usa complementa para NF-e complementar e referencia para os demais casos', () => {
        const base = doc('nfe-1043-venda.xml').replace(
            '<verProc>notagrafo-demo</verProc>',
            `<verProc>notagrafo-demo</verProc>
      <NFref><refNFe>${K.nfe1042}</refNFe></NFref>
      <NFref><refCTe>${K.cte}</refCTe></NFref>
      <NFref><refNFe>${K.nfe1042}</refNFe></NFref>
      <NFref><refNF><cUF>51</cUF></refNF></NFref>`,
        );
        expect(nfe(base).ligacoes).toEqual([
            { tipo: 'referencia', chave: K.nfe1042, tipoAlvo: 'nfe' },
            { tipo: 'referencia', chave: K.cte, tipoAlvo: 'cte' },
        ]);
        const comp = base.replace('<finNFe>1</finNFe>', '<finNFe>2</finNFe>');
        expect(nfe(comp).ligacoes[0]).toEqual({ tipo: 'complementa', chave: K.nfe1042, tipoAlvo: 'nfe' });
    });

    it('ignora uma referência à própria chave', () => {
        const xml = doc('nfe-1043-venda.xml').replace(
            '<verProc>notagrafo-demo</verProc>',
            `<verProc>notagrafo-demo</verProc><NFref><refNFe>${K.nfe1043}</refNFe></NFref>`,
        );
        expect(nfe(xml).ligacoes).toEqual([]);
    });

    it('converte o erro da NF-e em DocumentoParseError', () => {
        const xml = doc('nfe-1042-venda.xml').replace(`Id="NFe${K.nfe1042}"`, 'Id="NFe123"');
        expect(() => lerDocumento(xml)).toThrow(DocumentoParseError);
        expect(() => lerDocumento(xml)).toThrow(/44 dígitos/);
    });

    it('exige a data de emissão', () => {
        const xml = doc('nfe-1042-venda.xml').replace(/<dhEmi>[^<]*<\/dhEmi>/, '');
        expect(() => lerDocumento(xml)).toThrow(/dhEmi/);
    });
});

describe('CT-e', () => {
    it('lê o CT-e com as NF-e transportadas', () => {
        const d = cte(doc('cte-3-transporte.xml'));
        expect(d).toMatchObject({
            tipo: 'cte',
            chave: K.cte,
            numero: '3',
            serie: '1',
            dataEmissao: '2026-12-01T10:05:00-04:00',
            valorTotal: 1250,
            finalidade: 'normal',
            modal: 'rodoviario',
            origem: { uf: 'MT', municipio: 'Cuiaba' },
            destino: { uf: 'MT', municipio: 'Sorriso' },
            tomador: 'remetente',
            valorCarga: 17700,
            produtoPredominante: 'Sementes',
        });
        expect(d.emitente.documento).toBe('23456789000195');
        expect(d.remetente?.documento).toBe('12345678000195');
        expect(d.destinatario?.documento).toBe('45678912000155');
        expect('expedidor' in d).toBe(false);
        expect(d.ligacoes).toEqual([
            { tipo: 'transporta', chave: K.nfe1042, tipoAlvo: 'nfe' },
            { tipo: 'transporta', chave: K.nfe1043, tipoAlvo: 'nfe' },
        ]);
    });

    it.each([
        ['<toma3>\n          <toma>1</toma>\n        </toma3>', 'expedidor'],
        ['<toma3>\n          <toma>2</toma>\n        </toma3>', 'recebedor'],
        ['<toma3>\n          <toma>3</toma>\n        </toma3>', 'destinatario'],
        ['<toma><toma>4</toma></toma>', 'outro'],
        ['<toma4><toma>4</toma><CNPJ>1</CNPJ></toma4>', 'outro'],
    ])('lê o tomador %s como %s', (grupo, papel) => {
        const xml = doc('cte-3-transporte.xml').replace(/<toma3>[\s\S]*?<\/toma3>/, grupo);
        expect(cte(xml).tomador).toBe(papel);
    });

    it('não inventa tomador quando o grupo falta', () => {
        const xml = doc('cte-3-transporte.xml').replace(/<toma3>[\s\S]*?<\/toma3>/, '');
        expect('tomador' in cte(xml)).toBe(false);
    });

    it.each([
        ['02', 'aereo'],
        ['03', 'aquaviario'],
        ['04', 'ferroviario'],
        ['05', 'dutoviario'],
        ['06', 'multimodal'],
    ])('lê o modal %s como %s', (codigo, modal) => {
        const xml = doc('cte-3-transporte.xml').replace('<modal>01</modal>', `<modal>${codigo}</modal>`);
        expect(cte(xml).modal).toBe(modal);
    });

    it('omite o modal desconhecido', () => {
        const xml = doc('cte-3-transporte.xml').replace('<modal>01</modal>', '<modal>09</modal>');
        expect('modal' in cte(xml)).toBe(false);
    });

    it('liga CT-e de complemento, substituto e documentos anteriores', () => {
        const outro = '51261223456789000195570010000000021200000012';
        const comp = doc('cte-3-transporte.xml')
            .replace('<tpCTe>0</tpCTe>', '<tpCTe>1</tpCTe>')
            .replace('</infCTeNorm>', `</infCTeNorm><infCteComp><chCTe>${outro}</chCTe></infCteComp>`);
        const c = cte(comp);
        expect(c.finalidade).toBe('complemento');
        expect(c.ligacoes).toContainEqual({ tipo: 'complementa', chave: outro, tipoAlvo: 'cte' });

        const sub = doc('cte-3-transporte.xml')
            .replace('<tpCTe>0</tpCTe>', '<tpCTe>3</tpCTe>')
            .replace(
                '</infDoc>',
                `</infDoc><docAnt><emiDocAnt><idDocAnt><idDocAntEle><chCTe>${outro}</chCTe></idDocAntEle></idDocAnt></emiDocAnt></docAnt><infCteSub><chCte>${outro}</chCte></infCteSub>`,
            );
        const s = cte(sub);
        expect(s.finalidade).toBe('substituto');
        expect(s.ligacoes).toContainEqual({ tipo: 'substitui', chave: outro, tipoAlvo: 'cte' });
        expect(s.ligacoes).toContainEqual({ tipo: 'referencia', chave: outro, tipoAlvo: 'cte' });

        const anul = doc('cte-3-transporte.xml').replace('<tpCTe>0</tpCTe>', '<tpCTe>2</tpCTe>');
        expect(cte(anul).finalidade).toBe('anulacao');
    });

    it('falha com mensagens claras quando falta o essencial', () => {
        const xml = doc('cte-3-transporte.xml');
        expect(() => lerDocumento(xml.replace(/<infCte [^>]*>/, '<outro>').replace('</infCte>', '</outro>'))).toThrow(
            /infCte/,
        );
        expect(() => lerDocumento(xml.replace(`Id="CTe${K.cte}"`, 'Id="CTe1"'))).toThrow(/44 dígitos/);
        expect(() => lerDocumento(xml.replace(` Id="CTe${K.cte}"`, ''))).toThrow(/Id ausente/);
        expect(() => lerDocumento(xml.replace(/<dhEmi>[^<]*<\/dhEmi>/, ''))).toThrow(/dhEmi/);
        expect(() => lerDocumento(xml.replace(/<emit>[\s\S]*?<\/emit>/, ''))).toThrow(/emit/);
    });
});

describe('MDF-e', () => {
    it('lê o MDF-e com o CT-e manifestado', () => {
        const d = mdfe(doc('mdfe-51-viagem.xml'));
        expect(d).toEqual({
            tipo: 'mdfe',
            chave: K.mdfe,
            numero: '51',
            serie: '1',
            dataEmissao: '2026-12-01T11:30:00-04:00',
            valorTotal: 17700,
            emitente: {
                documento: '23456789000195',
                nome: 'Rapido MT Transportes LTDA',
                uf: 'MT',
                municipio: 'Cuiaba',
                ie: '133456789',
            },
            ligacoes: [{ tipo: 'manifesta', chave: K.cte, tipoAlvo: 'cte' }],
            modal: 'rodoviario',
            ufInicio: 'MT',
            ufFim: 'MT',
            municipiosCarregamento: ['Cuiaba'],
            municipiosDescarregamento: ['Sorriso'],
            quantidadeCTe: 1,
            pesoCarga: 2150,
        });
    });

    it('lê vários municípios de descarga e NF-e manifestadas', () => {
        const xml = doc('mdfe-51-viagem.xml').replace(
            '</infDoc>',
            `</infDoc>`.replace(
                '</infDoc>',
                `  <infMunDescarga>
          <cMunDescarga>5107602</cMunDescarga>
          <xMunDescarga>Rondonopolis</xMunDescarga>
          <infNFe><chNFe>${K.nfe1043}</chNFe></infNFe>
          <infNFe><chNFe>${K.nfe1043}</chNFe></infNFe>
        </infMunDescarga>
        <infMunDescarga>
          <xMunDescarga>Sorriso</xMunDescarga>
        </infMunDescarga>
      </infDoc>`,
            ),
        );
        const d = mdfe(xml);
        expect(d.municipiosDescarregamento).toEqual(['Sorriso', 'Rondonopolis']);
        expect(d.ligacoes).toEqual([
            { tipo: 'manifesta', chave: K.cte, tipoAlvo: 'cte' },
            { tipo: 'manifesta', chave: K.nfe1043, tipoAlvo: 'nfe' },
        ]);
    });

    it('falha com mensagens claras quando falta o essencial', () => {
        const xml = doc('mdfe-51-viagem.xml');
        expect(() => lerDocumento(xml.replace(/<infMDFe [^>]*>/, '<x>').replace('</infMDFe>', '</x>'))).toThrow(
            /infMDFe/,
        );
        expect(() => lerDocumento(xml.replace(/<dhEmi>[^<]*<\/dhEmi>/, ''))).toThrow(/dhEmi/);
        expect(() => lerDocumento(xml.replace(/<emit>[\s\S]*?<\/emit>/, ''))).toThrow(/emit/);
    });

    it('preenche zeros e vazios quando o MDF-e vem incompleto', () => {
        const xml = doc('mdfe-51-viagem.xml')
            .replace(/<tot>[\s\S]*?<\/tot>/, '')
            .replace(/<nMDF>[^<]*<\/nMDF>/, '')
            .replace(/<serie>[^<]*<\/serie>/, '')
            .replace(/<UFIni>[^<]*<\/UFIni>/, '')
            .replace(/<UFFim>[^<]*<\/UFFim>/, '');
        const d = mdfe(xml);
        expect(d).toMatchObject({ numero: '', serie: '', valorTotal: 0, ufInicio: '', ufFim: '' });
        expect('quantidadeCTe' in d).toBe(false);
    });
});

describe('NFS-e nacional', () => {
    it('lê a NFS-e com prestador, tomador e valores', () => {
        const d = nfse(doc('nfse-123-servico.xml'));
        expect(d).toEqual({
            tipo: 'nfse',
            chave: K.nfse,
            numero: '123',
            serie: '1',
            dataEmissao: '2026-12-10T08:58:00-04:00',
            valorTotal: 2500,
            emitente: { documento: '34567891000184', nome: 'Contabil Exata Servicos LTDA', uf: 'MT' },
            destinatario: { documento: '12345678000195', nome: 'Agro Sementes Cuiaba LTDA' },
            ligacoes: [],
            codigoServico: '170101',
            descricaoServico: 'Assessoria contabil mensal, competencia 11/2026',
            municipioIncidencia: 'Cuiaba',
            valorIss: 50,
            valorLiquido: 2500,
        });
    });

    it('liga a NFS-e substituta à substituída', () => {
        const anterior = '51034031234567891000184000000000012226129876543219';
        const xml = doc('nfse-123-servico.xml').replace(
            '<prest>',
            `<subst><chSubstda>${anterior}</chSubstda><cMotivo>01</cMotivo></subst><prest>`,
        );
        expect(nfse(xml).ligacoes).toEqual([{ tipo: 'substitui', chave: anterior, tipoAlvo: 'nfse' }]);
    });

    it('usa o prestador da DPS quando a nota não traz emit', () => {
        const xml = doc('nfse-123-servico.xml').replace(/<emit>[\s\S]*?<\/emit>/, '');
        expect(nfse(xml).emitente).toEqual({ documento: '34567891000184', nome: '' });
    });

    it('usa dhProc e vLiq quando faltam dhEmi e vServ', () => {
        const xml = doc('nfse-123-servico.xml')
            .replace(/<dhEmi>[^<]*<\/dhEmi>/, '')
            .replace(/<vServPrest>[\s\S]*?<\/vServPrest>/, '');
        const d = nfse(xml);
        expect(d.dataEmissao).toBe('2026-12-10T09:00:12-04:00');
        expect(d.valorTotal).toBe(2500);
    });

    it('falha com mensagens claras quando falta o essencial', () => {
        const xml = doc('nfse-123-servico.xml');
        expect(() => lerDocumento(xml.replace(/<infNFSe [^>]*>/, '<x>').replace('</infNFSe>', '</x>'))).toThrow(
            /infNFSe/,
        );
        expect(() => lerDocumento(xml.replace(`Id="NFS${K.nfse}"`, 'Id="NFS12"'))).toThrow(/50 dígitos/);
        expect(() =>
            lerDocumento(xml.replace(/<dhEmi>[^<]*<\/dhEmi>/, '').replace(/<dhProc>[^<]*<\/dhProc>/, '')),
        ).toThrow(/dhEmi/);
        expect(() =>
            lerDocumento(xml.replace(/<emit>[\s\S]*?<\/emit>/, '').replace(/<prest>[\s\S]*?<\/prest>/, '')),
        ).toThrow(/Prestador/);
    });
});
