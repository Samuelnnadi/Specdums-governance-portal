# SPECDUMS Limited — IGWE BU IKE Portal

A clean, modular folder structure for the **SPECDUMS Limited — IGWE BU IKE Portal**, separated into styles, configuration, seed/snapshot data, Google Sheet GViz sync logic, and interactive UI logic.

## Folder Structure

```text
specdums-igwe-bu-ike-portal/
├── index.html          # Main application layout, modals, and script/style links
├── css/
│   └── portal.css      # Custom glassmorphism panels, backdrop transitions, and scrollbars
├── js/
│   ├── config.js       # Google Sheet ID, Admin PIN, backdrop slides, and portal tabs
│   ├── default-data.js # Reconciled baseline snapshot for offline/initial rendering
│   ├── sheet-sync.js   # Google Sheets GViz parser and live tab synchronization
│   └── portal.js       # Rendering, charts, CSV exports, file uploads, and modals
├── data/               # Optional local JSON/CSV exports or backups
├── assets/             # Optional local logos, receipts, or static files
└── README.md           # Project overview and folder guide
```

## How to Run Locally

Because `index.html` loads external JavaScript files from `js/` and `css/`, serve the folder using a local static server rather than opening `file://`:

```bash
cd specdums-igwe-bu-ike-portal
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Key Features

* **8 Portal Views:** `Members_Ledger`, `Monthly_2026`, `Bank_Summary`, `Forecast_Model`, `Meeting_Minutes`, `Resolutions_Register`, `Receipts_And_Tokens`, and `Projects`.
* **Member Analytics:** Select any member from the dropdown or table row to inspect paid vs. owing balances and 2026 monthly capital/dues trends.
* **Role & PIN Controls:** Member view supports adding records, uploading attachments, and exporting CSVs; Admin mode (`PIN: 2026`) unlocks record deletion.
