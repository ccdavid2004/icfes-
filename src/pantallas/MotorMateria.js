import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, Modal, Platform, Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../servicios/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../contextos/ThemeContext';
import BotonesOpciones from '../componentes/BotonesOpciones';
import ImagenZoom from '../componentes/ImagenZoom';
import {
  iniciarIntentoPractica,
  finalizarIntentoEvaluacion,
} from '../servicios/cachePreguntas';

// Mezcla un array aleatoriamente (Fisher-Yates)
const mezclarArray = (array) => {
  const copia = [...array];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
};

// Configuración por materia (colores y nombres para la tabla de Supabase)
const CONFIG_MATERIAS = {
  'Lectura Crítica':   { gradiente: ['#4648d4', '#6366f1'], icono: 'book-outline',    supabaseNombre: 'Lectura Crítica' },
  'Matemáticas':       { gradiente: ['#E84E0F', '#F97316'], icono: 'calculator-outline', supabaseNombre: 'Matemáticas' },
  'Sociales':          { gradiente: ['#059669', '#10B981'], icono: 'earth-outline',    supabaseNombre: 'Sociales' },
  'Ciencias Nat.':     { gradiente: ['#DC2626', '#F87171'], icono: 'flask-outline',    supabaseNombre: 'Ciencias Naturales' },
  'Inglés':            { gradiente: ['#1E40AF', '#2563EB'], icono: 'language-outline', supabaseNombre: 'Inglés' },
};

const TOTAL_PREGUNTAS = 20;
const TIEMPO_MINUTOS = 20; // 20 minutos para 20 preguntas

