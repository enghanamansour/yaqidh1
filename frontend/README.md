# Yaqidh developer dashboard

Run the local demo from the repository root with Python 3.11 or later.

```sh
python -m backend.app
```

On Windows you can use `py -m backend.app`. Open [the sign-in page](http://127.0.0.1:8766/?role=login), enter your username and password. Sessions expire after one hour. The dashboard requires the Python server for sign-in. No frontend build step is needed.

Use synthetic data only. The three demo roles share a sample dataset and display different views. This local server is intended for demos only. Google Fonts are optional, with local fallback fonts.

## Developer reports

The built-in developer account reads GET /developer/reports and GET /developer/connection. Refresh retrieves the latest records. Demo preview is explicit. Registered preview accounts and the admin preview do not receive stored reports. Use only isolated local demo data with shared accounts.

QA integration belongs in backend/app.py. Supply check_revision and check_isolated_patch for the exact submitted SHA. A passing isolated patch never authorizes handoff. Built-in check IDs in backend/developer/fix are blank, blank-title-js and required-title. Unknown rules return evidence for manual review.

GET /developer/reports?ready_for_qa=true lists current clean submissions. The QA owner must check the current SHA, record a human decision and complete the required status after approval. Until that integration exists, yaqidh/developer remains pending for clean submissions. Require a protected branch status on GitHub before relying on merge enforcement. No code is pushed by this service.
