import { supabase } from './supabase';

/**
 * Servicio de evaluación segura conectado a RPCs en PostgreSQL.
 * No descarga ni almacena respuesta_correcta ni justificacion anticipadamente.
 */

export const iniciarIntentoSimulacro = async ({ cantidad = 5, nivel = 'Fácil' } = {}) => {
  const { data, error } = await supabase.rpc('iniciar_intento_evaluacion', {
    p_tipo: 'simulacro',
    p_materia: null,
    p_cantidad: cantidad,
    p_nivel: nivel,
  });
  if (error) throw error;
  return data;
};

export const iniciarIntentoPractica = async ({ materia, cantidad = 20 }) => {
  const { data, error } = await supabase.rpc('iniciar_intento_evaluacion', {
    p_tipo: 'practica',
    p_materia: materia,
    p_cantidad: cantidad,
    p_nivel: null,
  });
  if (error) throw error;
  return data;
};

export const verificarRespuestaPractica = async ({ intentoId, preguntaId, opcion }) => {
  const { data, error } = await supabase.rpc('verificar_respuesta_practica', {
    p_intento_id: intentoId,
    p_pregunta_id: preguntaId,
    p_opcion: opcion,
  });
  if (error) throw error;
  return data;
};

export const finalizarIntentoEvaluacion = async ({ intentoId, respuestas = {} }) => {
  const { data, error } = await supabase.rpc('finalizar_intento_evaluacion', {
    p_intento_id: intentoId,
    p_respuestas: respuestas,
  });
  if (error) throw error;
  return data;
};

// Compatibilidad sin caché local de respuestas correctas
export const precargarPreguntasSimulacro = () => null;
export const limpiarCachePreguntas = () => {};
