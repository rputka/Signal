import { Link } from "react-router-dom";

import { count } from "../../services/conversationService";
import { DatasetChart } from "../charts/DatasetChart.jsx";

// One saved dataset on the Projects page, with a picture of its latest chart.
export function ProjectCard({ dataset }) {
  return (
    <Link to={`/datasets/${dataset.id}`} className="project-card">
      <span className="project-preview">
        {dataset.preview && <DatasetChart spec={dataset.preview.spec} data={dataset.preview} compact />}
      </span>
      <span className="project-text">
        <strong>{dataset.name}</strong>
        <span>{count(dataset.rowCount, "row")}</span>
      </span>
    </Link>
  );
}
