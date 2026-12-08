import { citationNumbers } from "../../services/conversationService";

/*
 * The sentences of an answer or report, each finding followed by numbered
 * markers. A marker opens the analysis and rows the finding came from.
 *
 * `numbers` maps a source id to its marker number (citationNumbers()), and
 * `onCite(sourceId)` opens it.
 */
export function Claims({ claims, numbers = citationNumbers(claims), titles = {}, activeSourceId, onCite, as: Tag = "p" }) {
  if (!claims?.length) return null;

  return (
    <Tag className="claims">
      {claims.map((claim, index) => (
        <span key={index} className={claim.kind === "note" ? "claim claim-note" : "claim"}>
          {claim.text}
          {(claim.sources || []).map((sourceId) => (
            <button
              key={sourceId}
              type="button"
              className="cite"
              aria-pressed={sourceId === activeSourceId}
              aria-label={`Source ${numbers.get(sourceId)}${titles[sourceId] ? `: ${titles[sourceId]}` : ""}`}
              title={titles[sourceId] ? `See how this was calculated: ${titles[sourceId]}` : "See how this was calculated"}
              onClick={() => onCite(sourceId)}
            >
              {numbers.get(sourceId)}
            </button>
          ))}{" "}
        </span>
      ))}
    </Tag>
  );
}
