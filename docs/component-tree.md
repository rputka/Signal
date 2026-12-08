# Signal Component Tree (Feature 7)

Arrows point from a parent to the children it renders. Pages are chosen by
React Router based on the URL. Data flows **down** as props; user events flow
**up** through callbacks (`onSend`, `onFile`, `onOpen`, `onToggleSave`).

```mermaid
flowchart LR
  main["main.jsx<br/>BrowserRouter"] --> App

  App -->|"/login, /register"| PublicRoute --> Auth["AuthLogin<br/>AuthRegister"] --> AuthLayout --> AuthForm
  App --> ProtectedRoute

  ProtectedRoute --> PageLayout --> Header
  PageLayout -->|"/"| DatasetListPage
  PageLayout -->|"/account"| AccountPage
  PageLayout -->|"/about"| AboutPage
  PageLayout -->|"*"| NotFoundPage
  ProtectedRoute -->|"/datasets/:datasetId"| DatasetAnalysisPage

  DatasetListPage --> C1["Composer"]
  DatasetListPage --> ProjectCard --> DC1["DatasetChart"]

  DatasetAnalysisPage --> DatasetLoader["DatasetLoader<br/>(keyed by id)"] --> Workspace
  Workspace --> Conversation --> Claims
  Workspace --> C2["Composer"]
  Workspace --> Views["ChartView<br/>IdeasView<br/>SavedView"] --> ChartStage --> DC2["DatasetChart"]
  Workspace --> DataView
  Workspace --> ExploreView --> Scene
  DC2 --> Chart3D --> S2["Scene"]
  Workspace --> OutliersView
  Workspace --> ReportView --> RC["Claims<br/>ChartStage"]
  Workspace --> EvidenceView --> AnalysisResult
```

## Where the work happens

| Piece | Job |
|---|---|
| `useDatasetUpload` | Reads a file, saves it, opens it |
| `useWorkspace` | Conversation, charts, analyses, report, current tab, and saving them |
| `DatasetModel`, `DataRecordModel` | The only files that query Parse |
| `fileImportService`, `columnTypeService` | CSV/JSON to clean, typed rows |
| `chartDataService` | All chart math (no React, no Parse) |
| `statisticsService` | Averages, spread, correlation, regression, distances, principal components |
| `analysisService` | Runs an analysis definition on every row, and describes the result in words |
| `outlierService` | Finds rows that don't fit, with the reason |
| `reportService` | The standard analyses behind a report |
| `chartAiService` | Calls the Express server (`/api/chat`, `/api/answer`, `/api/report`) |

## What happens when you ask for a chart

```mermaid
sequenceDiagram
  participant B as Browser (React)
  participant E as Express server
  participant P as Parse (Back4App)
  participant O as OpenAI
  B->>E: request + column summary + 5 sample rows
  E->>P: is this session valid?
  P-->>E: yes
  E->>O: request + JSON schema
  O-->>E: chart definition
  E->>E: check it against the real columns
  E-->>B: chart definition
  B->>B: calculate from all rows, draw with Recharts
  B->>P: save conversation and chart
```

![Component tree](component-tree.png)

## What happens when you ask a question

```mermaid
sequenceDiagram
  participant B as Browser (React)
  participant E as Express server
  participant O as OpenAI
  B->>E: /api/chat: question + column summary
  E->>O: question + JSON schema
  O-->>E: chart and analysis definitions
  E->>E: check them against the real columns
  E-->>B: definitions
  B->>B: run each analysis on every row
  B->>E: /api/answer: question + results with ids
  E->>O: results + JSON schema
  O-->>E: claims, each citing result ids
  E->>E: check every number against the cited results
  E-->>B: checked claims
  B->>B: show findings with markers that open the evidence
```
