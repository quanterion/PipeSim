# Pipeline Simulator

A React app that simulates execution of a multi-stage pipeline (modeled after the CMAS Azure Data Factory activity-run view).

## Run

```powershell
npm install
npm run dev
```

Then open http://localhost:5173.

## Features

- Visual DAG of `Execute Pipeline` / `Set variable` activities with curved connectors
- Click **Run** to simulate execution — nodes transition `idle → queued → running → succeeded` respecting dependencies
- Adjustable **Speed** (0.5× – 4×) and **Failure rate** (downstream nodes are auto-failed when a parent fails)
- Live activity log and status counters
