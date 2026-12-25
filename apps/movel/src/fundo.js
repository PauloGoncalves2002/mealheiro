// Trabalho sem a app aberta: pede o resumo ao servidor, redesenha os widgets e mostra os avisos.
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { gravarNota, guardarResumo, lerNota, lerPrefs, lerResumoGuardado, lerServidores } from './cofre';
import { lerResumo } from './ligacao';
import { escolherAvisos, GRUPOS } from './avisos';
import { desenharTodos } from './widgets/desenhar';

const TAREFA = 'mealheiro-resumo', FRESCO = 5 * 60e3;
let aBuscar = null;

export const criarCanais = () => Promise.all(Object.entries({ avisos: 'Avisos', ...GRUPOS }).map(([id, name]) => Notifications.setNotificationChannelAsync(id, { name, importance: Notifications.AndroidImportance.DEFAULT })));

// quem precisar ao mesmo tempo partilha o mesmo pedido; com até 5 minutos serve o que está guardado
export async function buscar({ forcar = false } = {}) {
  const { ativo } = await lerServidores(); if (!ativo) return { servidor: null, resumo: null };
  const g = await lerResumoGuardado(), meu = g && g.servidor === ativo.id ? g : null;
  if (meu && !forcar && !meu.erro && Date.now() - meu.em < FRESCO) return { servidor: ativo, resumo: meu.dados, em: meu.em };
  aBuscar ||= lerResumo(ativo).then(dados => { const r = { servidor: ativo.id, em: Date.now(), dados }; guardarResumo(r); return r; }).finally(() => { aBuscar = null; });
  try { const r = await aBuscar; return r.servidor === ativo.id ? { servidor: ativo, resumo: r.dados, em: r.em } : { servidor: ativo, resumo: null }; }
  catch (x) { return { servidor: ativo, resumo: x.status === 401 ? null : meu?.dados || null, em: meu?.em, erro: x.status === 401 ? 'revogado' : 'rede' }; }
}
export async function atualizar({ avisar = true } = {}) {
  const r = await buscar({ forcar: true }), prefs = await lerPrefs(); await desenharTodos(r, prefs);
  if (avisar && prefs.avisos && r.resumo && !r.erro) {
    const { mostrar, nota } = escolherAvisos(r.resumo, await lerNota('avisos', {}), r.servidor.id); await gravarNota('avisos', nota);
    if (mostrar.length) await criarCanais();
    for (const a of mostrar) await Notifications.scheduleNotificationAsync({ identifier: a.id, content: { title: a.titulo, body: a.texto, data: { p: a.p } }, trigger: { channelId: a.canal || 'avisos' } });
  }
  return r;
}
TaskManager.defineTask(TAREFA, async () => { try { await atualizar(); return BackgroundTask.BackgroundTaskResult.Success; } catch (x) { return BackgroundTask.BackgroundTaskResult.Failed; } });
export const ligarFundo = () => BackgroundTask.registerTaskAsync(TAREFA, { minimumInterval: 60 }).catch(() => {});
