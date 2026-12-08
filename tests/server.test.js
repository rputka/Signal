import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../server/app";

const profile = { name: "Sales", rowCount: 3, columns: [{ name: "region", type: "string" }, { name: "amount", type: "number" }] };
const chart = {
  type: "bar", title: "Amount by region", reason: "Compares regions", x: "region", y: "amount", low: null,
  aggregate: "sum", groupBy: null, dateUnit: null, filters: [], sort: "value_desc", limit: null,
};
const reply = (charts, analyses = []) => ({ output_text: JSON.stringify({ message: "Here it is.", charts, analyses, suggestions: ["a", "b", "c"] }) });
const analysis = { type: "describe", title: "Amounts", columns: ["amount"], y: null, method: null, groupBy: null, filters: [] };
const results = [{ id: "A1", spec: analysis, result: { type: "describe", columns: [{ column: "amount", mean: 42.5, count: 3 }] } }];
const answer = (claims) => ({ output_text: JSON.stringify({ claims, suggestions: ["x", "y"] }) });

let server;
afterEach(() => server?.close());

// Runs the real server on a free port with a stand-in for OpenAI.
async function post({ create, body = { profile, request: "amount by region" }, token = "good", hasKey = true, path = "/api/chat" }) {
  const app = createApp({
    client: hasKey ? { responses: { create } } : null,
    model: "gpt-5.4-mini",
    getUser: async (value) => (value === "good" ? { objectId: "u1" } : null),
  });
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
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

describe("analyses and cited answers", () => {
  it("asks the model to fix an analysis that can't run", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(reply([], [{ ...analysis, type: "correlation", method: "pearson" }]))
      .mockResolvedValueOnce(reply([], [analysis]));
    const result = await post({ create });
    expect(result.body.analyses).toEqual([analysis]);
    expect(create.mock.calls[1][0].input.at(-1).content).toContain("at least 2 columns");
  });

  it("returns findings whose numbers match their sources", async () => {
    const claims = [{ kind: "finding", text: "Amounts average 42.5.", sources: ["A1"] }];
    const create = vi.fn().mockResolvedValue(answer(claims));
    const result = await post({ create, path: "/api/answer", body: { profile, request: "typical amount?", results } });
    expect(result.body).toMatchObject({ claims, removed: 0 });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("retries, then removes, a finding with an invented number", async () => {
    const good = { kind: "finding", text: "Amounts average 42.5.", sources: ["A1"] };
    const invented = { kind: "finding", text: "Amounts grew 12% last year.", sources: ["A1"] };
    const create = vi.fn().mockResolvedValue(answer([good, invented]));
    const result = await post({ create, path: "/api/answer", body: { profile, request: "typical amount?", results } });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].input.at(-1).content).toContain("12%");
    expect(result.body).toMatchObject({ claims: [good], removed: 1 });
  });

  it("writes a report and drops charts and sections that don't check out", async () => {
    const finding = { kind: "finding", text: "Amounts average 42.5.", sources: ["A1"] };
    const report = {
      title: "Sales",
      summary: [finding],
      sections: [
        { heading: "Typical sale", claims: [finding], chart },
        { heading: "Made up", claims: [{ kind: "finding", text: "Up 90%.", sources: ["A1"] }], chart: { ...chart, y: "profit" } },
      ],
    };
    const create = vi.fn().mockResolvedValue({ output_text: JSON.stringify(report) });
    const result = await post({ create, path: "/api/report", body: { profile, results } });
    expect(result.body.sections).toEqual([{ heading: "Typical sale", claims: [finding], chart }]);
  });

  it("refuses results in the wrong shape", async () => {
    const bad = [{ id: "<script>", spec: {}, result: {} }];
    expect((await post({ create: vi.fn(), path: "/api/answer", body: { profile, request: "x", results: bad } })).status).toBe(400);
  });
});
