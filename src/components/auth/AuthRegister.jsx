import { Link } from "react-router-dom";

import { AuthLayout } from "./AuthLayout.jsx";
import AuthForm from "./AuthForm.jsx";
import { register } from "../../services/AuthService";

export default function AuthRegister() {
  return (
    <AuthLayout>
      <AuthForm
        title="Create an account"
        submitLabel="Create account"
        onSubmit={register}
        passwordAutoComplete="new-password"
      />
      <p className="auth-switch">
        Already have one? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
