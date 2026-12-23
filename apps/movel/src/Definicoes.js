import { useEffect, useState } from 'react';
import { Alert, BackHandler, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { requestPinWidget } from 'react-native-android-widget';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { procurarVersao } from './ligacao';
import { VERSAO } from './dispositivo';
import { atualizar, ligarFundo } from './fundo';
import { NOMES } from './widgets/vistas';
import { Botao, Cartao, Opcao } from './pecas';
import { useTema } from './tema';

export default function Definicoes({ servidores, ativo, prefs, onPrefs, onEscolher, onJuntar, onDesligar, onFechar }) {
  const t = useTema(), margem = useSafeAreaInsets(), [versao, setVersao] = useState(null);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { onFechar(); return true; }); return () => s.remove(); }, [onFechar]);

  const bloqueio = async (v) => {
    if (v && (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return Alert.alert('Falta o bloqueio do telemóvel', 'Define primeiro um PIN ou a impressão digital nas definições do Android.');
    if (!v && !(await LocalAuthentication.authenticateAsync({ promptMessage: 'Desligar o bloqueio', cancelLabel: 'Cancelar' })).success) return;
    onPrefs({ bloqueio: v });
  };
  const avisos = async (v) => {
    if (v) { await Notifications.setNotificationChannelAsync('avisos', { name: 'Avisos', importance: Notifications.AndroidImportance.DEFAULT }); const p = await Notifications.requestPermissionsAsync(); if (!p.granted) return Alert.alert('Avisos desligados', 'Dá permissão nas definições do Android para receberes avisos.', [{ text: 'Agora não' }, { text: 'Abrir definições', onPress: () => Linking.openSettings() }]); }
    await onPrefs({ avisos: v }); ligarFundo();
  };
  const valores = async (v) => { await onPrefs({ valores: v }); atualizar({ avisar: false }).catch(() => {}); };
  const pin = async (n) => { if (!(await requestPinWidget({ widgetName: n }).catch(() => false))) Alert.alert('Põe o widget à mão', 'Carrega sem largar no ecrã principal, escolhe Widgets e procura Mealheiro.'); };
  const verVersao = async () => {
    setVersao('…'); try { const v = await procurarVersao(VERSAO); setVersao(v || 'atual'); } catch (x) { setVersao(null); Alert.alert('Não consegui ver', x.message); }
  };
  const desligar = (s) => Alert.alert('Desligar deste servidor?', `${s.url}\nOs dados ficam no servidor. Para voltares a usar a app, tens de ligar outra vez.`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Desligar', style: 'destructive', onPress: () => onDesligar(s) }]);

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo, paddingTop: margem.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 }}>
        <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 22, fontWeight: '800', flexShrink: 1 }}>Definições da app</Text>
        <Pressable accessibilityRole="button" onPress={onFechar} hitSlop={8} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: t.cor, fontSize: 16, fontWeight: '600' }}>Fechar</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 16, paddingBottom: margem.bottom + 24, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <Cartao titulo="Servidores">
          {servidores.map(s => (
            <View key={s.id} style={{ borderTopWidth: 1, borderTopColor: t.linha, paddingTop: 12, gap: 10 }}>
              <Text style={{ color: t.texto, fontSize: 15, fontWeight: '600' }}>{s.utilizador}{s.id === ativo.id ? ' · em uso' : ''}</Text>
              <Text style={{ color: t.fraco, fontSize: 13 }}>{s.url}</Text>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                {s.id !== ativo.id ? <Botao texto="Usar este" onPress={() => onEscolher(s)} /> : null}
                <Botao perigo texto="Desligar" onPress={() => desligar(s)} />
              </View>
            </View>
          ))}
          <Botao texto="Juntar outro servidor" onPress={onJuntar} />
        </Cartao>
        <Cartao titulo="Privacidade">
          <Opcao titulo="Pedir impressão digital ou PIN" nota="Ao abrir a app e depois de 2 minutos fora dela." valor={prefs.bloqueio} onChange={bloqueio} />
          <Opcao titulo="Esconder nas apps recentes" nota="Também impede capturas de ecrã." valor={prefs.esconder} onChange={v => onPrefs({ esconder: v })} />
        </Cartao>
        <Cartao titulo="Widgets">
          <Text style={{ color: t.fraco }}>Toca num para o pôr no ecrã principal.</Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>{Object.entries(NOMES).map(([n, x]) => <Botao key={n} texto={x.nome} onPress={() => pin(n)} />)}</View>
          <Opcao titulo="Mostrar os valores nos widgets" nota="Qualquer pessoa que veja o ecrã principal os vê. No próprio widget, o olho faz o mesmo." valor={prefs.valores} onChange={valores} />
        </Cartao>
        <Cartao titulo="Avisos">
          <Opcao titulo="Avisar neste telemóvel" nota="Movimentos por categorizar, ligações ao banco a expirar e preços-alvo. O telemóvel vê isto de tempos a tempos, sem passar pela Google." valor={prefs.avisos} onChange={avisos} />
        </Cartao>
        <Cartao titulo="Versão">
          <Text style={{ color: t.fraco }}>App {VERSAO}{versao === 'atual' ? ' · tens a mais recente' : versao?.versao ? ` · há a ${versao.versao}` : ''}</Text>
          {versao?.url ? <Botao principal texto={`Descarregar a ${versao.versao}`} onPress={() => Linking.openURL(versao.url)} /> : <Botao texto="Procurar atualizações" ocupado={versao === '…'} onPress={verVersao} />}
        </Cartao>
      </ScrollView>
    </View>
  );
}
