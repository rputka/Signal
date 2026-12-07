import { Brand } from "../layout/Header.jsx";
import forest from "../../assets/login-forest.jpg";

// Form on the left, photo on the right. Shared by login and registration.
export function AuthLayout({ children }) {
  return (
    <div className="auth-page">
      <main className="auth-side">
        <Brand />
        <div className="auth-content">{children}</div>
      </main>
      <img className="auth-photo" src={forest} alt="Evergreen forest in mist at sunrise" />
    </div>
  );
}
