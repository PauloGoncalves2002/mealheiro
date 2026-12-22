// O Android chama isto quando um widget é posto, muda de tamanho, chega a hora de o atualizar ou se toca no olho.
import { lerPrefs, mudarPrefs } from '../cofre';
import { buscar } from '../fundo';
import { desenharTodos } from './desenhar';
import { vista } from './vistas';

export async function tratarWidget({ widgetInfo, widgetAction, clickAction, renderWidget }) {
  if (widgetAction === 'WIDGET_DELETED') return;
  if (widgetAction === 'WIDGET_CLICK') { if (clickAction !== 'OLHO') return; const p = await lerPrefs(), q = await mudarPrefs({ valores: !p.valores }); return desenharTodos(await buscar(), q); }
  const [estado, prefs] = [await buscar(), await lerPrefs()]; renderWidget(vista(widgetInfo.widgetName, estado, prefs, widgetInfo));
}
