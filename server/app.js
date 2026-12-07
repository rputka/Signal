import express from "express";

import { askForCharts } from "./chartAi.js";

/*
 * Signal's backend. It exists for one reason: the OpenAI key must never reach
 * the browser. Datasets are still read and saved through Parse.
 *
 * `client` (OpenAI) and `getUser` (the session check) are passed in, so the
 * tests can run this server without a network.
 */
export function createApp({ client, model, getUser }) {
  const app = express();
  app.use(express.json({ limit: "300kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, ai: Boolean(client) });
  });

  app.post("/api/chat", async (req, res) => {
    // Only logged-in users may spend the team's OpenAI credit.
    const token = (req.get("Authorization") || "").replace(/^Bearer /, "");
    const user = token && (await getUser(token));
    if (!user) return res.status(401).json({ error: "Your session has ended. Log in again." });

    if (!client) {
      return res.status(503).json({
        error: "AI is not set up yet. Add OPENAI_API_KEY to .env.local, then restart the app.",
      });
    }

    const body = readBody(req.body);
    if (!body) return res.status(400).json({ error: "That request was missing something. Try again." });

    return res.json(await askForCharts({ client, model, ...body }));
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "There is nothing at this address." });
  });

  // Express 5 sends errors from async routes here. The details go to the
  // terminal, and the user gets something they can act on.
  // eslint-disable-next-line no-unused-vars -- Express needs all four arguments.
  app.use((error, _req, res, _next) => {
    console.error("[signal]", error.status || "", error.message);
    const [status, message] = explain(error);
    res.status(status).json({ error: message });
  });

  return app;
}

function explain(error) {
  if (error.type === "entity.too.large") return [413, "This dataset has too many columns to describe to the AI."];
  if (error.status === 401) return [502, "OpenAI rejected the API key. Check OPENAI_API_KEY in .env.local."];
  if (error.status === 429) return [502, "OpenAI is out of credit or too busy. Check billing, or try again in a minute."];
  if (error.status === 404) return [502, "OpenAI does not offer this model to your key. Check OPENAI_MODEL in .env.local."];
  return [502, "Signal could not make that chart. Try wording it another way."];
}

// Keeps only the fields the AI needs, and refuses anything malformed.
function readBody(body) {
  const { profile, request, history, currentChart } = body || {};

  const isValid =
    typeof request === "string" &&
    request.trim() &&
    request.length <= 1000 &&
    Array.isArray(profile?.columns) &&
    profile.columns.length > 0 &&
    profile.columns.every((column) => typeof column?.name === "string" && typeof column?.type === "string");
  if (!isValid) return null;

  return {
    profile,
    request: request.trim(),
    history: (Array.isArray(history) ? history : [])
      .filter((message) => ["user", "assistant"].includes(message?.role) && typeof message.text === "string")
      .slice(-8)
      .map(({ role, text }) => ({ role, text: text.slice(0, 1500) })),
    currentChart: currentChart && typeof currentChart === "object" ? currentChart : null,
  };
}
