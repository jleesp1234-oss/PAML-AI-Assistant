#!/usr/bin/env python3
"""(v2) Download every issue (with comments) from github.com/abacus-gene/paml into paml_issues.json.

Usage:  python3 fetch_paml_issues.py
Uses only a handful of API requests (all comments are fetched repository-wide).
Optional: a GitHub token raises the rate limit (60 -> 5000 requests/hour):
        GITHUB_TOKEN=ghp_xxx python3 fetch_paml_issues.py
Needs only the Python standard library.
"""
import json, os, sys, time, urllib.request, urllib.error

REPO = "abacus-gene/paml"
API = "https://api.github.com"
TOKEN = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")

def get(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "codeml-studio-qa"})
    if TOKEN:
        req.add_header("Authorization", f"Bearer {TOKEN}")
    tries = 0
    while True:
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r), r.headers.get("Link", "")
        except urllib.error.HTTPError as e:
            if e.code in (403, 429) and e.headers.get("X-RateLimit-Remaining") == "0":
                wait = max(5, int(e.headers.get("X-RateLimit-Reset", time.time() + 60)) - int(time.time()) + 2)
                print(f"Rate limit reached; waiting {wait} s (set GITHUB_TOKEN to avoid this)…", file=sys.stderr)
                time.sleep(wait)
                continue
            if e.code >= 500 and tries < 6:
                tries += 1; print(f"GitHub error {e.code}; retrying in {3*tries} s…", file=sys.stderr); time.sleep(3 * tries); continue
            raise
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as e:
            tries += 1
            if tries > 6:
                raise
            print(f"Network error ({e}); retrying in {3*tries} s…", file=sys.stderr)
            time.sleep(3 * tries)

def pages(url):
    while url:
        data, link = get(url)
        yield from data
        url = next((p.split(";")[0].strip("<> ") for p in link.split(",") if 'rel="next"' in p), None)

# all comments of the repository in a few requests (100 per page), grouped by issue number
by_issue = {}
for c in pages(f"{API}/repos/{REPO}/issues/comments?per_page=100&sort=created&direction=asc"):
    n = int(c["issue_url"].rsplit("/", 1)[1])
    by_issue.setdefault(n, []).append({"author": c["user"]["login"], "body": c.get("body") or "", "created_at": c["created_at"]})
issues = []
for it in pages(f"{API}/repos/{REPO}/issues?state=all&per_page=100"):
    entry = {"number": it["number"], "title": it["title"], "state": it["state"], "url": it["html_url"],
             "is_pull_request": "pull_request" in it, "created_at": it["created_at"],
             "labels": [l["name"] for l in it.get("labels", [])], "body": it.get("body") or "",
             "comments": by_issue.get(it["number"], [])}
    issues.append(entry)
    print(f"#{entry['number']:>4}  {len(entry['comments'])} comments  {entry['title'][:70]}", file=sys.stderr)

with open("paml_issues.json", "w", encoding="utf-8") as f:
    json.dump(issues, f, ensure_ascii=False, indent=1)
print(f"Saved {len(issues)} issues to paml_issues.json", file=sys.stderr)
