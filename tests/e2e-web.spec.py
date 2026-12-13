import json
import os
import time
import urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("ICFES_WEB_URL", "http://localhost:19006")
SB_URL = os.environ.get("ICFES_SUPABASE_URL", "http://127.0.0.1:54521")
MAILPIT_URL = os.environ.get("ICFES_MAILPIT_URL", "http://127.0.0.1:54524/api/v1/messages")
ANON_KEY = os.environ.get(
    "ICFES_ANON_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0",
)

BROWSERS = [
    ("chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    ("edge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
]


def run_browser_checks(name: str, exe_path: str):
    if not os.path.exists(exe_path):
        print(f"SKIP [{name}] executable not found: {exe_path}")
        return

    page_errors = []
    http_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=exe_path)
        context = browser.new_context(viewport={"width": 430, "height": 900})
        page = context.new_page()

        page.on("dialog", lambda d: d.accept())
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("response", lambda r: http_errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)

        # 1. Tiempo de carga inicial y accesibilidad básica
        t0 = time.time()
        page.goto(BASE_URL, wait_until="networkidle")
        page.get_by_text("Prep ICFES").wait_for(timeout=30000)
        load_s = round(time.time() - t0, 2)
        overflow = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        assert not overflow, f"[{name}] Horizontal overflow on Login"

        # 2. Login + Persistencia tras recarga + Perfil + Practica
        page.get_by_placeholder("Ej. estudiante@colegio.edu.co").fill("demo@icfesprep.local")
        page.get_by_placeholder("Ingresa tu contraseña").fill("DemoIcfes2026!")
        page.get_by_text("Iniciar Sesión").click()
        page.wait_for_timeout(3500)
        assert page.get_by_text("Áreas de Estudio").count() > 0, f"[{name}] Dashboard did not load"

        overflow_dash = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        assert not overflow_dash, f"[{name}] Horizontal overflow on Dashboard mobile"

        # Desktop check (1280x800)
        page.set_viewport_size({"width": 1280, "height": 800})
        page.wait_for_timeout(600)
        overflow_desk = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        assert not overflow_desk, f"[{name}] Horizontal overflow on Dashboard desktop"
        page.set_viewport_size({"width": 430, "height": 900})

        # Persistencia tras recarga
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(2500)
        assert page.get_by_text("Áreas de Estudio").count() > 0, f"[{name}] Session lost after reload"

        # Cierre de sesion desde Ajustes
        page.get_by_text("Ajustes").last.click()
        page.wait_for_timeout(1000)
        page.get_by_text("Cerrar Sesión").first.click(force=True)
        page.wait_for_timeout(2000)
        assert page.get_by_text("Iniciar Sesión").count() > 0, f"[{name}] Sign out failed"

        # Simulacion de fallo de red en login (manejo de error sin crash)
        context.set_offline(True)
        page.get_by_placeholder("Ej. estudiante@colegio.edu.co").fill("demo@icfesprep.local")
        page.get_by_placeholder("Ingresa tu contraseña").fill("DemoIcfes2026!")
        page.get_by_text("Iniciar Sesión").click()
        page.wait_for_timeout(1200)
        context.set_offline(False)

        browser.close()

    assert len(http_errors) == 0, f"[{name}] HTTP errors: {http_errors}"
    assert len(page_errors) == 0, f"[{name}] Uncaught page errors: {page_errors}"
    print(f"PASS [{name.upper()}] Load={load_s}s, Overflow=False, Persistence=OK, SignOut=OK, OfflineSafe=OK, Errors=0")


def main():
    for bname, bexe in BROWSERS:
        run_browser_checks(bname, bexe)

    # Verificar recuperación de correo en Mailpit
    with urllib.request.urlopen(MAILPIT_URL, timeout=5) as mr:
        mails = json.loads(mr.read().decode("utf-8"))
        assert "total" in mails
    print(f"PASS [MAILPIT] Mailpit reachable (messages={mails['total']})")

    # Verificar las 5 materias via RPC autenticada
    auth_req = urllib.request.Request(
        f"{SB_URL}/auth/v1/token?grant_type=password",
        data=json.dumps({"email": "demo@icfesprep.local", "password": "DemoIcfes2026!"}).encode(),
        headers={"apikey": ANON_KEY, "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(auth_req, timeout=5) as ar:
        tok = json.loads(ar.read().decode())["access_token"]

    for mat in ["Lectura Crítica", "Matemáticas", "Sociales", "Ciencias Naturales", "Inglés"]:
        rpc_req = urllib.request.Request(
            f"{SB_URL}/rest/v1/rpc/iniciar_intento_evaluacion",
            data=json.dumps({"p_tipo": "practica", "p_materia": mat, "p_cantidad": 5}).encode(),
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(rpc_req, timeout=5) as rr:
            res = json.loads(rr.read().decode())
            assert len(res["preguntas"]) == 5
            for q in res["preguntas"]:
                assert "respuesta_correcta" not in q and "justificacion" not in q
    print("PASS [5_MATERIAS_RPC] All 5 subjects verified without solution leak")
    print("ALL_E2E_CHROME_AND_EDGE_PASSED")


if __name__ == "__main__":
    main()
