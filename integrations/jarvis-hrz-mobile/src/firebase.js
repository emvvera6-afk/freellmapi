// ============================================
// Configuración de Firebase · JARVIS-HRZ
// Usa variables de entorno (Vercel) con respaldo a los valores del proyecto.
//
// NOTA DE SEGURIDAD: la apiKey web de Firebase no es una contraseña, pero
// debe estar restringida en Google Cloud Console (API keys → HTTP referrers:
// solo los dominios de la app) y el control de acceso real está en las
// reglas de Firestore (ver firestore.rules). En producción, preferí
// configurar siempre las variables VITE_FIREBASE_*.
// ============================================
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, GithubAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCTm99ya0SIZeAROzdUzpTQToUfeRI9YJw",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "jarvis-8f65e.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "jarvis-8f65e",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "jarvis-8f65e.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "668597227006",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:668597227006:web:74741ec38a0bbbac0d84af",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-5CCDCD7X25",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
export const githubProvider = new GithubAuthProvider();

// Planes que SÍ pueden usar la versión móvil
export const PLANES_PERMITIDOS = ["Premium", "Lifetime"];
