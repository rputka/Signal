# Signal Data Model (UML)

Signal stores **any** structured dataset with two generic Parse classes.
Each Dataset belongs to one Parse `User`. Its conversation and charts are stored
with it, so reopening a dataset continues where the user left off.

```mermaid
classDiagram
  direction LR

  class User {
    +String objectId
    +String username
    +String email
  }

  class Dataset {
    +String objectId
    +Pointer~User~ owner
    +ACL ACL
    +String name
    +String description
    +String fileName
    +Array~String~ columns
    +Object columnTypes
    +Number rowCount
    +Array~Message~ messages
    +Array~Chart~ charts
    +Object preview
    +Object report
    +Date createdAt
    +Date updatedAt
  }

  class DataRecord {
    +String objectId
    +ACL ACL
    +Pointer~Dataset~ dataset
    +Number rowIndex
    +Object values
    +Date createdAt
    +Date updatedAt
  }

  User "1" <-- "0..*" Dataset : owner (Pointer)
  Dataset "1" <-- "0..*" DataRecord : dataset (Pointer)
```

## Relationship

- **One-to-many:** one `Dataset` has many `DataRecord`s; each `DataRecord`
  belongs to exactly one `Dataset`.
- **How it is stored:** a `Pointer<Dataset>` on `DataRecord.dataset` (the
  "many" side). Records for a dataset are fetched with
  `query.equalTo("dataset", pointer)` in `DataRecordModel.getRecordsForDataset`.
- **Why a Pointer and not an Array on Dataset (Rule of 10):** an array of
  pointers on the parent only makes sense when the "many" side stays small
  (around 10 or fewer). A dataset routinely has dozens to thousands of rows,
  so the pointer goes on the child. A many-to-many `Relation` is not needed
  because a row never belongs to more than one dataset.

- **User to Dataset** is also one-to-many, with the pointer on `Dataset.owner`.
- **Privacy:** every Dataset and DataRecord has an ACL that lets only its owner
  read or change it. Parse enforces this on the server, so it holds even if
  someone skips the app and calls the API.
- **Why messages and charts are arrays:** they are small, belong to exactly one
  dataset, and are always loaded with it. A chart is only a definition (type,
  columns, calculation), never a copy of the data.

## Field notes

| Class | Field | Type | Purpose |
|---|---|---|---|
| Dataset | name | String | Display name |
| Dataset | description | String | Short summary |
| Dataset | fileName | String | Original source file |
| Dataset | columns | Array | Column names in display order |
| Dataset | columnTypes | Object | `{ column: "number" \| "date" \| "string" }` |
| Dataset | rowCount | Number | Number of DataRecords |
| Dataset | owner | Pointer&lt;User&gt; | Account the dataset is saved to |
| Dataset | messages | Array | The conversation (last 80 messages), with each answer's analyses and cited claims |
| Dataset | charts | Array | Chart definitions, each with `saved: true \| false` |
| Dataset | preview | Object | A small set of points for the Projects page picture |
| Dataset | report | Object | The latest report: title, cited findings, chart definitions and the analysis results they cite |
| DataRecord | dataset | Pointer&lt;Dataset&gt; | Owning dataset |
| DataRecord | rowIndex | Number | Original row order |
| DataRecord | values | Object | The row's cells, any keys |

Example `DataRecord.values` from two unrelated datasets, same class:

```json
{ "date": "2026-01-05", "ticker": "AAPL", "open": 242.1, "close": 245.3, "volume": 48192300 }
{ "city": "Chicago", "temperature": 72, "humidity": 48 }
```

![UML diagram](uml.png)
