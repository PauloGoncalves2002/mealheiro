import { useColorScheme } from 'react-native';

// as cores do estilo «Calmo» da página, para os ecrãs da app não destoarem
export const CLARO = { escuro: false, fundo: '#F4F5F8', cartao: '#FFFFFF', texto: '#111827', fraco: '#5B6472', linha: '#E2E5EB', cor: '#2563EB', sobreCor: '#FFFFFF', mau: '#C02626', bom: '#15803D', aviso: '#FFF4E0', avisoTexto: '#7A4B00' };
export const ESCURO = { escuro: true, fundo: '#0F1218', cartao: '#181C24', texto: '#EDF0F5', fraco: '#9AA4B2', linha: '#2A303B', cor: '#6EA0FF', sobreCor: '#0B1220', mau: '#FF8A8A', bom: '#5FD38A', aviso: '#33270F', avisoTexto: '#FFD899' };
export const useTema = () => (useColorScheme() === 'dark' ? ESCURO : CLARO);
