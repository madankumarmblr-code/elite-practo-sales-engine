#!/usr/bin/env python3
"""
Bantu SalesMaster — Muse-style Browser VM & Google Chrome CDP Runner

Supports TWO documented Playwright modes:
  1. Attach to your running Google Chrome (with remote debugging enabled):
       google-chrome --remote-debugging-port=9222 --user-data-dir="$HOME/.bantu-chrome-profile" https://salesmaster.live
       python3 automation/muse_vm_runner.py --cdp http://127.0.0.1:9222 --sheet automation/sample_sheet.csv --mode opp_and_call

  2. Dedicated persistent Chromium VM profile:
       python3 automation/muse_vm_runner.py --persistent --sheet automation/sample_sheet.csv --mode opp_and_call

Safety & Guardrails:
  - Single-session lock file (~/.bantu-vm.lock) prevents concurrent CRM mutations.
  - Verifies signed-in account name (default: "Madan Kumar M") before touching records.
  - Never hard-codes credentials (uses CRM_USERNAME / CRM_PASSWORD env vars only if needed).
  - Never bypasses logins, CAPTCHAs, or permissions.
  - Honors instant STOP via local ~/.bantu-vm-stop signal file OR API task stop flag.
  - Captures optional step screenshots into ./vm_screenshots/ for Muse replay.
"""
import argparse
import base64
import csv
import json
import os
import sys
import urllib.request
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright

LOCK_FILE = Path.home() / ".bantu-vm.lock"
STOP_FILE = Path.home() / ".bantu-vm-stop"
DEFAULT_PROFILE_DIR = Path.home() / ".bantu-chrome-profile"
SHOT_DIR = Path("vm_screenshots")


def api_post(base_url: str, token: str, path: str, payload: dict):
    if not base_url or not token:
        return None
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as exc:
        print(f"[API sync warning] {exc}", file=sys.stderr)
        return None


def capture_step(page, name: str, crm_url: str, token: str, task_id: str, step_text: str):
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    shot_path = SHOT_DIR / f"{datetime.now().strftime('%H%M%S')}_{name}.jpg"
    b64 = ""
    try:
        raw = page.screenshot(type="jpeg", quality=48)
        shot_path.write_bytes(raw)
        if len(raw) <= 220_000:
            b64 = f"data:image/jpeg;base64,{base64.b64encode(raw).decode('ascii')}"
    except Exception:
        pass
    print(f"[STEP] {step_text}")
    if task_id:
        res = api_post(
            crm_url,
            token,
            f"/api/bantu/muse/vm/tasks/{task_id}/update",
            {"step": step_text, "screenshotB64": b64},
        )
        if res and res.get("stop_requested"):
            return True
    return STOP_FILE.exists()


