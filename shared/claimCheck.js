/*
 * Checks the AI's written claims against the results Signal calculated.
 *
 * An answer is a list of claims. A "finding" states something about the data
 * and must cite at least one result by id ("A1"). Every number written in a
 * finding must match a number in the results it cites, after rounding the
 * way a person would. A "note" (like "Here is what I found") cites nothing and
 * may not contain numbers. Anything else is sent back to the model to fix.
 */

// Numbers as people write them: "1,461", "-0.82", "35.6%", "2.4k", "1.2 million".
const NUMBER = /(?<![\w.])[-−]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|k\b|K\b|thousand\b|million\b|M\b|billion\b|bn\b))?/g;
const SCALE = { k: 1e3, thousand: 1e3, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9 };

export function numbersIn(text) {
  return [...String(text).matchAll(NUMBER)].map(([match]) => {
    const isPercent = match.endsWith("%");
    const unit = /([A-Za-z]+)$/.exec(match)?.[1]?.toLowerCase();
    const digits = match.replace(/[%A-Za-z\s,]/g, "").replace("−", "-");
    const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
    return { text: match, value: Number(digits) * (SCALE[unit] || 1), decimals, isPercent, isScaled: Boolean(unit) };
  });
}

// Every number inside a result, however deeply nested, plus numbers written
// inside text fields (filter values such as "2015-01-01").
export function numbersInResult(value, found = []) {
  if (typeof value === "number" && Number.isFinite(value)) found.push(value);
  else if (typeof value === "string") numbersIn(value).forEach((number) => found.push(number.value));
  else if (Array.isArray(value)) value.forEach((item) => numbersInResult(item, found));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => numbersInResult(item, found));
  return found;
}

// True when `claimed` is a fair rounding of one of `actual`. Sizes may drop
// the sign, since words carry it ("0.51 degrees lower" for a slope of -0.513).
export function matchesSome(claimed, actual) {
  const signed = actual.flatMap((value) => [value, Math.abs(value)]);
  const candidates = claimed.isPercent ? signed.flatMap((value) => [value, value * 100]) : signed;
  return candidates.some((value) => {
    if (claimed.isScaled) return Math.abs(value - claimed.value) <= Math.abs(value) * 0.05;
    const step = 10 ** -claimed.decimals;
    // Rounded ("0.82" for 0.8163), or a whole number written loosely ("about 36").
    const rounded = Math.abs(value - claimed.value) <= step / 2 + 1e-9;
    const close = Math.abs(value - claimed.value) <= Math.max(Math.abs(value) * 0.005, 1e-9);
    return rounded || close;
  });
}

/*
 * `sources` maps an id to anything that backs it: an analysis result and its
 * definition, or a chart's points. `context` is text the user wrote, whose
 * numbers can be repeated freely ("in 2015").
 * Returns a list of problems, one per bad claim, and the claims that passed.
 */
export function checkClaims(claims, sources, context = "") {
  const free = numbersIn(context).map((number) => number.value);
  const problems = [];
  const passed = [];

  claims.forEach((claim, index) => {
    const label = `Claim ${index + 1} ("${String(claim.text).slice(0, 60)}")`;
    const numbers = numbersIn(claim.text);
    const sourceIds = Array.isArray(claim.sources) ? claim.sources : [];

    if (claim.kind === "note") {
      if (sourceIds.length > 0) problems.push(`${label} is a note, so it cannot cite sources. Make it a finding.`);
      else if (numbers.some((number) => !isFree(number, free))) problems.push(`${label} is a note but contains a number. Make it a finding with a source.`);
      else passed.push(claim);
      return;
    }

    if (sourceIds.length === 0) {
      problems.push(`${label} is a finding without a source. Cite the result it comes from.`);
      return;
    }
    const unknown = sourceIds.filter((id) => !Object.hasOwn(sources, id));
    if (unknown.length > 0) {
      problems.push(`${label} cites ${unknown.join(", ")}, which ${unknown.length === 1 ? "is" : "are"} not a result id.`);
      return;
    }

    const actual = sourceIds.flatMap((id) => numbersInResult(sources[id]));
    const unmatched = numbers.filter((number) => !isFree(number, free) && !matchesSome(number, actual));
    if (unmatched.length > 0) {
      problems.push(`${label} says ${unmatched.map((number) => number.text).join(", ")}, which is not in ${sourceIds.join(", ")}. Use the calculated values.`);
      return;
    }
    passed.push(claim);
  });

  return { problems, passed };
}

// Small whole numbers ("2 columns", "top 3") and numbers the user wrote
// themselves don't need a source.
function isFree(number, free) {
  if (!number.isPercent && !number.isScaled && Number.isInteger(number.value) && Math.abs(number.value) <= 10 && number.decimals === 0) return true;
  return free.includes(number.value);
}
