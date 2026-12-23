// O que a app guarda: servidores e chaves no cofre do sistema (Keystore), preferências, e o último resumo para os widgets.
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';

const PREFS = { bloqueio: true, esconder: true, avisos: false, valores: false };
let fila = Promise.resolve();
const aSeguir = (fn) => { const p = fila.then(fn); fila = p.catch(() => {}); return p; };   // uma gravação de cada vez
const ler = async (k, d) => { try { return JSON.parse(await SecureStore.getItemAsync(k)) ?? d; } catch (e) { return d; } };
const gravar = (k, v) => SecureStore.setItemAsync(k, JSON.stringify(v));

// cada servidor fica na sua entrada, para nenhuma passar o tamanho recomendado do cofre
export async function lerServidores() {
  const ids = await ler('servidores', []), L = (await Promise.all(ids.map(id => ler('servidor.' + id, null)))).filter(Boolean);
  const ativo = await ler('ativo', null); return { lista: L, ativo: L.find(s => s.id === ativo) || L[0] || null };
}
export const juntarServidor = (s) => aSeguir(async () => {
  const ids = await ler('servidores', []); await gravar('servidor.' + s.id, s); await gravar('servidores', [...ids.filter(x => x !== s.id), s.id]); await gravar('ativo', s.id); apagarResumo();
});
export const tirarServidor = (id) => aSeguir(async () => {
  await gravar('servidores', (await ler('servidores', [])).filter(x => x !== id)); await SecureStore.deleteItemAsync('servidor.' + id); apagarResumo();
});
export const escolherServidor = (id) => aSeguir(async () => { await gravar('ativo', id); apagarResumo(); });

export const lerPrefs = async () => ({ ...PREFS, ...(await ler('prefs', {})) });
export const mudarPrefs = (m) => aSeguir(async () => { const p = { ...(await lerPrefs()), ...m }; await gravar('prefs', p); return p; });
export const lerNota = (k, d) => ler('nota.' + k, d);
export const gravarNota = (k, v) => aSeguir(() => gravar('nota.' + k, v));
// a conta que cada widget «Uma conta» mostra: { id do widget: { servidor, conta } }
export const lerEscolhas = () => lerNota('contas', {});
export const mudarEscolha = (widgetId, v) => aSeguir(async () => { const m = await lerEscolhas(); if (v) m[widgetId] = v; else delete m[widgetId]; await gravar('nota.contas', m); return m; });

const ficheiro = () => new File(Paths.document, 'resumo.json');
export async function lerResumoGuardado() { try { const f = ficheiro(); return f.exists ? JSON.parse(await f.text()) : null; } catch (e) { return null; } }
export function guardarResumo(r) { const f = ficheiro(); if (!f.exists) f.create(); f.write(JSON.stringify(r)); }
export function apagarResumo() { try { const f = ficheiro(); if (f.exists) f.delete(); } catch (e) {} }
