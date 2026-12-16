/**
 * Gerador de CT-e (modelo 57, leiaute 4.00) e MDF-e (modelo 58, leiaute 3.00)
 * fictícios para o seed de demonstração. Cada CT-e transporta NF-e já geradas
 * (infDoc/infNFe/chave) e cada MDF-e manifesta CT-e já gerados
 * (infMunDescarga/infCTe/chCTe), para que o grafo da demo mostre a cadeia
 * venda, transporte e viagem. As chaves seguem o layout oficial, com o dígito
 * verificador em módulo 11.
 */
import { fmt, montarChave, pad, pick, type EmpresaFicticia, type GeneratedNFe } from './generator.js';

/** Transportadoras fictícias (emitentes dos CT-e e MDF-e). */
export const TRANSPORTADORAS: EmpresaFicticia[] = [
    { cnpj: '23456789000195', nome: 'Transportes Zeta LTDA', uf: 'SP', municipio: 'Campinas', codMunicipio: '3509502' },
    { cnpj: '34567891000172', nome: 'Rodoviario Omega SA', uf: 'SP', municipio: 'Sao Paulo', codMunicipio: '3550308' },
];

const PLACAS = ['QBC1D23', 'RTE4F56', 'SUV7G89'];
const CONDUTORES = [
    { nome: 'Joao Pereira', cpf: '11144477735' },
    { nome: 'Maria Souza', cpf: '22255588846' },
];

export interface GeneratedTransporte {
    chave: string;
    xml: string;
    emitente: EmpresaFicticia;
    emitidaEm: Date;
}

export interface GeneratedCTe extends GeneratedTransporte {
    /** Valor das mercadorias transportadas (soma das NF-e). */
    valorCarga: number;
    pesoKg: number;
    /** Município de destino da carga. */
    destino: EmpresaFicticia;
}

function dataHora(data: Date): string {
    return `${data.toISOString().slice(0, 19)}-03:00`;
}

function depois(data: Date, horas: number): Date {
    return new Date(data.getTime() + horas * 3_600_000);
}

function endereco(tag: string, e: EmpresaFicticia, numero: number): string {
    return `<${tag}>
          <xLgr>Rua Comercial</xLgr>
          <nro>${numero}</nro>
          <xBairro>Centro</xBairro>
          <cMun>${e.codMunicipio}</cMun>
          <xMun>${e.municipio}</xMun>
          <UF>${e.uf}</UF>
        </${tag}>`;
}

/**
 * Gera um CT-e normal que transporta as `notas` (ao menos uma). Remetente e
 * destinatário vêm da primeira nota; a data fica um dia depois da nota mais nova.
 */
