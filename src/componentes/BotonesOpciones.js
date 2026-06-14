import React, { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

/**
 * BotonesOpciones
 * Componente reutilizable que dibuja los botones de respuesta
 * según el tipo de pregunta recibido desde Supabase.
 *
 * Props:
 *  - pregunta: objeto completo de la pregunta activa
 *  - opcionSeleccionada: string con la letra actualmente seleccionada (o null)
 *  - onSeleccionar: función que recibe la letra seleccionada
 *  - colors: (opcional) objeto de colores del tema (para modo oscuro)
 *  - colorPrimario: (opcional) color primario de la materia
 */
const BotonesOpciones = memo(function BotonesOpciones({ pregunta, opcionSeleccionada, onSeleccionar, colors, colorPrimario }) {
  // Colores con fallback a los valores por defecto (modo claro)
  const colorFondo = colors?.card || '#FFF';
  const colorBorde = colors?.border || '#F1F5F9';
  const colorTexto = colors?.text || '#0F172A';
  const colorTextoSec = colors?.textSecondary || '#475569';
  const colorCirculo = colors?.background || '#F1F5F9';
  const colorActivo = colorPrimario || '#4648d4';
  if (!pregunta) return null;

  const tipo = (pregunta.tipo_pregunta || '').toLowerCase().trim();

  // Construir la lista de opciones completa (A hasta H)
  const todasLasOpciones = [
    { letra: 'A', texto: pregunta.opcion_a },
    { letra: 'B', texto: pregunta.opcion_b },
    { letra: 'C', texto: pregunta.opcion_c },
    { letra: 'D', texto: pregunta.opcion_d },
    { letra: 'E', texto: pregunta.opcion_e },
    { letra: 'F', texto: pregunta.opcion_f },
    { letra: 'G', texto: pregunta.opcion_g },
    { letra: 'H', texto: pregunta.opcion_h },
  ];

  // Determinar cuántas opciones mostrar según tipo_pregunta
  let opciones;
  if (tipo === 'ingles_parte1') {
    opciones = todasLasOpciones.slice(0, 8); // A - H
  } else if (
    tipo === 'ingles_parte2' ||
    tipo === 'ingles_parte3' ||
    tipo === 'ingles_parte4'
  ) {
    opciones = todasLasOpciones.slice(0, 3); // A - C
  } else {
    // 'estandar', vacío, o cualquier otro valor → 4 opciones
    opciones = todasLasOpciones.slice(0, 4); // A - D
  }

  // Regla de seguridad: filtrar opciones con texto vacío o nulo
  opciones = opciones.filter(
    (opc) => opc.texto !== null && opc.texto !== undefined && String(opc.texto).trim() !== ''
  );

  // ingles_parte1 se dibuja en dos columnas
  const usarDosColumnas = tipo === 'ingles_parte1';

  if (usarDosColumnas) {
    // Dividir en dos columnas: [0,2,4,6] y [1,3,5,7]
    const columnaIzq = opciones.filter((_, i) => i % 2 === 0);
    const columnaDer = opciones.filter((_, i) => i % 2 !== 0);

    return (
      <View style={estilos.contenedorDosColumnas}>
        <View style={estilos.columna}>
          {columnaIzq.map((opc) => (
            <BotonOpcion
              key={opc.letra}
              opc={opc}
              esSeleccionada={opcionSeleccionada === opc.letra}
              onPress={() => onSeleccionar(opc.letra)}
              colorFondo={colorFondo}
              colorBorde={colorBorde}
              colorTexto={colorTexto}
              colorTextoSec={colorTextoSec}
              colorCirculo={colorCirculo}
              colorActivo={colorActivo}
            />
          ))}
        </View>
        <View style={estilos.columna}>
          {columnaDer.map((opc) => (
            <BotonOpcion
              key={opc.letra}
              opc={opc}
              esSeleccionada={opcionSeleccionada === opc.letra}
              onPress={() => onSeleccionar(opc.letra)}
              colorFondo={colorFondo}
              colorBorde={colorBorde}
              colorTexto={colorTexto}
              colorTextoSec={colorTextoSec}
              colorCirculo={colorCirculo}
              colorActivo={colorActivo}
            />
          ))}
        </View>
      </View>
    );
  }

  // Diseño de columna única (estándar, inglés parte 2/3/4)
  return (
    <View style={estilos.contenedorUnaColumna}>
      {opciones.map((opc) => (
        <BotonOpcion
          key={opc.letra}
          opc={opc}
          esSeleccionada={opcionSeleccionada === opc.letra}
          onPress={() => onSeleccionar(opc.letra)}
          colorFondo={colorFondo}
          colorBorde={colorBorde}
          colorTexto={colorTexto}
          colorTextoSec={colorTextoSec}
          colorCirculo={colorCirculo}
          colorActivo={colorActivo}
        />
      ))}
    </View>
  );
});

export default BotonesOpciones;

// Sub-componente reutilizable para un botón individual
function BotonOpcion({ opc, esSeleccionada, onPress, colorFondo, colorBorde, colorTexto, colorTextoSec, colorCirculo, colorActivo }) {
  return (
    <TouchableOpacity
      style={[
        estilos.botonOpcion,
        {
          backgroundColor: esSeleccionada ? colorActivo + '18' : colorFondo,
          borderColor: esSeleccionada ? colorActivo : colorBorde,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[
        estilos.circuloLetra,
        { backgroundColor: esSeleccionada ? colorActivo : colorCirculo },
      ]}>
        <Text style={[estilos.textoLetra, { color: esSeleccionada ? '#FFF' : colorTextoSec }]}>
          {opc.letra}
        </Text>
      </View>
      <Text style={[
        estilos.textoOpcion,
        { color: esSeleccionada ? colorTexto : colorTextoSec, fontWeight: esSeleccionada ? '700' : '500' },
      ]}>
        {opc.texto}
      </Text>
    </TouchableOpacity>
  );
}

const estilos = StyleSheet.create({
  // Contenedores
  contenedorUnaColumna: {
    gap: 16,
  },
  contenedorDosColumnas: {
    flexDirection: 'row',
    gap: 12,
  },
  columna: {
    flex: 1,
    gap: 12,
  },

  // Botón (colores base sobrescritos por props inline)
  botonOpcion: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 20,
    borderWidth: 2,
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },

  // Círculo de letra (color sobrescrito por props inline)
  circuloLetra: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  textoLetra: {
    fontSize: 15,
    fontWeight: '800',
  },

  // Texto de la opción (color sobrescrito por props inline)
  textoOpcion: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
  },
});
