'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const L = require('../public/logo.js');

test('sem escolha, ou com uma escolha inválida, o logo é o focinho preto', () => {
  const def = { logo: 'focinho', logoCor: 'preto' };
  assert.deepStrictEqual(L.clean(), def);
  assert.deepStrictEqual(L.clean('outro', '"><script>'), def);
  assert.deepStrictEqual(L.clean('barro', '#AABBCC'), { logo: 'barro', logoCor: '#aabbcc' });
});

test('uma cor à escolha dá um desenho claro em fundos escuros e escuro em fundos claros', () => {
  assert.strictEqual(L.tons('#101010')[1], '#FFFFFF');
  assert.strictEqual(L.tons('#ffee88')[1], '#1F1B15');
});

test('o favicon é o logo por omissão', () => {
  const svg = fs.readFileSync(path.join(__dirname, '../public/favicon.svg'), 'utf8').trim();
  assert.strictEqual(svg, L.svg('focinho', 'preto', { k: 0.86 }).replace(/ (class|aria-hidden)="[^"]*"/g, ''));
});
