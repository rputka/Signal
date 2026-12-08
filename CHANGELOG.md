# Changelog

All notable changes to Signal are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [0.5.0] - 2026-12-08

### Added
- Statistics the AI analyst can run on every row: summary statistics (including by group), Pearson and Spearman correlation with p-values, and least-squares linear regression with one or more predictors
- Two-step answers: the AI chooses analyses, the browser runs them, then the AI writes a cited answer from the results (`/api/answer`)
- Claim checking: every finding must cite a calculated result, and every number in it must match that result. Wrong claims are retried once, then left out with a note
- Numbered citation markers on findings, and an Evidence tab showing the analysis, its full results, a fresh recalculation and the rows it used
- Outlier detection on every dataset: robust z-scores per column (log scale for skewed, non-negative columns) and Mahalanobis distance across columns, each flag with a plain-English reason
- Outliers tab, flagged rows and a filter in the Data tab, and an outlier count on the tab
- Explore tab for analysing data by hand: plot any columns in 2D or 3D, or every number column at once through principal component analysis, with color, dot size and a row filter. Live statistics for what is on screen: Pearson and Spearman correlation, the trend line or plane, and R². Any plot can be added to saved charts
- 3D scatter charts (`scatter3d`): ask the AI for a chart of three number columns and it draws one you can turn, zoom and save
- Report tab: standard analyses plus an AI write-up with charts and cited findings, a list of every calculation, and print or save as PDF (`/api/report`)
- Tests for the statistics (checked against Anscombe's quartet and distribution tables), outliers, analyses, claim checking and the new server routes

### Changed
- The message box asks for "a question or a chart"
- Datasets save their latest report with the conversation
- Rows in the Data tab are numbered
- Tab icons hide on narrower windows so the toolbar stays on one line

## [0.4.0] - 2026-12-07

### Added
- Upload a CSV or JSON file by button or drag and drop, parsed with Papa Parse, with clear errors for files that can't be read
- Automatic column detection: number, date or text. Handles currency, percentages, blanks and IDs with leading zeros
- Datasets are saved to the logged-in user's account with an owner and a private ACL
- Reopening a dataset restores its rows, conversation and charts
- Plain-English chart requests answered by OpenAI, including follow-ups such as "only show 2015"
- AI chart recommendations based on the dataset's structure and contents
- Bar, line, range, pie, scatter and histogram charts drawn with Recharts
- Express server (`server/`) that keeps the OpenAI key private, requires a valid Parse session and checks every AI answer against the real columns
- Account page to open or delete saved datasets
- Seattle weather sample file
- Automated tests (`npm test`)

### Changed
- New design: conversation on the left, workspace on the right
- `npm run dev` starts both Vite and the Express server
- Column statistics moved to the Data tab
- The dataset list shows only the logged-in user's datasets
- Datasets can have up to 2,000 rows, loaded page by page

### Removed
- Seeded finance sample. The sample is now an ordinary CSV that goes through the same upload steps

## [0.3.0] - 2026-11-06

### Added
- Parse user registration, login and logout in a separate service (`src/services/AuthService.js`)
- `AuthLogin` and `AuthRegister` pages built on a shared `AuthForm` component
- `ProtectedRoute`: every page except `/login` and `/register` requires a logged-in user; logged-out visitors, including ones typing a protected URL, are redirected to `/login`
- `PublicRoute`: logged-in users who open `/login` or `/register` are redirected to `/`
- Log out button in the navigation bar
- Submit button is disabled while a login or registration request is running

### Changed
- Protected pages share an `AppLayout` route (navigation plus `Outlet`)
- Unknown URLs show `NotFoundPage` inside the protected layout
- Component tree diagram updated for the auth routes

## [0.2.0] - 2026-10-16

### Added
- Local Vite + React development environment (`npm run dev`)
- Client-side routing with React Router: `/`, `/datasets/:datasetId`, `/about`, and a 404 fallback
- Parse SDK initialization in `src/config/parse.js` using environment variables (`.env.example`)
- `Dataset` Parse model (`src/models/DatasetModel.js`)
- `DataRecord` Parse model (`src/models/DataRecordModel.js`) with a Pointer to its Dataset (one-to-many)
- Parse-backed asynchronous loading with loading and error states
- "Add sample dataset" action that seeds demo finance data through the generic models
- Navigation bar, DatasetCard, StatusMessage components
- Min / max / total stats in analysis results
- Component tree diagram (`docs/component-tree.md`) and UML diagram (`docs/uml.md`)

### Changed
- Migrated the Feature 3 Preact/HTM components to React JSX
- Split the old data service: pure analysis helpers moved to `dataAnalysisService.js`, persistence moved to Parse models
- Numeric columns are detected across all rows, and the default metric is the first numeric column instead of a hardcoded field
- Header copy is now passed as props so it works for any dataset

### Removed
- CDN-loaded Preact/HTM and Axios
- JSON-file data path (`public/data/data.json`, `dataService.js`)

## [0.1.0] - Feature 3

### Added
- Initial Signal analytics interface built with Preact
- Component architecture (DashboardHeader, DatasetSummary, ColumnSelector, AnalysisQuestion, DatasetPreview)
- Asynchronous JSON dataset loading through a custom data service
- Dataset summary, preview table, and numeric-column analysis controls
