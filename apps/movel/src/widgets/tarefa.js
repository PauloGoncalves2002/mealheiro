// O Android chama isto quando um widget é posto, muda de tamanho, chega a hora de o atualizar ou se toca no olho.
import { lerEscolhas, lerPrefs, mudarEscolha, mudarPrefs } from '../cofre';
import { buscar } from '../fundo';
import { desenharTodos } from './desenhar';
import { vista } from './vistas';

export async function tratarWidget({ widgetInfo, widgetAction, clickAction, renderWidget }) {
  if (widgetAction === 'WIDGET_DELETED') { if (widgetInfo.widgetName === 'Conta') await mudarEscolha(widgetInfo.widgetId, null); return; }
  if (widgetAction === 'WIDGET_CLICK') { if (clickAction !== 'OLHO') return; const p = await lerPrefs(), q = await mudarPrefs({ valores: !p.valores }); return desenharTodos(await buscar(), q); }
  const [estado, prefs, escolhas] = [await buscar(), await lerPrefs(), await lerEscolhas()]; renderWidget(vista(widgetInfo.widgetName, estado, prefs, widgetInfo, escolhas[widgetInfo.widgetId]));
}
