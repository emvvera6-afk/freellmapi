import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db, PLANES_PERMITIDOS } from "../firebase";
import Background from "../components/Background.jsx";
import {
  cargarAjustes,
  guardarAjustes,
  hayApiKey,
  preguntarAFreeLLMAPI,
  mensajeErrorFreeLLMAPI,
} from "../lib/freellmapi.js";

// ---------- Herramientas (solo interfaz) ----------
// Con FreeLLMAPI conectado, pulsar una herramienta envía una orden real
// al modelo. Sin clave, se muestra la respuesta demo local (`respuesta`).
const HERRAMIENTAS = [
  {
    id: "apps",
    titulo: "Abrir apps",
    desc: "Inicia aplicaciones del teléfono por voz o texto.",
    icon: `<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>`,
    respuesta: "Abriendo aplicaciones… (demo) Dime qué app quieres iniciar: WhatsApp, Cámara, Ajustes…",
  },
  {
    id: "mensajes",
    titulo: "Mensajes",
    desc: "Redacta y responde mensajes automáticamente.",
    icon: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`,
    respuesta: "Listo para redactar mensajes. ¿A quién quieres escribir y qué debo decir?",
  },
  {
    id: "llamadas",
    titulo: "Llamadas",
    desc: "Realiza llamadas a tus contactos.",
    icon: `<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>`,
    respuesta: "¿A quién deseas llamar? Dime el nombre del contacto.",
  },
  {
    id: "clima",
    titulo: "Clima",
    desc: "Consulta el clima de tu ubicación.",
    icon: `<path d="M17.5 19a4.5 4.5 0 1 0 0-9 6 6 0 0 0-11.5 2A4 4 0 0 0 6 19z"/>`,
    respuesta: "Consultando el clima… (demo) En tu zona: 24°C, parcialmente nublado.",
  },
  {
    id: "recordatorios",
    titulo: "Recordatorios",
    desc: "Crea alarmas y recordatorios rápidos.",
    icon: `<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>`,
    respuesta: "¿Qué recordatorio quieres crear y a qué hora?",
  },
  {
    id: "musica",
    titulo: "Música",
    desc: "Reproduce música y controla el audio.",
    icon: `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`,
    respuesta: "Reproduciendo música… (demo) ¿Qué canción o artista quieres escuchar?",
  },
];

const SYSTEM_PROMPT =
  "Eres JARVIS-HRZ, un asistente personal que ayuda por chat y voz en español. " +
  "Responde de forma breve, clara y útil. Eres una interfaz web: NO puedes abrir apps, " +
  "hacer llamadas, enviar mensajes ni reproducir música en el teléfono real, y no tienes " +
  "acceso al clima en tiempo real. Si el usuario pide algo así, explícitas qué harías, " +
  "pídele los datos o su confirmación, y no finjas que ya lo ejecutaste. " +
  "Las herramientas disponibles en la interfaz son: abrir apps, mensajes, llamadas, clima, " +
  "recordatorios y música; cuando el usuario las use, ayúdale con el siguiente paso.";

function saludoHora() {
  const h = new Date().getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

// Respuestas demo locales (cuando no hay clave de FreeLLMAPI configurada)
function interpretar(orden) {
  const o = orden.toLowerCase();
  if (o.includes("hola") || o.includes("buenas")) return "Hola. Estoy listo para ayudarte.";
  if (o.includes("abre") || o.includes("app")) return "Abriendo la aplicación solicitada… (demo)";
  if (o.includes("mensaje") || o.includes("escrib")) return "Preparando el mensaje… ¿Confirmas el envío?";
  if (o.includes("llama")) return "Iniciando la llamada… (demo)";
  if (o.includes("clima") || o.includes("tiempo")) return "En tu zona: 24°C, parcialmente nublado.";
  if (o.includes("hora"))
    return `Son las ${new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}.`;
  if (o.includes("gracias")) return "Un placer. Aquí estaré cuando me necesites.";
  return "Entendido. Esta es una demostración de interfaz, la ejecución real llegará pronto.";
}

export default function Assistant() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState("—");
  const [userName, setUserName] = useState("Usuario");
  const [greeting, setGreeting] = useState("Hola");
  const [status, setStatus] = useState("Asistente en línea");
  const [listening, setListening] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    {
      who: "jarvis",
      text: "Sistemas activos. Soy JARVIS, tu asistente personal. Puedo abrir aplicaciones, responder mensajes y ayudarte con tus tareas. ¿Qué necesitas? Si configuras FreeLLMAPI (icono de engranaje), respondo con IA real; si no, uso un modo demo local.",
    },
  ]);
  const [enviando, setEnviando] = useState(false);

  // ---------- Configuración de FreeLLMAPI ----------
  const [ajustes, setAjustes] = useState(() => cargarAjustes());
  const [ajustesOpen, setAjustesOpen] = useState(false);
  const [borrador, setBorrador] = useState(() => cargarAjustes());

  const chatEndRef = useRef(null);
  const recognitionRef = useRef(null);
  // Refs "siempre actuales" para callbacks (voz, respuestas async) que
  // capturarían closures viejas de useState/useEffect.
  const messagesRef = useRef(messages);
  const ajustesRef = useRef(ajustes);
  const enviarOrdenRef = useRef(null);

  useEffect(() => {
    document.body.className = "app-body";
    return () => {
      document.body.className = "";
    };
  }, []);

  // ---------- Protección de ruta + carga de plan ----------
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        navigate("/");
        return;
      }
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        const userPlan = snap.exists() ? snap.data().plan || "Free" : "Free";

        if (!PLANES_PERMITIDOS.includes(userPlan)) {
          await signOut(auth);
          navigate("/");
          return;
        }

        const nombre = user.displayName || (snap.exists() ? snap.data().name : null) || "Usuario";
        setUserName(nombre.split(" ")[0]);
        setGreeting(saludoHora());
        setPlan(userPlan);
        setLoading(false);
      } catch (err) {
        console.error(err);
        navigate("/");
      }
    });
    return unsub;
  }, [navigate]);

  // ---------- Auto-scroll del chat ----------
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  // Mantener refs al día (la última enviarOrden siempre accesible para la voz)
  useEffect(() => {
    enviarOrdenRef.current = enviarOrden;
  });

  function agregarMensaje(text, who = "jarvis") {
    const nuevo = { who, text };
    messagesRef.current = [...messagesRef.current, nuevo];
    setMessages(messagesRef.current);
  }

  // Genera la respuesta: FreeLLMAPI si hay clave; demo local si no.
  // `textoDemo` se usa solo en modo demo. La respuesta de la IA se
  // renderiza siempre como texto (nunca HTML), sin dangerouslySetInnerHTML.
  async function generarRespuesta(textoDemo) {
    const aj = ajustesRef.current;
    setStatus("Procesando…");

    if (!hayApiKey(aj)) {
      await new Promise((r) => setTimeout(r, 450));
      agregarMensaje(textoDemo);
      setStatus("Asistente en línea");
      return;
    }

    try {
      const historial = [
        { role: "system", content: SYSTEM_PROMPT },
        ...messagesRef.current.slice(-12).map((m) => ({
          role: m.who === "user" ? "user" : "assistant",
          // Tope por mensaje: evita payloads enormes y gasto de cuota por accidente.
          content: m.text.slice(0, 4000),
        })),
      ];
      const respuesta = await preguntarAFreeLLMAPI({ historial, ajustes: aj });
      agregarMensaje(respuesta);
    } catch (err) {
      agregarMensaje(mensajeErrorFreeLLMAPI(err, aj));
    } finally {
      setStatus("Asistente en línea");
    }
  }

  function enviarOrden(textoDirecto) {
    const texto = (textoDirecto ?? input).trim();
    if (!texto || enviando) return;
    agregarMensaje(texto, "user");
    setInput("");
    setEnviando(true);
    void generarRespuesta(interpretar(texto)).finally(() => setEnviando(false));
  }

  function usarHerramienta(tool) {
    if (enviando) return;
    agregarMensaje(`Usar herramienta: ${tool.titulo}`, "user");
    setEnviando(true);
    void generarRespuesta(tool.respuesta).finally(() => setEnviando(false));
  }

  // ---------- Reconocimiento de voz ----------
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition();
    recognition.lang = "es-ES";
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      const texto = e.results[0][0].transcript;
      enviarOrdenRef.current?.(texto);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = (e) => {
      setListening(false);
      setStatus("Asistente en línea");
      const code = e?.error || "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        agregarMensaje(
          "No pude activar el micrófono: este navegador o ventana bloqueó el permiso. Escríbeme por texto, o abre la app en Chrome/Android fuera de un marco (preview) y permite el micrófono cuando lo pida."
        );
      } else if (code === "audio-capture") {
        agregarMensaje(
          "No detecté un micrófono disponible en este dispositivo o navegador. Puedes escribirme por texto."
        );
      } else if (code === "no-speech") {
        agregarMensaje("No te escuché. Toca el micrófono de nuevo y habla cuando diga «Escuchando…».");
      } else if (code !== "aborted") {
        agregarMensaje("El reconocimiento de voz falló. Puedes escribirme la orden por texto.");
      }
    };
    recognitionRef.current = recognition;
    return () => {
      try {
        recognition.abort();
      } catch {
        /* ya estaba detenido */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function activarMicro() {
    if (enviando) return;
    const recognition = recognitionRef.current;
    if (!recognition) {
      agregarMensaje(
        "El reconocimiento de voz no está disponible en este navegador o ventana (en previews y en Safari de iPhone suele estar bloqueado). Escríbeme la orden por texto."
      );
      return;
    }
    setListening(true);
    setStatus("Escuchando…");
    try {
      recognition.start();
    } catch (_) {
      /* ya estaba activo */
    }
  }

  async function cerrarSesion() {
    await signOut(auth);
    navigate("/");
  }

  // ---------- Ajustes de FreeLLMAPI ----------
  function abrirAjustes() {
    setBorrador(ajustesRef.current);
    setAjustesOpen(true);
  }

  function guardarFormularioAjustes(e) {
    e.preventDefault();
    const nuevos = {
      baseUrl: borrador.baseUrl.trim() || "/v1",
      model: borrador.model.trim() || "auto",
      apiKey: borrador.apiKey.trim(),
    };
    guardarAjustes(nuevos);
    ajustesRef.current = nuevos;
    setAjustes(nuevos);
    setAjustesOpen(false);
    agregarMensaje(
      hayApiKey(nuevos)
        ? `FreeLLMAPI conectado (modelo ${nuevos.model}). Ahora respondo con IA real. Prueba preguntándome algo.`
        : "Configuración guardada. Sin clave seguiré en modo demo local."
    );
  }

  function quitarClave() {
    setBorrador((b) => ({ ...b, apiKey: "" }));
  }

  if (loading) {
    return (
      <div className="screen-loader">
        <h1 className="brand-title">JARVIS-HRZ</h1>
        <div className="spinner"></div>
      </div>
    );
  }

  const conectado = hayApiKey(ajustes);

  return (
    <>
      <Background />

      <header className="app-header">
        <div className="app-brand">
          <img src="/logo.jpeg" alt="JARVIS-HRZ" className="brand-logo" />
          <div>
            <h1>JARVIS-HRZ</h1>
            <span className="plan-chip">{plan}</span>
          </div>
        </div>
        <div className="header-actions">
          <button
            className="icon-btn"
            aria-label="Configurar FreeLLMAPI"
            title={conectado ? "FreeLLMAPI conectado — editar configuración" : "Conectar FreeLLMAPI"}
            onClick={abrirAjustes}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button className="icon-btn" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={cerrarSesion}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>
      </header>

      <main className="app-main">
        <section className="assistant-core">
          <div className="core-ring">
            <div className="ring ring-1"></div>
            <div className="ring ring-2"></div>
            <div className="ring ring-3"></div>
            <img src="/logo.jpeg" alt="JARVIS-HRZ" className="core-logo" />
          </div>
          <h2>
            {greeting}, <span>{userName}</span>
          </h2>
          <p>¿En qué puedo ayudarte hoy?</p>
          <div className="core-status">
            <span className="dot"></span>
            <span>{enviando ? status : conectado ? "FreeLLMAPI conectado" : status}</span>
          </div>
        </section>

        <h3 className="section-title">Herramientas</h3>
        <div className="tools-grid">
          {HERRAMIENTAS.map((t) => (
            <button key={t.id} className="tool-card" onClick={() => usarHerramienta(t)}>
              <span className="tool-ico">
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: t.icon }}
                />
              </span>
              <h3>{t.titulo}</h3>
              <p>{t.desc}</p>
            </button>
          ))}
        </div>

        <h3 className="section-title">Conversación</h3>
        <div className="chat-log">
          {messages.map((m, i) => (
            <div key={i} className={`msg msg-${m.who}`}>
              {m.text}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>
      </main>

      <form
        className="app-input"
        onSubmit={(e) => {
          e.preventDefault();
          enviarOrden();
        }}
      >
        <button
          type="button"
          className={`mic-btn ${listening ? "listening" : ""}`}
          aria-label="Hablar"
          onClick={activarMicro}
          disabled={enviando}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="23" />
          </svg>
        </button>
        <div className="input-shell">
          <input
            type="text"
            aria-label="Escribe una orden"
            placeholder="Escribe una orden…"
            autoComplete="off"
            enterKeyHint="send"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        <button type="submit" className="send-btn" aria-label="Enviar" disabled={enviando}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>

      {ajustesOpen && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setAjustesOpen(false)}>
          <section className="card modal">
            <h3>Conectar FreeLLMAPI</h3>
            <p>
              Pega la <strong>clave unificada</strong> de tu panel de FreeLLMAPI (Keys). Se guarda{" "}
              <strong>solo en este dispositivo</strong> y nunca se incluye en el código de la app.
              Sin clave, JARVIS sigue en modo demo local.
            </p>
            <form className="settings-form" onSubmit={guardarFormularioAjustes}>
              <div className="field">
                <label htmlFor="fl-base">URL base de FreeLLMAPI</label>
                <div className="input-shell">
                  <input
                    type="text"
                    id="fl-base"
                    placeholder="/v1 o https://tu-servidor/v1"
                    autoComplete="off"
                    value={borrador.baseUrl}
                    onChange={(e) => setBorrador((b) => ({ ...b, baseUrl: e.target.value }))}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="fl-model">Modelo</label>
                <div className="input-shell">
                  <input
                    type="text"
                    id="fl-model"
                    placeholder="auto"
                    autoComplete="off"
                    value={borrador.model}
                    onChange={(e) => setBorrador((b) => ({ ...b, model: e.target.value }))}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="fl-key">Clave unificada</label>
                <div className="input-shell">
                  <input
                    type="password"
                    id="fl-key"
                    placeholder="freellmapi-…"
                    autoComplete="off"
                    value={borrador.apiKey}
                    onChange={(e) => setBorrador((b) => ({ ...b, apiKey: e.target.value }))}
                  />
                </div>
              </div>

              <p className="settings-note">
                En desarrollo local deja la URL en <strong>/v1</strong>: el dev server la proxies hacia
                tu FreeLLMAPI (FREELLMAPI_PROXY_TARGET, por defecto http://localhost:3001). En
                producción/despliegue usa la URL pública completa, p. ej. https://tu-dominio/v1, y
                permite este origen en el servidor de FreeLLMAPI (DASHBOARD_ORIGINS).
              </p>

              <div className="modal-actions">
                <button type="submit" className="btn btn-primary">
                  Guardar y conectar
                </button>
                {normalizarHayClaveBorrador(borrador) && (
                  <button type="button" className="btn btn-ghost" onClick={quitarClave}>
                    Quitar clave guardada
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => setAjustesOpen(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

function normalizarHayClaveBorrador(b) {
  return Boolean(String(b?.apiKey || "").trim());
}
