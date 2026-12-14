-- =============================================================================
-- Migración 004: Trigger seguro de perfil en auth.users e inmutabilidad práctica
-- Preserva los 6 usuarios históricos y evita perfiles duplicados/huérfanos
-- cuando Supabase requiere confirmación de correo electrónico.
-- =============================================================================

BEGIN;

-- 1. Trigger automático en auth.users para crear perfil en public.usuarios
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
    INSERT INTO public.usuarios (id, nombre, apellido, correo)
    VALUES (
        NEW.id,
        NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'nombre', '')), ''),
        NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'apellido', '')), ''),
        NEW.email
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. Impedir que una respuesta de práctica se modifique tras revelar la solución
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

    IF v_intento.respuestas_enviadas ? p_pregunta_id::text THEN
        RAISE EXCEPTION 'La respuesta para esta pregunta ya fue registrada y no puede modificarse después de revelar la solución.';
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

-- 3. Asegurar que respuestas_enviadas bloqueadas en práctica prevalezcan al finalizar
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

    FOREACH v_qid IN ARRAY v_intento.preguntas_asignadas
    LOOP
        SELECT * INTO v_preg FROM public.preguntas WHERE id = v_qid;
        -- Priorizar respuestas ya bloqueadas en servidor (modo práctica) sobre p_respuestas
        v_sel_raw := COALESCE(
            v_intento.respuestas_enviadas ->> v_qid::text,
            p_respuestas ->> v_qid::text,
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
            usuario_id, puntaje_icfes, correctas, total_preguntas,
            detalle_respuestas, nivel, validado_servidor, intento_id
        )
        VALUES (
            v_uid, v_puntaje_icfes, v_correctas, v_total,
            v_detalle, COALESCE(v_intento.nivel, 'Fácil'), true, p_intento_id
        )
        RETURNING id INTO v_resultado_id;
    ELSE
        INSERT INTO public.resultados_practicas (
            usuario_id, materia, correctas, total_preguntas,
            detalle_respuestas, validado_servidor, intento_id
        )
        VALUES (
            v_uid, v_intento.materia, v_correctas, v_total,
            v_detalle, true, p_intento_id
        )
        RETURNING id INTO v_resultado_id;
    END IF;

    UPDATE public.intentos_evaluacion
    SET estado = 'finalizado',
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
