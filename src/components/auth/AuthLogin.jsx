import { Link } from "react-router-dom";

import { AuthLayout } from "./AuthLayout.jsx";
import AuthForm from "./AuthForm.jsx";
import { login } from "../../services/AuthService";

export default function AuthLogin() {
  return (
    <AuthLayout>
      <AuthForm
        title="Log in to Signal"
        submitLabel="Log in"
        onSubmit={login}
        passwordAutoComplete="current-password"
      />
      <p className="auth-switch">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
