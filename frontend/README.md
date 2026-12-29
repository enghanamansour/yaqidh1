# Yaqidh developer dashboard

Run the local demo from the repository root with Python 3.11 or later.

```sh
python -m backend.app
```

On Windows you can use `py -m backend.app`. Open [the sign-in page](http://127.0.0.1:8766/?role=login), enter your username and password. Sessions expire after one hour. The dashboard requires the Python server for sign-in. No frontend build step is needed.

Use synthetic data only. The three demo roles share a sample dataset and display different views. This local server is intended for demos only. Google Fonts are optional, with local fallback fonts.

## Developer reports

The built-in developer account reads GET /developer/reports and GET /developer/connection. Refresh retrieves the latest records. Demo preview is explicit. Registered preview accounts and the admin preview do not receive stored reports. Use only isolated local demo data with shared accounts.

The QA stage is connected when `QA_APP_MODULE` is set; it runs the code of the pull request on this machine. A passing isolated patch never authorizes handoff. Problems without a fix rule are returned as evidence for manual review.

GET /developer/reports?ready_for_qa=true lists current clean submissions. After a QA reviewer approves one, the security scan starts on its own. Require protected branch statuses on GitHub before relying on merge enforcement. No code is pushed by this service.
