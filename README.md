# ICFES Prep (`PREP ICFES`)

Aplicación móvil multiplataforma desarrollada con **React Native**, **Expo** y **Supabase** para apoyar la preparación académica de estudiantes frente a las pruebas **Saber 11**.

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
├── app.json                      # Configuración Expo (Android/iOS, EAS, Hermes)
├── eas.json                      # Perfiles de compilación EAS (development, preview APK, production)
├── assets/                       # Iconos y splash screen
└── src/
    ├── componentes/              # Botones, tarjetas animadas, zoom de imágenes y racha flotante
    ├── contextos/                # ThemeContext (tema claro/oscuro y animaciones)
    ├── navegacion/               # NavegacionPrincipal (Bottom Tabs: Inicio, Progreso, Simulacros, Ajustes)
    ├── pantallas/                # Pantallas de auth, onboarding, motores, resultados, racha y ajustes
    ├── servicios/
    │   ├── supabase.js           # Cliente Supabase con persistencia de sesión en AsyncStorage
    │   ├── cachePreguntas.js     # Caché en memoria JS para precarga rápida de preguntas
    │   └── ServicioNotificaciones.js
    └── tema/                     # Paleta de colores
```

### Nota sobre persistencia y caché
- **`AsyncStorage`** se utiliza para conservar la sesión autenticada de Supabase y las preferencias locales (tema, animaciones y horario de notificaciones).
- **`cachePreguntas.js`** implementa un **caché en memoria RAM de JavaScript** durante la sesión activa para acelerar la apertura de simulacros (no persiste el banco de preguntas en disco).

---

## Modelo de datos esperado en Supabase

Según las consultas verificadas en el código fuente, la aplicación interactúa con las siguientes tablas:
- `usuarios`: perfil del estudiante, nombre, puntaje objetivo y estado `onboarding_completado`.
- `preguntas`: banco de preguntas consultado por los motores de práctica y simulacro.
- `resultados_simulacros`: registro de simulacros completados por usuario.
- `resultados_practicas`: registro de sesiones de práctica por materia.

*(Nota: Los scripts SQL de creación de estas tablas no se encuentran versionados dentro del repositorio.)*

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

## Compatibilidad de plataformas y limitaciones

- **Android:** Soportado (configuración y empaquetado Metro/Hermes verificados para SDK 54).
- **iOS:** Configurado en `app.json` (`bundleIdentifier: com.preicfes.app`); requiere macOS/Xcode o EAS Build para compilar y validar.
- **Web:** **No habilitada actualmente** (`react-native-web` y `react-dom` no están instalados y la app utiliza módulos nativos como `expo-notifications` y `datetimepicker`).
- **Limitaciones actuales:** No cuenta con suite de pruebas automatizadas ni esquema SQL versionado en el repositorio.

---

## Seguridad

- El archivo `.env` está excluido de Git mediante `.gitignore` y solo debe contener la URL y clave pública `anon` de Supabase.
- La protección real de perfiles y resultados académicos depende de que **Row Level Security (RLS)** esté habilitado en Supabase restringiendo `usuarios`, `resultados_simulacros` y `resultados_practicas` a `auth.uid()`.

## Capturas futuras

- *Espacio reservado para capturas reales tomadas en emulador Android (`Pixel_7`) tras validación con cuenta de demostración.*

## Autoría

Desarrollado por **Juan David Cundar Cundar** ([GitHub académico](https://github.com/ccdavid2004) · [GitHub principal](https://github.com/juancundar0-bit)).
