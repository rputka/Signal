import Parse, { assertParseConfigured } from "../config/parse";

/*
 * Dataset Parse model.
 *
 * A Dataset holds metadata about one structured dataset: its name, the file
 * it came from, its column names and how many rows it has. The rows
 * themselves live in the DataRecord class (see DataRecordModel.js), and each
 * DataRecord points back to its Dataset. Nothing here assumes a domain, so a
 * finance, sports or survey dataset all fit the same class.
 *
 * Every Parse query on the Dataset class lives in this file. Components only
 * call the exported functions and receive plain JavaScript objects back.
 */
export const Dataset = Parse.Object.extend("Dataset");

// Converts a Parse object into a plain object so components never depend on
// the Parse API (dataset.get(...)) directly.
function toPlainDataset(dataset) {
  return {
    id: dataset.id,
    name: dataset.get("name"),
    description: dataset.get("description") || "",
    fileName: dataset.get("fileName") || "",
    columns: dataset.get("columns") || [],
    columnTypes: dataset.get("columnTypes") || {},
    rowCount: dataset.get("rowCount") || 0,
    charts: dataset.get("charts") || [],
    messages: dataset.get("messages") || [],
    preview: dataset.get("preview") || null,
    report: dataset.get("report") || null,
    isMine: Boolean(dataset.get("owner")) && dataset.get("owner").id === Parse.User.current()?.id,
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
  };
}

// READ: every dataset in the logged-in user's account, most recent first. The
// ACL set in createDataset() also stops other users from reading them.
export async function getAllDatasets() {
  assertParseConfigured();

  const query = new Parse.Query(Dataset);
  query.equalTo("owner", Parse.User.current());
  query.descending("updatedAt");
  query.limit(1000);

  const results = await query.find();
  return results.map(toPlainDataset);
}

// READ: one dataset by its objectId (used by the /datasets/:datasetId route).
export async function getDatasetById(datasetId) {
  assertParseConfigured();

  const query = new Parse.Query(Dataset);
  const dataset = await query.get(datasetId);

  return toPlainDataset(dataset);
}

// Only the given user can read or change the object.
export function privateTo(user) {
  return new Parse.ACL(user);
}

// CREATE: saves dataset metadata to the logged-in user's account. Returns the
// saved Parse object, which DataRecordModel needs so each record can point to it.
export async function createDataset({
  name,
  description,
  fileName,
  columns,
  columnTypes,
  rowCount,
  messages,
  preview,
}) {
  assertParseConfigured();

  const owner = Parse.User.current();
  if (!owner) throw new Error("Log in to save a dataset.");

  const dataset = new Dataset();

  dataset.set("owner", owner);
  dataset.setACL(privateTo(owner));
  dataset.set("name", name);
  dataset.set("description", description);
  dataset.set("fileName", fileName);
  dataset.set("columns", columns);
  dataset.set("columnTypes", columnTypes);
  dataset.set("rowCount", rowCount);
  dataset.set("messages", messages || []);
  dataset.set("charts", []);
  if (preview) dataset.set("preview", preview);

  return dataset.save();
}

// Builds an unsaved reference to an existing Dataset. Used to filter
// DataRecords by pointer without re-downloading the Dataset itself.
export function datasetPointer(datasetId) {
  return Dataset.createWithoutData(datasetId);
}

// UPDATE: saves the conversation, its charts and the latest report, so
// reopening a dataset picks up where the user left off. They belong to exactly
// one dataset and are small (a chart is only a definition), so they are stored
// here, not in their own classes.
export async function saveWorkspace(datasetId, { messages, charts, report, preview }) {
  const changes = { messages, charts, report: report || null };
  if (preview) changes.preview = preview;
  return datasetPointer(datasetId).save(changes);
}

// DELETE: the Dataset itself. Use deleteDataset() in datasetSaveService to
// remove its rows as well.
export async function deleteDatasetOnly(datasetId) {
  return datasetPointer(datasetId).destroy();
}

// TODO (future work): updateDataset() for renaming.