export default function MotorMateria({ route, navigation }) {
  const { colors, primaryColor, fontSizeScale } = useTheme();

  const materia = route.params?.materia || 'Lectura Crítica';
  const config = CONFIG_MATERIAS[materia] || CONFIG_MATERIAS['Lectura Crítica'];
  const colorMateria = config.gradiente[0];

  const [preguntas, setPreguntas] = useState([]);
  const [intentoId, setIntentoId] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(null);

  // Estados del examen
  const [indiceActual, setIndiceActual] = useState(0);
  const [opcionSeleccionada, setOpcionSeleccionada] = useState(null);
  const [respuestasUsuario, setRespuestasUsuario] = useState({});
  const [examenTerminado, setExamenTerminado] = useState(false);

  // Revisión
  const [modalRevision, setModalRevision] = useState(false);
  const [reporteDetallado, setReporteDetallado] = useState([]);
  const [correctas, setCorrectas] = useState(0);

  // Temporizador
  const [tiempoRestante, setTiempoRestante] = useState(TIEMPO_MINUTOS * 60);

  const inicializarPractica = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const intento = await iniciarIntentoPractica({
        materia: config.supabaseNombre,
        cantidad: TOTAL_PREGUNTAS,
      });
      setIntentoId(intento?.intento_id || null);
      setPreguntas(Array.isArray(intento?.preguntas) ? intento.preguntas : []);
    } catch (error) {
      console.log('Error iniciando práctica:', error.message);
      setErrorCarga(error?.message || 'No se pudo cargar la práctica.');
      setPreguntas([]);
    } finally {
      setCargando(false);
    }
  }, [config.supabaseNombre]);

  useEffect(() => {
    inicializarPractica();
  }, [inicializarPractica]);

  useEffect(() => {
    if (cargando || examenTerminado || preguntas.length === 0) return;

    if (tiempoRestante <= 0) {
      finalizarPractica();
      return;
    }

    const timer = setInterval(() => {
      setTiempoRestante((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [tiempoRestante, cargando, examenTerminado, preguntas.length]);



  const formatearTiempo = (segundos) => {
    const mins = Math.floor(segundos / 60);
    const segs = segundos % 60;
    return `${mins}:${segs < 10 ? '0' : ''}${segs}`;
  };

  const seleccionarOpcion = useCallback((letra) => {
    setOpcionSeleccionada(letra);
    // Guardar inmediatamente en respuestasUsuario para no perderlo al retroceder
    setRespuestasUsuario(prev => ({
      ...prev,
      [preguntas[indiceActual].id]: letra
    }));
  }, [preguntas, indiceActual]);

  const retrocederPregunta = () => {
    if (indiceActual > 0) {
      const nuevoIndice = indiceActual - 1;
      setIndiceActual(nuevoIndice);
      // Restaurar la opción de la pregunta anterior si ya estaba marcada
      setOpcionSeleccionada(respuestasUsuario[preguntas[nuevoIndice].id] || null);
    }
  };

  const avanzarPregunta = () => {
    if (indiceActual === preguntas.length - 1) {
      finalizarPractica(respuestasUsuario);
      return;
    }
    
    // Avanzamos a la siguiente
    const nuevoIndice = indiceActual + 1;
    setIndiceActual(nuevoIndice);
    // Restaurar la opción de la siguiente pregunta si ya la había marcado antes
    setOpcionSeleccionada(respuestasUsuario[preguntas[nuevoIndice].id] || null);
  };

  const finalizarPractica = async (respuestasFinales = respuestasUsuario) => {
    if (examenTerminado || !intentoId) return;
    setExamenTerminado(true);
    setCargando(true);

    let aciertos = 0;
    let puntajeCalculado = 0;
    let total = preguntas.length;

    try {
      const resultado = await finalizarIntentoEvaluacion({
        intentoId,
        respuestas: respuestasFinales,
      });
      aciertos = resultado?.correctas ?? 0;
      puntajeCalculado = resultado?.puntaje_icfes ?? 0;
      total = resultado?.total_preguntas ?? preguntas.length;
      setCorrectas(aciertos);
      setReporteDetallado(Array.isArray(resultado?.detalle_respuestas) ? resultado.detalle_respuestas : []);
    } catch (error) {
      console.log('Error finalizando práctica en servidor:', error.message);
      alert('Error al guardar práctica en servidor: ' + error.message);
    }

    setCargando(false);

    navigation.replace('PantallaResultados', {
      puntajeIcfes: puntajeCalculado,
      correctas: aciertos,
      total,
      tipo: materia
    });
  };

  // ─── PANTALLA DE CARGA ───
  if (cargando) {
    return (
      <View style={[estilos.pantallaCentrada, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colorMateria} />
        <Text style={{ marginTop: 12, color: colors.textSecondary, fontSize: 14 * fontSizeScale }}>
          Preparando práctica de {materia}...
        </Text>
      </View>
    );
  }

  // ─── ERROR DE CARGA ───
  if (errorCarga) {
    return (
      <View style={[estilos.pantallaCentrada, { backgroundColor: colors.background }]}>
        <View style={[estilos.iconoVacio, { backgroundColor: colorMateria + '15' }]}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
        </View>
        <Text style={[estilos.tituloVacio, { color: colors.text, fontSize: 22 * fontSizeScale }]}>
          No se pudo iniciar la práctica
        </Text>
        <Text style={[estilos.textoVacio, { color: colors.textSecondary, fontSize: 15 * fontSizeScale }]}>
          {errorCarga}
        </Text>
        <TouchableOpacity 
          onPress={inicializarPractica} 
          style={[estilos.btnVolverVacio, { backgroundColor: colorMateria, marginBottom: 12 }]}
        >
          <Ionicons name="refresh" size={18} color="#FFF" />
          <Text style={[estilos.textoBtnVolverVacio, { fontSize: 15 * fontSizeScale }]}>Reintentar</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          onPress={() => navigation.goBack()} 
          style={{ paddingVertical: 8 }}
        >
          <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 14 * fontSizeScale }}>Volver</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── SIN PREGUNTAS ───
  if (preguntas.length === 0) {
    return (
      <View style={[estilos.pantallaCentrada, { backgroundColor: colors.background }]}>
        <View style={[estilos.iconoVacio, { backgroundColor: colorMateria + '15' }]}>
          <Ionicons name={config.icono} size={48} color={colorMateria} />
        </View>
        <Text style={[estilos.tituloVacio, { color: colors.text, fontSize: 22 * fontSizeScale }]}>
          Próximamente
        </Text>
        <Text style={[estilos.textoVacio, { color: colors.textSecondary, fontSize: 15 * fontSizeScale }]}>
          Aún no hay preguntas de {materia} en la base de datos. Pronto las agregaremos.
        </Text>
        <TouchableOpacity 
          onPress={() => navigation.goBack()} 
          style={[estilos.btnVolverVacio, { backgroundColor: colorMateria }]}
        >
          <Ionicons name="arrow-back" size={18} color="#FFF" />
          <Text style={[estilos.textoBtnVolverVacio, { fontSize: 15 * fontSizeScale }]}>Volver al Inicio</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── PANTALLA DEL EXAMEN ACTIVO ───
  const preguntaActiva = preguntas[indiceActual];

  return (
    <SafeAreaView style={[estilos.areaSegura, { backgroundColor: colors.background }]} edges={['top']}>
      {/* BARRA SUPERIOR */}
      <View style={[estilos.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={estilos.btnSalir}>
          <Ionicons name="close" size={24} color={colors.iconSecondary} />
        </TouchableOpacity>
        
        <View style={estilos.infoCentro}>
          <Text style={[estilos.textoContador, { color: colors.textSecondary, fontSize: 13 * fontSizeScale }]}>
            Pregunta {indiceActual + 1} de {preguntas.length}
          </Text>
          <View style={[estilos.barraProgresoFondo, { backgroundColor: colors.border }]}>
            <View style={[estilos.barraProgresoRelleno, { backgroundColor: colorMateria, width: `${((indiceActual + 1) / preguntas.length) * 100}%` }]} />
          </View>
        </View>

        <View style={[estilos.cajaTiempo, { backgroundColor: colorMateria + '15' }]}>
          <Ionicons name="time-outline" size={18} color={tiempoRestante < 60 ? '#EF4444' : colorMateria} />
          <Text style={[estilos.textoTiempo, { color: tiempoRestante < 60 ? '#EF4444' : colorMateria }]}>
            {formatearTiempo(tiempoRestante)}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={estilos.contenedorScroll}>
        {/* BADGE DE MATERIA */}
        <View style={[estilos.badgeMateria, { backgroundColor: colorMateria + '15' }]}>
          <Text style={[estilos.textoBadge, { color: colorMateria, fontSize: 12 * fontSizeScale }]}>{materia}</Text>
        </View>

        {/* TEXTO DE LA PREGUNTA */}
        <Text style={[estilos.textoPregunta, { color: colors.text, fontSize: 20 * fontSizeScale }]}>{preguntaActiva.texto_pregunta}</Text>

        {/* IMAGEN DE LA PREGUNTA CON ZOOM */}
        {preguntaActiva.imagen_url ? (
          <ImagenZoom
            uri={preguntaActiva.imagen_url}
            style={{ width: '100%', height: 220, marginBottom: 20, borderRadius: 12 }}
          />
        ) : null}

        {/* OPCIONES DINÁMICAS */}
        <BotonesOpciones
          pregunta={preguntaActiva}
          opcionSeleccionada={opcionSeleccionada}
          onSeleccionar={seleccionarOpcion}
          colors={colors}
          colorPrimario={colorMateria}
        />
      </ScrollView>

      {/* FOOTER - BOTONES ANTERIOR / SIGUIENTE */}
      <View style={[estilos.footer, { backgroundColor: colors.card, borderTopColor: colors.border, flexDirection: 'row', gap: 12 }]}>
        {indiceActual > 0 && (
          <TouchableOpacity 
            style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 16, justifyContent: 'center', alignItems: 'center' }}
            onPress={retrocederPregunta}
          >
            <Text style={{ color: colors.textSecondary, fontWeight: '800', fontSize: 16 * fontSizeScale }}>Anterior</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity 
          style={[estilos.btnSiguiente, !opcionSeleccionada && estilos.btnSiguienteDeshabilitado, { flex: 2 }]}
          onPress={avanzarPregunta}
          disabled={!opcionSeleccionada}
        >
          <LinearGradient
            colors={opcionSeleccionada ? config.gradiente : [colors.border, colors.border]}
            style={estilos.gradienteSiguiente}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          >
            <Text style={[estilos.textoSiguiente, { color: opcionSeleccionada ? '#FFF' : colors.iconSecondary, fontSize: 16 * fontSizeScale }]}>
              {indiceActual === preguntas.length - 1 ? 'Finalizar Práctica' : 'Siguiente'}
            </Text>
            {opcionSeleccionada && <Ionicons name="arrow-forward" size={20} color="#FFF" style={{ marginLeft: 8 }} />}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  areaSegura: { flex: 1 },
  pantallaCentrada: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  contenedorScroll: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40 },

  // Pantalla vacía
  iconoVacio: { width: 96, height: 96, borderRadius: 32, justifyContent: 'center', alignItems: 'center', marginBottom: 24 },
  tituloVacio: { fontWeight: '900', marginBottom: 8 },
  textoVacio: { textAlign: 'center', lineHeight: 22, marginBottom: 32, paddingHorizontal: 20 },
  btnVolverVacio: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 16, gap: 8 },
  textoBtnVolverVacio: { color: '#FFF', fontWeight: '700' },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 15, borderBottomWidth: 1 },
  btnSalir: { padding: 5 },
  infoCentro: { flex: 1, alignItems: 'center', paddingHorizontal: 15 },
  textoContador: { fontWeight: '700', marginBottom: 6 },
  barraProgresoFondo: { width: '100%', height: 6, borderRadius: 3, overflow: 'hidden' },
  barraProgresoRelleno: { height: '100%', borderRadius: 3 },
  cajaTiempo: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  textoTiempo: { marginLeft: 4, fontWeight: '800', fontSize: 13 },

  // Pregunta
  badgeMateria: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginBottom: 16 },
  textoBadge: { fontWeight: '800' },
  textoPregunta: { fontWeight: '700', lineHeight: 30, marginBottom: 30 },

  // Opciones
  contenedorOpciones: { gap: 16 },
  botonOpcion: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 20, borderWidth: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6, elevation: 2 },
  circuloLetra: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  textoLetra: { fontSize: 16, fontWeight: '800' },
  textoOpcion: { flex: 1, fontSize: 16, lineHeight: 24 },

  // Footer
  footer: { padding: 20, borderTopWidth: 1 },
  btnSiguiente: { borderRadius: 16, overflow: 'hidden' },
  btnSiguienteDeshabilitado: { opacity: 0.7 },
  gradienteSiguiente: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 18 },
  textoSiguiente: { fontWeight: '800' },

  // Resultados
  contenedorResultado: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 50 },
  tarjetaResultado: { borderRadius: 28, padding: 28, marginBottom: 24, overflow: 'hidden', alignItems: 'center', elevation: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 20 },
  circuloDecor1: { position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.06)', top: -60, right: -40 },
  circuloDecor2: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.08)', bottom: -20, left: -20 },
  emojiResultado: { fontSize: 56, marginBottom: 12 },
  tituloResultado: { fontSize: 26, fontWeight: '900', color: '#FFF', marginBottom: 4 },
  subtituloResultado: { fontSize: 15, color: 'rgba(255,255,255,0.8)', fontWeight: '600', marginBottom: 24 },
  filaPuntaje: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 16 },
  numeroPuntaje: { fontSize: 56, fontWeight: '900', color: '#FFF', lineHeight: 60 },
  separadorPuntaje: { fontSize: 24, color: 'rgba(255,255,255,0.6)', marginHorizontal: 4, marginBottom: 8 },
  totalPuntaje: { fontSize: 24, color: 'rgba(255,255,255,0.6)', fontWeight: '600', marginBottom: 8 },
  barraResultado: { width: '100%', height: 8, backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
  barraRellenoResultado: { height: '100%', backgroundColor: '#FFF', borderRadius: 4 },
  textoPorcentaje: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '700' },

  filaAcciones: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  btnAccion: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16, borderRadius: 18, borderWidth: 1, gap: 8 },
  textoAccion: { fontWeight: '700' },

  cajaMensaje: { flexDirection: 'row', padding: 16, borderRadius: 18, borderWidth: 1, gap: 12, alignItems: 'flex-start' },
  textoMensaje: { flex: 1, fontWeight: '600', lineHeight: 22 },

  // Modal revisión
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1 },
  modalTitulo: { fontWeight: '800' },
  btnCerrarModal: { padding: 6, borderRadius: 20 },
  resumenRevision: { padding: 16, borderRadius: 16, marginBottom: 20, alignItems: 'center' },
  textoResumenRevision: { color: '#FFF', fontSize: 18, fontWeight: '800' },
  tarjetaRevision: { padding: 16, borderRadius: 16, marginBottom: 16, borderWidth: 1, borderLeftWidth: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 },
  headerRevision: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  numeroPregRevision: { width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  textoNumeroRevision: { fontWeight: '800', fontSize: 14 },
  preguntaRevision: { fontWeight: '700', marginBottom: 12, lineHeight: 22 },
  textoRespuesta: { fontSize: 14, marginBottom: 4 },
  cajaJustificacion: { flexDirection: 'row', padding: 12, borderRadius: 12, marginTop: 10, gap: 8 },
  textoJustificacion: { flex: 1, lineHeight: 18 },
});
