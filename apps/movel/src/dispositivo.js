import * as Device from 'expo-device';
import * as Application from 'expo-application';

export const VERSAO = Application.nativeApplicationVersion || require('../package.json').version;
// como o telemóvel aparece em Definições › Dispositivos
export const esteDispositivo = () => ({ name: (Device.modelName || 'Telemóvel Android').slice(0, 60), platform: `Android ${Device.osVersion || ''} · app ${VERSAO}`.slice(0, 60) });
