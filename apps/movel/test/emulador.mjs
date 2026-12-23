// Ensaio num emulador já ligado (corre na CI): instala o APK, liga-o a um servidor acabado de arrancar por uma
// ligação mealheiro://ligar, percorre a app, põe um widget e experimenta o bloqueio por PIN.
//   node test/emulador.mjs app.apk pasta-das-imagens
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [apk, pasta = 'imagens'] = process.argv.slice(2), APP = 'net.mealheiro.movel', PORTA = 8123, RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64e6, timeout: 120e3 }), sh = (...a) => adb('shell', ...a), espera = (s) => new Promise(r => setTimeout(r, s * 1000));
fs.mkdirSync(pasta, { recursive: true }); let n = 0;
const foto = (nome) => { fs.writeFileSync(path.join(pasta, `${String(++n).padStart(2, '0')}-${nome}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })); };
// o widget é uma imagem: lê os pontos do ecrã à volta do olho, para se saber se tem alguma coisa desenhada
function pontos(o) {
  const b = execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 64e6 }), L = b.readUInt32LE(0), A = b.readUInt32LE(4), ini = b.length - L * A * 4, luz = [];
  for (let y = Math.max(0, o.y - 70); y < Math.min(A, o.y + 420); y += 6) { const l = []; for (let x = 0; x < L; x += 6) { const i = ini + (y * L + x) * 4; l.push((b[i] + b[i + 1] + b[i + 2]) / 3); } luz.push(l); }
  return luz;
}
const desenho = (P) => P.filter((_, i) => i % 2 === 0).map(l => '  ' + l.map(v => ' .:-=+*#%@'[9 - Math.min(9, Math.floor(v / 25.6))]).join('')).join('\n');
const limpa = (s) => s.replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(c)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
let ecra = [];
function ver() {
  let x = ''; try { sh('uiautomator', 'dump', '/sdcard/v.xml'); x = sh('cat', '/sdcard/v.xml'); } catch (e) { return ecra = []; }
  return ecra = [...x.matchAll(/<node [^>]*>/g)].map(([m]) => { const a = k => limpa((m.match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || ''), b = a('bounds').match(/\d+/g) || [0, 0, 0, 0]; return { t: a('text'), d: a('content-desc'), x: (+b[0] + +b[2]) >> 1, y: (+b[1] + +b[3]) >> 1, visivel: +b[2] > +b[0] && +b[3] > +b[1] }; });
}
const igual = (o, q) => (q instanceof RegExp ? q.test(o.t) || q.test(o.d) : o.t === q || o.d === q);
// o último igual: o que está por cima da página vem depois dela, e um campo vem depois da sua etiqueta
async function acha(q, s = 40) { for (const fim = Date.now() + s * 1000; ;) { const o = ver().findLast(o => o.visivel && igual(o, q)); if (o) return o; const anr = /isn't responding/.test(ecra.map(o => o.t).join(' ')) && ecra.find(o => o.t === 'Wait'); if (anr) sh('input', 'tap', String(anr.x), String(anr.y)); if (Date.now() > fim) throw new Error(`não apareceu: ${q}. No ecrã: ${[...new Set(ecra.map(o => o.t || o.d).filter(Boolean))].join(' | ').slice(0, 1500)}`); await espera(1); } }
const toca = async (q, s) => { const o = await acha(q, s); sh('input', 'tap', String(o.x), String(o.y)); await espera(1); return o; };
const abre = (url) => sh(`am start -W -a android.intent.action.VIEW -d '${url}' ${APP}`);
// um passo que falha não impede os seguintes, para cada ensaio mostrar tudo o que há a corrigir; os essenciais param
const falhas = [];
const passo = async (nome, fn, essencial) => { console.log('· ' + nome); try { await fn(); console.log('  ok'); } catch (e) { falhas.push(nome); console.log('  FALHOU: ' + e.message); try { foto('falha'); } catch (x) {} if (essencial) throw e; } };

const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-emu-'));
const srv = spawn('node', ['server/server.js'], { cwd: RAIZ, env: { ...process.env, PORT: String(PORTA), DATA_DIR: dados, YAHOO: 'off' }, stdio: 'inherit' });
let cookie = '';
// connection: close, porque o adb bloqueia este processo mais tempo do que o servidor guarda uma ligação parada
async function api(m, p, b) {
  const r = await fetch(`http://127.0.0.1:${PORTA}/api/${p}`, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'mealheiro', connection: 'close', ...(cookie ? { cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; if (!r.ok) throw new Error(`${p}: ${r.status} ${await r.text()}`); return r.json();
}
try {
  for (let i = 0; ; i++) { try { await api('GET', 'version'); break; } catch (e) { if (i > 20) throw e; await espera(0.5); } }
  await api('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
  await api('PUT', 'settings', { accounts: [{ id: 'a_1', name: 'Conta de ensaio', kind: 'cash', open: 1234.5 }, { id: 'a_2', name: 'Poupança', kind: 'cash', open: 5000 }] });
  sh('settings', 'put', 'global', 'hide_error_dialogs', '1'); await espera(10);   // o emulador ainda está a acabar de arrancar
  adb('install', '-r', '-g', apk);

  await passo('ecrã de boas-vindas', async () => { sh('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); await acha('Ler o código QR', 90); foto('ligar'); }, true);
  // não serve o api.github.com: nas máquinas da CI esse nome aponta para um intermediário local, a que o emulador não chega
  await passo('https: chega a um servidor na Internet que não é um Mealheiro', async () => {
    await toca('Endereço do servidor'); sh('input', 'text', 'example.com'); sh('input', 'keyevent', '66'); console.log('  ' + (await acha(/erro 40\d|não responde um Mealheiro/, 40)).t);
  });
  await passo('ligar por mealheiro://ligar, com confirmação do endereço', async () => {
    const { code } = await api('POST', 'devices/pair', {}); abre(`mealheiro://ligar?u=${encodeURIComponent(`http://10.0.2.2:${PORTA}`)}&c=${code}`);
    await acha('Ligar a este servidor?'); foto('confirmar'); await toca('Ligar'); await acha(/^Resumo$/, 60);
    const d = await api('GET', 'devices'); if (d.devices.length !== 1) throw new Error('o servidor não tem o dispositivo'); console.log('  dispositivo:', d.devices[0].name, '·', d.devices[0].platform);
  }, true);
  await passo('definições da app', async () => { await toca(/^Mais$/); await toca('Definições da app'); await toca('Esconder nas apps recentes'); await espera(1); foto('definicoes'); await toca('Fechar'); await espera(2); foto('pagina'); });
  await passo('«voltar» fecha o painel antes de sair da página', async () => { await toca(/^Mais$/); await acha('Definições da app'); sh('input', 'keyevent', '4'); await espera(2); if (ver().some(o => o.t === 'Definições da app')) throw new Error('o painel ficou aberto'); await acha(/^Mais$/); });
  await passo('ligação de um widget abre a página certa', async () => { abre('mealheiro://abrir?p=%2Fpatrimonio'); await acha('Conta de ensaio', 30); foto('patrimonio'); });
  await passo('pôr um widget no ecrã principal', async () => {
    await toca(/^Mais$/); await toca('Definições da app'); await acha('Privacidade'); for (let i = 0; i < 5 && !ver().some(o => o.t === 'Gastos do mês' && o.visivel); i++) { sh('input', 'swipe', '500', '1800', '500', '900', '300'); await espera(1); }
    await toca('Património'); await toca(/^(add to home screen|add automatically|add widget)$/i, 30); await espera(2); sh('input', 'keyevent', '3'); await espera(6); foto('widget-escondido');
    const olho = ver().find(o => o.d === 'Mostrar os valores' && o.visivel); if (!olho) throw new Error('o widget não está no ecrã: ' + ecra.map(o => o.t || o.d).filter(Boolean).join(' | '));
    const antes = pontos(olho); console.log(desenho(antes)); sh('input', 'tap', String(olho.x), String(olho.y)); await acha('Esconder os valores', 30); await espera(2); foto('widget-valores');
    const a = antes.flat(), depois = pontos(olho), mudou = depois.flat().filter((v, i) => Math.abs(v - a[i]) > 60).length; console.log(desenho(depois)); console.log('  pontos que mudaram:', mudou); if (mudou < 40) throw new Error('os valores não apareceram no widget');
  });
  await passo('widget «Uma conta»: escolher a conta', async () => {
    abre('mealheiro://abrir?p=%2Fresumo'); await toca(/^Mais$/, 60); await toca('Definições da app'); await acha('Privacidade'); for (let i = 0; i < 5 && !ver().some(o => o.t === 'Uma conta' && o.visivel); i++) { sh('input', 'swipe', '500', '1800', '500', '900', '300'); await espera(1); }
    foto('lista-de-widgets'); await toca('Uma conta'); await toca(/^(add to home screen|add automatically|add widget)$/i, 30); await espera(4);
    // conforme o ecrã principal, a escolha abre logo ou só quando se configura o widget
    if (!ver().some(o => o.t === 'Que conta queres ver?')) {
      const id = [...sh('dumpsys', 'appwidget').matchAll(/id=(\d+)[\s\S]*?provider=(.*)/g)].filter(m => /mealheiro[^}]*\.Conta[}\s:]/.test(m[2])).at(-1)?.[1]; if (!id) throw new Error('o widget não ficou no ecrã');
      sh('am', 'start', '-n', `${APP}/.WidgetConfigurationActivity`, '-a', 'android.appwidget.action.APPWIDGET_CONFIGURE', '--ei', 'appWidgetId', id);
    }
    await acha('Que conta queres ver?', 30); foto('escolher-conta'); await toca('Conta de ensaio'); await espera(2); sh('input', 'keyevent', '3'); await acha('Mealheiro: Conta de ensaio', 20); foto('widget-conta');
  });
  await passo('bloqueio por PIN', async () => {
    sh('locksettings', 'set-pin', '1234'); sh('am', 'force-stop', APP); sh('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); await espera(8); ver();
    if (ecra.some(o => o.t === 'Resumo')) throw new Error('abriu sem pedir o PIN'); sh('input', 'text', '1234'); sh('input', 'keyevent', '66'); await acha(/^Resumo$/, 60);
  });
  await passo('desligar no servidor volta ao ecrã de ligação', async () => {
    const d = await api('GET', 'devices'); await api('DELETE', 'devices/' + d.devices[0].id); sh('am', 'force-stop', APP); sh('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); await espera(8); sh('input', 'text', '1234'); sh('input', 'keyevent', '66');
    await acha('Este telemóvel foi desligado', 60); foto('desligado');
  });
} catch (e) { if (!falhas.length) falhas.push('preparação'); console.error('PAROU: ' + e.message); }
try { const l = adb('logcat', '-d', '-v', 'brief', '*:E', 'ReactNativeJS:V'); fs.writeFileSync(path.join(pasta, 'logcat.txt'), l); if (falhas.length) console.log(l.split('\n').filter(x => /ReactNative|AndroidRuntime|mealheiro|FATAL|DEBUG/i.test(x)).slice(-60).join('\n')); } catch (e) {}
try { sh('locksettings', 'clear', '--old', '1234'); } catch (e) {}
await new Promise(r => { srv.once('exit', r); srv.kill(); }); fs.rmSync(dados, { recursive: true, force: true });
console.log(falhas.length ? 'Falharam: ' + falhas.join('; ') : 'Passou tudo.'); process.exit(falhas.length ? 1 : 0);
