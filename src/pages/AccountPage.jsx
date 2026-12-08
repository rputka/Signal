import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getAllDatasets } from "../models/DatasetModel";
import { getCurrentUser, logout } from "../services/AuthService";
import { deleteDataset } from "../services/datasetSaveService";
import { count } from "../services/conversationService";
import { StatusMessage } from "../components/layout/StatusMessage.jsx";

// Route "/account": who is logged in, and every dataset saved to the account.
export default function AccountPage() {
  const navigate = useNavigate();
  const [datasets, setDatasets] = useState(null);
  const [error, setError] = useState("");
  const [confirmingId, setConfirmingId] = useState("");
  const [deletingId, setDeletingId] = useState("");

  useEffect(() => {
    let ignore = false;

    getAllDatasets()
      .then((results) => {
        if (!ignore) setDatasets(results);
      })
      .catch((err) => {
        if (!ignore) setError(err.message || "Your projects could not be loaded.");
      });

    return () => {
      ignore = true;
    };
  }, []);

  // Always leave for /login, even if the logout request itself fails.
  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate("/login");
    }
  }

  async function handleDelete(datasetId) {
    setError("");
    setDeletingId(datasetId);

    try {
      await deleteDataset(datasetId);
      setDatasets((current) => current.filter((dataset) => dataset.id !== datasetId));
    } catch (err) {
      setError(`That project was not fully deleted: ${err.message}`);
    } finally {
      setDeletingId("");
      setConfirmingId("");
    }
  }

  return (
    <main className="sheet">
      <div className="sheet-heading">
        <div>
          <h1>Account</h1>
          <p>Signed in as {getCurrentUser()?.get("email")}</p>
        </div>
        <button type="button" className="button button-quiet" onClick={handleLogout}>
          Log out
        </button>
      </div>

      <section>
        <h2>Saved projects</h2>
        {error && <StatusMessage type="error">{error}</StatusMessage>}
        {!datasets && !error && <StatusMessage>Loading your projects...</StatusMessage>}
        {datasets?.length === 0 && <StatusMessage>You have no saved projects.</StatusMessage>}

        <ul className="account-list">
          {datasets?.map((dataset) => (
            <li key={dataset.id}>
              <div>
                <strong>{dataset.name}</strong>
                <span>
                  {count(dataset.rowCount, "row")}, {count(dataset.charts.filter((chart) => chart.saved).length, "saved chart")}
                </span>
              </div>

              {confirmingId === dataset.id ? (
                <>
                  <button
                    type="button"
                    className="button button-danger"
                    disabled={deletingId === dataset.id}
                    onClick={() => handleDelete(dataset.id)}
                  >
                    {deletingId === dataset.id ? "Deleting..." : "Delete for good"}
                  </button>
                  <button type="button" className="button button-quiet" disabled={Boolean(deletingId)} onClick={() => setConfirmingId("")}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <Link to={`/datasets/${dataset.id}`} className="button button-quiet">
                    Open
                  </Link>
                  <button
                    type="button"
                    className="button button-quiet"
                    aria-label={`Delete ${dataset.name}`}
                    disabled={Boolean(deletingId)}
                    onClick={() => setConfirmingId(dataset.id)}
                  >
                    Delete
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <Link to="/about">About Signal</Link>
    </main>
  );
}
