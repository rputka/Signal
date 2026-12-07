# Signal

Upload a dataset, describe what you want to see, and Signal draws it.

Signal works with any structured data. AI chooses the chart, and Signal calculates every number from your rows.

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
server/            Express: session check, OpenAI request, answer checking
shared/            Chart definition rules used by both the server and the browser
src/
  config/          Parse setup
  models/          Every Parse query
  services/        Importing, types, chart math, AI calls (no React)
  hooks/           Upload and workspace state
  components/      auth, chat, charts, datasets, layout
  pages/           One component per route
tests/             Importing, chart math and the server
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
