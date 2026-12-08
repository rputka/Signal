// One-line message for loading, errors and notes. Errors are announced to
// screen readers as soon as they appear.
export function StatusMessage({ type = "info", children }) {
  return (
    <p className={`status status-${type}`} role={type === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}
