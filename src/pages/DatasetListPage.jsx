import { useEffect, useState } from "react";

import { getAllDatasets } from "../models/DatasetModel";
import { useDatasetUpload } from "../hooks/useDatasetUpload";
import { Composer } from "../components/chat/Composer.jsx";
import { ProjectCard } from "../components/datasets/ProjectCard.jsx";
import { Icon } from "../components/layout/Icon.jsx";
import { StatusMessage } from "../components/layout/StatusMessage.jsx";

const SAMPLE_FILE = "seattle-weather.csv";

// Route "/": start a new project from a file, or open a saved one.
export default function DatasetListPage() {
  const [datasets, setDatasets] = useState(null);
  const [error, setError] = useState("");
  const [file, setFile] = useState(null);
  const [hint, setHint] = useState("");
  const { upload, status, error: uploadError, isUploading } = useDatasetUpload();

  // The Parse query itself lives in DatasetModel; this page only awaits it.
  useEffect(() => {
    let ignore = false;

    getAllDatasets()
      .then((results) => {
        if (!ignore) setDatasets(results);
      })
      .catch((err) => {
        if (!ignore) setError(err.message || "Your projects could not be loaded.");
      });

    // Prevents state updates if the user leaves before the request finishes.
    return () => {
      ignore = true;
    };
  }, []);

  function handleSend(text) {
    if (!file) {
      setHint("Add a CSV or JSON file first, then ask about it.");
      return;
    }
    upload(file, text);
  }

  // The sample is an ordinary file that goes through the same upload steps.
  async function handleSample() {
    const response = await fetch(`/samples/${SAMPLE_FILE}`);
    upload(new File([await response.blob()], SAMPLE_FILE, { type: "text/csv" }));
  }

  return (
    <main className="projects">
      <section className="projects-start">
        <h1>What’s in your data?</h1>

        <div className="projects-composer">
          <Composer
            size="large"
            placeholder={file ? "What do you want to see?" : "Drop in a file, then ask for a chart"}
            file={file}
            disabled={isUploading}
            onFile={(chosen) => {
              setFile(chosen);
              setHint("");
            }}
            onSend={handleSend}
          />

          {file && !isUploading && (
            <div className="chosen-file">
              <Icon name="file" size={18} />
              <span>{file.name}</span>
              <button type="button" className="link-button" onClick={() => setFile(null)}>
                Remove
              </button>
            </div>
          )}

          {status && <StatusMessage>{status}</StatusMessage>}
          {hint && !file && <StatusMessage>{hint}</StatusMessage>}
          {uploadError && !isUploading && <StatusMessage type="error">{uploadError}</StatusMessage>}

          {!file && !isUploading && (
            <button type="button" className="chip" onClick={handleSample}>
              Try it with Seattle weather
            </button>
          )}
        </div>
      </section>

      <section className="projects-list">
        <h2>Your projects</h2>
        {error && <StatusMessage type="error">{error}</StatusMessage>}
        {!datasets && !error && <StatusMessage>Loading your projects...</StatusMessage>}
        {datasets?.length === 0 && <StatusMessage>Nothing here yet. Upload a file to start your first one.</StatusMessage>}
        <div className="project-grid">
          {datasets?.map((dataset) => (
            <ProjectCard key={dataset.id} dataset={dataset} />
          ))}
        </div>
      </section>
    </main>
  );
}
