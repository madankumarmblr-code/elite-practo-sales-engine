# Bantu SalesMaster (Upgraded `salesmaster.live`)

Upgrades **Elite Practo Sales AI** into **Bantu SalesMaster** while preserving all **21 existing modules** untouched.

## Bugs Fixed
1. **`custom_proposals` missing table error in production** — moved `CREATE TABLE IF NOT EXISTS custom_proposals` (+ all new Bantu tables) inside `ensureSchema()` in `backend/src/db/db.js`, so serverless Vercel Blob restores (`reloadFromBuffer`) always ensure every table exists.
2. **Order Wise Status stuck at `0`** — guarded `streamCsvLines()` in `backend/src/services/reachToolkitService.js` against Google Sheets HTML/login redirects mistakenly saved as CSV cache, deleted corrupt cache files, and added clear empty/sync diagnostics in `OrderWiseStatusPage.jsx`.
3. **Demo/placeholder metrics** — removed `fallbackSlots` hardcoded rows in `DashboardPage.jsx` and fixed `WhatsAppPage.jsx` empty-state bar width (`50%` → `0%`).
4. **Lead Scraper auto-run on load** — removed the mount-time auto-`handleSearch()` `useEffect` in `LeadScraperPage.jsx` so scraping only starts when triggered manually.

## New Bantu SalesMaster Modules
- **Muse AI Core** (`muse-ai`) — Approval-gated chat agent, 12 active skill tags, persistent memory CRUD, daily briefing & target gap plan, checkpointed Google Sheet/CSV automation runner with **instant STOP** & resume.
- **Opportunities & Calls** (`opportunities`) — Real `Opportunity` entity (Fab ID, Product, Slot, City/Zone/Locality, Keyword, MRR, Stage, Interest 1-10, Video Shoot By, UFR status), Kanban board, warrior filters, 15-day SOP eligibility check, Structured Call Log, CSV export.
- **UFR & Renewal Hub** (`ufr-hub`) — Live classification from `ALL LIVE REF`: M0 = `UFR`, M+1 = `Upcoming UFR`, beyond M+1 = `Non-UFR`, past end date = `Expired / Churn Risk`, 5-day cooling open date, T-30/T-15/T-7/T-5/T-1 tags.
- **Slot Blocking & Cooling** (`slot-blocking`) — Implements all **8 exact rules** from `Reach Slot Update_Blocking` (`Rules` tab), double-block prevention, Madhusudan approval workflow, auto-release/cooling transitions, audit trail.
- **ROI One Side** (`roi-one-side`) — Instant single-screen check by City + Zone + Keyword + Position (real impressions/pricing/competitor + disclosed benchmark projections) + City Demand-vs-Supply Heatmap.
- **Bantu Settings & Vault** (`bantu-settings`) — Zero hard-coded keys. Configure Redash queries (`4328`, `27314`, `27313`), Google Sheet links, Amoga Superset URLs/session cookie, AES-256-GCM encrypted CRM credentials vault, SOP/cooling/UFR/Opportunity/Call/KYC defaults, and Exclusion List.

## Required External Credentials (Set in Bantu Settings or `.env`)
- **Redash** (`redash.practo.com`): Redirects to Google OAuth (`o2p.practo.com`) without an API key — set `REDASH_API_KEY` (or per-query keys `REDASH_4328_API_KEY`, `REDASH_27314_API_KEY`, `REDASH_27313_API_KEY`).
- **Amoga Superset** (`analytics.amoga.io`): Redirects to `/dashboard/list/` without a session cookie — set `AMOGA_SESSION_COOKIE` or use Playwright persistent session (`automation/bantu_agent.py`).
- **Vault Encryption**: Ensure `AUTH_TOKEN_SECRET` (or `BANTU_VAULT_SECRET`) is set in production env.

## Playwright Companion
```bash
export CRM_URL="https://salesmaster.live"
export CRM_USERNAME="your-user"
export CRM_PASSWORD="your-password"
export CRM_EXPECTED_ACCOUNT="Madan Kumar M"
python3 automation/bantu_agent.py --sheet automation/sample_sheet.csv --mode opp_and_call --dry-run
```

## Build & Verify
```bash
npm run build
node test-bantu-salesmaster.mjs
```
