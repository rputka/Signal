import express from "express";

import { writeAnswer, writeReport } from "./analystAi.js";
import { askForCharts } from "./chartAi.js";

const MAX_RESULTS = 12;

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

  // Only logged-in users may spend the team's OpenAI credit.
  async function requireAi(req, res, next) {
    const token = (req.get("Authorization") || "").replace(/^Bearer /, "");
    const user = token && (await getUser(token));
    if (!user) return res.status(401).json({ error: "Your session has ended. Log in again." });

    if (!client) {
      return res.status(503).json({
        error: "AI is not set up yet. Add OPENAI_API_KEY to .env.local, then restart the app.",
      });
    }
    next();
  }

  const refuse = (res) => res.status(400).json({ error: "That request was missing something. Try again." });

  // Step 1: what to chart and which analyses to run.
  app.post("/api/chat", requireAi, async (req, res) => {
    const body = readBody(req.body);
    if (!body) return refuse(res);
    return res.json(await askForCharts({ client, model, ...body }));
  });

  // Step 2: the answer, written from results the browser calculated.
  app.post("/api/answer", requireAi, async (req, res) => {
    const body = readBody(req.body);
    const results = readResults(req.body?.results);
    if (!body || !results?.length) return refuse(res);
    return res.json(await writeAnswer({ client, model, ...body, results }));
  });

  // A report of the key findings, from a standard set of analyses.
  app.post("/api/report", requireAi, async (req, res) => {
    const profile = readProfile(req.body?.profile);
    const results = readResults(req.body?.results);
    if (!profile || !results?.length) return refuse(res);
    return res.json(await writeReport({ client, model, profile, results }));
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
  return [502, "Signal could not answer that. Try wording it another way."];
}

function readProfile(profile) {
  const isValid =
    Array.isArray(profile?.columns) &&
    profile.columns.length > 0 &&
    profile.columns.every((column) => typeof column?.name === "string" && typeof column?.type === "string");
  return isValid ? profile : null;
}

// Calculated results: [{ id: "A1", spec: {...}, result: {...} }].
function readResults(results) {
  if (!Array.isArray(results) || results.length > MAX_RESULTS) return null;
  const isValid = results.every(
    (item) => /^A\d{1,2}$/.test(item?.id) && item.spec && typeof item.spec === "object" && item.result && typeof item.result === "object",
  );
  return isValid ? results.map(({ id, spec, result }) => ({ id, spec, result })) : null;
}

// Keeps only the fields the AI needs, and refuses anything malformed.
function readBody(body) {
  const { request, history, currentChart } = body || {};
  const profile = readProfile(body?.profile);

  const isValid = typeof request === "string" && request.trim() && request.length <= 1000 && profile;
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
