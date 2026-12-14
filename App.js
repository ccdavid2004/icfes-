import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import { supabase } from './src/servicios/supabase';

// 1. Importamos tus pantallas originales EXACTAMENTE como las tienes
import InicioSesion from './src/pantallas/InicioSesion';
import Registro from './src/pantallas/Registro';
import RecuperarContrasena from './src/pantallas/RecuperarContrasena';
import RestablecerContrasena from './src/pantallas/RestablecerContrasena';

// Pantallas del Motor, Perfil y Notificaciones (fuera del Tab)
import MotorSimulacro from './src/pantallas/MotorSimulacro';
import MotorMateria from './src/pantallas/MotorMateria';
import PantallaResultados from './src/pantallas/PantallaResultados';
import PantallaRacha from './src/pantallas/PantallaRacha';
import PantallaPerfil from './src/pantallas/PantallaPerfil';
import PantallaApariencia from './src/pantallas/PantallaApariencia';
import PantallaAyudaSoporte from './src/pantallas/PantallaAyudaSoporte';
import PantallaNotificaciones from './src/pantallas/PantallaNotificaciones';

// Pantalla de Onboarding
import PantallaOnboarding from './src/pantallas/PantallaOnboarding';

// Nuevo Tab Navigator (Contiene Inicio, Progreso, Simulacros, Ajustes)
import NavegacionPrincipal from './src/navegacion/NavegacionPrincipal';

import { ThemeProvider, useTheme } from './src/contextos/ThemeContext';
import { limpiarCachePreguntas } from './src/servicios/cachePreguntas';
import { solicitarPermisos, enviarBienvenida, obtenerPreferencias, programarRecordatorioRacha } from './src/servicios/ServicioNotificaciones';

const Stack = createNativeStackNavigator();

// Configuración original de Deep Linking que tenías
const linking = {
  prefixes: ['icfesapp://', Linking.createURL('/')],
  config: {
    screens: {
      RestablecerContrasena: 'restablecer-password',
    },
  },
};

