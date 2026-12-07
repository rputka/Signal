import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { StatusMessage } from "../layout/StatusMessage.jsx";

// Shared email/password form for both login and registration. The page passes
// in the AuthService call to run, so this component holds no auth logic.
export default function AuthForm({ title, submitLabel, onSubmit, passwordAutoComplete }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await onSubmit(email, password);
      navigate("/");
    } catch (err) {
      setError(err.message);
      setIsSubmitting(false);
    }
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h1>{title}</h1>

      <label className="field">
        Email
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>

      <label className="field">
        Password
        <input
          type="password"
          autoComplete={passwordAutoComplete}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>

      {error && <StatusMessage type="error">{error}</StatusMessage>}

      {/* Disabled while the request runs so a double click can't submit twice. */}
      <button type="submit" className="button button-primary" disabled={isSubmitting}>
        {isSubmitting ? "One moment..." : submitLabel}
      </button>
    </form>
  );
}
