import base64
import hashlib
import hmac
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

JWT_SECRET = "local-icfes-test-jwt-secret-minimum-32-chars-2026"
STUDENT_A = "11111111-1111-1111-1111-111111111111"
STUDENT_B = "22222222-2222-2222-2222-222222222222"
STUDENT_C = "33333333-3333-3333-3333-333333333333"
REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIG_DIR = os.path.join(REPO_DIR, "supabase", "migrations")


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_jwt(role: str, sub: str | None = None) -> str:
    header = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload_obj = {"role": role, "exp": int(time.time()) + 3600}
    if sub:
        payload_obj["sub"] = sub
    payload = b64url(json.dumps(payload_obj).encode())
    sig = hmac.new(JWT_SECRET.encode(), f"{header}.{payload}".encode(), hashlib.sha256).digest()
    return f"{header}.{payload}.{b64url(sig)}"


def req(base_url: str, method: str, path: str, token: str, body: dict | None = None, extra_headers: dict | None = None):
    headers = {"Authorization": f"Bearer {token}"}
    if extra_headers:
        headers.update(extra_headers)
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    r = urllib.request.Request(f"{base_url}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def run_cmd(cmd: list[str], check=True):
    return subprocess.run(cmd, check=check, capture_output=True, text=True)


def main():
    net = "icfes_qa_net"
    db = "icfes_qa_db"
    rest = "icfes_qa_rest"
    port = 18089
    base_url = f"http://127.0.0.1:{port}"

    run_cmd(["docker", "rm", "-f", rest, db], check=False)
    run_cmd(["docker", "network", "rm", net], check=False)

    try:
        run_cmd(["docker", "network", "create", net])
        run_cmd(["docker", "run", "-d", "--name", db, "--network", net, "-e", "POSTGRES_PASSWORD=qa_pwd", "postgres:17-alpine"])
        for _ in range(25):
            if run_cmd(["docker", "exec", db, "pg_isready", "-U", "postgres"], check=False).returncode == 0:
                break
            time.sleep(1)

        with tempfile.TemporaryDirectory() as td:
            shim_path = os.path.join(td, "000_shim.sql")
            seed_path = os.path.join(td, "000_seed.sql")
            with open(shim_path, "w", encoding="utf-8") as f:
                f.write("""
CREATE ROLE anon NOLOGIN NOINHERIT;
CREATE ROLE authenticated NOLOGIN NOINHERIT;
CREATE ROLE authenticator NOINHERIT LOGIN PASSWORD 'auth_pass';
GRANT anon TO authenticator;
GRANT authenticated TO authenticator;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid, NULLIF((current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid);
$$;
INSERT INTO auth.users (id, email) VALUES ('11111111-1111-1111-1111-111111111111', 'estA@demo.local'), ('22222222-2222-2222-2222-222222222222', 'estB@demo.local');
""")
            with open(seed_path, "w", encoding="utf-8") as f:
                f.write("""
INSERT INTO public.usuarios (id, nombre, apellido, correo, puntaje_meta) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Estudiante', 'A', 'estA@demo.local', 350),
  ('22222222-2222-2222-2222-222222222222', 'Estudiante', 'B', 'estB@demo.local', 320);
INSERT INTO public.preguntas (materia, texto_pregunta, opcion_a, opcion_b, opcion_c, opcion_d, respuesta_correcta, justificacion)
SELECT m, 'Pregunta QA ' || g || ' de ' || m, 'Correcta', 'Distractor B', 'Distractor C', 'Distractor D', 'A', 'Justificacion QA'
FROM unnest(ARRAY['Lectura Crítica','Matemáticas','Sociales','Sociales y Ciudadanas','Ciencias Naturales','Inglés']) AS m, generate_series(1, 5) AS g;
INSERT INTO public.resultados_simulacros (usuario_id, puntaje_icfes, correctas, total_preguntas, detalle_respuestas, nivel)
VALUES ('11111111-1111-1111-1111-111111111111', 250, 5, 10, '[]'::jsonb, 'Fácil');
ALTER TABLE public.preguntas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultados_simulacros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultados_practicas ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.preguntas, public.usuarios, public.resultados_simulacros, public.resultados_practicas TO anon, authenticated;
CREATE POLICY "Permitir lectura de preguntas a todos" ON public.preguntas FOR SELECT USING (true);
CREATE POLICY "Ver propio perfil" ON public.usuarios FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Crear propio perfil" ON public.usuarios FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Un usuario solo puede insertar su propia fila" ON public.usuarios FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Editar propio perfil" ON public.usuarios FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Ver propios resultados" ON public.resultados_simulacros FOR SELECT USING (auth.uid() = usuario_id);
CREATE POLICY "Guardar propios resultados" ON public.resultados_simulacros FOR INSERT WITH CHECK (auth.uid() = usuario_id);
CREATE POLICY "Actualizar propios resultados" ON public.resultados_simulacros FOR UPDATE USING (auth.uid() = usuario_id);
CREATE POLICY "Usuarios pueden ver sus propias prácticas" ON public.resultados_practicas FOR SELECT USING (auth.uid() = usuario_id);
CREATE POLICY "Usuarios pueden insertar sus propias prácticas" ON public.resultados_practicas FOR INSERT WITH CHECK (auth.uid() = usuario_id);
""")

            for src, dst in [
                (shim_path, "/tmp/000_shim.sql"),
                (os.path.join(MIG_DIR, "001_esquema_base.sql"), "/tmp/001.sql"),
                (os.path.join(MIG_DIR, "002_endurecimiento_rls_y_privilegios.sql"), "/tmp/002.sql"),
                (os.path.join(MIG_DIR, "003_arquitectura_intentos_y_calificacion_servidor.sql"), "/tmp/003.sql"),
                (os.path.join(MIG_DIR, "004_auth_trigger_e_inmutabilidad_practica.sql"), "/tmp/004.sql"),
                (os.path.join(MIG_DIR, "005_correccion_motores_rango_y_materias.sql"), "/tmp/005.sql"),
                (seed_path, "/tmp/000_seed.sql"),
            ]:
                run_cmd(["docker", "cp", src, f"{db}:{dst}"])

        # Fase 1 Aditiva (estado actual de produccion: 001 + 003 + 004 + 005, sin 002)
        run_cmd(["docker", "exec", db, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
                 "-f", "/tmp/000_shim.sql", "-f", "/tmp/001.sql", "-f", "/tmp/000_seed.sql",
                 "-f", "/tmp/003.sql", "-f", "/tmp/004.sql", "-f", "/tmp/005.sql"])

        run_cmd(["docker", "run", "-d", "--name", rest, "--network", net, "-p", f"127.0.0.1:{port}:3000",
                 "-e", f"PGRST_DB_URI=postgres://authenticator:auth_pass@{db}:5432/postgres",
                 "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon",
                 "-e", f"PGRST_JWT_SECRET={JWT_SECRET}", "public.ecr.aws/supabase/postgrest:v14.14"])
        time.sleep(3)

        anon_tok = make_jwt("anon")
        tok_a = make_jwt("authenticated", STUDENT_A)
        tok_b = make_jwt("authenticated", STUDENT_B)
        tok_c = make_jwt("authenticated", STUDENT_C)

        # Test 1 (Fase 1 Aditiva): anon bloqueado en RPCs nuevas pero cliente legacy aun lee preguntas
        st, _ = req(base_url, "POST", "/rpc/iniciar_intento_evaluacion", anon_tok, {"p_tipo": "simulacro", "p_cantidad": 5})
        assert st in (401, 403), f"Fase1 anon RPC expected 401/403 got {st}"
        st, _ = req(base_url, "GET", "/preguntas?select=id&limit=1", tok_a)
        assert st == 200, f"Fase1 legacy client expected 200 got {st}"
        print("PASS [1/16] Fase 1 Aditiva: anon bloqueado en RPCs nuevas y clientes legacy compatibles")

        # Aplicar Fase 2 (002: Endurecimiento completo)
        run_cmd(["docker", "exec", db, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "/tmp/002.sql"])
        run_cmd(["docker", "exec", db, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
                 "INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('33333333-3333-3333-3333-333333333333', 'estC@demo.local', jsonb_build_object('nombre', 'Nuevo', 'apellido', 'Estudiante'));"])

        # Tests 2..16 (Endurecimiento completo)
        for tbl in ["usuarios", "preguntas", "resultados_simulacros", "resultados_practicas", "intentos_evaluacion"]:
            st, _ = req(base_url, "GET", f"/{tbl}?select=*", anon_tok)
            assert st in (401, 403)
        print("PASS [2/16] Anon bloqueado en las 5 tablas tras 002")

        st, _ = req(base_url, "GET", "/preguntas?select=*", tok_a)
        assert st in (401, 403)
        st, _ = req(base_url, "POST", "/preguntas", tok_a, {"materia": "X", "texto_pregunta": "X", "opcion_a": "a", "opcion_b": "b", "opcion_c": "c", "opcion_d": "d", "respuesta_correcta": "A"})
        assert st in (401, 403)
        print("PASS [3/16] Lectura y escritura directa en preguntas bloqueada para estudiantes")

        st, _ = req(base_url, "POST", "/resultados_simulacros", tok_a, {"usuario_id": STUDENT_A, "puntaje_icfes": 500})
        assert st in (401, 403)
        st, _ = req(base_url, "POST", "/resultados_practicas", tok_a, {"usuario_id": STUDENT_A, "materia": "Matemáticas"})
        assert st in (401, 403)
        print("PASS [4/16] Insercion directa de resultados falsificados bloqueada")

        st, rows_a = req(base_url, "GET", "/usuarios?select=id,puntaje_global", tok_a)
        assert st == 200 and len(rows_a) == 1 and rows_a[0]["id"] == STUDENT_A
        st, _ = req(base_url, "PATCH", f"/usuarios?id=eq.{STUDENT_A}", tok_a, {"puntaje_global": 500})
        assert st in (401, 403)
        st, _ = req(base_url, "PATCH", f"/usuarios?id=eq.{STUDENT_A}", tok_a, {"id": STUDENT_B})
        assert st in (401, 403)
        st, _ = req(base_url, "PATCH", f"/usuarios?id=eq.{STUDENT_A}", tok_a, {"puntaje_meta": 380})
        assert st in (200, 204)
        print("PASS [5/16] Proteccion de perfil, bloqueo de id y puntaje_global por columna")

        st, rows_c = req(base_url, "GET", "/usuarios?select=id,nombre", tok_c)
        assert st == 200 and len(rows_c) == 1 and rows_c[0]["nombre"] == "Nuevo"
        print("PASS [6/16] Trigger on_auth_user_created crea perfil sin duplicados")

        st, sim = req(base_url, "POST", "/rpc/iniciar_intento_evaluacion", tok_a, {"p_tipo": "simulacro", "p_cantidad": 5})
        assert st == 200 and len(sim["preguntas"]) == 5
        for q in sim["preguntas"]:
            assert "respuesta_correcta" not in q and "justificacion" not in q
        sim_id = sim["intento_id"]
        print("PASS [7/16] Simulacro no filtra respuesta_correcta ni justificacion")

        st, prac = req(base_url, "POST", "/rpc/iniciar_intento_evaluacion", tok_a, {"p_tipo": "practica", "p_materia": "Matemáticas", "p_cantidad": 5})
        assert st == 200
        prac_id = prac["intento_id"]
        q0_id = prac["preguntas"][0]["id"]
        unassigned = "99999999-9999-9999-9999-999999999999"
        st, err_u = req(base_url, "POST", "/rpc/verificar_respuesta_practica", tok_a, {"p_intento_id": prac_id, "p_pregunta_id": unassigned, "p_opcion": "A"})
        assert st == 400
        print("PASS [8/16] Pregunta no asignada rechazada en practica")

        st, chk1 = req(base_url, "POST", "/rpc/verificar_respuesta_practica", tok_a, {"p_intento_id": prac_id, "p_pregunta_id": q0_id, "p_opcion": "B"})
        assert st == 200 and chk1["es_correcta"] is False and chk1["respuesta_correcta"] == "A"
        st, chk2 = req(base_url, "POST", "/rpc/verificar_respuesta_practica", tok_a, {"p_intento_id": prac_id, "p_pregunta_id": q0_id, "p_opcion": "A"})
        assert st == 400 and "ya fue registrada" in chk2["message"]
        print("PASS [9/16] Inmutabilidad de respuesta practica tras revelar solucion")

        ans_p = {q["id"]: "A" for q in prac["preguntas"]}
        st, fin_p = req(base_url, "POST", "/rpc/finalizar_intento_evaluacion", tok_a, {"p_intento_id": prac_id, "p_respuestas": ans_p})
        assert st == 200 and fin_p["correctas"] == 4
        print("PASS [10/16] Finalizacion practica respeta respuesta bloqueada B (4/5)")

        st, err_b = req(base_url, "POST", "/rpc/finalizar_intento_evaluacion", tok_b, {"p_intento_id": sim_id, "p_respuestas": {}})
        assert st == 400 and "no autorizado" in err_b["message"]
        print("PASS [11/16] Suplantacion de estudiante B sobre intento de A bloqueada")

        ans_s = {q["id"]: ("A" if i < 3 else "B") for i, q in enumerate(sim["preguntas"])}
        ans_s[unassigned] = "A"
        res_conc = []
        t1 = threading.Thread(target=lambda: res_conc.append(req(base_url, "POST", "/rpc/finalizar_intento_evaluacion", tok_a, {"p_intento_id": sim_id, "p_respuestas": ans_s})))
        t2 = threading.Thread(target=lambda: res_conc.append(req(base_url, "POST", "/rpc/finalizar_intento_evaluacion", tok_a, {"p_intento_id": sim_id, "p_respuestas": ans_s})))
        t1.start(); t2.start(); t1.join(); t2.join()
        assert sorted([x[0] for x in res_conc]) == [200, 400]
        ok_s = [x[1] for x in res_conc if x[0] == 200][0]
        assert ok_s["correctas"] == 3 and ok_s["puntaje_icfes"] == 300
        print("PASS [12/16] Concurrencia bloqueada con FOR UPDATE (200+400) y puntaje exacto 300")

        st, err_dup = req(base_url, "POST", "/rpc/finalizar_intento_evaluacion", tok_a, {"p_intento_id": sim_id, "p_respuestas": ans_s})
        assert st == 400 and "finalizado" in err_dup["message"]
        print("PASS [13/16] Finalizacion duplicada rechazada")

        st, res_b = req(base_url, "GET", "/resultados_simulacros?select=id", tok_b)
        assert st == 200 and len(res_b) == 0
        print("PASS [14/16] Aislamiento total de resultados entre estudiantes A y B")

        st, res_a = req(base_url, "GET", "/resultados_simulacros?select=validado_servidor,puntaje_icfes", tok_a)
        assert st == 200 and len([r for r in res_a if not r["validado_servidor"]]) == 1 and len([r for r in res_a if r["validado_servidor"]]) == 1
        print("PASS [15/16] Conservacion de historicos (validado_servidor=false) junto a nuevos (true)")

        st, _ = req(base_url, "POST", "/rpc/verificar_respuesta_practica", tok_b, {"p_intento_id": prac_id, "p_pregunta_id": q0_id, "p_opcion": "A"})
        assert st == 400
        print("PASS [16/18] Bloqueo cruzado en verificar_respuesta_practica")

        st, icfes_254 = req(base_url, "POST", "/rpc/iniciar_intento_evaluacion", tok_a, {"p_tipo": "simulacro", "p_materia": None, "p_cantidad": 254, "p_nivel": "ICFES"})
        assert st == 200 and len(icfes_254.get("preguntas", [])) == 30
        print("PASS [17/18] Simulacro ICFES 254 preguntas aceptado por RPC (sin error rango 1..100)")

        st, soc_prac = req(base_url, "POST", "/rpc/iniciar_intento_evaluacion", tok_a, {"p_tipo": "practica", "p_materia": "Sociales", "p_cantidad": 10, "p_nivel": None})
        assert st == 200 and len(soc_prac.get("preguntas", [])) == 10
        assert any(q["materia"] == "Sociales y Ciudadanas" for q in soc_prac["preguntas"])
        print("PASS [18/18] Alias Sociales incluye preguntas de Sociales y Ciudadanas")
        print("ALL_18_SECURITY_AND_REGRESSION_TESTS_PASSED")
    finally:
        run_cmd(["docker", "rm", "-f", rest, db], check=False)
        run_cmd(["docker", "network", "rm", net], check=False)


if __name__ == "__main__":
    main()
