import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, StatusBar, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import * as ScreenCapture from 'expo-screen-capture';
import * as SplashScreen from 'expo-splash-screen';
import { File } from 'expo-file-system';
import { useShareIntent } from 'expo-share-intent';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { escolherServidor, gravarNota, juntarServidor, lerNota, lerPrefs, lerServidores, mudarPrefs, tirarServidor } from './cofre';
import { desligar, lerAbrir, lerQR, procurarVersao } from './ligacao';
import { VERSAO } from './dispositivo';
import { atualizar, ligarFundo } from './fundo';
import Definicoes from './Definicoes';
import Ligar from './Ligar';
import Pagina from './Pagina';
import { Botao } from './pecas';
import { useTema } from './tema';

SplashScreen.preventAutoHideAsync().catch(() => {});
const FORA = 2 * 60e3, MAX = 20 * 1024 * 1024;

export default function App() { return <SafeAreaProvider><Mealheiro /></SafeAreaProvider>; }

function Mealheiro() {
  const t = useTema(), margem = useSafeAreaInsets(), pagina = useRef(null), pronta = useRef(false), destino = useRef(null), saiu = useRef(0), aPedir = useRef(false);
  const [estado, setEstado] = useState(null), [prefs, setPrefs] = useState(null), [ecra, setEcra] = useState('pagina'), [convite, setConvite] = useState(null);
  const [trancada, setTrancada] = useState(true), [fora, setFora] = useState(false), [tema, setTema] = useState(null), [vez, setVez] = useState(0), [falha, setFalha] = useState(false);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ resetOnBackground: false });
  const recarregar = useCallback(async () => { const s = await lerServidores(); pronta.current = false; setTema(null); setEstado(s); setVez(v => v + 1); return s; }, []);

  const destrancar = useCallback(async () => {
    if (aPedir.current) return; aPedir.current = true;
    try {
      // sem PIN nem impressão digital no telemóvel não há nada com que trancar
      if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return setTrancada(false);
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Abrir o Mealheiro', cancelLabel: 'Cancelar' }); if (r.success) { saiu.current = 0; setTrancada(false); }
    } catch (x) {} finally { aPedir.current = false; }
  }, []);

  // ligações mealheiro://: um QR lido pela câmara do telemóvel, um widget ou um aviso
  const seguir = useCallback((url) => {
    const p = lerAbrir(url); if (p) { destino.current = p; setEcra('pagina'); if (pronta.current) { pagina.current?.ir(p); destino.current = null; } return; }
    let q = null; try { q = lerQR(url); } catch (x) {} if (q) { setConvite(q); setEcra('ligar'); }
  }, []);

  useEffect(() => { (async () => {
    const [s, p] = [await lerServidores(), await lerPrefs()]; setPrefs(p); setEstado(s);
    if (!p.bloqueio || !s.ativo) setTrancada(false); else destrancar();
    await SplashScreen.hideAsync().catch(() => {});
    if (s.ativo) { ligarFundo(); atualizar({ avisar: false }).catch(() => {}); }
  })(); }, [destrancar]);
  useEffect(() => {
    Linking.getInitialURL().then(u => u && seguir(u)).catch(() => {}); const a = Linking.addEventListener('url', e => seguir(e.url));
    const abrir = (r) => { const p = r?.notification?.request?.content?.data?.p; if (p) seguir('mealheiro://abrir?p=' + encodeURIComponent(p)); };
    const ultima = Notifications.getLastNotificationResponse(); if (ultima) { abrir(ultima); Notifications.clearLastNotificationResponse(); }
    const b = Notifications.addNotificationResponseReceivedListener(abrir); return () => { a.remove(); b.remove(); };
  }, [seguir]);
  useEffect(() => {
    if (!prefs) return;
    // tapa a app logo que ela sai da frente, e tranca-a se ficou fora mais de 2 minutos
    const s = AppState.addEventListener('change', (e) => {
      if (e === 'background') { if (!saiu.current) saiu.current = Date.now(); setFora(true); return; }
      if (e !== 'active') return; const passou = saiu.current && Date.now() - saiu.current > FORA; saiu.current = 0;
      if (prefs.bloqueio && estado?.ativo && passou) { setTrancada(true); destrancar(); } setFora(false);
    });
    return () => s.remove();
  }, [prefs, estado, destrancar]);

  // só se escondem os ecrãs com dados: os de ligação e de erro podem ser fotografados para pedir ajuda
  const esconde = !!(prefs?.esconder && estado?.ativo && !falha && ecra !== 'ligar');
  useEffect(() => { if (prefs) (esconde ? ScreenCapture.preventScreenCaptureAsync() : ScreenCapture.allowScreenCaptureAsync()).catch(() => {}); }, [prefs, esconde]);

  // extratos partilhados de outra app: entregam-se à página, que pede confirmação antes de importar
  const entregar = useCallback(async () => {
    if (!hasShareIntent || !pronta.current || trancada) return; const L = shareIntent.files || []; resetShareIntent(); setEcra('pagina');
    if (!L.length) return Alert.alert('Nada para importar', 'Partilha o ficheiro do extrato (PDF, CSV ou Excel).');
    for (const x of L) {
      try {
        const f = new File(/^\w+:\/\//.test(x.path) ? x.path : 'file://' + encodeURI(x.path)); if (f.size > MAX) throw new Error('o ficheiro é demasiado grande');
        pagina.current?.receber(x.fileName || 'extrato', x.mimeType || '', await f.base64());
      } catch (e) { Alert.alert('Não consegui abrir o ficheiro', `${x.fileName || ''}: ${e.message}`); }
    }
  }, [hasShareIntent, shareIntent, resetShareIntent, trancada]);
  useEffect(() => { entregar(); }, [entregar]);

  const aoFicarPronta = () => { pronta.current = true; if (destino.current) { pagina.current?.ir(destino.current); destino.current = null; } entregar(); verVersao(); };
  const verVersao = async () => {   // uma vez por dia, e só avisa uma vez de cada versão
    if (Date.now() - (await lerNota('versaoVista', 0)) < 864e5) return; await gravarNota('versaoVista', Date.now());
    const v = await procurarVersao(VERSAO).catch(() => null); if (!v || (await lerNota('versaoAvisada', '')) === v.versao) return; await gravarNota('versaoAvisada', v.versao);
    Alert.alert('Há uma versão nova da app', `Tens a ${VERSAO} e saiu a ${v.versao}.`, [{ text: 'Agora não' }, { text: 'Descarregar', onPress: () => Linking.openURL(v.url) }]);
  };
  const ligado = async (s) => { await juntarServidor(s); setConvite(null); setEcra('pagina'); await recarregar(); ligarFundo(); atualizar({ avisar: false }).catch(() => {}); };
  const largar = async (s) => { await tirarServidor(s.id); setEcra('pagina'); await recarregar(); atualizar({ avisar: false }).catch(() => {}); };
  const desligarDe = async (s) => {
    try { await desligar(s); } catch (x) { if (x.status !== 401) Alert.alert('Desligado neste telemóvel', 'Não consegui avisar o servidor. Remove este telemóvel em Definições › Dispositivos.'); }
    await largar(s);
  };
  const revogado = async (s) => { await largar(s); Alert.alert('Este telemóvel foi desligado', 'A ligação foi removida no servidor, ou a palavra-passe mudou. Liga a app outra vez.'); };
  const escolher = async (s) => { await escolherServidor(s.id); setEcra('pagina'); await recarregar(); atualizar({ avisar: false }).catch(() => {}); };

  if (!estado || !prefs) return <View style={{ flex: 1, backgroundColor: t.fundo }} />;
  const s = estado.ativo, naPagina = s && ecra === 'pagina', escuro = naPagina && tema ? tema.escuro : t.escuro, fundo = (naPagina && tema?.cor) || t.fundo, tapada = s && (trancada || fora);
  return (
    <View style={{ flex: 1, backgroundColor: fundo }}>
      <StatusBar barStyle={(tapada ? t.escuro : escuro) ? 'light-content' : 'dark-content'} />
      <View style={{ flex: 1 }} importantForAccessibility={tapada ? 'no-hide-descendants' : 'auto'}>
        {s && !(trancada && !pronta.current) ? <View style={{ flex: 1, paddingTop: margem.top, paddingBottom: margem.bottom, paddingLeft: margem.left, paddingRight: margem.right }} importantForAccessibility={naPagina ? 'auto' : 'no-hide-descendants'}>
          <Pagina ref={pagina} key={s.id + vez} servidor={s} ativa={naPagina && !tapada} onTema={setTema} onPronto={aoFicarPronta} onFalha={setFalha} onDefinicoes={() => setEcra('definicoes')} onSair={() => largar(s)} onRevogado={() => revogado(s)} />
        </View> : null}
        {s && ecra === 'definicoes' && !tapada ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
          <Definicoes servidores={estado.lista} ativo={s} prefs={prefs} onPrefs={async m => setPrefs(await mudarPrefs(m))} onEscolher={escolher} onJuntar={() => { setConvite(null); setEcra('ligar'); }} onDesligar={desligarDe} onFechar={() => setEcra('pagina')} />
        </View> : null}
        {(!s || ecra === 'ligar') && !tapada ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
          <Ligar key={convite?.codigo || 'novo'} convite={convite} onLigado={ligado} onCancelar={s ? () => { setConvite(null); setEcra('pagina'); } : null} />
        </View> : null}
      </View>
      {tapada ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.fundo, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 }}>
        <Text style={{ color: t.texto, fontSize: 24, fontWeight: '800' }}>Mealheiro</Text>
        {trancada && !fora ? <Botao principal texto="Desbloquear" onPress={destrancar} /> : null}
      </View> : null}
    </View>
  );
}
