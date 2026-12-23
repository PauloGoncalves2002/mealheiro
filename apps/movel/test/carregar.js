// Carrega um ficheiro da app em Node, com os módulos do telemóvel a fingir (finge: nome do módulo -> o que ele exporta).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const require = createRequire(import.meta.url), RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const babel = require('@babel/core');
export function carregador(finge) {
  const mods = {};
  function carrega(f) {
    if (mods[f]) return mods[f].exports; const m = mods[f] = { exports: {} };
    const { code } = babel.transformSync(fs.readFileSync(f, 'utf8'), { filename: f, babelrc: false, configFile: false, presets: [[require.resolve('babel-preset-expo', { paths: [RAIZ, path.join(RAIZ, 'node_modules/expo')] }), {}]], caller: { name: 'metro', platform: 'android' } });
    new Function('require', 'module', 'exports', code)(n => finge[n] || (/\.png$/.test(n) ? 1 : n.startsWith('.') ? carrega(path.resolve(path.dirname(f), n.endsWith('.js') || n.endsWith('.json') ? n : n + '.js')) : require(n)), m, m.exports); return m.exports;
  }
  return f => carrega(path.join(RAIZ, f));
}
