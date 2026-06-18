import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contextos/ThemeContext';
import RachaFlotante from '../componentes/RachaFlotante';

import PantallaPrincipal from '../pantallas/PantallaPrincipal';
import PantallaProgreso from '../pantallas/PantallaProgreso';
import PantallaSimulacros from '../pantallas/PantallaSimulacros';
import PantallaAjustes from '../pantallas/PantallaAjustes';

const Tab = createBottomTabNavigator();

export default function NavegacionPrincipal() {
  const { colors, primaryColor } = useTheme();

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: true,
          tabBarStyle: [
            estilos.tabBar,
            { backgroundColor: colors.card, borderTopColor: colors.border }
          ],
          tabBarActiveTintColor: primaryColor,
          tabBarInactiveTintColor: colors.iconSecondary || '#9CA3AF',
          tabBarLabelStyle: estilos.tabLabel,
        }}
      >
        <Tab.Screen 
          name="InicioTab" 
          component={PantallaPrincipal} 
          options={{
            tabBarLabel: 'Inicio',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "home" : "home-outline"} size={24} color={color} />
            )
          }}
        />
        <Tab.Screen 
          name="ProgresoTab" 
          component={PantallaProgreso} 
          options={{
            tabBarLabel: 'Progreso',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "trending-up" : "trending-up-outline"} size={24} color={color} />
            )
          }}
        />
        <Tab.Screen 
          name="SimulacrosTab" 
          component={PantallaSimulacros} 
          options={{
            tabBarLabel: 'Simulacros',
            tabBarIcon: ({ color, size, focused }) => (
              focused ? (
                <View style={[
                  estilos.circuloCentral, 
                  { backgroundColor: primaryColor, shadowColor: primaryColor }
                ]}>
                  <Ionicons name="document-text" size={22} color="#FFF" />
                </View>
              ) : (
                <Ionicons name="document-text-outline" size={24} color={color} />
              )
            )
          }}
        />
        <Tab.Screen 
          name="AjustesTab" 
          component={PantallaAjustes} 
          options={{
            tabBarLabel: 'Ajustes',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "settings" : "settings-outline"} size={24} color={color} />
            )
          }}
        />
      </Tab.Navigator>
      <RachaFlotante />
    </View>
  );
}

const estilos = StyleSheet.create({
  tabBar: {
    height: Platform.OS === 'ios' ? 90 : 70,
    paddingBottom: Platform.OS === 'ios' ? 26 : 12,
    paddingTop: 10,
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 15,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  circuloCentral: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  }
});
