-- =============================================================================
-- Migración 001: Esquema base versionado de ICFES Prep
-- Reconstruido desde producción (poudddwrxhdwdovzfkim) sin datos personales.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.preguntas (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    materia text NOT NULL,
    texto_pregunta text NOT NULL,
    opcion_a text NOT NULL,
    opcion_b text NOT NULL,
    opcion_c text NOT NULL,
    opcion_d text NOT NULL,
    respuesta_correcta character varying(1) NOT NULL,
    justificacion text,
    nivel_dificultad text DEFAULT 'Facil'::text,
    imagen_url text,
    tipo_pregunta text DEFAULT 'estandar'::text,
    opcion_e text,
    opcion_f text,
    opcion_g text,
    opcion_h text
);

CREATE TABLE IF NOT EXISTS public.usuarios (
    id uuid NOT NULL PRIMARY KEY REFERENCES auth.users(id),
    nombre text,
    apellido text,
    correo text,
    puntaje_global integer DEFAULT 0,
    fecha_registro timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    carrera_meta text,
    universidad_meta text,
    puntaje_meta integer,
    onboarding_completado boolean DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.resultados_simulacros (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    usuario_id uuid REFERENCES auth.users(id),
    puntaje_icfes integer,
    correctas integer,
    total_preguntas integer,
    detalle_respuestas jsonb,
    creado_en timestamp with time zone DEFAULT timezone('utc'::text, now()),
    nivel text DEFAULT 'Fácil'::text
);

CREATE TABLE IF NOT EXISTS public.resultados_practicas (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    usuario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    materia text NOT NULL,
    correctas integer DEFAULT 0 NOT NULL,
    total_preguntas integer NOT NULL,
    detalle_respuestas jsonb DEFAULT '[]'::jsonb NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);
