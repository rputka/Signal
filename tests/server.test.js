import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../server/app";

const profile = { name: "Sales", rowCount: 3, columns: [{ name: "region", type: "string" }, { name: "amount", type: "number" }] };
const chart = {
  type: "bar", title: "Amount by region", reason: "Compares regions", x: "region", y: "amount", low: null,
  aggregate: "sum", groupBy: null, dateUnit: null, filters: [], sort: "value_desc", limit: null,
};
const reply = (charts) => ({ output_text: JSON.stringify({ message: "Here it is.", charts, suggestions: ["a", "b", "c"] }) });

let server;
afterEach(() => server?.close());

// Runs the real server on a free port with a stand-in for OpenAI.
async function post({ create, body = { profile, request: "amount by region" }, token = "good", hasKey = true }) {
  const app = createApp({
    client: hasKey ? { responses: { create } } : null,
    model: "gpt-5.4-mini",
    getUser: async (value) => (value === "good" ? { objectId: "u1" } : null),
  });
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

describe("POST /api/chat", () => {
  it("returns checked charts", async () => {
    const result = await post({ create: vi.fn().mockResolvedValue(reply([chart])) });
    expect(result.status).toBe(200);
    expect(result.body.charts).toEqual([chart]);
    expect(result.body.suggestions).toHaveLength(2);
  });

  it("asks the model to fix a chart that uses a missing column", async () => {
    const create = vi.fn().mockResolvedValueOnce(reply([{ ...chart, y: "profit" }])).mockResolvedValueOnce(reply([chart]));
    const result = await post({ create });
    expect(result.body.charts[0].y).toBe("amount");
    expect(create.mock.calls[1][0].input.at(-1).content).toContain('"profit", which is not a column');
  });

  it("gives up politely when the second answer is also wrong", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await post({ create: vi.fn().mockResolvedValue(reply([{ ...chart, y: "profit" }])) });
    expect(result).toEqual({ status: 502, body: { error: expect.stringContaining("another way") } });
  });

  it("never calls OpenAI for someone who is not logged in", async () => {
    const create = vi.fn();
    expect((await post({ create, token: "stolen" })).status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("says how to fix a missing key or a rejected one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post({ hasKey: false })).body.error).toContain("OPENAI_API_KEY");
    server.close();
    const rejected = await post({ create: vi.fn().mockRejectedValue(Object.assign(new Error("bad key"), { status: 401 })) });
    expect(rejected.body.error).toContain("rejected the API key");
  });

  it("refuses malformed requests", async () => {
    expect((await post({ create: vi.fn(), body: { request: "hi" } })).status).toBe(400);
  });
});