export function generateCTe(seq: number, rng: () => number, notas: GeneratedNFe[]): GeneratedCTe {
    if (notas.length === 0) throw new Error('Um CT-e precisa de ao menos uma NF-e para transportar.');
    const emit = pick(TRANSPORTADORAS, rng);
    const rem = notas[0]!.emitente;
    const dest = notas[0]!.destinatario;
    const maisNova = Math.max(...notas.map((n) => n.emitidaEm.getTime()));
    const emitidaEm = depois(new Date(maisNova), 24);
    const codigo = Math.floor(rng() * 1e8);
    const chave = montarChave(emit, emitidaEm, '57', seq, codigo);

    const valorCarga = Math.round(notas.reduce((s, n) => s + n.valorTotal, 0) * 100) / 100;
    const pesoKg = 50 + Math.floor(rng() * 2000);
    // Frete entre 2% e 6% da carga, com mínimo de R$ 150.
    const frete = Math.max(150, Math.round(valorCarga * (0.02 + rng() * 0.04) * 100) / 100);
    const icms = Math.round(frete * 0.12 * 100) / 100;
    const mesmaUf = rem.uf === dest.uf;

    const docs = notas
        .map((n) => `          <infNFe>\n            <chave>${n.chaveAcesso}</chave>\n          </infNFe>`)
        .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<cteProc xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00">
  <CTe xmlns="http://www.portalfiscal.inf.br/cte">
    <infCte versao="4.00" Id="CTe${chave}">
      <ide>
        <cUF>${chave.slice(0, 2)}</cUF>
        <cCT>${pad(codigo, 8)}</cCT>
        <CFOP>${mesmaUf ? '5353' : '6353'}</CFOP>
        <natOp>PRESTACAO DE SERVICO DE TRANSPORTE</natOp>
        <mod>57</mod>
        <serie>1</serie>
        <nCT>${seq}</nCT>
        <dhEmi>${dataHora(emitidaEm)}</dhEmi>
        <tpImp>1</tpImp>
        <tpEmis>1</tpEmis>
        <cDV>${chave.slice(43)}</cDV>
        <tpAmb>2</tpAmb>
        <tpCTe>0</tpCTe>
        <procEmi>0</procEmi>
        <verProc>notagrafo-seed</verProc>
        <cMunEnv>${emit.codMunicipio}</cMunEnv>
        <xMunEnv>${emit.municipio}</xMunEnv>
        <UFEnv>${emit.uf}</UFEnv>
        <modal>01</modal>
        <tpServ>0</tpServ>
        <cMunIni>${rem.codMunicipio}</cMunIni>
        <xMunIni>${rem.municipio}</xMunIni>
        <UFIni>${rem.uf}</UFIni>
        <cMunFim>${dest.codMunicipio}</cMunFim>
        <xMunFim>${dest.municipio}</xMunFim>
        <UFFim>${dest.uf}</UFFim>
        <retira>1</retira>
        <indIEToma>1</indIEToma>
        <toma3>
          <toma>0</toma>
        </toma3>
      </ide>
      <emit>
        <CNPJ>${emit.cnpj}</CNPJ>
        <IE>123456789</IE>
        <xNome>${emit.nome}</xNome>
        ${endereco('enderEmit', emit, 500 + seq)}
        <CRT>3</CRT>
      </emit>
      <rem>
        <CNPJ>${rem.cnpj}</CNPJ>
        <xNome>${rem.nome}</xNome>
        ${endereco('enderReme', rem, 100 + seq)}
      </rem>
      <dest>
        <CNPJ>${dest.cnpj}</CNPJ>
        <xNome>${dest.nome}</xNome>
        ${endereco('enderDest', dest, 200 + seq)}
      </dest>
      <vPrest>
        <vTPrest>${fmt(frete)}</vTPrest>
        <vRec>${fmt(frete)}</vRec>
        <Comp>
          <xNome>FRETE PESO</xNome>
          <vComp>${fmt(frete)}</vComp>
        </Comp>
      </vPrest>
      <imp>
        <ICMS>
          <ICMS00>
            <CST>00</CST>
            <vBC>${fmt(frete)}</vBC>
            <pICMS>12.00</pICMS>
            <vICMS>${fmt(icms)}</vICMS>
          </ICMS00>
        </ICMS>
      </imp>
      <infCTeNorm>
        <infCarga>
          <vCarga>${fmt(valorCarga)}</vCarga>
          <proPred>Mercadorias diversas</proPred>
          <infQ>
            <cUnid>01</cUnid>
            <tpMed>PESO BRUTO</tpMed>
            <qCarga>${pesoKg}.0000</qCarga>
          </infQ>
        </infCarga>
        <infDoc>
${docs}
        </infDoc>
        <infModal versaoModal="4.00">
          <rodo>
            <RNTRC>${pad(10_000_000 + seq, 8)}</RNTRC>
          </rodo>
        </infModal>
      </infCTeNorm>
    </infCte>
  </CTe>
  <protCTe versao="4.00">
    <infProt>
      <tpAmb>2</tpAmb>
      <chCTe>${chave}</chCTe>
      <dhRecbto>${dataHora(depois(emitidaEm, 0.01))}</dhRecbto>
      <nProt>1${chave.slice(0, 2)}${pad(seq, 12)}</nProt>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso do CT-e</xMotivo>
    </infProt>
  </protCTe>
</cteProc>`;

    return { chave, xml, emitente: emit, emitidaEm, valorCarga, pesoKg, destino: dest };
}

/**
 * Gera um MDF-e rodoviário que manifesta os `ctes` (ao menos um), da mesma
 * transportadora do primeiro, agrupando a descarga por município de destino.
 */
export function generateMDFe(seq: number, rng: () => number, ctes: GeneratedCTe[]): GeneratedTransporte {
    if (ctes.length === 0) throw new Error('Um MDF-e precisa de ao menos um CT-e para manifestar.');
    const emit = ctes[0]!.emitente;
    const maisNovo = Math.max(...ctes.map((c) => c.emitidaEm.getTime()));
    const emitidaEm = depois(new Date(maisNovo), 2);
    const codigo = Math.floor(rng() * 1e8);
    const chave = montarChave(emit, emitidaEm, '58', seq, codigo);
    const placa = pick(PLACAS, rng);
    const condutor = pick(CONDUTORES, rng);

    const porMunicipio = new Map<string, GeneratedCTe[]>();
    for (const c of ctes) {
        const lista = porMunicipio.get(c.destino.codMunicipio) ?? [];
        lista.push(c);
        porMunicipio.set(c.destino.codMunicipio, lista);
    }
    const descargas = [...porMunicipio.values()]
        .map(
            (lista) => `        <infMunDescarga>
          <cMunDescarga>${lista[0]!.destino.codMunicipio}</cMunDescarga>
          <xMunDescarga>${lista[0]!.destino.municipio}</xMunDescarga>
${lista.map((c) => `          <infCTe>\n            <chCTe>${c.chave}</chCTe>\n          </infCTe>`).join('\n')}
        </infMunDescarga>`,
        )
        .join('\n');

    const valorCarga = Math.round(ctes.reduce((s, c) => s + c.valorCarga, 0) * 100) / 100;
    const peso = ctes.reduce((s, c) => s + c.pesoKg, 0);
    const ufFim = ctes[ctes.length - 1]!.destino.uf;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<mdfeProc xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00">
  <MDFe xmlns="http://www.portalfiscal.inf.br/mdfe">
    <infMDFe versao="3.00" Id="MDFe${chave}">
      <ide>
        <cUF>${chave.slice(0, 2)}</cUF>
        <tpAmb>2</tpAmb>
        <tpEmit>1</tpEmit>
        <mod>58</mod>
        <serie>1</serie>
        <nMDF>${seq}</nMDF>
        <cMDF>${pad(codigo, 8)}</cMDF>
        <cDV>${chave.slice(43)}</cDV>
        <modal>1</modal>
        <dhEmi>${dataHora(emitidaEm)}</dhEmi>
        <tpEmis>1</tpEmis>
        <procEmi>0</procEmi>
        <verProc>notagrafo-seed</verProc>
        <UFIni>${emit.uf}</UFIni>
        <UFFim>${ufFim}</UFFim>
        <infMunCarrega>
          <cMunCarrega>${emit.codMunicipio}</cMunCarrega>
          <xMunCarrega>${emit.municipio}</xMunCarrega>
        </infMunCarrega>
      </ide>
      <emit>
        <CNPJ>${emit.cnpj}</CNPJ>
        <IE>123456789</IE>
        <xNome>${emit.nome}</xNome>
        ${endereco('enderEmit', emit, 500 + seq)}
      </emit>
      <infModal versaoModal="3.00">
        <rodo>
          <veicTracao>
            <placa>${placa}</placa>
            <tara>8500</tara>
            <condutor>
              <xNome>${condutor.nome}</xNome>
              <CPF>${condutor.cpf}</CPF>
            </condutor>
            <tpRod>03</tpRod>
            <tpCar>02</tpCar>
            <UF>${emit.uf}</UF>
          </veicTracao>
        </rodo>
      </infModal>
      <infDoc>
${descargas}
      </infDoc>
      <tot>
        <qCTe>${ctes.length}</qCTe>
        <vCarga>${fmt(valorCarga)}</vCarga>
        <cUnid>01</cUnid>
        <qCarga>${peso}.0000</qCarga>
      </tot>
    </infMDFe>
  </MDFe>
  <protMDFe versao="3.00">
    <infProt>
      <tpAmb>2</tpAmb>
      <chMDFe>${chave}</chMDFe>
      <dhRecbto>${dataHora(depois(emitidaEm, 0.01))}</dhRecbto>
      <nProt>9${chave.slice(0, 2)}${pad(seq, 12)}</nProt>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso do MDF-e</xMotivo>
    </infProt>
  </protMDFe>
</mdfeProc>`;

    return { chave, xml, emitente: emit, emitidaEm };
}
