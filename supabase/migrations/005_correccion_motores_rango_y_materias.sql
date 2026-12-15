-- =============================================================================
-- Migración 005: Corrección de motores de evaluación (rango 1..300 y alias de materias)
-- Independiente, idempotente y compatible con Fase 1 Aditiva (sin aplicar 002).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.iniciar_intento_evaluacion(
    p_tipo text,
    p_materia text DEFAULT NULL,
    p_cantidad integer DEFAULT 20,
    p_nivel text DEFAULT 'Fácil'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid uuid;
    v_cantidad integer;
    v_ids uuid[];
    v_preguntas jsonb;
    v_intento_id uuid;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado.';
    END IF;

    IF p_tipo NOT IN ('simulacro', 'practica') THEN
        RAISE EXCEPTION 'Tipo de evaluación inválido.';
    END IF;

    v_cantidad := COALESCE(p_cantidad, 20);
    IF v_cantidad < 1 OR v_cantidad > 300 THEN
        RAISE EXCEPTION 'Cantidad de preguntas fuera de rango (1..300).';
    END IF;

    IF p_tipo = 'practica' AND (p_materia IS NULL OR btrim(p_materia) = '') THEN
        RAISE EXCEPTION 'La materia es obligatoria para modo práctica.';
    END IF;

    WITH seleccionadas AS (
        SELECT
            q.id,
            q.materia,
            q.texto_pregunta,
            q.opcion_a,
            q.opcion_b,
            q.opcion_c,
            q.opcion_d,
            q.opcion_e,
            q.opcion_f,
            q.opcion_g,
            q.opcion_h,
            q.nivel_dificultad,
            q.imagen_url,
            q.tipo_pregunta
        FROM public.preguntas q
        WHERE (
            p_tipo = 'simulacro'
            OR q.materia = p_materia
            OR (
                p_materia IN ('Sociales', 'Sociales y Ciudadanas')
                AND q.materia IN ('Sociales', 'Sociales y Ciudadanas')
            )
            OR (
                p_materia IN ('Ciencias Nat.', 'Ciencias Naturales')
                AND q.materia IN ('Ciencias Nat.', 'Ciencias Naturales')
            )
        )
        ORDER BY random()
        LIMIT v_cantidad
    )
    SELECT
        COALESCE(array_agg(s.id), ARRAY[]::uuid[]),
        COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
    INTO v_ids, v_preguntas
    FROM seleccionadas s;

    IF array_length(v_ids, 1) IS NULL OR array_length(v_ids, 1) = 0 THEN
        RAISE EXCEPTION 'No hay preguntas disponibles para la selección solicitada.';
    END IF;

    INSERT INTO public.intentos_evaluacion (
        usuario_id,
        tipo,
        materia,
        nivel,
        preguntas_asignadas
    )
    VALUES (
        v_uid,
        p_tipo,
        CASE WHEN p_tipo = 'practica' THEN p_materia ELSE NULL END,
        COALESCE(p_nivel, 'Fácil'),
        v_ids
    )
    RETURNING id INTO v_intento_id;

    RETURN jsonb_build_object(
        'intento_id', v_intento_id,
        'preguntas', v_preguntas
    );
END;
$$;

REVOKE ALL ON FUNCTION public.iniciar_intento_evaluacion(text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iniciar_intento_evaluacion(text, text, integer, text) TO authenticated;

COMMIT;
