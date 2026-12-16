# ICFES Prep (`PREP ICFES`)

![ICFES Prep](docs/media/portada-icfes-1600x900.png)

Aplicación multiplataforma (**Web**, **Android** e **iOS**) desarrollada con **React Native**, **Expo** y **Supabase** para apoyar la preparación académica de estudiantes frente a las pruebas **Saber 11**.

> **Demo web publicada:** [https://icfes-6id.pages.dev/](https://icfes-6id.pages.dev/)
> **Aviso importante:** Esta es una aplicación independiente de preparación académica con fines formativos. **No es una aplicación oficial del ICFES** ni está afiliada a dicha entidad.

---

## Objetivo educativo y público objetivo

- **Objetivo:** Brindar una herramienta móvil accesible para practicar por áreas temáticas, realizar simulacros completos con resultados en escala 0–500 y mantener hábitos de estudio mediante rachas y recordatorios.
- **Público objetivo:** Estudiantes de educación media (grados 10° y 11° en Colombia) y personas que se preparan para el examen Saber 11.

---

## Funcionalidades principales (verificadas en código)

- **Autenticación y cuenta:** Registro, inicio de sesión, recuperación y restablecimiento de contraseña con Supabase Auth (`icfesapp://restablecer-password`).
- **Onboarding inicial:** Configuración de metas de puntaje al primer ingreso.
- **Simulacro completo:** Motor de evaluación cronometrado (`MotorSimulacro.js`) con cálculo de puntaje en escala 0–500.
- **Práctica por materia:** Entrenamiento focalizado por área (`MotorMateria.js`).
- **Resultados, progreso y rachas:** Visualización de puntajes (`PantallaResultados.js`), historial (`PantallaProgreso.js`) y seguimiento de rachas (`PantallaRacha.js`).
- **Notificaciones locales:** Permisos, canal Android, mensaje de bienvenida y recordatorio diario configurable (`ServicioNotificaciones.js`).
- **Tema y apariencia:** Soporte para modo claro/oscuro y control de animaciones (`ThemeContext.js`).

---

## Tecnologías utilizadas

- **Mobile:** React Native `0.81.5`, Expo SDK `~54.0.0`, React `19.1.0`
- **Navegación:** React Navigation 7 (`native-stack` y `bottom-tabs`)
- **Backend / Auth:** Supabase JS `^2.106.2`
- **Persistencia en dispositivo:** `@react-native-async-storage/async-storage` (sesión de Supabase Auth y preferencias de usuario/notificaciones)
- **Notificaciones y UI:** `expo-notifications`, `expo-linear-gradient`, `expo-image`, `@react-native-community/datetimepicker`

---

## Arquitectura y estructura de carpetas

```
icfes-/
├── App.js                        # Raíz, Deep Linking, control de sesión y Stack principal
├── app.json                      # Configuración Expo (Web, Android/iOS, EAS, Hermes)
├── eas.json                      # Perfiles de compilación EAS (development, preview APK, production)
├── scripts/
│   └── fix-web-fonts.mjs         # Ajuste de rutas de fuentes vector-icons para Cloudflare Pages
├── supabase/migrations/          # Migraciones SQL versionadas (001 a 005)
├── tests/                        # Pruebas de sintaxis, seguridad (18 casos) y E2E web (Chrome/Edge)
├── assets/                       # Iconos y splash screen
└── src/
    ├── componentes/              # Botones, tarjetas animadas, zoom de imágenes y racha flotante
    ├── contextos/                # ThemeContext (tema claro/oscuro, racha y animaciones)
    ├── navegacion/               # NavegacionPrincipal (Bottom Tabs: Inicio, Progreso, Simulacros, Ajustes)
    ├── pantallas/                # Pantallas de auth, onboarding, motores, resultados, racha y ajustes
    ├── servicios/
    │   ├── supabase.js           # Cliente Supabase con persistencia de sesión (AsyncStorage / web)
    │   ├── cachePreguntas.js     # Cliente RPC seguro (iniciar/verificar/finalizar en servidor)
    │   └── ServicioNotificaciones.js
    └── tema/                     # Paleta de colores
```

### Nota sobre persistencia y seguridad de evaluación
- **`AsyncStorage` / `localStorage`** conserva la sesión autenticada de Supabase y las preferencias locales (tema, animaciones y horario de notificaciones).
- **`cachePreguntas.js`** no descarga ni almacena `respuesta_correcta` ni `justificacion`; toda selección de ítems y calificación se ejecuta en PostgreSQL mediante funciones RPC `SECURITY DEFINER` (`iniciar_intento_evaluacion`, `verificar_respuesta_practica`, `finalizar_intento_evaluacion`).

---

## Modelo de datos y migraciones SQL (`supabase/migrations/`)

El esquema y la seguridad en PostgreSQL están versionados en `supabase/migrations/`:
- `001_esquema_base.sql`: tablas `usuarios`, `preguntas`, `resultados_simulacros` y `resultados_practicas`.
- `002_endurecimiento_rls_y_privilegios.sql`: privilegios mínimos, bloqueo de acceso anónimo y lectura directa restringida sobre `preguntas`.
- `003_arquitectura_intentos_y_calificacion_servidor.sql`: tabla `intentos_evaluacion` y RPCs de calificación server-side con `FOR UPDATE`.
- `004_auth_trigger_e_inmutabilidad_practica.sql`: trigger `on_auth_user_created` e inmutabilidad en prácticas.
- `005_correccion_motores_rango_y_materias.sql`: soporte de simulacro de hasta 300 preguntas (ICFES 254) y normalización de materias.

---

## Requisitos e instalación

- Node.js `>= 20` (probado en `v24.18.0`) y npm
- Android Studio / Android SDK + emulador Android (o dispositivo físico con Expo Go compatible con SDK 54)
- Proyecto Supabase activo con las tablas configuradas

```bash
git clone https://github.com/ccdavid2004/icfes-.git
cd icfes-
npm ci
```

## Configuración de `.env`

1. Copia `.env.example` como `.env`:
   ```bash
   cp .env.example .env
   ```
2. Completa las variables públicas de cliente:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=tu_clave_publica_anon
   ```

## Ejecución en Android

```bash
npx expo start --android
```

Para validar la compilación del bundle Hermes para Android sin emulador activo:
```bash
npx expo export --platform android
```

---

## Compatibilidad de plataformas y pruebas

- **Web (Prioridad actual):** Habilitada con `react-native-web` y desplegada en **Cloudflare Pages** ([icfes-6id.pages.dev](https://icfes-6id.pages.dev/)) usando `npm run build:web`.
- **Android / iOS:** Configuración Expo SDK 54 (`app.json`, `eas.json`) conservada en código.
- **Comandos de verificación:**
  ```bash
  npm run build:web       # Exportación web + ajuste de fuentes para Cloudflare Pages
  npm run test:syntax     # Validación sintáctica y escaneo de secretos
  npm run test:security   # 18 pruebas de seguridad PostgreSQL/PostgREST y regresión
  npm run test:e2e        # Pruebas automatizadas en Chrome y Edge
  ```

---

## Seguridad

- El archivo `.env` está excluido de Git mediante `.gitignore` y solo debe contener la URL y clave pública `anon`/`publishable` de Supabase.
- La calificación se ejecuta en servidor (`SECURITY DEFINER`, `search_path = public, pg_temp`, `auth.uid()`) sin exponer respuestas correctas al cliente antes de finalizar.

## Capturas, arquitectura y demostración

![Arquitectura ICFES Prep](docs/media/arquitectura-icfes.png)

| Inicio de sesión | Dashboard | Simulacros | Pregunta | Progreso |
| :---: | :---: | :---: | :---: | :---: |
| ![Login](docs/media/02-login.png) | ![Inicio](docs/media/04-pantalla-principal.png) | ![Simulacros](docs/media/05-menu-simulacros.png) | ![Pregunta](docs/media/07-pregunta-simulacro.png) | ![Progreso](docs/media/10-progreso.png) |

- **Video demostrativo (1080p, datos sintéticos):** [`docs/media/icfes-demo-horizontal-1080p.mp4`](docs/media/icfes-demo-horizontal-1080p.mp4)

## Autoría

Desarrollado por **Juan David Cundar Cundar** ([GitHub académico](https://github.com/ccdavid2004) · [GitHub principal](https://github.com/juancundar0-bit)).
