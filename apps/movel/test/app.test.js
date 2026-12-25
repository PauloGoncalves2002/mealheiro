import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as L from '../src/ligacao.js';
import { escolherAvisos } from '../src/avisos.js';
import * as F from '../src/formato.js';

test('endereços: completa o que falta e recusa http fora da rede de casa', () => {
  const ok = { 'mealheiro.exemplo.pt': 'https://mealheiro.exemplo.pt', '192.168.1.10:8010': 'http://192.168.1.10:8010', 'https://Exemplo.pt/mealheiro/login': 'https://exemplo.pt/mealheiro', ' https://exemplo.pt/#/resumo ': 'https://exemplo.pt',
    'http://100.100.1.2:8080/': 'http://100.100.1.2:8080', 'http://[fd00::1]:8080': 'http://[fd00::1]:8080', 'tower:8010': 'http://tower:8010', 'http://tower.local': 'http://tower.local' };
  for (const [a, b] of Object.entries(ok)) assert.equal(L.normalizar(a), b, a);
  for (const a of ['', 'http://exemplo.pt', 'ftp://exemplo.pt', 'javascript://x', 'http://8.8.8.8', 'https://user:pw@exemplo.pt', 'http://192.168.1.10.exemplo.pt', 'http://100.128.0.1', 'https://a b', 'http://172.32.0.1']) assert.throws(() => L.normalizar(a), Error, a);
});
test('só a origem do servidor conta como página dele', () => {
  const b = 'https://exemplo.pt';
  for (const u of ['https://exemplo.pt', 'https://exemplo.pt/#/x', 'https://exemplo.pt:443/login']) assert.ok(L.doServidor(u, b), u);
  for (const u of ['http://exemplo.pt/', 'https://exemplo.pt.mau.com/', 'https://exemplo.pt@mau.com/', 'https://exemplo.pt:8443/', 'about:blank', 'data:text/html,x', '', undefined]) assert.ok(!L.doServidor(u, b), String(u));
  assert.ok(L.doServidor('https://exemplo.pt/m/login', b + '/m')); assert.ok(!L.doServidor('https://exemplo.pt/mau', b + '/m'));
  assert.ok(L.paginaDeLogin('https://exemplo.pt/login?x=1', b)); assert.ok(!L.paginaDeLogin('https://exemplo.pt/#/login', b)); assert.ok(!L.paginaDeLogin('https://outro.pt/login', b));
});
test('QR e ligações mealheiro://', () => {
  const c = 'abcdefghijklmnopqrst';
  assert.deepEqual(L.lerQR(`mealheiro://ligar?u=${encodeURIComponent('https://exemplo.pt/')}&c=${c}`), { url: 'https://exemplo.pt', codigo: c });
  for (const x of ['https://exemplo.pt', 'mealheiro://ligar?u=https%3A%2F%2Fa.pt', `mealheiro://ligar?u=%E0%A4%A&c=${c}`, `mealheiro://ligar?c=${c}`, '']) assert.equal(L.lerQR(x), null, x);
  assert.throws(() => L.lerQR(`mealheiro://ligar?u=http%3A%2F%2Fexemplo.pt&c=${c}`));
  assert.equal(L.lerAbrir('mealheiro://abrir?p=%2Fmovimentos%2Fpor-rever'), '/movimentos/por-rever');
  for (const x of ['mealheiro://abrir?p=%2F%2Fa.pt%2F..', "mealheiro://abrir?p=/a';alert(1)", 'mealheiro://abrir?p=javascript:1']) assert.equal(L.lerAbrir(x), null, x);
});
test('versão nova: só as releases da app, com APK, mais recentes do que esta', () => {
  const r = (v, o = {}) => ({ tag_name: v, assets: [{ name: 'x.apk', browser_download_url: 'https://github.com/' + v }], ...o });
  assert.equal(L.versaoNova([r('v9.0.0'), r('movel-v0.2.0'), r('movel-v0.10.0'), r('movel-v1.0.0', { draft: true }), r('movel-v2.0.0', { assets: [] })], '0.1.0').versao, '0.10.0');
  assert.equal(L.versaoNova([r('movel-v0.1.0')], '0.1.0'), null); assert.equal(L.versaoNova({ message: 'limite' }, '0.1.0'), null);
});
test('avisos dos preços-alvo: nada à primeira, depois só os novos', () => {
  const r = (...ids) => ({ sem_categoria: 0, avisos: [], alvos: ids.map(id => ({ id, titulo: 'T' + id, texto: 'x' })) });
  let x = escolherAvisos(r('1'), {}, 'a'); assert.equal(x.mostrar.length, 0);
  x = escolherAvisos(r('2', '1'), x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => [m.id, m.titulo]), [['alvo-2', 'T2']]);
  x = escolherAvisos(r('2', '1'), x.nota, 'a'); assert.equal(x.mostrar.length, 0);
  // um servidor antigo não manda alvos; o primeiro que aparecer depois já conta como novo
  x = escolherAvisos({ sem_categoria: 0, avisos: [] }, {}, 'a'); x = escolherAvisos(r('9'), x.nota, 'a'); assert.equal(x.mostrar.length, 1);
});
test('avisos: nada à primeira, só o que é novo, sem repetir', () => {
  let x = escolherAvisos({ sem_categoria: 5, avisos: [] }, {}, 'a'); assert.equal(x.mostrar.length, 0);
  x = escolherAvisos({ sem_categoria: 7, avisos: [{ aspsp: 'Banco', daysLeft: 5, status: 'ok' }] }, x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => m.titulo), ['2 movimentos novos por categorizar', 'A ligação ao Banco expira daqui a 5 dias']);
  x = escolherAvisos({ sem_categoria: 7, avisos: [{ aspsp: 'Banco', daysLeft: 4, status: 'ok' }] }, x.nota, 'a'); assert.equal(x.mostrar.length, 0);
  x = escolherAvisos({ sem_categoria: 1, avisos: [{ aspsp: 'Banco', daysLeft: 1, status: 'ok' }] }, x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => m.titulo), ['A ligação ao Banco expira amanhã']);
  x = escolherAvisos({ sem_categoria: 2, avisos: [{ aspsp: 'Banco', daysLeft: null, status: 'expired' }] }, x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => m.titulo), ['1 movimento novo por categorizar', 'A ligação ao Banco expirou']);
  x = escolherAvisos({ sem_categoria: 9, avisos: [] }, x.nota, 'outro'); assert.equal(x.mostrar.length, 0);
});
test('avisos escolhidos pelo servidor: só os novos, no canal do grupo, e um que esteve em espera não se repete', () => {
  const n = (...L) => ({ sem_categoria: 9, avisos: [{ aspsp: 'Banco', daysLeft: 1, status: 'ok' }], notificacoes: L.map(id => ({ id, titulo: 'T' + id, texto: 'x', grupo: id === '3' ? 'novo' : 'orcamentos', p: '/resumo/orcamentos' })) });
  let x = escolherAvisos(n('1'), { servidor: 'a', porRever: 2, bancos: {}, alvos: [] }, 'a'); assert.equal(x.mostrar.length, 0);   // acabou de atualizar a app
  x = escolherAvisos(n('2', '1'), x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => [m.id, m.canal, m.p]), [['2', 'orcamentos', '/resumo/orcamentos']]);
  x = escolherAvisos(n(), x.nota, 'a'); x = escolherAvisos(n('3', '2', '1'), x.nota, 'a'); assert.deepEqual(x.mostrar.map(m => [m.id, m.canal]), [['3', 'avisos']]);
});
test('números à portuguesa', () => {
  const n = s => s.replace(/\u00a0/g, ' ');
  assert.equal(n(F.dinheiro(1234567.891)), '1 234 567,89 €'); assert.equal(n(F.dinheiro(1234.5)), '1234,50 €'); assert.equal(n(F.dinheiro(-12345, 'USD')), '−12 345,00 US$');
  assert.equal(n(F.dinheiro(-0.001)), '0,00 €'); assert.equal(F.dinheiro(null), '–'); assert.equal(n(F.percento(1.5)), '+1,50 %'); assert.equal(n(F.percento(-0.004)), '0,00 %'); assert.equal(F.mes('2026-12'), 'Dezembro');
});
test('a versão é a mesma no package.json, no app.json e no CHANGELOG', () => {
  const ler = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), v = JSON.parse(ler('package.json')).version, a = JSON.parse(ler('app.json')).expo, [x, y, z] = v.split('.').map(Number);
  assert.equal(a.version, v); assert.equal(a.android.versionCode, x * 10000 + y * 100 + z); assert.match(ler('CHANGELOG.md'), new RegExp(`^## ${v}( |$)`, 'm'));
});
