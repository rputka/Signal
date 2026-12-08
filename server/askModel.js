/*
 * One structured request to OpenAI, with one chance to fix mistakes.
 *
 * Structured Outputs makes the model answer in exactly the JSON shape given.
 * `check` then looks at what it said (are the columns real? does every number
 * match a calculation?) and returns a list of problems. If there are any, the
 * model sees its own answer and the problems, and answers again.
 *
 * Returns { reply, problems }: the last reply and whatever is still wrong with
 * it, so each caller decides whether to give up or keep the good parts.
 */
export async function askModel({ client, model, instructions, input, name, schema, check }) {
  const messages = [...input];
  let reply = null;
  let problems = [];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await client.responses.create({
      model,
      instructions,
      input: messages,
      text: { format: { type: "json_schema", name, strict: true, schema } },
      // A little thinking picks better answers and still replies quickly.
      ...(/^(gpt-5|o\d)/.test(model) ? { reasoning: { effort: "low" } } : {}),
      store: false,
    });

    reply = parseReply(response.output_text);
    problems = reply ? check(reply) : ["The reply was not complete JSON."];
    if (problems.length === 0) return { reply, problems };

    // Show the model its own answer and what was wrong with it.
    messages.push(
      { role: "assistant", content: response.output_text || "(empty)" },
      { role: "user", content: `Fix these problems and answer again:\n${problems.join("\n")}` },
    );
  }

  return { reply, problems };
}

function parseReply(output) {
  try {
    return JSON.parse(output);
  } catch {
    return null;
  }
}

// Helpers for writing JSON schemas that Structured Outputs accepts.
export const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
export const text = { type: "string" };
export const list = (items) => ({ type: "array", items });
export const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

// The dataset summary, sent first in every request.
export const datasetMessage = (profile) => ({ role: "user", content: `<dataset>\n${JSON.stringify(profile)}\n</dataset>` });
