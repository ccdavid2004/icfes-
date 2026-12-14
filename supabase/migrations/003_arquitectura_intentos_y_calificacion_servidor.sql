-- =============================================================================
-- Migración 003: Arquitectura de intentos y calificación desde el servidor
-- RPCs SECURITY DEFINER con search_path seguro, auth.uid() y bloqueo FOR UPDATE.
-- =============================================================================

BEGIN;

-- Asegurar columnas de trazabilidad antes de crear RPCs (compatible con Fase 1 Aditiva sin 002)
ALTER TABLE public.resultados_simulacros
    ADD COLUMN IF NOT EXISTS validado_servidor boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS intento_id uuid;

ALTER TABLE public.resultados_practicas
    ADD COLUMN IF NOT EXISTS validado_servidor boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS intento_id uuid;

CREATE TABLE IF NOT EXISTS public.intentos_evaluacion (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    usuario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tipo text NOT NULL CHECK (tipo IN ('simulacro', 'practica')),
    materia text,
    nivel text DEFAULT 'Fácil'::text,
    preguntas_asignadas uuid[] NOT NULL,
    respuestas_enviadas jsonb NOT NULL DEFAULT '{}'::jsonb,
    estado text NOT NULL DEFAULT 'en_progreso'::text CHECK (estado IN ('en_progreso', 'finalizado')),
    creado_en timestamp with time zone NOT NULL DEFAULT now(),
    finalizado_en timestamp with time zone,
    resultado_id uuid
);

ALTER TABLE public.intentos_evaluacion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.intentos_evaluacion FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.intentos_evaluacion TO authenticated;

DROP POLICY IF EXISTS "intentos_select_propio" ON public.intentos_evaluacion;
CREATE POLICY "intentos_select_propio"
    ON public.intentos_evaluacion FOR SELECT TO authenticated
    USING (auth.uid() = usuario_id);

-- -----------------------------------------------------------------------------
-- RPC 1: Iniciar intento de simulacro o práctica (NO devuelve respuestas ni justificaciones)
-- -----------------------------------------------------------------------------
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
    IF v_cantidad < 1 OR v_cantidad > 100 THEN
        RAISE EXCEPTION 'Cantidad de preguntas fuera de rango (1..100).';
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
        WHERE (p_tipo = 'simulacro' OR q.materia = p_materia)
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

