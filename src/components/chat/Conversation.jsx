import { useEffect, useRef } from "react";

import { CHART_NAMES } from "../../services/conversationService";
import { Icon } from "../layout/Icon.jsx";
import { StatusMessage } from "../layout/StatusMessage.jsx";

// The left side of the workspace: every message, newest at the bottom.
export function Conversation({ messages, charts, rowLabel, isThinking, error, openMessageId, onOpen, onSuggest, onRetry }) {
  const end = useRef(null);

  // Follow the conversation as it grows.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, isThinking, error]);

  return (
    <div className="conversation">
      <div className="conversation-messages" aria-live="polite">
        {messages.map((message, index) =>
          message.role === "user" ? (
            <UserMessage key={message.id} message={message} />
          ) : (
            <AssistantMessage
              key={message.id}
              message={message}
              charts={charts}
              rowLabel={rowLabel}
              isOpen={message.id === openMessageId}
              isLatest={index === messages.length - 1 && !isThinking}
              onOpen={onOpen}
              onSuggest={onSuggest}
            />
          ),
        )}

        {isThinking && <p className="thinking">Choosing a chart</p>}

        {error && (
          <div className="conversation-error">
            <StatusMessage type="error">{error}</StatusMessage>
            <button type="button" className="chip" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
        <div ref={end} />
      </div>
    </div>
  );
}

function UserMessage({ message }) {
  return (
    <div className="message-user">
      {message.fileName && (
        <span className="message-file">
          <Icon name="file" size={18} />
          <span>{message.fileName}</span>
        </span>
      )}
      {message.text}
    </div>
  );
}

function AssistantMessage({ message, charts, rowLabel, isOpen, isLatest, onOpen, onSuggest }) {
  const shown = (message.chartIds || []).map((id) => charts.find((chart) => chart.id === id)).filter(Boolean);

  return (
    <div className="message-assistant">
      {message.steps?.length > 0 && (
        <ul className="steps">
          {message.steps.map((step) => (
            <li key={step}>
              <Icon name="check" size={16} />
              {step}
            </li>
          ))}
        </ul>
      )}

      <p>
        {message.text} {message.fact}
      </p>

      {message.warnings?.map((warning) => (
        <p key={warning} className="warning">
          {warning}
        </p>
      ))}

      {message.kind === "data" && (
        <ResultCard icon="table" title="Your data" detail={rowLabel} isOpen={isOpen} onClick={() => onOpen(message)} />
      )}
      {message.kind === "chart" && shown.length > 0 && (
        <ResultCard
          icon="chart"
          title={shown[0].title}
          detail={CHART_NAMES[shown[0].type]}
          isOpen={isOpen}
          onClick={() => onOpen(message)}
        />
      )}
      {message.kind === "ideas" && shown.length > 0 && (
        <ResultCard
          icon="ideas"
          title={`${shown.length} charts to try`}
          detail={shown.map((chart) => chart.title).join(", ")}
          isOpen={isOpen}
          onClick={() => onOpen(message)}
        />
      )}

      {/* Only the newest message offers follow-ups, so old ones don't pile up. */}
      {isLatest && message.suggestions?.length > 0 && (
        <div className="chips">
          {message.suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className="chip" onClick={() => onSuggest(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// A result in the conversation. Clicking it opens that result on the right.
function ResultCard({ icon, title, detail, isOpen, onClick }) {
  return (
    <button type="button" className={`result-card${isOpen ? " is-open" : ""}`} aria-pressed={isOpen} onClick={onClick}>
      <span className="result-icon">
        <Icon name={icon} />
      </span>
      <span className="result-text">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
    </button>
  );
}
