import { createDataset, deleteDatasetOnly } from "../models/DatasetModel";
import { createDataRecords, deleteRecordsForDataset } from "../models/DataRecordModel";

/*
 * Saving a dataset takes two steps: the Dataset, then its DataRecords. If the
 * second step fails, the first is undone so no half-saved dataset is left.
 */
export async function saveDataset({ rows, ...details }, onProgress) {
  const dataset = await createDataset({ ...details, rowCount: rows.length });

  try {
    await createDataRecords(dataset, rows, onProgress);
  } catch (error) {
    try {
      await deleteDataset(dataset.id);
    } catch {
      throw new Error(
        `Saving stopped partway and cleanup failed. Delete "${details.name}" from your Account page, then try again.`,
        { cause: error },
      );
    }
    // A failed batch reports its details in a list instead of one message.
    const reason = error.message || error.errors?.[0]?.message || "the connection to Back4App was lost";
    throw new Error(`Nothing was saved: ${reason}. Try again.`, { cause: error });
  }

  return dataset.id;
}

// Rows go first, so a failure never leaves rows without a parent.
export async function deleteDataset(datasetId) {
  await deleteRecordsForDataset(datasetId);
  await deleteDatasetOnly(datasetId);
}
