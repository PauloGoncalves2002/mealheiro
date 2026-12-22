import { requestWidgetUpdate } from 'react-native-android-widget';

import { NOMES, vista } from './vistas';

export const desenharTodos = (estado, prefs) => Promise.all(Object.keys(NOMES).map(n => requestWidgetUpdate({ widgetName: n, renderWidget: (info) => vista(n, estado, prefs, info) }).catch(() => {})));
