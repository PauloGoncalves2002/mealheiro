import { registerRootComponent } from 'expo';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import App from './src/App';
import { tratarWidget } from './src/widgets/tarefa';
import './src/fundo';

registerRootComponent(App);
registerWidgetTaskHandler(tratarWidget);