function AppContent() {
  const { animationsEnabled } = useTheme();
  const [sesion, setSesion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [recuperacionContrasena, setRecuperacionContrasena] = useState(false);

  // Nuevo estado para saber si ya llenó sus metas
  const [onboardingCompletado, setOnboardingCompletado] = useState(false);

  useEffect(() => {
    let montado = true;

    // 1. Al abrir o recargar la app, buscar si hay una sesión guardada y validar expiración
    const verificarSesionInicial = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (!montado) return;

        if (error) {
          await supabase.auth.signOut().catch(() => {});
          if (montado) {
            setSesion(null);
            setOnboardingCompletado(false);
            setCargando(false);
          }
          return;
        }

        setSesion(session);
        if (session) {
          await verificarOnboarding(session.user.id);
        } else {
          setOnboardingCompletado(false);
          setCargando(false);
        }
      } catch (_err) {
        if (montado) {
          setSesion(null);
          setOnboardingCompletado(false);
          setCargando(false);
        }
      }
    };

    verificarSesionInicial();

    // 2. Escuchar cambios de sesión sin ejecutar consultas Supabase dentro del callback (evita deadlock de Web Locks)
    const { data: authListener } = supabase.auth.onAuthStateChange((event, sessionActiva) => {
      if (!montado) return;

      if (event === 'PASSWORD_RECOVERY') {
        setSesion(sessionActiva);
        setRecuperacionContrasena(true);
        setCargando(false);
        return;
      }

      if (event === 'SIGNED_OUT' || !sessionActiva) {
        limpiarCachePreguntas();
        setSesion(null);
        setOnboardingCompletado(false);
        setRecuperacionContrasena(false);
        setCargando(false);
        return;
      }

      if (event === 'INITIAL_SESSION') {
        return;
      }

      setSesion(sessionActiva);
      if (event === 'SIGNED_IN') {
        setCargando(true);
        setTimeout(() => {
          if (montado) {
            verificarOnboarding(sessionActiva.user.id);
          }
        }, 0);
      }
    });

    return () => {
      montado = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Función que busca en la base de datos si ya respondió las preguntas
  const verificarOnboarding = async (userId) => {
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('onboarding_completado, nombre')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        if (error.code === 'PGRST301' || /jwt|token|expired/i.test(error.message || '')) {
          await supabase.auth.signOut();
          setSesion(null);
          setOnboardingCompletado(false);
          return;
        }
      }

      if (data) {
        setOnboardingCompletado(Boolean(data.onboarding_completado));
        inicializarNotificaciones(data.nombre);
      } else {
        setOnboardingCompletado(false);
      }
    } catch (error) {
      console.log('Error verificando onboarding:', error.message);
    } finally {
      setCargando(false);
    }
  };

  // Inicializa notificaciones: pide permisos, envía bienvenida y programa racha
  const inicializarNotificaciones = async (nombreUsuario) => {
    try {
      const concedido = await solicitarPermisos();
      if (!concedido) return;

      // Enviar notificación de bienvenida (solo la primera vez)
      await enviarBienvenida(nombreUsuario);

      // Programar recordatorio de racha según preferencias guardadas
      const prefs = await obtenerPreferencias();
      if (prefs.recordatorioActivo) {
        await programarRecordatorioRacha(prefs.hora, prefs.minuto);
      }
    } catch (error) {
      console.log('Error inicializando notificaciones:', error.message);
    }
  };

  // Mientras verifica la memoria y la base de datos, mostramos el ícono de carga
  if (cargando) {
    return (
      <View style={estilos.pantallaCarga}>
        <ActivityIndicator size="large" color="#4648d4" />
      </View>
    );
  }

  return (
    <NavigationContainer linking={linking}>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: animationsEnabled ? 'slide_from_right' : 'none' }}>

        {!sesion ? (
          // FLUJO 1: NO HAY SESIÓN 
          <>
            <Stack.Screen name="InicioSesion" component={InicioSesion} />
            <Stack.Screen name="Registro" component={Registro} />
            <Stack.Screen name="RecuperarContrasena" component={RecuperarContrasena} />
            <Stack.Screen name="RestablecerContrasena" component={RestablecerContrasena} />
          </>
        ) : recuperacionContrasena ? (
          // FLUJO RECUPERACIÓN DE CONTRASEÑA CON SESIÓN TEMPORAL
          <>
            <Stack.Screen name="RestablecerContrasena">
              {(props) => (
                <RestablecerContrasena
                  {...props}
                  onPasswordUpdated={async () => {
                    setRecuperacionContrasena(false);
                    await supabase.auth.signOut();
                  }}
                />
              )}
            </Stack.Screen>
          </>
        ) : (
          // FLUJO 2 y 3: HAY SESIÓN
          <>
            {/* Si no ha completado el onboarding, esta pantalla se pone de primera obligatoriamente */}
            {!onboardingCompletado && (
              <Stack.Screen name="PantallaOnboarding" component={PantallaOnboarding} />
            )}
            {/* El Tab Navigator Maestro reemplaza las 4 pantallas individuales */}
            <Stack.Screen name="PantallaPrincipal" component={NavegacionPrincipal} />
            <Stack.Screen name="MotorSimulacro" component={MotorSimulacro} />
            <Stack.Screen name="MotorMateria" component={MotorMateria} />
            <Stack.Screen name="PantallaResultados" component={PantallaResultados} />
            <Stack.Screen name="PantallaRacha" component={PantallaRacha} />
            <Stack.Screen name="PantallaPerfil" component={PantallaPerfil} />
            <Stack.Screen name="PantallaApariencia" component={PantallaApariencia} />
            <Stack.Screen name="PantallaAyudaSoporte" component={PantallaAyudaSoporte} />
            <Stack.Screen name="PantallaNotificaciones" component={PantallaNotificaciones} />
          </>
        )}

      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const estilos = StyleSheet.create({
  pantallaCarga: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F7F9FB',
  },
});