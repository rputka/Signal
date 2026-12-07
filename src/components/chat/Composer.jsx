import { useRef, useState } from "react";

import { Icon } from "../layout/Icon.jsx";

// The message box. It also accepts a file, from the button or dropped on it.
// `size="large"` is the version on the Projects page.
export function Composer({ placeholder, size = "small", file, disabled, onFile, onSend }) {
  const [text, setText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInput = useRef(null);

  const isLarge = size === "large";
  const canSend = !disabled && Boolean(text.trim() || file);

  function handleSubmit(event) {
    event.preventDefault();
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped && !disabled) onFile(dropped);
  }

  return (
    <form
      className={`composer composer-${size}${isDragging ? " is-dragging" : ""}`}
      onSubmit={handleSubmit}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <input
        type="text"
        aria-label="Message Signal"
        placeholder={placeholder}
        maxLength={500}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />

      <div className="composer-actions">
        <button
          type="button"
          className={`button button-quiet${isLarge ? "" : " button-icon"}`}
          aria-label={isLarge ? undefined : "Upload a new dataset"}
          title={isLarge ? undefined : "Upload a new dataset"}
          disabled={disabled}
          onClick={() => fileInput.current.click()}
        >
          <Icon name={isLarge ? "file" : "plus"} />
          {isLarge && "Upload CSV or JSON"}
        </button>

        <button type="submit" className="button button-primary button-icon" aria-label="Send" disabled={!canSend}>
          <Icon name="send" />
        </button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".csv,.json"
        hidden
        onChange={(event) => {
          const chosen = event.target.files[0];
          // Cleared so choosing the same file again still counts as a change.
          event.target.value = "";
          if (chosen) onFile(chosen);
        }}
      />
    </form>
  );
}
