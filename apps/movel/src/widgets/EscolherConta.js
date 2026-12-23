// O ecrã que o Android abre ao pôr (ou ao configurar) um widget «Uma conta». Só mostra os nomes: os saldos ficam atrás do bloqueio da app.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { lerEscolhas, lerPrefs, mudarEscolha } from '../cofre';
import { buscar } from '../fundo';
import { Botao } from '../pecas';
import { useTema } from '../tema';
import { vista } from './vistas';

const TIPOS = { cash: 'Conta', invest: 'Investimentos', asset: 'Bem', debt: 'Crédito ou dívida' }, ORDEM = Object.keys(TIPOS);

export default function EscolherConta(props) { return <SafeAreaProvider><Escolher {...props} /></SafeAreaProvider>; }

function Escolher({ widgetInfo, renderWidget, setResult }) {
  const t = useTema(), margem = useSafeAreaInsets(), [estado, setEstado] = useState(null), [atual, setAtual] = useState(null), [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true; setEstado(null);
    (async () => { const [e, m] = [await buscar(), await lerEscolhas()]; if (vivo) { setAtual(m[widgetInfo.widgetId] || null); setEstado(e); } })();
    return () => { vivo = false; };
  }, [vez, widgetInfo.widgetId]);
  const escolher = async (a) => { const e = { servidor: estado.servidor.id, conta: a.id }; await mudarEscolha(widgetInfo.widgetId, e); renderWidget(vista('Conta', estado, await lerPrefs(), widgetInfo, e)); setResult('ok'); };

  const contas = estado?.resumo ? estado.resumo.contas.slice().sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) || a.nome.localeCompare(b.nome)) : [];
  const falta = !estado || contas.length ? null : !estado.servidor || estado.erro === 'revogado' ? 'Abre primeiro a app e liga-a ao teu servidor.' : estado.erro ? 'Não consegui contactar o servidor.' : 'Ainda não tens contas.';
  return (
    <View style={{ flex: 1, backgroundColor: t.fundo, paddingTop: margem.top + 12, paddingBottom: margem.bottom }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 22, fontWeight: '800', paddingHorizontal: 20, paddingVertical: 8 }}>Que conta queres ver?</Text>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {!estado ? <ActivityIndicator color={t.cor} style={{ marginTop: 32 }} /> : null}
        {falta ? <Text style={{ color: t.texto, fontSize: 15 }}>{falta}</Text> : null}
        {falta && estado.erro === 'rede' ? <Botao texto="Tentar outra vez" onPress={() => setVez(v => v + 1)} /> : null}
        {contas.map(a => {
          const sel = !!atual && atual.servidor === estado.servidor.id && atual.conta === a.id;
          return (
            <Pressable key={a.id} accessibilityRole="button" accessibilityState={{ selected: sel }} onPress={() => escolher(a)} style={({ pressed }) => ({ backgroundColor: t.cartao, borderColor: sel ? t.cor : t.linha, borderWidth: sel ? 2 : 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
              <Text style={{ color: t.texto, fontSize: 16, fontWeight: '600' }}>{a.nome}</Text>
              <Text style={{ color: t.fraco, fontSize: 13, marginTop: 2 }}>{TIPOS[a.tipo] || 'Conta'}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingVertical: 12, width: '100%', maxWidth: 640, alignSelf: 'center' }}><Botao texto="Cancelar" onPress={() => setResult('cancel')} /></View>
    </View>
  );
}
