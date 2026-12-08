import { getSessionToken } from "./AuthService";

/*
 * Calls Signal's own Express server, which talks to OpenAI. The browser never
 * sees the OpenAI key.
 *
 * `request` is what the user typed, `history` is the recent conversation and
 * `currentChart` is the chart on screen, so "only show 2015" makes sense.
 * Returns { message, charts, analyses, suggestions }.
 */
export const askSignal = ({ profile, request, history, currentChart }) =>
  post("/api/chat", { profile, request, history, currentChart });

// Step 2: `results` are analyses the browser ran, [{ id, spec, result }].
// Returns { claims, removed, suggestions }, every finding citing result ids.
export const askAnalyst = ({ profile, request, history, results }) =>
  post("/api/answer", { profile, request, history, results });

// Returns { title, summary, sections, removed } for the Report tab.
export const askForReport = ({ profile, results }) => post("/api/report", { profile, results });

async function post(url, body) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Lets the server confirm the request comes from a logged-in user.
        Authorization: `Bearer ${getSessionToken()}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Signal's server could not be reached. Is it running?");
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error || "Signal's server is not responding. Start the app with npm run dev.");
  }
  return result;
}
