import { Link } from "react-router-dom";

// Route "*": shown for any address the app doesn't have.
export default function NotFoundPage() {
  return (
    <main className="sheet">
      <h1>Page not found</h1>
      <p>
        There’s nothing at this address. <Link to="/">Back to projects</Link>
      </p>
    </main>
  );
}
