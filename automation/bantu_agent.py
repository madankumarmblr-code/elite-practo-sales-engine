#!/usr/bin/env python3
"""
Bantu SalesMaster — Playwright Persistent-Session Automation Agent
Uses real data-testid selectors on salesmaster.live, verifies signed-in account,
enforces exact 15-day Reach SOP, and checkpoints every row for stop/resume.

Never hard-code credentials. Set via environment variables:
  CRM_URL=https://salesmaster.live
  CRM_USERNAME=...
  CRM_PASSWORD=...
  CRM_EXPECTED_ACCOUNT="Madan Kumar M"
"""
import argparse
import csv
import json
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

CRM_URL = os.getenv("CRM_URL", "https://salesmaster.live").rstrip("/")
EXPECTED_ACCOUNT = os.getenv("CRM_EXPECTED_ACCOUNT", "Madan Kumar M")
USER_DATA_DIR = os.getenv("PLAYWRIGHT_SESSION_DIR", str(Path.home() / ".bantu-playwright-session"))
CHECKPOINT_FILE = Path("bantu_checkpoint.json")


def check_sop(stage: str, created_iso: str, product: str = "Reach Spotlight", sop_days: int = 15):
    if "prime" in (product or "").lower():
        return True, 0
    blocked_stages = ("demo done", "demo completed", "follow-up", "followup", "prospecting")
    if stage and any(s in stage.lower() for s in blocked_stages) and created_iso:
        try:
            dt = datetime.fromisoformat(created_iso.replace("Z", ""))
            elapsed = (datetime.now() - dt).days
            if elapsed < sop_days:
                return False, sop_days - elapsed
        except Exception:
            pass
    return True, 0


def load_rows(sheet_path: str):
    p = Path(sheet_path)
    if p.suffix.lower() in (".xlsx", ".xls"):
        import pandas as pd
        return pd.read_excel(p).fillna("").to_dict(orient="records")
    with open(p, "r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main():
    ap = argparse.ArgumentParser(description="Bantu SalesMaster Playwright Automation Agent")
    ap.add_argument("--sheet", required=True, help="CSV or XLSX clinic sheet")
    ap.add_argument("--mode", default="opp_and_call", choices=["opp_and_call", "opp_only", "call_only", "ufr_renewal", "slot_opening"])
    ap.add_argument("--headless", action="store_true")
    ap.add_argument("--dry-run", action="store_true", help="Verify login & SOP without submitting")
    args = ap.parse_args()

    rows = load_rows(args.sheet)
    start_idx = 0
    if CHECKPOINT_FILE.exists():
        cp = json.loads(CHECKPOINT_FILE.read_text())
        if cp.get("sheet") == args.sheet and cp.get("status") != "completed":
            start_idx = int(cp.get("next_index", 0))
            print(f"[Resume] Starting from row index {start_idx} of {len(rows)}")

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(USER_DATA_DIR, headless=args.headless)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(CRM_URL, wait_until="networkidle")

        # Login only if login form is visible
        if page.locator("input[type='password']").count() > 0:
            user = os.environ.get("CRM_USERNAME")
            pw = os.environ.get("CRM_PASSWORD")
            if not user or not pw:
                print("ERROR: Set CRM_USERNAME and CRM_PASSWORD env vars (never hard-code).", file=sys.stderr)
                sys.exit(2)
            page.locator("input[type='text'], input[type='email'], input[name='username']").first.fill(user)
            page.locator("input[type='password']").first.fill(pw)
            page.locator("button[type='submit']").first.click()
            page.wait_for_load_state("networkidle")

        # Verify signed-in operator account strictly
        body_text = page.inner_text("body")
        if EXPECTED_ACCOUNT.lower() not in body_text.lower():
            print(f"STOP: Expected signed-in account '{EXPECTED_ACCOUNT}' not found. Aborting for safety.", file=sys.stderr)
            ctx.close()
            sys.exit(3)

        print(f"[Verified] Signed in as {EXPECTED_ACCOUNT}. Loaded {len(rows)} rows, mode={args.mode}")
        page.locator("[data-testid='nav-opportunities']").click()
        page.locator("[data-testid='opportunities-page']").wait_for(state="visible", timeout=15000)

        processed = created_opps = logged_calls = skipped_sop = 0
        for idx in range(start_idx, len(rows)):
            r = rows[idx]
            fab_id = str(r.get("Fab ID", "")).strip()
            clinic = str(r.get("Clinic Name", "")).strip()
            city = str(r.get("City", "")).strip()
            zone = str(r.get("Zone", "")).strip()
            spec = str(r.get("Speciality", "")).strip()
            mrr = str(r.get("MRR", "")).strip()
            stage = str(r.get("Stage", "") or "Demo Completed").strip()
            processed += 1

            if not clinic:
                print(f"[{idx}] SKIP missing clinic name")
                continue

            if args.dry_run:
                print(f"[{idx}] DRY-RUN: {fab_id} | {clinic} | {city}/{zone} | {spec} | MRR={mrr}")
                continue

            if args.mode in ("opp_and_call", "opp_only", "ufr_renewal", "slot_opening"):
                page.locator("[data-testid='opp-fab-id']").fill(fab_id)
                page.locator("[data-testid='opp-clinic-name']").fill(clinic)
                page.locator("[data-testid='opp-city']").fill(city)
                page.locator("[data-testid='opp-zone']").fill(zone)
                page.locator("[data-testid='opp-keyword']").fill(spec)
                page.locator("[data-testid='opp-mrr']").fill(mrr)
                page.locator("[data-testid='opp-stage']").select_option(label=stage)
                page.locator("[data-testid='opp-sop-check']").click()
                page.wait_for_timeout(400)
                sop_text = page.locator("[data-testid='opp-sop-result']").inner_text()
                if sop_text.startswith("Blocked:"):
                    skipped_sop += 1
                    print(f"[{idx}] SOP_SKIPPED: {clinic} -> {sop_text}")
                else:
                    page.locator("[data-testid='opp-create-submit']").click()
                    page.wait_for_timeout(500)
                    created_opps += 1

            if args.mode in ("opp_and_call", "call_only"):
                page.locator("[data-testid='opp-tab-calls']").click()
                page.locator("[data-testid='call-fab-id']").fill(fab_id)
                page.locator("[data-testid='call-clinic-name']").fill(clinic)
                page.locator("[data-testid='call-agenda']").fill(str(r.get("Agenda", "") or "Demo"))
                page.locator("[data-testid='call-mrr']").fill(mrr)
                page.locator("[data-testid='call-comments']").fill("Done")
                page.locator("[data-testid='call-log-submit']").click()
                page.wait_for_timeout(500)
                logged_calls += 1
                page.locator("[data-testid='opp-tab-kanban']").click()

            CHECKPOINT_FILE.write_text(json.dumps({
                "sheet": args.sheet,
                "next_index": idx + 1,
                "status": "in_progress",
                "processed": processed,
                "created_opps": created_opps,
                "logged_calls": logged_calls,
                "skipped_sop": skipped_sop,
            }, indent=2))

        CHECKPOINT_FILE.write_text(json.dumps({
            "sheet": args.sheet,
            "next_index": len(rows),
            "status": "completed",
            "processed": processed,
            "created_opps": created_opps,
            "logged_calls": logged_calls,
            "skipped_sop": skipped_sop,
        }, indent=2))
        print(f"DONE: processed={processed} opps={created_opps} calls={logged_calls} sop_skipped={skipped_sop}")
        ctx.close()


if __name__ == "__main__":
    main()
