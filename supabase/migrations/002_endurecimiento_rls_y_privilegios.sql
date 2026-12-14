-- =============================================================================
-- Migración 002: Endurecimiento de privilegios mínimos, RLS y seguridad de datos
-- Transaccional y compatible con calificación server-side (Migración 003).
-- =============================================================================

BEGIN;

-- 1. Evitar creación de objetos en public por roles no privilegiados
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

-- 2. Asegurar RLS habilitado en todas las tablas públicas
ALTER TABLE public.preguntas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultados_simulacros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultados_practicas ENABLE ROW LEVEL SECURITY;

-- 3. Revocar todos los privilegios previos excesivos de PUBLIC, anon y authenticated
REVOKE ALL ON TABLE
    public.preguntas,
    public.usuarios,
    public.resultados_simulacros,
    public.resultados_practicas
FROM PUBLIC, anon, authenticated;

-- 4. Privilegios mínimos para authenticated (anon queda con 0 privilegios)
-- usuarios: solo lectura, inserción inicial y actualización de columnas de perfil permitidas
-- (se excluyen id, puntaje_global y fecha_registro de UPDATE)
GRANT SELECT, INSERT ON TABLE public.usuarios TO authenticated;
GRANT UPDATE (nombre, apellido, correo, carrera_meta, universidad_meta, puntaje_meta, onboarding_completado)
    ON TABLE public.usuarios TO authenticated;

-- resultados_simulacros y resultados_practicas: solo SELECT para el propietario.
-- INSERT/UPDATE/DELETE directos quedan revocados; la escritura ocurre exclusivamente vía RPC.
GRANT SELECT ON TABLE public.resultados_simulacros TO authenticated;
GRANT SELECT ON TABLE public.resultados_practicas TO authenticated;

-- preguntas: 0 acceso directo por tabla para evitar lectura anticipada de respuesta_correcta y justificacion.
-- Las preguntas se entregan únicamente vía RPCs en Migración 003.

-- 5. Limpiar políticas anteriores (incluyendo duplicada en usuarios y roles {public})
DROP POLICY IF EXISTS "Permitir lectura de preguntas a todos" ON public.preguntas;

DROP POLICY IF EXISTS "Crear propio perfil" ON public.usuarios;
DROP POLICY IF EXISTS "Un usuario solo puede insertar su propia fila" ON public.usuarios;
DROP POLICY IF EXISTS "Editar propio perfil" ON public.usuarios;
DROP POLICY IF EXISTS "Ver propio perfil" ON public.usuarios;

DROP POLICY IF EXISTS "Actualizar propios resultados" ON public.resultados_simulacros;
DROP POLICY IF EXISTS "Guardar propios resultados" ON public.resultados_simulacros;
DROP POLICY IF EXISTS "Ver propios resultados" ON public.resultados_simulacros;

DROP POLICY IF EXISTS "Usuarios pueden insertar sus propias prácticas" ON public.resultados_practicas;
DROP POLICY IF EXISTS "Usuarios pueden ver sus propias prácticas" ON public.resultados_practicas;

-- 6. Crear políticas acotadas exclusivamente a TO authenticated
CREATE POLICY "usuarios_select_propio"
    ON public.usuarios FOR SELECT TO authenticated
    USING (auth.uid() = id);

CREATE POLICY "usuarios_insert_propio"
    ON public.usuarios FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = id);

CREATE POLICY "usuarios_update_propio"
    ON public.usuarios FOR UPDATE TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

CREATE POLICY "resultados_simulacros_select_propio"
    ON public.resultados_simulacros FOR SELECT TO authenticated
    USING (auth.uid() = usuario_id);

CREATE POLICY "resultados_practicas_select_propio"
    ON public.resultados_practicas FOR SELECT TO authenticated
    USING (auth.uid() = usuario_id);

-- 7. Diferenciar resultados históricos calculados en cliente vs validados por servidor
ALTER TABLE public.resultados_simulacros
    ADD COLUMN IF NOT EXISTS validado_servidor boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS intento_id uuid;

ALTER TABLE public.resultados_practicas
    ADD COLUMN IF NOT EXISTS validado_servidor boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS intento_id uuid;

-- 8. Verificaciones internas antes de COMMIT
DO $$
DECLARE
    v_rls_count integer;
    v_anon_privs integer;
BEGIN
    SELECT count(*) INTO v_rls_count
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename IN ('preguntas', 'usuarios', 'resultados_simulacros', 'resultados_practicas')
      AND rowsecurity = true;

    IF v_rls_count <> 4 THEN
        RAISE EXCEPTION 'Fallo validación RLS: solo % de 4 tablas tienen RLS habilitado.', v_rls_count;
    END IF;

    SELECT count(*) INTO v_anon_privs
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND grantee IN ('PUBLIC', 'anon')
      AND table_name IN ('preguntas', 'usuarios', 'resultados_simulacros', 'resultados_practicas');

    IF v_anon_privs > 0 THEN
        RAISE EXCEPTION 'Fallo validación privilegios: existen % privilegios residuales para PUBLIC/anon.', v_anon_privs;
    END IF;
END $$;

COMMIT;