def load_rows(sheet_path: str):
    p = Path(sheet_path)
    if not p.exists():
        raise FileNotFoundError(f"Sheet not found: {sheet_path}")
    if p.suffix.lower() in (".xlsx", ".xls"):
        import pandas as pd
        return pd.read_excel(p).fillna("").to_dict(orient="records")
    with open(p, "r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main():
    ap = argparse.ArgumentParser(description="Bantu SalesMaster Muse VM & Chrome CDP Runner")
    ap.add_argument("--cdp", default="", help="Attach to existing Chrome via CDP, e.g. http://127.0.0.1:9222")
    ap.add_argument("--persistent", action="store_true", help="Launch dedicated persistent Chromium VM session")
    ap.add_argument("--profile-dir", default=str(DEFAULT_PROFILE_DIR))
    ap.add_argument("--headless", action="store_true")
    ap.add_argument("--crm-url", default=os.getenv("CRM_URL", "https://salesmaster.live"))
    ap.add_argument("--expected-account", default=os.getenv("CRM_EXPECTED_ACCOUNT", "Madan Kumar M"))
    ap.add_argument("--sheet", default="", help="Optional CSV/XLSX sheet to execute")
    ap.add_argument("--mode", default="opp_and_call", choices=["opp_and_call", "opp_only", "call_only", "ufr_renewal", "slot_opening"])
    ap.add_argument("--task-id", default="", help="Optional Bantu VM task ID to stream live logs/screenshots")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not args.cdp and not args.persistent:
        print("Specify either --cdp http://127.0.0.1:9222 or --persistent", file=sys.stderr)
        sys.exit(2)

    if LOCK_FILE.exists():
        print(f"STOP: Single-session lock active ({LOCK_FILE}). Another VM run may be active.", file=sys.stderr)
        sys.exit(4)

    token = os.getenv("BANTU_AUTH_TOKEN", "")
    LOCK_FILE.write_text(json.dumps({"started": datetime.now().isoformat(), "pid": os.getpid()}))
    if STOP_FILE.exists():
        STOP_FILE.unlink()

    try:
        with sync_playwright() as p:
            if args.cdp:
                print(f"[CDP] Attaching to Google Chrome at {args.cdp} ...")
                browser = p.chromium.connect_over_cdp(args.cdp)
                ctx = browser.contexts[0] if browser.contexts else browser.new_context()
                page = ctx.pages[0] if ctx.pages else ctx.new_page()
                attached_cdp = True
            else:
                print(f"[VM] Launching persistent Chromium profile at {args.profile_dir} ...")
                ctx = p.chromium.launch_persistent_context(
                    args.profile_dir,
                    headless=args.headless,
                    viewport={"width": 1440, "height": 900},
                )
                page = ctx.pages[0] if ctx.pages else ctx.new_page()
                attached_cdp = False

            if args.task_id:
                api_post(args.crm_url, token, f"/api/bantu/muse/vm/tasks/{args.task_id}/update", {"action": "start", "step": "Connected to browser session"})

            if args.crm_url.rstrip("/") not in (page.url or ""):
                page.goto(args.crm_url, wait_until="networkidle")

            # Check if login screen is shown
            if page.locator("[data-testid='login-password-input'], input[type='password']").count() > 0:
                user = os.getenv("CRM_USERNAME", "")
                pw = os.getenv("CRM_PASSWORD", "")
                if not user or not pw:
                    capture_step(page, "login_needed", args.crm_url, token, args.task_id, "Waiting for user login in Chrome (no credentials provided in env).")
                    print("ACTION NEEDED: Please sign in inside the open Chrome window and re-run.", file=sys.stderr)
                    sys.exit(3)
                page.locator("[data-testid='login-user-input'], input[type='text'], input[type='email']").first.fill(user)
                page.locator("[data-testid='login-password-input'], input[type='password']").first.fill(pw)
                page.locator("[data-testid='login-submit-btn'], button[type='submit']").first.click()
                page.wait_for_load_state("networkidle")

            # Strictly verify expected account identity
            body_text = page.inner_text("body")
            if args.expected_account.lower() not in body_text.lower():
                capture_step(page, "wrong_account", args.crm_url, token, args.task_id, f"ABORTED: Expected account '{args.expected_account}' not detected.")
                sys.exit(5)

            if args.task_id:
                api_post(
                    args.crm_url,
                    token,
                    f"/api/bantu/muse/vm/tasks/{args.task_id}/update",
                    {"verifiedAccount": args.expected_account, "step": f"Verified signed-in account: {args.expected_account}"},
                )
            capture_step(page, "verified", args.crm_url, token, args.task_id, f"Verified session for {args.expected_account} at {page.url}")

            if not args.sheet:
                print("[READY] Browser VM session verified and ready.")
                return

            rows = load_rows(args.sheet)
            page.locator("[data-testid='nav-opportunities']").click()
            page.locator("[data-testid='opportunities-page']").wait_for(state="visible", timeout=15000)

            processed = created = calls = skipped_sop = 0
            for idx, r in enumerate(rows):
                if STOP_FILE.exists():
                    capture_step(page, "stopped", args.crm_url, token, args.task_id, f"STOP signal honored at row {idx}.")
                    break
                clinic = str(r.get("Clinic Name", "")).strip()
                fab_id = str(r.get("Fab ID", "")).strip()
                if not clinic:
                    continue
                processed += 1
                if args.dry_run:
                    if capture_step(page, f"dry_{idx}", args.crm_url, token, args.task_id, f"DRY-RUN row {idx+1}: {fab_id} | {clinic}"):
                        break
                    continue

                if args.mode in ("opp_and_call", "opp_only", "ufr_renewal", "slot_opening"):
                    page.locator("[data-testid='opp-fab-id']").fill(fab_id)
                    page.locator("[data-testid='opp-clinic-name']").fill(clinic)
                    page.locator("[data-testid='opp-city']").fill(str(r.get("City", "")))
                    page.locator("[data-testid='opp-zone']").fill(str(r.get("Zone", "")))
                    page.locator("[data-testid='opp-keyword']").fill(str(r.get("Speciality", "")))
                    page.locator("[data-testid='opp-mrr']").fill(str(r.get("MRR", "0")))
                    page.locator("[data-testid='opp-sop-check']").click()
                    page.wait_for_timeout(400)
                    sop_text = page.locator("[data-testid='opp-sop-result']").inner_text()
                    if sop_text.startswith("Blocked:"):
                        skipped_sop += 1
                        if capture_step(page, f"sop_{idx}", args.crm_url, token, args.task_id, f"SOP-Blocked: {clinic} ({sop_text[:90]})"):
                            break
                    else:
                        page.locator("[data-testid='opp-create-submit']").click()
                        page.wait_for_timeout(500)
                        created += 1
                        if capture_step(page, f"opp_{idx}", args.crm_url, token, args.task_id, f"Opportunity created: {clinic}"):
                            break

                if args.mode in ("opp_and_call", "call_only"):
                    page.locator("[data-testid='opp-tab-calls']").click()
                    page.locator("[data-testid='call-fab-id']").fill(fab_id)
                    page.locator("[data-testid='call-clinic-name']").fill(clinic)
                    page.locator("[data-testid='call-agenda']").fill(str(r.get("Agenda", "") or "Demo"))
                    page.locator("[data-testid='call-mrr']").fill(str(r.get("MRR", "0")))
                    page.locator("[data-testid='call-comments']").fill("Done")
                    page.locator("[data-testid='call-log-submit']").click()
                    page.wait_for_timeout(500)
                    calls += 1
                    page.locator("[data-testid='opp-tab-kanban']").click()

            summary = f"Finished: processed={processed} opps={created} calls={calls} sop_blocked={skipped_sop}"
            print(summary)
            if args.task_id:
                api_post(args.crm_url, token, f"/api/bantu/muse/vm/tasks/{args.task_id}/update", {"action": "complete", "step": summary})

            if not attached_cdp:
                ctx.close()
    finally:
        if LOCK_FILE.exists():
            LOCK_FILE.unlink()


if __name__ == "__main__":
    main()
