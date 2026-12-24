'use strict';
// Receitas por segmento, lidas de um relatório anual inventado com o que os verdadeiros têm: níveis misturados e outros contextos.
const test = require('node:test');
const assert = require('node:assert');
const Seg = require('../server/segmentos.js');
const PS = 'srt:ProductOrServiceAxis', BS = 'us-gaap:StatementBusinessSegmentsAxis', GEO = 'srt:StatementGeographicalAxis';
// L: [[ano, [[eixo, membro], ...], valor, rubrica?]]
const xbrl = L => '<?xml version="1.0"?><xbrl xmlns="http://www.xbrl.org/2003/instance">' + L.map(([y, D, v, c], i) => `<context id="c-${i}"><entity><identifier scheme="x">42</identifier>${D.length ? `<segment>${D.map(([a, m]) => `<xbrldi:explicitMember dimension="${a}">${m}</xbrldi:explicitMember>`).join('')}</segment>` : ''}</entity><period><startDate>${y}-01-01</startDate><endDate>${y}-12-31</endDate></period></context><us-gaap:${c || 'RevenueFromContractWithCustomerExcludingAssessedTax'} contextRef="c-${i}" decimals="-6" id="f-${i}" unitRef="usd">${v * 1e6}</us-gaap:${c || 'RevenueFromContractWithCustomerExcludingAssessedTax'}>`).join('') + '</xbrl>';
const year = (y, k) => [[y, [], 100 * k], [y, [[PS, 'us-gaap:ProductMember']], 70 * k], [y, [[PS, 'us-gaap:ServiceMember']], 30 * k], [y, [[PS, 'acme:PhonesAndTabletsMember']], 50 * k], [y, [[PS, 'acme:OtherHardwareMember']], 20 * k], [y, [[BS, 'acme:EuropeSegmentMember'], ['srt:ConsolidationItemsAxis', 'us-gaap:OperatingSegmentsMember']], 60 * k], [y, [[BS, 'acme:AsiaSegmentMember']], 40 * k], [y, [[GEO, 'country:US']], 45 * k], [y, [[BS, 'acme:AsiaSegmentMember'], [PS, 'us-gaap:ServiceMember']], 5 * k]];
test('escolhe as parcelas mais finas que somam o total e deixa de fora o que não bate certo', () => {
  const r = Seg.parse(xbrl([...year(2025, 1.21), ...year(2024, 1.1), ...year(2023, 1)]));
  assert.deepStrictEqual(Object.keys(r.prod).sort(), ['acme:OtherHardwareMember', 'acme:PhonesAndTabletsMember', 'us-gaap:ServiceMember']); assert.strictEqual(Math.round(r.prod['us-gaap:ServiceMember'][2024] / 1e6), 33);
  assert.deepStrictEqual(Object.keys(r.seg), ['acme:EuropeSegmentMember', 'acme:AsiaSegmentMember']); assert.strictEqual(r.geo, undefined);   // só um país, que não chega ao total
  assert.deepStrictEqual(Seg.parse(''), {}); assert.deepStrictEqual(Seg.parse(xbrl([[2025, [], 100], [2025, [[BS, 'a:X']], 60], [2025, [[BS, 'a:Y']], 30]])), {});
});
test('junta relatórios: em cada ano vale o mais recente', () => {
  const m = Seg.merge([Seg.parse(xbrl([...year(2025, 2), ...year(2024, 1)])), Seg.parse(xbrl([...year(2024, 9), ...year(2023, 1)]))]);
  assert.deepStrictEqual(m.seg.map(x => [x.n, x.v[2025] / 1e6, x.v[2024] / 1e6, x.v[2023] / 1e6]), [['Europe', 120, 60, 60], ['Asia', 80, 40, 40]]);
  assert.strictEqual(Seg.label('country:US'), 'Estados Unidos'); assert.strictEqual(Seg.label('acme:PhonesAndTabletsMember'), 'Phones And Tablets'); assert.strictEqual(Seg.label('acme:AWSMember'), 'AWS');
  const R = Seg.reports({ filings: { recent: { form: ['10-Q', '10-K', '10-K', '10-K'], accessionNumber: ['0000000042-26-000001', '0000000042-26-000002', '0000000042-25-000002', '../x'], reportDate: ['', '2025-12-31', '2024-12-31', ''], primaryDocument: ['q.htm', 'a-2025.htm', 'a-2024.htm', 'x.htm'], isInlineXBRL: [1, 1, 0, 1] } } });
  assert.deepStrictEqual(R.map(x => x.doc), ['a-2025.htm']);
});
test('lucro bruto e resultado operacional das mesmas parcelas', () => {
  const S = (m, y, v, c) => [y, [[BS, 'acme:' + m + 'Member']], v, c], r = Seg.parse(xbrl([...[2024, 2025].flatMap(y => [[y, [], 100], S('A', y, 60), S('B', y, 40), S('A', y, 20, 'CostOfRevenue'), S('B', y, 30, 'CostOfRevenue'), S('A', y, 25, 'OperatingIncomeLoss'), S('B', y, -5, 'OperatingIncomeLoss')])]));
  assert.strictEqual(r.segG['acme:AMember'][2025], 40e6); assert.strictEqual(r.segG['acme:BMember'][2024], 10e6); assert.strictEqual(r.segO['acme:BMember'][2025], -5e6);
  assert.strictEqual(Seg.merge([r]).segG[0].n, 'A'); assert.strictEqual(Seg.label('acme:IPhoneMember'), 'iPhone');
});
module.exports = { xbrl, year };