-- -----------------------------------------------------------------------------
-- RPC 2: Verificar una respuesta individual en modo práctica (retroalimentación controlada)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verificar_respuesta_practica(
    p_intento_id uuid,
    p_pregunta_id uuid,
    p_opcion text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid uuid;
    v_intento public.intentos_evaluacion%ROWTYPE;
    v_preg public.preguntas%ROWTYPE;
    v_letra text;
    v_texto_opcion text;
    v_es_correcta boolean := false;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado.';
    END IF;

    SELECT * INTO v_intento
    FROM public.intentos_evaluacion
    WHERE id = p_intento_id
    FOR UPDATE;

    IF NOT FOUND OR v_intento.usuario_id <> v_uid THEN
        RAISE EXCEPTION 'Intento no encontrado o no autorizado.';
    END IF;

    IF v_intento.tipo <> 'practica' THEN
        RAISE EXCEPTION 'La verificación inmediata solo está permitida en modo práctica.';
    END IF;

    IF v_intento.estado <> 'en_progreso' THEN
        RAISE EXCEPTION 'Este intento ya fue finalizado.';
    END IF;

    IF NOT (p_pregunta_id = ANY(v_intento.preguntas_asignadas)) THEN
        RAISE EXCEPTION 'La pregunta no pertenece a este intento.';
    END IF;

    v_letra := upper(btrim(COALESCE(p_opcion, '')));
    IF v_letra NOT IN ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H') THEN
        RAISE EXCEPTION 'Opción de respuesta inválida.';
    END IF;

    SELECT * INTO v_preg FROM public.preguntas WHERE id = p_pregunta_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pregunta inexistente.';
    END IF;

    v_texto_opcion := CASE v_letra
        WHEN 'A' THEN v_preg.opcion_a
        WHEN 'B' THEN v_preg.opcion_b
        WHEN 'C' THEN v_preg.opcion_c
        WHEN 'D' THEN v_preg.opcion_d
        WHEN 'E' THEN v_preg.opcion_e
        WHEN 'F' THEN v_preg.opcion_f
        WHEN 'G' THEN v_preg.opcion_g
        WHEN 'H' THEN v_preg.opcion_h
        ELSE ''
    END;

    v_es_correcta := (v_letra = upper(btrim(COALESCE(v_preg.respuesta_correcta, ''))))
        OR (btrim(COALESCE(v_texto_opcion, '')) <> '' AND lower(btrim(v_texto_opcion)) = lower(btrim(COALESCE(v_preg.respuesta_correcta, ''))));

    UPDATE public.intentos_evaluacion
    SET respuestas_enviadas = respuestas_enviadas || jsonb_build_object(p_pregunta_id::text, v_letra)
    WHERE id = p_intento_id;

    RETURN jsonb_build_object(
        'es_correcta', v_es_correcta,
        'respuesta_correcta', v_preg.respuesta_correcta,
        'justificacion', v_preg.justificacion
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_respuesta_practica(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verificar_respuesta_practica(uuid, uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- RPC 3: Finalizar y calificar intento en el servidor (idempotente con FOR UPDATE)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalizar_intento_evaluacion(
    p_intento_id uuid,
    p_respuestas jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid uuid;
    v_intento public.intentos_evaluacion%ROWTYPE;
    v_qid uuid;
    v_preg public.preguntas%ROWTYPE;
    v_sel_raw text;
    v_letra text;
    v_texto_opcion text;
    v_es_correcta boolean;
    v_correctas integer := 0;
    v_total integer := 0;
    v_puntaje_icfes integer := 0;
    v_detalle jsonb := '[]'::jsonb;
    v_respuestas_limpias jsonb := '{}'::jsonb;
    v_resultado_id uuid;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado.';
    END IF;

    SELECT * INTO v_intento
    FROM public.intentos_evaluacion
    WHERE id = p_intento_id
    FOR UPDATE;

    IF NOT FOUND OR v_intento.usuario_id <> v_uid THEN
        RAISE EXCEPTION 'Intento no encontrado o no autorizado.';
    END IF;

    IF v_intento.estado <> 'en_progreso' THEN
        RAISE EXCEPTION 'Este intento ya fue finalizado anteriormente.';
    END IF;

    v_total := COALESCE(array_length(v_intento.preguntas_asignadas, 1), 0);
    IF v_total = 0 THEN
        RAISE EXCEPTION 'Intento sin preguntas asignadas.';
    END IF;

    -- Iterar exclusivamente sobre preguntas_asignadas en orden original
    FOREACH v_qid IN ARRAY v_intento.preguntas_asignadas
    LOOP
        SELECT * INTO v_preg FROM public.preguntas WHERE id = v_qid;
        v_sel_raw := COALESCE(
            p_respuestas ->> v_qid::text,
            v_intento.respuestas_enviadas ->> v_qid::text,
            'Ninguna'
        );
        v_letra := upper(btrim(v_sel_raw));
        IF v_letra NOT IN ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H') THEN
            v_sel_raw := 'Ninguna';
            v_es_correcta := false;
        ELSE
            v_respuestas_limpias := v_respuestas_limpias || jsonb_build_object(v_qid::text, v_letra);
            v_texto_opcion := CASE v_letra
                WHEN 'A' THEN v_preg.opcion_a
                WHEN 'B' THEN v_preg.opcion_b
                WHEN 'C' THEN v_preg.opcion_c
                WHEN 'D' THEN v_preg.opcion_d
                WHEN 'E' THEN v_preg.opcion_e
                WHEN 'F' THEN v_preg.opcion_f
                WHEN 'G' THEN v_preg.opcion_g
                WHEN 'H' THEN v_preg.opcion_h
                ELSE ''
            END;
            v_es_correcta := (v_letra = upper(btrim(COALESCE(v_preg.respuesta_correcta, ''))))
                OR (btrim(COALESCE(v_texto_opcion, '')) <> '' AND lower(btrim(v_texto_opcion)) = lower(btrim(COALESCE(v_preg.respuesta_correcta, ''))));
            v_sel_raw := v_letra;
        END IF;

        IF v_es_correcta THEN
            v_correctas := v_correctas + 1;
        END IF;

        v_detalle := v_detalle || jsonb_build_array(jsonb_build_object(
            'pregunta', v_preg.texto_pregunta,
            'materia', v_preg.materia,
            'correcta', v_preg.respuesta_correcta,
            'seleccionada', v_sel_raw,
            'justificacion', v_preg.justificacion
        ));
    END LOOP;

    v_puntaje_icfes := round((v_correctas::numeric / v_total::numeric) * 500)::integer;

    IF v_intento.tipo = 'simulacro' THEN
        INSERT INTO public.resultados_simulacros (
            usuario_id,
            puntaje_icfes,
            correctas,
            total_preguntas,
            detalle_respuestas,
            nivel,
            validado_servidor,
            intento_id
        )
        VALUES (
            v_uid,
            v_puntaje_icfes,
            v_correctas,
            v_total,
            v_detalle,
            COALESCE(v_intento.nivel, 'Fácil'),
            true,
            p_intento_id
        )
        RETURNING id INTO v_resultado_id;
    ELSE
        INSERT INTO public.resultados_practicas (
            usuario_id,
            materia,
            correctas,
            total_preguntas,
            detalle_respuestas,
            validado_servidor,
            intento_id
        )
        VALUES (
            v_uid,
            v_intento.materia,
            v_correctas,
            v_total,
            v_detalle,
            true,
            p_intento_id
        )
        RETURNING id INTO v_resultado_id;
    END IF;

    UPDATE public.intentos_evaluacion
    SET
        estado = 'finalizado',
        finalizado_en = now(),
        respuestas_enviadas = v_respuestas_limpias,
        resultado_id = v_resultado_id
    WHERE id = p_intento_id;

    RETURN jsonb_build_object(
        'resultado_id', v_resultado_id,
        'puntaje_icfes', v_puntaje_icfes,
        'correctas', v_correctas,
        'total_preguntas', v_total,
        'detalle_respuestas', v_detalle
    );
END;
$$;

REVOKE ALL ON FUNCTION public.finalizar_intento_evaluacion(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalizar_intento_evaluacion(uuid, jsonb) TO authenticated;

COMMIT;
