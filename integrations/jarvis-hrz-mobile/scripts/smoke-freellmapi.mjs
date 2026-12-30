// Smoke test del cliente FreeLLMAPI contra un servidor mock local.
// No requiere una instancia real ni ninguna clave verdadera:
//   node scripts/smoke-freellmapi.mjs
import http from "node:http";
import assert from "node:assert/strict";

const { preguntarAFreeLLMAPI, mensajeErrorFreeLLMAPI, normalizarBaseUrl } =
  await import("../src/lib/freellmapi.js");

const CLAVE_OK = "clave-prueba-no-real";
let ultimaPeticion = null;

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    ultimaPeticion = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body || "{}") };
    res.setHeader("Content-Type", "application/json");
    if (req.headers.authorization === `Bearer ${CLAVE_OK}`) {
      res.end(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Hola desde el mock de FreeLLMAPI" } }],
        })
      );
    } else {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { message: "invalid api key" } }));
    }
  });
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();
const base = `http://127.0.0.1:${port}/v1`;

try {
  // Normalización de la URL base (acepta incluso la URL completa del endpoint)
  assert.equal(normalizarBaseUrl(`${base}/chat/completions/`), base);

  // 1) Con clave válida: responde y el header viaja tal cual
  const respuesta = await preguntarAFreeLLMAPI({
    historial: [{ role: "user", content: "hola" }],
    ajustes: { baseUrl: base, model: "auto", apiKey: CLAVE_OK },
  });
  assert.equal(respuesta, "Hola desde el mock de FreeLLMAPI");
  assert.equal(ultimaPeticion.auth, `Bearer ${CLAVE_OK}`);
  assert.equal(ultimaPeticion.url, "/v1/chat/completions");
  assert.equal(ultimaPeticion.body.model, "auto");
  assert.deepEqual(ultimaPeticion.body.messages, [{ role: "user", content: "hola" }]);

  // 2) Sin clave: el servidor mock devuelve 401 y el error es mapeado
  await assert.rejects(
    () =>
      preguntarAFreeLLMAPI({
        historial: [{ role: "user", content: "hola" }],
        ajustes: { baseUrl: base, model: "auto", apiKey: "" },
      }),
    (err) => err.status === 401
  );
  const mensaje401 = mensajeErrorFreeLLMAPI(Object.assign(new Error("HTTP 401"), { status: 401 }), { baseUrl: base });
  assert.match(mensaje401, /clave unificada/i);

  // 3) Servidor inalcanzable: error de red amigable
  const mensajeRed = mensajeErrorFreeLLMAPI(Object.assign(new Error("network"), { code: "red" }), { baseUrl: base });
  assert.match(mensajeRed, /No pude conectar/i);

  console.log("OK · cliente FreeLLMAPI: request autenticado, normalización de URL y mapeo de errores correctos.");
} finally {
  server.close();
}
