import { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";

// Code-splitting por ruta: el panel del asistente solo se descarga
// cuando el usuario entra realmente a /app.
const Login = lazy(() => import("./pages/Login.jsx"));
const Assistant = lazy(() => import("./pages/Assistant.jsx"));

function Cargando() {
  return (
    <div className="screen-loader">
      <h1 className="brand-title">JARVIS-HRZ</h1>
      <div className="spinner"></div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = cargando sesión

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setUser(u || null));
  }, []);

  return (
    <Suspense fallback={<Cargando />}>
      <Routes>
        {/* Con sesión activa no se muestra el login: se va directo al panel.
            Assistant revalida el plan (Premium/Lifetime) y cierra sesión
            si no aplica, así que esta redirección no abre acceso indebido. */}
        <Route
          path="/"
          element={
            user === undefined ? <Cargando /> : user ? <Navigate to="/app" replace /> : <Login />
          }
        />
        <Route
          path="/app"
          element={
            user === undefined ? <Cargando /> : user ? <Assistant /> : <Navigate to="/" replace />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
