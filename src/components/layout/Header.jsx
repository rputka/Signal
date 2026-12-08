import { Link } from "react-router-dom";

import { getCurrentUser } from "../../services/AuthService";

// The Signal logo. Always leads back to the Projects page.
export function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/icon.svg" alt="" width="26" height="26" />
      Signal
    </Link>
  );
}

// Logo on the left, account on the right. Shown on every page after login.
export function Header() {
  const email = getCurrentUser()?.get("email") || "";

  return (
    <header className="header">
      <Brand />
      <Link to="/account" className="avatar" aria-label="Account" title={email}>
        {email.slice(0, 2).toUpperCase() || "?"}
      </Link>
    </header>
  );
}
