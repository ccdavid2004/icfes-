import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing, SafeAreaView, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contextos/ThemeContext';

const { width } = Dimensions.get('window');

export default function PantallaResultados({ route, navigation }) {
  const { puntajeIcfes = 0, correctas = 0, total = 0, tipo = 'Simulacro', nivel = '' } = route.params || {};
  const { colors, primaryColor, fontSizeScale } = useTheme();

  // Animations
  const animPuntaje = useRef(new Animated.Value(0)).current;
  const animEscala = useRef(new Animated.Value(0.5)).current;
  const animOpacidad = useRef(new Animated.Value(0)).current;
  const barraAnim = useRef(new Animated.Value(0)).current;

  const [puntajeMostrado, setPuntajeMostrado] = useState(0);

  const porcentajeEfectividad = total > 0 ? Math.round((correctas / total) * 100) : 0;
  const porcentajeDecimal = total > 0 ? correctas / total : 0;

  // Determinar etiqueta según puntaje
  let etiquetaNivel = 'En Entrenamiento';
  let colorNivel = '#F59E0B'; // Naranja
  if (puntajeIcfes >= 350) {
    etiquetaNivel = 'Rango Pro';
    colorNivel = '#10B981'; // Verde
  }
  if (puntajeIcfes >= 450) {
    etiquetaNivel = 'Nivel Élite';
    colorNivel = '#8B5CF6'; // Morado
  }

  useEffect(() => {
    // Escala y opacidad para el contenedor principal
    Animated.parallel([
      Animated.spring(animEscala, {
        toValue: 1,
        friction: 6,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(animOpacidad, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      // Llenar la barra de progreso
      Animated.timing(barraAnim, {
        toValue: porcentajeDecimal,
        duration: 2000,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      })
    ]).start();

    // Animar el número del puntaje
    animPuntaje.addListener(({ value }) => {
      setPuntajeMostrado(Math.floor(value));
    });

    Animated.timing(animPuntaje, {
      toValue: puntajeIcfes,
      duration: 2000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

    return () => {
      animPuntaje.removeAllListeners();
    };
  }, [puntajeIcfes, porcentajeDecimal]);

  const anchoBarra = barraAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <SafeAreaView style={[estilos.areaSegura, { backgroundColor: colors.background }]}>
      <View style={estilos.contenedorContenido}>
        
        {/* Cabecera */}
        <Animated.View style={{ opacity: animOpacidad, alignItems: 'center', marginTop: 20 }}>
          <Ionicons name="medal" size={60} color={colorNivel} style={{ marginBottom: 10 }} />
          <Text style={[estilos.titulo, { color: colors.text, fontSize: 32 * fontSizeScale }]}>¡Examen Finalizado!</Text>
          <Text style={[estilos.subtitulo, { color: colors.textSecondary, fontSize: 16 * fontSizeScale }]}>
            Resultados de {tipo} {nivel ? `- ${nivel}` : ''}
          </Text>
        </Animated.View>

        {/* Tarjeta de Puntaje */}
        <Animated.View 
          style={[
            estilos.tarjetaPuntaje, 
            { 
              backgroundColor: colors.card, 
              shadowColor: primaryColor,
              transform: [{ scale: animEscala }],
              opacity: animOpacidad
            }
          ]}
        >
          <View style={[estilos.badgeNivel, { backgroundColor: colorNivel + '15' }]}>
            <Ionicons name="star" size={14} color={colorNivel} />
            <Text style={[estilos.textoBadge, { color: colorNivel }]}> {etiquetaNivel}</Text>
          </View>

          <View style={estilos.filaPuntaje}>
            <Text style={[estilos.puntajeGrande, { color: primaryColor }]}>{puntajeMostrado}</Text>
            <Text style={[estilos.puntajeBase, { color: colors.textSecondary }]}>/ 500</Text>
          </View>
          <Text style={[estilos.labelIcfes, { color: colors.textSecondary }]}>Puntos ICFES</Text>

          {/* Barra de progreso */}
          <View style={[estilos.barraFondo, { backgroundColor: colors.border }]}>
            <Animated.View style={[estilos.barraRelleno, { backgroundColor: primaryColor, width: anchoBarra }]} />
          </View>
          
        </Animated.View>

        {/* Estadísticas Detalladas */}
        <Animated.View style={[estilos.gridStats, { opacity: animOpacidad }]}>
          <View style={[estilos.tarjetaStat, { backgroundColor: colors.card }]}>
            <View style={[estilos.iconoStat, { backgroundColor: '#10B98115' }]}>
              <Ionicons name="checkmark-circle" size={24} color="#10B981" />
            </View>
            <Text style={[estilos.valorStat, { color: colors.text }]}>{correctas}</Text>
            <Text style={[estilos.labelStat, { color: colors.textSecondary }]}>Aciertos</Text>
          </View>

          <View style={[estilos.tarjetaStat, { backgroundColor: colors.card }]}>
            <View style={[estilos.iconoStat, { backgroundColor: '#EF444415' }]}>
              <Ionicons name="close-circle" size={24} color="#EF4444" />
            </View>
            <Text style={[estilos.valorStat, { color: colors.text }]}>{total - correctas}</Text>
            <Text style={[estilos.labelStat, { color: colors.textSecondary }]}>Errores</Text>
          </View>

          <View style={[estilos.tarjetaStat, { backgroundColor: colors.card }]}>
            <View style={[estilos.iconoStat, { backgroundColor: primaryColor + '15' }]}>
              <Ionicons name="pie-chart" size={24} color={primaryColor} />
            </View>
            <Text style={[estilos.valorStat, { color: colors.text }]}>{porcentajeEfectividad}%</Text>
            <Text style={[estilos.labelStat, { color: colors.textSecondary }]}>Efectividad</Text>
          </View>
        </Animated.View>

        {/* Botones de Acción */}
        <Animated.View style={[estilos.contenedorBotones, { opacity: animOpacidad }]}>
          <TouchableOpacity 
            style={[estilos.btnPrimario, { backgroundColor: primaryColor }]}
            onPress={() => navigation.replace('PantallaPrincipal')}
            activeOpacity={0.8}
          >
            <Text style={estilos.textoBtnPrimario}>Continuar al Inicio</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFF" style={{ marginLeft: 8 }} />
          </TouchableOpacity>

          <TouchableOpacity 
            style={[estilos.btnSecundario, { borderColor: primaryColor }]}
            onPress={() => navigation.replace('PantallaPrincipal', { screen: 'ProgresoTab' })}
            activeOpacity={0.8}
          >
            <Text style={[estilos.textoBtnSecundario, { color: primaryColor }]}>Ver en Mi Progreso</Text>
          </TouchableOpacity>
        </Animated.View>

      </View>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  areaSegura: {
    flex: 1,
  },
  contenedorContenido: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-evenly',
  },
  titulo: {
    fontWeight: '900',
    marginTop: 10,
    letterSpacing: -0.5,
  },
  subtitulo: {
    marginTop: 4,
    fontWeight: '500',
  },
  
  // Tarjeta de puntaje
  tarjetaPuntaje: {
    padding: 30,
    borderRadius: 32,
    alignItems: 'center',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
    marginVertical: 20,
  },
  badgeNivel: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 20,
  },
  textoBadge: {
    fontWeight: '800',
    fontSize: 14,
  },
  filaPuntaje: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 4,
  },
  puntajeGrande: {
    fontSize: 72,
    fontWeight: '900',
    lineHeight: 80,
    letterSpacing: -2,
  },
  puntajeBase: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 12,
    marginLeft: 4,
  },
  labelIcfes: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 30,
  },
  barraFondo: {
    width: '100%',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
  },
  barraRelleno: {
    height: '100%',
    borderRadius: 6,
  },

  // Grid Stats
  gridStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 30,
  },
  tarjetaStat: {
    width: (width - 48 - 24) / 3, // 3 columnas con gap
    paddingVertical: 20,
    borderRadius: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  iconoStat: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  valorStat: {
    fontSize: 22,
    fontWeight: '800',
  },
  labelStat: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },

  // Botones
  contenedorBotones: {
    gap: 16,
  },
  btnPrimario: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  textoBtnPrimario: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  btnSecundario: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    borderRadius: 20,
    borderWidth: 2,
    backgroundColor: 'transparent',
  },
  textoBtnSecundario: {
    fontSize: 16,
    fontWeight: '800',
  }
});
