import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import OpenAI from "openai";

import { createApp } from "./app.js";
import { DEFAULT_MODEL } from "./chartAi.js";

// Starts the backend. In development Vite forwards /api here (vite.config.js).
// After `npm run build`, `npm start` serves the whole app from this one server.
const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { OPENAI_API_KEY, OPENAI_MODEL, VITE_PARSE_APP_ID, VITE_PARSE_JS_KEY } = process.env;
const parseUrl = process.env.VITE_PARSE_SERVER_URL || "https://parseapi.back4app.com";

// Asks Parse who a session token belongs to. Returns null if it is not valid.
async function getUser(token) {
  const response = await fetch(`${parseUrl}/users/me`, {
    headers: {
      "X-Parse-Application-Id": VITE_PARSE_APP_ID,
      "X-Parse-Javascript-Key": VITE_PARSE_JS_KEY,
      "X-Parse-Session-Token": token,
    },
  });
  return response.ok ? response.json() : null;
}

const app = createApp({
  client: OPENAI_API_KEY ? new OpenAI({ apiKey: OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 }) : null,
  model: OPENAI_MODEL || DEFAULT_MODEL,
  getUser,
});

const dist = path.join(root, "dist");
if (process.env.NODE_ENV === "production") {
  app.use(express.static(dist));
  // React Router owns every other address, so /datasets/abc survives a refresh.
  app.use((_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, "127.0.0.1", (error) => {
  if (error) {
    console.error(`[signal] Could not start on port ${port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`[signal] Server ready on http://127.0.0.1:${port} (AI ${OPENAI_API_KEY ? "on" : "off: no OPENAI_API_KEY"})`);
});
