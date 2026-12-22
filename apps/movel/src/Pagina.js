import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { doServidor, paginaDeLogin } from './ligacao';
import { Botao } from './pecas';
import { useTema } from './tema';

// A interface do servidor. A chave só é usada em app/entrar, que abre uma sessão normal no WebView.
const Pagina = forwardRef(function Pagina({ servidor, onTema, onDefinicoes, onSair, onRevogado, onPronto, onFalha, ativa }, ref) {
  const t = useTema(), web = useRef(null), entrada = useRef(0), voltaAtras = useRef(false), pronta = useRef(false);
  const [vez, setVez] = useState(0), [falha, setFalha] = useState(''), [carregada, setCarregada] = useState(false);

  const entrar = useCallback(() => {
    const agora = Date.now(), passou = agora - entrada.current; if (passou < 1500) return;   // o mesmo desvio pode chegar por dois lados
    if (passou < 8000) return setFalha('O servidor não aceitou a sessão. Tenta de novo daqui a pouco.');
    entrada.current = agora; pronta.current = false; setCarregada(false); setFalha(''); setVez(v => v + 1);
  }, []);
  const tentar = () => { entrada.current = 0; entrar(); };
  const correr = (js) => web.current?.injectJavaScript(js + ';true;');
  useImperativeHandle(ref, () => ({
    ir: (p) => correr(`location.hash=${JSON.stringify('#' + p)}`),
    receber: (nome, tipo, b64) => correr(`window.MealheiroApp&&MealheiroApp.receber(${JSON.stringify(nome)},${JSON.stringify(tipo)},${JSON.stringify(b64)})`),
  }), []);

  useEffect(() => { onFalha(!!falha); }, [falha]);
  // «voltar» do Android: primeiro fecha o que estiver aberto na página, depois anda para trás, e só no fim sai da app
  useEffect(() => {
    if (!ativa) return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => { if (falha || !pronta.current) return false; correr('window.MealheiroApp&&MealheiroApp.voltar()'); return true; });
    return () => s.remove();
  }, [ativa, falha]);

  const mensagem = async ({ nativeEvent }) => {
    if (!doServidor(nativeEvent.url, servidor.url)) return;   // só a página do servidor manda na app
    let m; try { m = JSON.parse(nativeEvent.data); } catch (x) { return; }
    if (m.t === 'tema') onTema({ escuro: !!m.escuro, cor: /^#[0-9a-f]{6}$/i.test(m.cor || '') ? m.cor : null });
    else if (m.t === 'pronto') { pronta.current = true; setCarregada(true); onPronto(); }
    else if (m.t === 'definicoes') onDefinicoes();
    else if (m.t === 'sair') onSair();
    else if (m.t === 'voltar') { if (voltaAtras.current) web.current?.goBack(); else BackHandler.exitApp(); }
    else if (m.t === 'ficheiro' && typeof m.b64 === 'string') {
      try {
        const nome = String(m.nome || 'mealheiro.txt').replace(/[^\w.() -]+/g, '_').replace(/^\.+/, '') || 'mealheiro.txt', f = new File(Paths.cache, nome);
        if (f.exists) f.delete(); f.create(); f.write(m.b64, { encoding: 'base64' });
        await Sharing.shareAsync(f.uri, { mimeType: String(m.tipo || 'application/octet-stream'), dialogTitle: nome });
      } catch (x) { setFalha('Não consegui guardar o ficheiro: ' + x.message); }
    }
  };
  const navegar = ({ url }) => {
    if (paginaDeLogin(url, servidor.url)) { entrar(); return false; }
    if (doServidor(url, servidor.url) || url === 'about:blank') return true;
    if (/^(https?|mailto|tel):/i.test(url)) Linking.openURL(url).catch(() => {});
    return false;
  };

  if (falha) return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: t.fundo }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 22, fontWeight: '800' }}>Sem ligação ao Mealheiro</Text>
      <Text style={{ color: t.fraco, fontSize: 15 }}>{falha}</Text>
      <Text style={{ color: t.fraco, fontSize: 13 }}>{servidor.url}</Text>
      <Botao principal texto="Tentar de novo" onPress={tentar} />
      <Botao texto="Definições da app" onPress={onDefinicoes} />
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <WebView ref={web} key={vez} style={{ flex: 1, backgroundColor: 'transparent' }}
        source={{ uri: servidor.url + '/app/entrar', headers: { Authorization: 'Bearer ' + servidor.token } }}
        originWhitelist={['*']} onShouldStartLoadWithRequest={navegar} setSupportMultipleWindows onOpenWindow={({ nativeEvent }) => { const u = nativeEvent.targetUrl; if (/^(https?|mailto):/i.test(u)) Linking.openURL(u).catch(() => {}); }}
        onNavigationStateChange={(n) => { voltaAtras.current = n.canGoBack; if (!n.loading && paginaDeLogin(n.url, servidor.url)) entrar(); }}
        onMessage={mensagem} mixedContentMode="never" allowFileAccess={false} geolocationEnabled={false} thirdPartyCookiesEnabled={false} overScrollMode="never"
        onError={({ nativeEvent }) => setFalha(/ssl|cert/i.test(nativeEvent.description || '') ? 'O certificado do servidor não é válido, por isso a app não ligou.' : `Não consegui contactar o servidor. Confirma se tens rede e se ele está ligado.\n\nDetalhe: ${nativeEvent.description || nativeEvent.code}`)}
        onHttpError={({ nativeEvent: n }) => {
          if (!/\/app\/entrar$/.test(String(n.url).split('?')[0])) { if (n.statusCode >= 502 && n.url.replace(/\/$/, '') === servidor.url) setFalha(`O servidor respondeu com o erro ${n.statusCode}. Pode estar a reiniciar.`); return; }
          if (n.statusCode === 401) onRevogado(); else setFalha(n.statusCode === 429 ? 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.' : `O servidor respondeu com o erro ${n.statusCode}.`);
        }}
        onRenderProcessGone={tentar} />
      {!carregada ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.fundo, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={t.cor} accessibilityLabel="A abrir o Mealheiro" /></View> : null}
    </View>
  );
});
export default Pagina;
