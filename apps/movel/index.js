import { registerRootComponent } from 'expo';
import { registerWidgetConfigurationScreen, registerWidgetTaskHandler } from 'react-native-android-widget';

import App from './src/App';
import EscolherConta from './src/widgets/EscolherConta';
import { tratarWidget } from './src/widgets/tarefa';
import './src/fundo';

registerRootComponent(App);
registerWidgetTaskHandler(tratarWidget);
registerWidgetConfigurationScreen(EscolherConta);
