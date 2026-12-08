import Parse, { assertParseConfigured } from "../config/parse";
import { datasetPointer, privateTo } from "./DatasetModel";

/*
 * DataRecord Parse model.
 *
 * One DataRecord is one row (observation) of a Dataset. Its cells are stored
 * in a generic "values" object, so records from completely different datasets
 * share this one class:
 *
 *   { dataset: Pointer<Dataset>, rowIndex: 0, values: { ticker: "AAPL", close: 245.3 } }
 *   { dataset: Pointer<Dataset>, rowIndex: 0, values: { city: "Chicago", temperature: 72 } }
 *
 * Relationship: one Dataset has many DataRecords (1 to many). Because a
 * dataset can hold far more than 10 rows, the link is stored as a Pointer on
 * the "many" side (DataRecord.dataset) rather than as an array on Dataset.
 *
 * Every Parse query on the DataRecord class lives in this file.
 */
export const DataRecord = Parse.Object.extend("DataRecord");

// Parse returns at most 1,000 objects per request, so reads go page by page.
const PAGE_SIZE = 1000;

// Rows are saved in small batches, which also lets the UI show progress.
const BATCH_SIZE = 50;

function recordsQuery(datasetId) {
  const query = new Parse.Query(DataRecord);
  query.equalTo("dataset", datasetPointer(datasetId));
  query.limit(PAGE_SIZE);
  return query;
}

// READ: all rows that belong to one dataset, in their original order.
// Returns plain row objects, ready for the analysis components.
export async function getRecordsForDataset(datasetId) {
  assertParseConfigured();

  const rows = [];
  let page;

  do {
    const query = recordsQuery(datasetId);
    query.ascending("rowIndex");
    query.skip(rows.length);

    page = await query.find();
    rows.push(...page.map((record) => record.get("values")));
  } while (page.length === PAGE_SIZE);

  return rows;
}

// CREATE: saves many rows for a dataset. `dataset` is the saved Parse object
// returned by createDataset(). `onProgress` receives the rows saved so far.
export async function createDataRecords(dataset, rows, onProgress = () => {}) {
  assertParseConfigured();

  const acl = privateTo(Parse.User.current());
  const records = rows.map((values, index) => {
    const record = new DataRecord();

    record.set("dataset", dataset);
    record.set("rowIndex", index);
    record.set("values", values);
    record.setACL(acl);

    return record;
  });

  for (let start = 0; start < records.length; start += BATCH_SIZE) {
    const batch = records.slice(start, start + BATCH_SIZE);
    await Parse.Object.saveAll(batch, { batchSize: BATCH_SIZE });
    onProgress(start + batch.length);
  }
}

// DELETE: every row of a dataset, one page at a time until none are left.
export async function deleteRecordsForDataset(datasetId) {
  let page;

  do {
    page = await recordsQuery(datasetId).find();
    if (page.length > 0) await Parse.Object.destroyAll(page, { batchSize: BATCH_SIZE });
  } while (page.length === PAGE_SIZE);
}
