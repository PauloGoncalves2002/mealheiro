import { requestWidgetUpdate } from 'react-native-android-widget';

import { lerEscolhas } from '../cofre';
import { NOMES, vista } from './vistas';

export async function desenharTodos(estado, prefs) {
  const escolhas = await lerEscolhas();
  return Promise.all(Object.keys(NOMES).map(n => requestWidgetUpdate({ widgetName: n, renderWidget: (info) => vista(n, estado, prefs, info, escolhas[info.widgetId]) }).catch(() => {})));
}
