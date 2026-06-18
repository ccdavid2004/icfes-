import { supabase } from './supabase';

// Caché en memoria para las preguntas
let cacheSimulacroGlobal = null;
let promesaCargaSimulacro = null;

/**
 * Llama a esta función cuando el usuario entre a la pantalla principal
 * o a la pantalla de selección de simulacro para que empiece a descargar
 * silenciosamente en segundo plano.
 */
export const precargarPreguntasSimulacro = () => {
  // Si ya se cargaron o ya hay una carga en proceso, no hacemos nada
  if (cacheSimulacroGlobal || promesaCargaSimulacro) return promesaCargaSimulacro;

  // Traemos un pool gigante de preguntas (ej. 1000) para cubrir cualquier simulacro
  promesaCargaSimulacro = supabase
    .from('preguntas')
    .select('*')
    .limit(1000)
    .then(({ data, error }) => {
      if (!error && data) {
        cacheSimulacroGlobal = data;
      }
      return data;
    })
    .catch((err) => {
      console.log('Error precargando:', err);
      return null;
    });

  return promesaCargaSimulacro;
};

/**
 * Llama a esta función dentro de MotorSimulacro.
 * Si ya estaban en caché, las devuelve al instante (0 segundos).
 * Si estaban a mitad de carga, espera a que terminen.
 * Si nunca se llamaron, las descarga.
 */
export const obtenerPreguntasSimulacro = async () => {
  if (cacheSimulacroGlobal) return cacheSimulacroGlobal;
  if (promesaCargaSimulacro) return await promesaCargaSimulacro;
  
  return await precargarPreguntasSimulacro();
};

/**
 * Opcional: Limpiar caché si alguna vez se necesita forzar una recarga
 */
export const limpiarCachePreguntas = () => {
  cacheSimulacroGlobal = null;
  promesaCargaSimulacro = null;
};

export const obtenerPreguntasPorMateria = async (materia) => {
  const todasLasPreguntas = await obtenerPreguntasSimulacro();
  if (!todasLasPreguntas) return null;
  return todasLasPreguntas.filter(p => p.materia === materia);
};

/**
 * Devuelve las preguntas de forma SÍNCRONA (para que la pantalla cargue en 0ms sin parpadeos)
 * Se usa para inicializar el estado (useState) directamente con los datos.
 */
export const obtenerPreguntasSimulacroSincrono = () => {
  return cacheSimulacroGlobal || [];
};

export const obtenerPreguntasMateriaSincrono = (materia) => {
  if (!cacheSimulacroGlobal) return [];
  return cacheSimulacroGlobal.filter(p => p.materia === materia);
};
