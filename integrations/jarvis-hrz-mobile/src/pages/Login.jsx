import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import {
  auth,
  db,
  googleProvider,
  githubProvider,
  PLANES_PERMITIDOS,
} from "../firebase";
import Background from "../components/Background.jsx";

const PRICING_URL = "https://jarvis-hrz.com/pricing";

// ---------- Traducción de errores de Firebase ----------
function traducirError(code) {
  const mapa = {
    "auth/invalid-email": "El correo no es válido.",
    "auth/user-disabled": "Esta cuenta está deshabilitada.",
    "auth/user-not-found": "No existe una cuenta con este correo.",
    "auth/wrong-password": "Contraseña incorrecta.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/email-already-in-use": "Este correo ya está registrado.",
    "auth/weak-password": "La contraseña es demasiado débil.",
    "auth/popup-closed-by-user": "Cerraste la ventana antes de terminar.",
    "auth/cancelled-popup-request": "Operación cancelada.",
    "auth/account-exists-with-different-credential":
      "Ya existe una cuenta con este correo usando otro método de acceso.",
    "auth/network-request-failed": "Error de conexión. Revisa tu internet.",
    "auth/too-many-requests": "Demasiados intentos. Inténtalo más tarde.",
  };
  return mapa[code] || "Ocurrió un error. Inténtalo de nuevo.";
}

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState(null); // { message, type }
  const [modal, setModal] = useState(null); // { title, html }

  useEffect(() => {
    document.body.className = "login-body";
    return () => {
      document.body.className = "";
    };
  }, []);

  const isLogin = mode === "login";

  function switchMode(newMode) {
    setMode(newMode);
    setAlert(null);
  }

  // ---------- Verificación de plan ----------
  async function verificarAcceso(user) {
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ok: false, plan: null, motivo: "sin-cuenta" };
    const plan = snap.data().plan || "Free";
    if (!PLANES_PERMITIDOS.includes(plan)) return { ok: false, plan, motivo: "plan-free" };
    return { ok: true, plan, motivo: null };
  }

  // ---------- Flujo común tras autenticar ----------
  async function procesarUsuario(user, { crearSiFalta = false } = {}) {
    if (crearSiFalta) {
      const ref = doc(db, "users", user.uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          plan: "Free",
          creditsTotal: 500,
          creditsUsed: 0,
          name: user.displayName || name.trim() || "Usuario",
          email: user.email,
          createdAt: serverTimestamp(),
          lastLogin: serverTimestamp(),
        });
      }
    }

    const { ok, motivo } = await verificarAcceso(user);
    if (ok) {
      navigate("/app");
      return;
    }

    await signOut(auth);

    if (motivo === "plan-free") {
      setModal({
        title: "Acceso solo para Premium",
        html: "No puedes continuar con JARVIS en la versión móvil. El acceso está reservado para cuentas <strong>Premium</strong> y <strong>Lifetime</strong>. Adquiere un plan para desbloquear tu asistente.",
      });
    } else {
      setModal({
        title: "Necesitas un plan activo",
        html: "No encontramos una cuenta con plan válido. Adquiere un plan <strong>Premium</strong> o <strong>Lifetime</strong> para usar JARVIS en el móvil.",
      });
    }
  }

  // ---------- Envío del formulario (email) ----------
  async function handleSubmit(e) {
    e.preventDefault();
    setAlert(null);

    if (!email.trim() || !password) {
      setAlert({ message: "Ingresa tu correo y contraseña.", type: "error" });
      return;
    }
    if (mode === "register" && password.length < 6) {
      setAlert({ message: "La contraseña debe tener al menos 6 caracteres.", type: "error" });
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await procesarUsuario(cred.user);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const nombre = name.trim();
        if (nombre) await updateProfile(cred.user, { displayName: nombre });
        await procesarUsuario(cred.user, { crearSiFalta: true, esRegistro: true });
      }
    } catch (err) {
      setAlert({ message: traducirError(err.code), type: "error" });
    } finally {
      setLoading(false);
    }
  }

  // ---------- Proveedores ----------
  async function loginConProveedor(provider) {
    setAlert(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, provider);
      await procesarUsuario(cred.user, { crearSiFalta: true });
    } catch (err) {
      setAlert({ message: traducirError(err.code), type: "error" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Background />

      <main className="login-wrapper">
        <header className="login-header">
          <h1 className="brand-title">JARVIS-HRZ</h1>
          <p className="brand-subtitle">Inicia sesión para activar tu asistente</p>
        </header>

        <section className="card auth-card">
          <div className="tabs">
            <button
              className={`tab ${isLogin ? "tab-active" : ""}`}
              type="button"
              onClick={() => switchMode("login")}
            >
              Iniciar sesión
            </button>
            <button
              className={`tab ${!isLogin ? "tab-active" : ""}`}
              type="button"
              onClick={() => switchMode("register")}
            >
              Crear cuenta
            </button>
          </div>

          <form className="auth-form" autoComplete="on" noValidate onSubmit={handleSubmit}>
            {!isLogin && (
              <div className="field">
                <label htmlFor="name">Nombre completo</label>
                <div className="input-shell">
                  <input
                    type="text"
                    id="name"
                    placeholder="Tu nombre"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Correo electrónico</label>
              <div className="input-shell">
                <input
                  type="email"
                  id="email"
                  placeholder="tucorreo@ejemplo.com"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="password">Contraseña</label>
              <div className="input-shell">
                <input
                  type={showPass ? "text" : "password"}
                  id="password"
                  placeholder="••••••••"
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="eye-btn"
                  aria-label="Mostrar contraseña"
                  style={{ color: showPass ? "var(--cyan)" : "" }}
                  onClick={() => setShowPass((v) => !v)}
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            {alert && (
              <div className={`alert alert-${alert.type}`}>{alert.message}</div>
            )}

            <button type="submit" className="btn btn-primary" disabled={loading}>
              <span className="btn-label" style={{ opacity: loading ? 0.5 : 1 }}>
                {isLogin ? "Entrar" : "Crear cuenta"}
              </span>
              {loading && <span className="spinner"></span>}
            </button>
          </form>

          <div className="divider"><span>o continúa con</span></div>

          <div className="providers">
            <button
              className="btn btn-provider"
              type="button"
              disabled={loading}
              onClick={() => loginConProveedor(googleProvider)}
            >
              <svg width="20" height="20" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>Continuar con Google</span>
            </button>

            <button
              className="btn btn-provider"
              type="button"
              disabled={loading}
              onClick={() => loginConProveedor(githubProvider)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 .5C5.37.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58 0-.29-.01-1.04-.02-2.05-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.34-5.47-5.95 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.17 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 016 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.65.24 2.87.12 3.17.77.84 1.23 1.91 1.23 3.22 0 4.62-2.81 5.64-5.49 5.94.43.37.82 1.1.82 2.22 0 1.6-.01 2.9-.01 3.29 0 .32.21.7.83.58C20.56 22.29 24 17.8 24 12.5 24 5.87 18.63.5 12 .5z" />
              </svg>
              <span>Continuar con GitHub</span>
            </button>
          </div>

          <p className="access-note">
            Acceso exclusivo para cuentas <strong>Premium</strong> y <strong>Lifetime</strong>.
          </p>
        </section>
      </main>

      {modal && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <section className="card modal">
            <div className="modal-ico modal-ico-lock">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <h3>{modal.title}</h3>
            <p dangerouslySetInnerHTML={{ __html: modal.html }} />
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  window.open(PRICING_URL, "_blank", "noopener,noreferrer");
                  setModal(null);
                }}
              >
                Adquirir un plan
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setModal(null)}>
                Ahora no
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
