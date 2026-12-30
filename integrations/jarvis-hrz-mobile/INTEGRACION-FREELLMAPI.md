# Integración JARVIS-HRZ Mobile ↔ FreeLLMAPI

Copia integrada en este repositorio de la app móvil **JARVIS-HRZ-MOBILE**
(origen: <https://github.com/tecnology-hrz/JARVIS-HRZ-MOBILE>), conectada al
backend de FreeLLMAPI de este mismo repo. La app standalone también puede
vivir como despliegue Vite independiente (React + Firebase Auth, planes
Premium/Lifetime vía Firestore `users/{uid}.plan`); esta copia es la que
queda versionada junto al servidor.

## Qué se integró

| Pieza | Archivo |
|---|---|
| Cliente HTTP de FreeLLMAPI (OpenAI-compatible) | `src/lib/freellmapi.js` |
| Consumo en el chat: historial, timeout, estados, evitar doble envío | `src/pages/Assistant.jsx` |
| Panel de ajustes (engranaje): URL base, modelo, clave | `src/pages/Assistant.jsx` + `src/styles.css` |
| Proxy de desarrollo `/v1` → FreeLLMAPI (sin CORS en dev) | `vite.config.js` |
| Variables públicas documentadas (sin secretos) | `.env.example` |
| Smoke test del cliente contra un mock local | `scripts/smoke-freellmapi.mjs` |

Endpoint usado: `POST {base}/chat/completions` con `model` (por defecto
`auto`, la cadena activa del router) y `stream: false`. Ver
`docs/en/api/01-rest-api.md` del servidor.

## Diseño de seguridad (importante)

- **La clave unificada nunca va en el código** ni en variables `VITE_*`:
  todo el bundle del navegador es público y cualquiera podría extraerla
  y gastar tu cuota.
- El usuario pega **su propia** clave en los ajustes de la app (campo de
  contraseña). Se guarda solo en el `localStorage` de su dispositivo
  (`jarvis-freellmapi-settings-v1`) y viaja únicamente en el header
  `Authorization: Bearer …` hacia la instancia que él configuró.
  Puede borrarla desde el mismo panel.
- `VITE_FREELLMAPI_BASE_URL` y `VITE_FREELLMAPI_MODEL` son variables
  **públicas** (URL y nombre de modelo): no son secretos.
- En desarrollo, la app llama a la ruta relativa `/v1` y el dev server de
  Vite hace proxy hacia `FREELLMAPI_PROXY_TARGET` (def. `http://localhost:3001`).
  Ese destino vive solo en el proceso de Vite, no llega al navegador.
- En producción hay que publicar la URL completa de la instancia
  (`https://tu-dominio/v1`) y permitir el origen de la app en el servidor
  de FreeLLMAPI mediante `DASHBOARD_ORIGINS` (ver `.env.example` raíz).
- La salida del modelo se renderiza como **texto plano** (nunca HTML),
  el historial enviado se limita a los últimos 12 mensajes con tope de
  4000 caracteres por mensaje, hay timeout de 60 s y se bloquean los
  envíos duplicados mientras se espera respuesta.
- **Sin clave configurada, la app funciona en modo demo local** (respuestas
  por palabras clave en `Assistant.jsx`), igual que antes de la integración.

## Reglas de Firestore (plan Premium/Lifetime)

El control de acceso Premium/Lifetime se apoya en el campo `plan` de
`users/{uid}`, así que **las reglas desplegadas son la barrera de
seguridad real** (el chequeo en el cliente es solo UX). Este repo incluye
`firestore.rules` + `firebase.json` con una propuesta revisada contra el
código del cliente:

- Cada usuario solo lee **su** documento.
- El alta (`create`) solo se permite como `plan: "Free"` con
  `creditsTotal: 500` / `creditsUsed: 0` (si cambian los créditos de
  bienvenida en `Login.jsx`, actualizar también las reglas).
- Los updates del dueño no pueden tocar `plan`, `creditsTotal`,
  `creditsUsed`, `createdAt` ni `email` (sí `lastLogin`, `name`, …).
- Todo lo demás queda denegado por defecto.
- Premium/Lifetime se asigna por Admin SDK, consola o backend con
  credenciales de servicio (no pasan por estas reglas).

**No se tuvo acceso a las reglas actualmente desplegadas** en el proyecto
Firebase (ni se necesitan credenciales: nunca las compartas en el repo).
Checklist para el dueño del proyecto antes de desplegar:

1. Firebase Console → Firestore → Reglas: respalda las reglas actuales
   (Historial) y compáralas con `firestore.rules`. Si otros clientes de
   JARVIS (web/escritorio) escriben campos extra en `users/{uid}`,
   amplía las reglas en consecuencia.
2. Rules Playground, casos mínimos: otro usuario autenticado **no** puede
   leer tu doc; sin sesión, denegado; crear con `plan: "Premium"`,
   denegado; actualizar tu `plan` a Premium, denegado; actualizar tu
   `lastLogin`, permitido.
3. Despliegue: `firebase deploy --only firestore:rules` con la CLI
   iniciada con una cuenta con permisos en el proyecto (fusiona la
   sección `firestore` si ya existe un `firebase.json`).

## Uso

```bash
# 1) Terminal A: tu FreeLLMAPI (raíz de este repo)
npm run dev -w server        # escucha en http://localhost:3001

# 2) Terminal B: la app móvil integrada
cd integrations/jarvis-hrz-mobile
npm install
npm run dev                  # http://localhost:5173

# 3) En la app: icono de engranaje → pega tu clave unificada (Keys del
#    panel de FreeLLMAPI) → "Guardar y conectar". URL base: /v1 (dev).
```

## Verificación

```bash
node scripts/smoke-freellmapi.mjs   # cliente vs mock local (sin claves reales)
npm run build                       # build de producción con Vite
```

Notas pendientes fuera de esta integración: las reglas de seguridad de
Firestore (no están en ningún repo; el control de plan Premium/Lifetime
depende de ellas) y la actualización de dependencias de la app
(`npm audit` reporta vulnerabilidades en Vite/Firebase heredadas del
proyecto original).
