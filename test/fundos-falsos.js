'use strict';
// Documentos inventados com a forma dos da SEC: uma carteira (13F), uma declaração de mais de 5% (13D ou 13G) e um zip com um só ficheiro.
const zlib = require('node:zlib');
const esc = s => String(s).replace(/&/g, '&amp;');
// rows: [nome, CUSIP, valor, quantidade, 'Put'|'Call'|'', 'SH'|'PRN', classe]
const carteira = (rows, { ns = '', amend = '' } = {}) => `<SEC-DOCUMENT>x.txt\n<DOCUMENT>\n<TYPE>13F-HR\n<TEXT>\n<XML>\n<edgarSubmission xmlns="http://www.sec.gov/edgar/thirteenffiler"><formData><coverPage><isAmendment>${!!amend}</isAmendment>${amend ? `<amendmentInfo><amendmentType>${amend}</amendmentType></amendmentInfo>` : ''}</coverPage></formData></edgarSubmission>\n</XML>\n</TEXT>\n</DOCUMENT>\n<DOCUMENT>\n<TYPE>INFORMATION TABLE\n<TEXT>\n<XML>\n<${ns}informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">${rows.map(([n, c, v, q, pc, un = 'SH', t = 'COM']) => `<${ns}infoTable>
<${ns}nameOfIssuer>${esc(n)}</${ns}nameOfIssuer><${ns}titleOfClass>${t}</${ns}titleOfClass><${ns}cusip>${c}</${ns}cusip><${ns}value>${v}</${ns}value><${ns}shrsOrPrnAmt><${ns}sshPrnamt>${q}</${ns}sshPrnamt><${ns}sshPrnamtType>${un}</${ns}sshPrnamtType></${ns}shrsOrPrnAmt>${pc ? `<${ns}putCall>${pc}</${ns}putCall>` : ''}<${ns}investmentDiscretion>SOLE</${ns}investmentDiscretion></${ns}infoTable>`).join('')}</${ns}informationTable>\n</XML>\n</TEXT>\n</DOCUMENT>`;
// P: [nome, ações, percentagem]. Os dois formulários usam nomes de campos diferentes
const participacao = (kind, { cik, id, P }) => `<?xml version="1.0"?><edgarSubmission><headerData><filerInfo><filer><filerCredentials><cik>${id}</cik></filerCredentials></filer></filerInfo></headerData><formData><coverPageHeader>${kind === 'G' ? '<eventDateRequiresFilingThisStatement>11/02/2026</eventDateRequiresFilingThisStatement>' : '<dateOfEvent>11/02/2026</dateOfEvent>'}<issuerInfo>${kind === 'G' ? `<issuerCik>${cik}</issuerCik>` : `<issuerCIK>${cik}</issuerCIK>`}<issuerName>Alfa</issuerName></issuerInfo></coverPageHeader>${kind === 'G'
  ? P.map(([n, q, p]) => `<coverPageHeaderReportingPersonDetails><reportingPersonName>${esc(n)}</reportingPersonName><reportingPersonBeneficiallyOwnedAggregateNumberOfShares>${q}</reportingPersonBeneficiallyOwnedAggregateNumberOfShares><classPercent>${p}</classPercent></coverPageHeaderReportingPersonDetails>`).join('')
  : `<reportingPersons>${P.map(([n, q, p]) => `<reportingPersonInfo><reportingPersonName>${esc(n)}</reportingPersonName><aggregateAmountOwned>${q}</aggregateAmountOwned><percentOfClass>${p}</percentOfClass></reportingPersonInfo>`).join('')}</reportingPersons>`}</formData></edgarSubmission>`;
function zip(text, name = 'a.txt') {
  const n = Buffer.from(name), raw = Buffer.from(text), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(30 + n.length + z.length, 16);
  return Buffer.concat([h, n, z, c, n, e]);
}
module.exports = { carteira, participacao, zip };
