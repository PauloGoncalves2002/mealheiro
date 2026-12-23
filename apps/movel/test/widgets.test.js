// O que cada widget mostra, e o ecrã de escolher a conta, com o Android a fingir.
import test from 'node:test';
import assert from 'node:assert';
import { carregador, require } from './carregar.js';

const React = require('react'), TR = require('react-test-renderer'); globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const guardado = {}, desenhos = [];
const carrega = carregador({
  'react-native': { ...Object.fromEntries(['Pressable', 'ScrollView', 'Text', 'View', 'ActivityIndicator', 'Switch', 'TextInput'].map(x => [x, x])), StyleSheet: { create: x => x }, useColorScheme: () => 'light' },
  'react-native-safe-area-context': { SafeAreaProvider: ({ children }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  'react-native-android-widget': { FlexWidget: 'FlexWidget', SvgWidget: 'SvgWidget', TextWidget: 'TextWidget', requestWidgetUpdate: async ({ widgetName, renderWidget }) => { desenhos.push([widgetName, await renderWidget({ widgetName, widgetId: 7, width: 250, height: 180 })]); } },
  'expo-secure-store': { getItemAsync: async k => guardado[k] ?? null, setItemAsync: async (k, v) => { guardado[k] = v; }, deleteItemAsync: async k => { delete guardado[k]; } },
  'expo-file-system': { File: class { exists = false; create() {} write() {} delete() {} }, Paths: {} },
  'expo-background-task': { BackgroundTaskResult: {} }, 'expo-notifications': {}, 'expo-task-manager': { defineTask() {} },
});
const V = carrega('src/widgets/vistas.js'), cofre = carrega('src/cofre.js'), { tratarWidget } = carrega('src/widgets/tarefa.js'), Escolher = carrega('src/widgets/EscolherConta.js').default;
const R = { moeda: 'EUR', patrimonio: 4000, contas: [{ id: 'a_1', nome: 'Ordem', tipo: 'cash', valor: 1500 }, { id: 'a_2', nome: 'Poupança', tipo: 'cash', valor: 3000 }, { id: 'a_3', nome: 'A descoberto', tipo: 'cash', valor: -200.5 }, { id: 'a_4', nome: 'Corretora', tipo: 'invest', valor: 900 }, { id: 'a_5', nome: 'Crédito', tipo: 'debt', valor: -1000 }],
  mes: { mes: '2026-12', rendimentos: 2000, despesas: 1500, categorias: [] }, investimentos: null, watchlist: [], sem_categoria: 3, avisos: [{ aspsp: 'Banco', daysLeft: 1, status: 'ok' }] };
const S = { id: 's1', url: 'https://exemplo.pt', token: 'x', utilizador: 'ana' }, estado = { servidor: S, resumo: R, em: 1 }, n = s => String(s).replace(/\u00a0/g, ' ');
const arvore = (el) => { let r; TR.act(() => { r = TR.create(el); }); return r.root; }, textos = r => r.findAll(x => x.type === 'TextWidget' || x.type === 'Text').map(x => n(x.props.text ?? [].concat(x.props.children).join(''))).filter(Boolean);
const uris = r => r.findAll(x => x.type === 'FlexWidget' && x.props.clickActionData).map(x => decodeURIComponent(x.props.clickActionData.uri.split('?p=')[1]));
const mostra = (nome, valores, info = {}, escolha) => arvore(V.vista(nome, estado, { valores }, { widgetId: 7, width: 250, height: 260, ...info }, escolha).light);

test('saldos das contas: só as contas de dinheiro, com o total, e cada linha abre a sua conta', () => {
  const r = mostra('Contas', true); assert.deepEqual(textos(r).filter(t => !/\d\d:\d\d/.test(t)), ['Saldos das contas', '4299,50 €', 'Poupança', '3000,00 €', 'Ordem', '1500,00 €', 'A descoberto', '−200,50 €']);
  assert.deepEqual(uris(r), ['/patrimonio', '/patrimonio/a_2', '/patrimonio/a_1', '/patrimonio/a_3']);
  const baixo = textos(mostra('Contas', true, { height: 160 })); assert.ok(baixo.includes('Poupança') && baixo.includes('mais 2 contas') && !baixo.includes('Ordem'), baixo.join('|'));
});
test('uma conta: a escolhida, a de omissão, e o que diz quando a conta desaparece', () => {
  assert.ok(textos(mostra('Conta', true, { width: 150, height: 70 })).includes('3000,00 €'));
  const r = mostra('Conta', true, {}, { servidor: 's1', conta: 'a_4' }); assert.ok(textos(r).includes('Corretora') && textos(r).includes('900,00 €')); assert.deepEqual(uris(r), ['/investimentos/a_4']);
  for (const e of [{ servidor: 's1', conta: 'a_9' }, { servidor: 's2', conta: 'a_1' }]) assert.match(textos(mostra('Conta', true, {}, e)).join(' '), /já não existe/);
});
test('balanço do mês e por rever', () => {
  const b = textos(mostra('Balanco', true)); for (const t of ['Balanço de dezembro', '+500,00 €', '2000,00 €', '1500,00 €', '25 %']) assert.ok(b.includes(t), t);
  assert.equal(V.conteudo('Balanco', { ...R, mes: { ...R.mes, rendimentos: 0 } }, true).linhas[2].valor, '–');
  const p = textos(mostra('PorRever', false)); for (const t of ['3', 'por categorizar', 'Banco', 'expira amanhã']) assert.ok(p.includes(t), t);
  assert.equal(V.conteudo('PorRever', { ...R, sem_categoria: 0 }, false).nota, 'Está tudo categorizado');
});
test('com os valores escondidos, nenhum widget mostra dinheiro nem dá o sinal pela cor', () => {
  for (const nome of ['Contas', 'Conta', 'Balanco']) {
    const r = mostra(nome, false, {}, nome === 'Conta' ? { servidor: 's1', conta: 'a_3' } : undefined); assert.ok(!textos(r).some(t => /€|%/.test(t)), nome);
    assert.ok(!r.findAll(x => x.type === 'TextWidget').some(x => ['#15803D', '#C02626'].includes(x.props.style.color)), nome);
  }
});
test('escolher a conta guarda-a para esse widget, desenha-o, e apagar o widget esquece-a', async () => {
  await cofre.juntarServidor(S); globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(R) });
  const fim = [], feito = []; let r; await TR.act(async () => { r = TR.create(React.createElement(Escolher, { widgetInfo: { widgetName: 'Conta', widgetId: 7, width: 150, height: 90 }, renderWidget: x => feito.push(x), setResult: x => fim.push(x) })); await new Promise(x => setTimeout(x, 20)); });
  const L = textos(r.root); assert.ok(L.includes('Corretora')); assert.ok(!L.some(t => /€/.test(t)));
  await TR.act(async () => { await r.root.findAll(x => x.type === 'Pressable' && x.findAll(y => y.props.children === 'Ordem').length)[0].props.onPress(); });
  assert.deepEqual(fim, ['ok']); assert.ok(textos(arvore(feito[0].light)).includes('Ordem')); assert.deepEqual(await cofre.lerEscolhas(), { 7: { servidor: 's1', conta: 'a_1' } });
  // o olho redesenha todos, cada um com a sua conta
  await tratarWidget({ widgetInfo: {}, widgetAction: 'WIDGET_CLICK', clickAction: 'OLHO' }); assert.equal(desenhos.length, Object.keys(V.NOMES).length); assert.ok(textos(arvore(desenhos.find(d => d[0] === 'Conta')[1].light)).includes('1500,00 €'));
  await tratarWidget({ widgetInfo: { widgetName: 'Conta', widgetId: 7 }, widgetAction: 'WIDGET_DELETED' }); assert.deepEqual(await cofre.lerEscolhas(), {});
});
