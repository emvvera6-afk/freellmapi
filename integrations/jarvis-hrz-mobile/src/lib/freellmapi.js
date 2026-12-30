// ============================================
// Cliente FreeLLMAPI · JARVIS-HRZ
// API compatible con OpenAI: POST {base}/chat/completions
// Docs locales del servidor: POST /v1/chat/completions, modelo "auto".
//
// SEGURIDAD:
// - La clave unificada NUNCA vive en el código ni en variables VITE_*
//   (todo lo que entra al bundle del navegador es público).
// - La escribe el usuario en los ajustes de la app y se guarda solo en
//   el localStorage de su dispositivo. Viaja únicamente como header
//   Authorization hacia la instancia que él mismo configuró.
// - La URL base y el modelo sí pueden venir de variables públicas
//   VITE_FREELLMAPI_BASE_URL / VITE_FREELLMAPI_MODEL (no son secretos).
// ============================================

const viteEnv = import.meta.env ?? {};

const DEFAULT_BASE_URL = (viteEnv.VITE_FREELLMAPI_BASE_URL || "/v1").trim();
const DEFAULT_MODEL = (viteEnv.VITE_FREELLMAPI_MODEL || "auto").trim() || "auto";

const STORAGE_KEY = "jarvis-freellmapi-settings-v1";

export const AJUSTES_FREELLMAPI_DEFAULT = {
  baseUrl: DEFAULT_BASE_URL,
  model: DEFAULT_MODEL,
  apiKey: "",
};

function tieneLocalStorage() {
  try {
    return typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function cargarAjustes() {
  if (!tieneLocalStorage()) return { ...AJUSTES_FREELLMAPI_DEFAULT };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...AJUSTES_FREELLMAPI_DEFAULT };
    const parsed = JSON.parse(raw);
    return {
      baseUrl: String(parsed.baseUrl || "").trim() || DEFAULT_BASE_URL,
      model: String(parsed.model || "").trim() || DEFAULT_MODEL,
      apiKey: String(parsed.apiKey || ""),
    };
  } catch {
    return { ...AJUSTES_FREELLMAPI_DEFAULT };
  }
}

export function guardarAjustes(ajustes) {
  if (!tieneLocalStorage()) return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: String(ajustes?.baseUrl || "").trim() || DEFAULT_BASE_URL,
        model: String(ajustes?.model || "").trim() || DEFAULT_MODEL,
        apiKey: normalizarApiKey(ajustes?.apiKey),
      })
    );
  } catch {
    // Modo privado / cuota llena: la configuración simplemente no persiste.
  }
}

export function normalizarApiKey(apiKey) {
  return String(apiKey || "")
    .trim()
    .replace(/^Bearer\s+/i, "")
    .trim();
}

export function hayApiKey(ajustes) {
  return Boolean(normalizarApiKey(ajustes?.apiKey));
}

// Acepta "http://localhost:3001/v1", "/v1" o incluso la URL completa del
// endpoint (".../v1/chat/completions") y devuelve la base sin barra final.
export function normalizarBaseUrl(baseUrl) {
  let base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return DEFAULT_BASE_URL;
  base = base.replace(/\/chat\/completions$/, "");
  return base || DEFAULT_BASE_URL;
}

function extraerContenido(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  // Algunos proveedores devuelven el contenido como partes OpenAI.
  if (Array.isArray(content)) {
    return content
      .map((parte) => (typeof parte === "string" ? parte : parte?.text || parte?.content || ""))
      .join("")
      .trim();
  }
  return "";
}

/**
 * Envía el historial a FreeLLMAPI y devuelve el texto de la respuesta.
 * Lanza un Error con .status (HTTP) o .code ("timeout" | "red") para que
 * la UI pueda mostrar un mensaje amigable sin filtrar detalles internos.
 */
export async function preguntarAFreeLLMAPI({ historial, ajustes, timeoutMs = 60000 }) {
  const base = normalizarBaseUrl(ajustes?.baseUrl);
  const apiKey = normalizarApiKey(ajustes?.apiKey);

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: String(ajustes?.model || "").trim() || "auto",
        messages: historial,
        stream: false,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      const timeoutError = new Error("timeout");
      timeoutError.code = "timeout";
      throw timeoutError;
    }
    const networkError = new Error("network");
    networkError.code = "red";
    networkError.cause = err;
    throw networkError;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const httpError = new Error(`HTTP ${res.status}`);
    httpError.status = res.status;
    throw httpError;
  }

  const data = await res.json().catch(() => null);
  const respuesta = extraerContenido(data).trim();
  if (!respuesta) {
    const emptyError = new Error("empty");
    emptyError.code = "vacia";
    throw emptyError;
  }
  return respuesta;
}

// Mensajes amigables en español. No se muestra el cuerpo de error del
// servidor: solo el código HTTP, para no filtrar detalles internos.
export function mensajeErrorFreeLLMAPI(err, ajustes) {
  const base = normalizarBaseUrl(ajustes?.baseUrl);
  if (err?.code === "timeout") {
    return "La petición a FreeLLMAPI tardó demasiado y la cancelé. Inténtalo de nuevo en un momento.";
  }
  if (err?.code === "red") {
    return `No pude conectar con FreeLLMAPI en ${base}. Revisa que el servidor esté encendido, que la URL sea correcta y —si la app está en otro origen— que ese origen esté permitido en el servidor (DASHBOARD_ORIGINS).`;
  }
  if (err?.code === "vacia") {
    return "FreeLLMAPI respondió, pero sin contenido. Inténtalo de nuevo.";
  }
  switch (err?.status) {
    case 401:
    case 403:
      return "FreeLLMAPI rechazó la clave unificada (401/403). Revisa la clave en los ajustes (icono de engranaje) o genera una nueva en el panel de FreeLLMAPI → Keys.";
    case 404:
      return `No se encontró el endpoint en ${base}. La URL base debe terminar en /v1 (nada más hace falta: la app agrega /chat/completions).`;
    case 429:
      return "FreeLLMAPI devolvió 429 (límite de peticiones o de cuota alcanzado). Espera un momento e inténtalo de nuevo.";
    default:
      if (err?.status >= 500) {
        return `FreeLLMAPI devolvió un error de servidor (HTTP ${err.status}). Inténtalo de nuevo en un momento.`;
      }
      return "Algo salió mal al contactar a FreeLLMAPI. Inténtalo de nuevo.";
  }
}
