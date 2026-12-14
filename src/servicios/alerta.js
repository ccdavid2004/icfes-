import { Alert, Platform } from 'react-native';

export const mostrarAlerta = (titulo, mensaje = '') => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(mensaje ? `${titulo}\n\n${mensaje}` : titulo);
    }
    return;
  }
  Alert.alert(titulo, mensaje);
};
