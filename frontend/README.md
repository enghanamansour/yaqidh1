# Yaqidh developer dashboard

Run the local demo from the repository root with Python 3.11 or later.

```sh
python backend/app.py
```

On Windows you can use `py backend/app.py`. Open [the sign-in page](http://127.0.0.1:8766/?role=login), choose Developer, QA or Security, and enter the corresponding demo password provided separately. Sessions expire after one hour or when the server stops. The dashboard requires the Python server for sign-in. No frontend build step is needed.

Use synthetic data only. The three demo roles share a sample dataset and display different views. This local server is intended for demos only. Google Fonts are optional, with local fallback fonts.

## Integration

Replace `loadDeveloperReports` in `developer-data.js` with an API adapter. Supply `{ rows, categories, demo: false }`. Each row maps the developer report and optionally includes localized title, checked/updated timestamps, and workflow events. Keep archived revisions in the response for the history view. The dashboard consumes results and keeps PR updates and approvals in the respective team workflow.
