// O ecrã de ligação, com a câmara e a rede a fingir: ler o código tem de acabar na app ligada.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const babel = require('@babel/core'), React = require('react'), TR = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const FINGE = {
  'react-native': { ...Object.fromEntries(['KeyboardAvoidingView', 'Pressable', 'ScrollView', 'Text', 'View', 'Image', 'ActivityIndicator', 'Switch', 'TextInput'].map(x => [x, x])), StyleSheet: { create: x => x, absoluteFill: {} }, Alert: { alert() {} }, Linking: {}, useColorScheme: () => 'light' },
  'expo-camera': { CameraView: 'CameraView', useCameraPermissions: () => [{ granted: true }, async () => ({ granted: true })] },
  'expo-device': { modelName: 'Pixel 8 Pro', osVersion: '16' }, 'expo-application': { nativeApplicationVersion: '0.1.0' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
};
const mods = {};
function carrega(f) {
  if (mods[f]) return mods[f].exports; const m = mods[f] = { exports: {} };
  const { code } = babel.transformSync(fs.readFileSync(f, 'utf8'), { filename: f, babelrc: false, configFile: false, presets: [[require.resolve('babel-preset-expo', { paths: [RAIZ, path.join(RAIZ, 'node_modules/expo')] }), {}]], caller: { name: 'metro', platform: 'android' } });
  new Function('require', 'module', 'exports', code)(n => FINGE[n] || (/\.png$/.test(n) ? 1 : n.startsWith('.') ? carrega(path.resolve(path.dirname(f), n.endsWith('.js') || n.endsWith('.json') ? n : n + '.js')) : require(n)), m, m.exports); return m.exports;
}
const Ligar = carrega(path.join(RAIZ, 'src/Ligar.js')).default, QR = 'mealheiro://ligar?u=' + encodeURIComponent('https://exemplo.pt') + '&c=abcdefghijklmnopqrstuv';
const botao = (r, t) => r.root.findAll(n => n.type === 'Pressable' && n.findAll(x => x.type === 'Text' && x.props.children === t).length)[0], textos = r => r.root.findAll(n => n.type === 'Text').map(n => [].concat(n.props.children).join('')).join('\n');
async function lerCodigo(rede) {
  const pedidos = [], ligados = []; globalThis.fetch = async (u, o = {}) => { pedidos.push((o.method || 'GET') + ' ' + u); return rede(u, o); };
  let r; await TR.act(async () => { r = TR.create(React.createElement(Ligar, { onLigado: async s => { ligados.push(s); } })); });
  await TR.act(async () => { await botao(r, 'Ler o código QR').props.onPress(); });
  const cam = r.root.findByType('CameraView'); await TR.act(async () => { cam.props.onBarcodeScanned({ data: QR }); cam.props.onBarcodeScanned({ data: QR }); await new Promise(x => setTimeout(x, 20)); });
  return { r, pedidos, ligados };
}
const resp = (o, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(o) });

test('ler o QR liga uma só vez, mesmo que a câmara repita o código', async () => {
  const { pedidos, ligados } = await lerCodigo(async u => resp(u.endsWith('/version') ? { version: '0.21.1' } : { token: 'mld_x', device: { id: 'd1' }, user: { username: 'ana' } }));
  assert.deepEqual(pedidos, ['GET https://exemplo.pt/api/version', 'POST https://exemplo.pt/api/devices/link']); assert.deepEqual(ligados, [{ id: 'd1', url: 'https://exemplo.pt', token: 'mld_x', utilizador: 'ana' }]);
});
test('sem rede, mostra a causa e deixa tentar outra vez', async () => {
  const { r, ligados } = await lerCodigo(async () => { throw new Error('Unable to resolve host "exemplo.pt"'); });
  assert.equal(ligados.length, 0); assert.match(textos(r), /Detalhe: Unable to resolve host/); assert.ok(botao(r, 'Ligar'));
});
