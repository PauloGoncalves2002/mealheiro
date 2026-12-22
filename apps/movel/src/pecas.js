import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTema } from './tema';

export function Botao({ texto, onPress, principal, perigo, ocupado, disabled }) {
  const t = useTema(), cor = principal ? t.sobreCor : perigo ? t.mau : t.texto;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!(disabled || ocupado), busy: !!ocupado }} disabled={disabled || ocupado} onPress={onPress}
      style={({ pressed }) => [e.botao, { backgroundColor: principal ? t.cor : t.cartao, borderColor: principal ? t.cor : t.linha, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      {ocupado ? <ActivityIndicator color={cor} /> : <Text style={[e.botaoTexto, { color: cor }]}>{texto}</Text>}
    </Pressable>
  );
}
export function Campo(props) {
  const t = useTema();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.texto, fontWeight: '600' }}>{props.nome}</Text>
      <TextInput accessibilityLabel={props.nome} autoCapitalize="none" autoCorrect={false} placeholderTextColor={t.fraco} {...props} style={[e.campo, { color: t.texto, borderColor: t.linha, backgroundColor: t.cartao }]} />
    </View>
  );
}
export function Cartao({ titulo, children }) {
  const t = useTema();
  return (
    <View style={[e.cartao, { backgroundColor: t.cartao, borderColor: t.linha }]}>
      {titulo ? <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 16, fontWeight: '700' }}>{titulo}</Text> : null}
      {children}
    </View>
  );
}
export function Opcao({ titulo, nota, valor, onChange }) {
  const t = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.texto, fontSize: 15, fontWeight: '600' }}>{titulo}</Text>
        {nota ? <Text style={{ color: t.fraco, fontSize: 13, marginTop: 2 }}>{nota}</Text> : null}
      </View>
      <Switch accessibilityLabel={titulo} value={valor} onValueChange={onChange} trackColor={{ true: t.cor, false: t.linha }} thumbColor="#fff" />
    </View>
  );
}
export function Erro({ children }) { const t = useTema(); return children ? <Text selectable accessibilityLiveRegion="polite" style={{ color: t.mau, fontSize: 14 }}>{children}</Text> : null; }

export const e = StyleSheet.create({
  botao: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  botaoTexto: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  campo: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  cartao: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 14 },
});
