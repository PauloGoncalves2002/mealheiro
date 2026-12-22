// Assina o APK de lançamento com a chave indicada no ambiente (MEALHEIRO_KEYSTORE, caminho do ficheiro, e
// MEALHEIRO_KEYSTORE_PASSWORD). Sem ela, fica a chave de testes do React Native, que serve só para experimentar:
// o Android não deixa atualizar uma app assinada com uma chave para outra.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) => withAppBuildGradle(config, (c) => {
  const s = c.modResults.contents;
  if (s.includes('MEALHEIRO_KEYSTORE')) return c;
  const add = `signingConfigs {
        if (System.getenv('MEALHEIRO_KEYSTORE')) {
            release {
                storeFile file(System.getenv('MEALHEIRO_KEYSTORE'))
                storePassword System.getenv('MEALHEIRO_KEYSTORE_PASSWORD')
                keyAlias 'mealheiro'
                keyPassword System.getenv('MEALHEIRO_KEYSTORE_PASSWORD')
            }
        }`;
  let out = s.replace(/signingConfigs\s*\{/, add);
  // só dentro de buildTypes.release: o de debug continua com a chave de testes
  out = out.replace(/(buildTypes\s*\{[\s\S]*?\n\s{8}release\s*\{[\s\S]*?signingConfig\s+)signingConfigs\.debug/, "$1(System.getenv('MEALHEIRO_KEYSTORE') ? signingConfigs.release : signingConfigs.debug)");
  if (!/MEALHEIRO_KEYSTORE'\) \?/.test(out)) throw new Error('assinatura.js: o build.gradle do Expo mudou, revê este plugin');
  c.modResults.contents = out;
  return c;
});
