# JARVIS-HRZ

Asistente móvil con acceso por Firebase (email, Google, GitHub) y panel restringido a planes **Premium** / **Lifetime**. Migrado a **React + Vite** y listo para desplegar en **Vercel**.

## Stack

- React 18 + React Router
- Vite
- Firebase Auth + Firestore

## Desarrollo local

```bash
npm install
npm run dev
```

Abre la URL que muestra Vite (por defecto `http://localhost:5173`).

## Build de producción

```bash
npm run build      # genera /dist
npm run preview    # previsualiza el build
```

## Variables de entorno (opcional pero recomendado)

La configuración de Firebase usa variables de entorno con respaldo a los valores del proyecto. Para sobreescribirlas crea un archivo `.env.local` (o configúralas en Vercel):

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MEASUREMENT_ID=...
```

## Integración con FreeLLMAPI (IA real)

El asistente puede responder con IA real a través de tu propia instancia de
[FreeLLMAPI](https://github.com/kalabu/freellmapi) (API compatible con OpenAI,
`POST /v1/chat/completions`, modelo `auto`), en lugar del modo demo local.

1. Levanta tu FreeLLMAPI y copia su **clave unificada** desde el panel (Keys).
2. En la app móvil, toca el **icono de engranaje** → *Conectar FreeLLMAPI*:
   - **URL base:** en desarrollo local déjala en `/v1` (el dev server de Vite
     hace proxy hacia `FREELLMAPI_PROXY_TARGET`, por defecto
     `http://localhost:3001`). En producción/despliegue, usa la URL pública
     completa de tu instancia, p. ej. `https://api.tu-dominio.com/v1`
     (o la variable pública `VITE_FREELLMAPI_BASE_URL`).
   - **Modelo:** `auto` por defecto (o `VITE_FREELLMAPI_MODEL`).
   - **Clave unificada:** escríbela en el campo de contraseña.
3. **Seguridad:** la clave se guarda únicamente en el `localStorage` del
   dispositivo del usuario. Nunca la pongas en el código ni en variables
   `VITE_*` (se publicarían en el bundle y cualquiera podría robar tu cuota).
   Puedes quitarla cuando quieras desde el mismo panel de ajustes.
4. **CORS en el servidor:** si la app corre en otro origen (dominio de
   Vercel, etc.), agrega ese origen a `DASHBOARD_ORIGINS` en el `.env` de
   FreeLLMAPI (separados por comas) y reinicia el servidor.
5. Sin clave configurada, la app sigue funcionando en **modo demo local**
   (respuestas por palabras clave, sin red).

> Nota de privacidad: con FreeLLMAPI conectado, el contenido del chat
> (hasta los últimos 12 mensajes) se envía a tu instancia, que lo enruta
> al proveedor/modelo que tengas configurado en tu cadena.

## Desplegar en Vercel

1. Sube el repositorio a GitHub/GitLab.
2. En [vercel.com](https://vercel.com) → **Add New Project** → importa el repo.
3. Vercel detecta Vite automáticamente:
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. (Opcional) Agrega las variables `VITE_FIREBASE_*` en **Settings → Environment Variables**.
5. Deploy.

O desde la CLI:

```bash
npm i -g vercel
vercel
```

### Nota sobre Firebase Auth

En la consola de Firebase → **Authentication → Settings → Authorized domains**, agrega el dominio de Vercel (`tu-proyecto.vercel.app` y tu dominio personalizado) para que el login con Google/GitHub funcione en producción.

El archivo `vercel.json` incluye el rewrite de SPA para que las rutas (`/app`) funcionen al recargar.

Y en Google Cloud Console restringe la API key del proyecto (API keys → HTTP referrers: solo los dominios donde corre la app).

### Reglas de Firestore (`firestore.rules`)

El archivo `firestore.rules` de este repo restringe `users/{uid}`: cada usuario solo puede leer su documento, crearlo únicamente con plan `Free` y créditos de bienvenida, y actualizar campos no sensibles (`lastLogin`, `name`, …). El **plan no se puede cambiar desde el cliente**; Premium/Lifetime se asigna por Admin SDK, consola de Firebase o un backend con credenciales de servicio.

Antes de desplegarlas: respalda las reglas actuales (Firebase Console → Firestore → Reglas → Historial), compáralas con las propuestas y pruébalas en Rules Playground (casos mínimos: otro usuario no puede leer tu doc; crear con `plan: "Premium"` debe ser denegado; actualizar `plan` debe ser denegado; actualizar `lastLogin` debe permitirse). Despliegue con la CLI de Firebase iniciada con una cuenta con permisos en el proyecto (nunca compartas credenciales en el repo): `firebase deploy --only firestore:rules`. Si ya existía un `firebase.json`, fusiona la sección `firestore` en lugar de reemplazarlo.
