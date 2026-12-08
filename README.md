# Signal

Upload a dataset, ask what you want to know, and Signal draws it, runs the statistics, and shows where every number came from.

Signal works with any structured data. AI chooses the chart or the analysis, and Signal calculates every number from your rows.

![Signal's workspace: a conversation on the left and a chart on the right](docs/screenshot.png)

## Team Members

- Zenidene El Farissi - Student A
- Ryan Putka - Student B

## Running Locally

You need Node 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in the keys
npm run dev
```

Open the address Vite prints. `npm run dev` starts the website and the Express server together.

| Key in `.env.local` | Where it comes from | Who can see it |
|---|---|---|
| `VITE_PARSE_APP_ID`, `VITE_PARSE_JS_KEY` | Back4App > App Settings > Security & Keys | The browser (these are public keys) |
| `OPENAI_API_KEY` | platform.openai.com > API keys | Only the Express server |
| `OPENAI_MODEL` (optional) | Any OpenAI model with Structured Outputs | Only the Express server |

Other scripts: `npm test`, `npm run lint`, `npm run build`, and `npm start` to serve the built app.

## Feature 7: The Analyst

| User story | Where to see it | Main code |
|---|---|---|
| See relationships across many variables in 3D | Explore tab (2D, 3D or all columns), or ask for a 3D chart | `ExploreView.jsx`, `Scene.jsx`, `Chart3D.jsx`, `buildProjection()` |
| The AI runs real statistics when answering | Ask a question, such as "does wind predict temp_max?" | `analysisService.js`, `statisticsService.js`, `server/analystAi.js` |
| Flag records that don't fit the pattern | Outliers tab, and flags in the Data tab | `outlierService.js` |
| Generate a shareable report of key findings | Report tab, then Print or save as PDF | `reportService.js`, `ReportView.jsx` |
| Every claim links to the analysis and data behind it | Numbered markers after each finding open the Evidence tab | `shared/claimCheck.js`, `EvidenceView.jsx` |

### Try it

1. Open the Seattle weather sample and ask "Does wind predict temp_max once you account for temp_min?"
2. Click a numbered marker in the answer. The Evidence tab shows the regression, every number it produced, and the rows it used.
3. Open **Outliers** to see the 13 days that stand out, and why.
4. Open **Explore** and plot temp_max against temp_min in **2D**: the trend line, correlation and R² update as you change columns or filter to one kind of weather. Switch to **3D** to add a third column, or **All columns** to see every number column at once. **Add to saved charts** keeps the plot.
5. Ask "show temp_min, temp_max and wind in 3D". The AI picks a 3D scatter chart, which you can turn and save like any other chart.
6. Open **Report**, click **Write a report**, then **Print or save as PDF**.

### How an answer is made

1. The AI reads the question and a summary of the dataset, and returns chart and analysis definitions (`shared/analysisSpec.js`). The server checks them against the real columns.
2. The browser runs each analysis on every row: summary statistics, Pearson or Spearman correlation, least-squares regression, or an outlier check.
3. The AI writes the answer from the results, as a list of claims. Each finding must cite the results it uses by id.
4. The server checks every number in every finding against the results it cites (`shared/claimCheck.js`). Wrong claims go back to the AI once, and any that are still wrong are left out, with a note saying so.

### Design decisions

- **The AI still never does the math.** It picks which analysis to run, and writes about the results. A finding with a number that isn't in its cited result never reaches the user.
- **Evidence is recalculated, not just stored.** Opening a source runs the analysis again from the rows on screen and says whether the numbers match.
- **Outliers are robust.** Single values use the median and median absolute deviation (Iglewicz and Hoaglin's robust z-score above 3.5), so extreme values can't hide each other. Rows are also checked as a whole with the Mahalanobis distance (p < 0.001). Skewed columns that can't go below zero are compared on a log scale, so ordinary rainy days aren't flagged as errors.
- **Explore is yours, not the AI's.** It plots and measures exactly the columns and rows you pick, with no AI call. Its statistics come from the same `statisticsService` the AI analyst uses.
- **No new dependencies.** The statistics and the 3D view are plain JavaScript and canvas.
- **Reports stay private.** A report is saved with its dataset and shared by printing or saving a PDF.

### Limits

- Regression takes up to 5 predictors. Correlation and summaries take up to 8 columns, and the outlier check up to 12.
- Explore's "All columns" mode needs at least 3 number columns, and leaves out rows with a blank in any of them.
- Saved charts don't keep Explore's dot size or number-based colors; they color by text columns only.

## Feature 6: Uploads and AI Charts (Student A)

| User story | Where to see it | Main code |
|---|---|---|
| Upload a CSV or JSON dataset | Projects page, upload button or drag and drop | `fileImportService.js` |
| Detect columns, types and numeric fields | Data tab | `columnTypeService.js` |
| Save a dataset to your account | Happens on upload; listed on Projects and Account | `datasetSaveService.js`, `models/` |
| Reopen a dataset and continue | Click a project | `useWorkspace.js` |
| Describe a chart in plain English | Message box | `server/chartAi.js`, `chartDataService.js` |
| Get recommended charts | Ideas tab, or ask "What's worth seeing?" | `server/chartAi.js` |

### Try it

1. Log in and click **Try it with Seattle weather**.
2. Ask for "every day's high and low", then "only show 2015".
3. Open **Ideas** and click **Recommend charts**.
4. Save a chart, refresh the page, and it is still there.

### Design decisions

- **The AI picks the chart, the app does the math.** OpenAI returns a small chart definition, not numbers or code. Signal checks it against the real columns and calculates the points itself, so the AI can't invent a value.
- **OpenAI never gets the full dataset.** It gets column names, types, ranges, example values and 5 sample rows.
- **The key stays on the server.** Anything in a `VITE_` variable ends up in the browser, so OpenAI is only called from Express, and only for logged-in users.
- **Strict types.** A column is a number only if every filled cell is one. One stray label keeps it as text, with a note saying why, so a bad value never becomes zero.
- **All or nothing saves.** If saving the rows fails partway, the dataset is removed.

### Limits

- 2,000 rows, 100 columns and 5 MB per file
- Dates written with slashes are read as month/day/year
- If both the save and its cleanup fail, the Account page can remove what is left

## Routes

| Path | Page | Purpose |
|---|---|---|
| `/login`, `/register` | `AuthLogin`, `AuthRegister` | Public only |
| `/` | `DatasetListPage` | Upload a file or open a project |
| `/datasets/:datasetId` | `DatasetAnalysisPage` | Conversation and workspace |
| `/account` | `AccountPage` | Saved projects, delete, log out |
| `/about` | `AboutPage` | Project and team |
| `*` | `NotFoundPage` | Unknown addresses |

`ProtectedRoute` sends logged-out visitors to `/login`, and `PublicRoute` sends logged-in users away from it.

## Architecture

```
server/            Express: session check, OpenAI requests, answer and claim checking
shared/            Chart and analysis definitions, and claim checking, used by both the server and the browser
src/
  config/          Parse setup
  models/          Every Parse query
  services/        Importing, types, chart math, statistics, outliers, AI calls (no React)
  hooks/           Upload and workspace state
  components/      analysis, auth, chat, charts, datasets, layout
  pages/           One component per route
tests/             Importing, chart math, statistics, claim checking and the server
```

See [docs/uml.md](docs/uml.md) for the data model and [docs/component-tree.md](docs/component-tree.md) for the component tree and request flow.

## Earlier features

- **Feature 5:** Parse authentication and protected routes
- **Feature 4:** React, Vite, React Router and the Parse models. Student A: UML diagram, Parse setup and models. Student B: Vite, routing and component tree
- **Feature 3:** Preact prototype

## Credits

- Login photo by [Johannes Plenio on Pexels](https://www.pexels.com/photo/fog-over-a-mountain-with-green-trees-5735480/)
- Seattle weather sample from [vega-datasets](https://github.com/vega/vega-datasets)

## GitHub Link

- https://github.com/rputka/Signal
