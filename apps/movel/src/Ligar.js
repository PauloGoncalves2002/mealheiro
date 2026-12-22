import { useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lerQR, ligarComCodigo, ligarComPalavra, normalizar, verServidor } from './ligacao';
import { esteDispositivo } from './dispositivo';
import { Botao, Campo, Cartao, Erro } from './pecas';
import { useTema } from './tema';

// convite: {url, codigo} de um QR lido pela câmara do telemóvel. Confirma-se sempre o endereço antes de ligar.
export default function Ligar({ convite, onLigado, onCancelar }) {
  const t = useTema(), margem = useSafeAreaInsets();
  const [passo, setPasso] = useState(convite ? 'convite' : 'inicio'), [qr, setQr] = useState(convite || null);
  const [endereco, setEndereco] = useState(''), [servidor, setServidor] = useState(''), [nome, setNome] = useState(''), [palavra, setPalavra] = useState('');
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false), [camara, pedirCamara] = useCameraPermissions();

  const jaLido = useRef(false);
  const correr = async (fn) => { setErro(''); setOcupado(true); try { await fn(); } catch (x) { setErro(x.message); } setOcupado(false); };
  const ligado = (url, r) => onLigado({ id: r.device.id, url, token: r.token, utilizador: r.user.username });
  const usarCodigo = (q) => correr(async () => { await verServidor(q.url); await ligado(q.url, await ligarComCodigo(q.url, q.codigo, esteDispositivo())); });
  const verEndereco = () => correr(async () => { const u = normalizar(endereco); await verServidor(u); setServidor(u); setPasso('palavra'); });
  const entrar = () => correr(async () => { await ligado(servidor, await ligarComPalavra(servidor, nome.trim(), palavra, esteDispositivo())); });
  const abrirCamara = async () => {
    setErro(''); const p = camara?.granted ? camara : await pedirCamara(); if (p.granted) { jaLido.current = false; return setPasso('qr'); }
    if (p.canAskAgain) setErro('Sem a câmara não dá para ler o código. Podes escrever o endereço.');
    else Alert.alert('Câmara desligada', 'Dá acesso à câmara nas definições do Android, ou escreve o endereço.', [{ text: 'Agora não' }, { text: 'Abrir definições', onPress: () => Linking.openSettings() }]);
  };
  const lido = ({ data }) => {
    // a câmara repete o mesmo código várias vezes, e ele só serve uma
    if (passo !== 'qr' || jaLido.current) return;
    let q = null; try { q = lerQR(data); } catch (x) { setErro(x.message); }
    if (!q) return setErro('Este código não é do Mealheiro. Abre Definições › Dispositivos no computador.');
    jaLido.current = true; setErro(''); setQr(q); setPasso('convite'); usarCodigo(q);
  };

  if (passo === 'qr') return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={lido} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: margem.bottom + 16, gap: 12 }}>
        <Cartao><Text style={{ color: t.texto, fontSize: 15 }}>No computador, abre Definições › Dispositivos e aponta a câmara ao código.</Text><Erro>{erro}</Erro></Cartao>
        <Botao texto="Voltar" onPress={() => { setErro(''); setPasso('inicio'); }} />
      </View>
    </View>
  );
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.fundo }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 16, padding: 20, paddingTop: margem.top + 20, paddingBottom: margem.bottom + 20, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Image source={require('../assets/icon.png')} style={{ width: 84, height: 84, borderRadius: 22 }} accessibilityIgnoresInvertColors />
          <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 26, fontWeight: '800' }}>Mealheiro</Text>
          {passo === 'inicio' ? <Text style={{ color: t.fraco, fontSize: 15, textAlign: 'center' }}>Liga esta app ao teu servidor. Os teus dados ficam lá, não passam por mais ninguém.</Text> : null}
        </View>
        {passo === 'inicio' ? <>
          <Botao principal texto="Ler o código QR" onPress={abrirCamara} />
          <Text style={{ color: t.fraco, fontSize: 13, textAlign: 'center' }}>O código está em Definições › Dispositivos, no Mealheiro do computador.</Text>
          <Cartao titulo="Ou escreve o endereço">
            <Campo nome="Endereço do servidor" value={endereco} onChangeText={setEndereco} placeholder="mealheiro.exemplo.pt" keyboardType="url" returnKeyType="go" onSubmitEditing={verEndereco} />
            <Erro>{erro}</Erro>
            <Botao texto="Continuar" ocupado={ocupado} onPress={verEndereco} />
          </Cartao>
        </> : null}
        {passo === 'palavra' ? <Cartao titulo="Entrar">
          <Text style={{ color: t.fraco }}>{servidor}</Text>
          <Inseguro url={servidor} />
          <Campo nome="Utilizador" value={nome} onChangeText={setNome} autoComplete="username" />
          <Campo nome="Palavra-passe" value={palavra} onChangeText={setPalavra} secureTextEntry autoComplete="current-password" returnKeyType="go" onSubmitEditing={entrar} />
          <Text style={{ color: t.fraco, fontSize: 13 }}>A palavra-passe serve só para ligar e não fica guardada no telemóvel.</Text>
          <Erro>{erro}</Erro>
          <Botao principal texto="Ligar" ocupado={ocupado} disabled={!nome.trim() || !palavra} onPress={entrar} />
          <Botao texto="Mudar o endereço" onPress={() => { setErro(''); setPalavra(''); setPasso('inicio'); }} />
        </Cartao> : null}
        {passo === 'convite' ? <Cartao titulo="Ligar a este servidor?">
          <Text selectable style={{ color: t.texto, fontSize: 16, fontWeight: '600' }}>{qr.url}</Text>
          <Text style={{ color: t.fraco }}>Continua só se este é o endereço do teu Mealheiro.</Text>
          <Inseguro url={qr.url} />
          <Erro>{erro}</Erro>
          <Botao principal texto="Ligar" ocupado={ocupado} onPress={() => usarCodigo(qr)} />
          <Botao texto="Voltar" onPress={() => { setErro(''); setPasso('inicio'); }} />
        </Cartao> : null}
        {onCancelar ? <Pressable accessibilityRole="button" onPress={onCancelar} style={{ padding: 12, alignItems: 'center' }}><Text style={{ color: t.cor, fontSize: 15, fontWeight: '600' }}>Cancelar</Text></Pressable> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function Inseguro({ url }) {
  const t = useTema(); if (!/^http:/.test(url)) return null;
  return <View style={{ backgroundColor: t.aviso, borderRadius: 12, padding: 12 }}><Text style={{ color: t.avisoTexto }}>Esta ligação não é cifrada. Usa-a só na rede de casa ou por VPN: noutra rede, quem lá estiver pode ver os teus dados.</Text></View>;
}
