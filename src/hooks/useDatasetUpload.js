import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { readDatasetFile } from "../services/fileImportService";
import { saveDataset } from "../services/datasetSaveService";
import { buildPreview, pickPreviewSpec } from "../services/chartDataService";
import { introMessages } from "../services/conversationService";

// Reads a file, saves it to the user's account and opens it. Used by the
// Projects page and by the message box inside a dataset.
export function useDatasetUpload() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  // `firstRequest` is anything the user typed along with the file. The analysis
  // page sends it as soon as the data is ready.
  async function upload(file, firstRequest = "") {
    setError("");
    setStatus(`Reading ${file.name}...`);

    try {
      const dataset = await readDatasetFile(file);
      const { rows, columnTypes } = dataset;
      const previewSpec = pickPreviewSpec(columnTypes);

      const id = await saveDataset(
        {
          ...dataset,
          description: "",
          messages: introMessages(dataset),
          preview: previewSpec && buildPreview(rows, previewSpec, columnTypes),
        },
        (saved) => setStatus(`Saving ${saved.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} rows...`),
      );

      setStatus("");
      navigate(`/datasets/${id}`, { state: { firstRequest } });
      return true;
    } catch (err) {
      setStatus("");
      setError(err.message || "This file could not be uploaded.");
      return false;
    }
  }

  return { upload, status, error, isUploading: Boolean(status) };
}
