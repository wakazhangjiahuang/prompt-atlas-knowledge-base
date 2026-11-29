#!/usr/bin/env python3
"""Set deployment links without changing knowledge entries or accessing a network."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", required=True, help="GitHub owner/repository")
    parser.add_argument("--pages-url", help="Actual Pages base URL, including any custom domain")
    args = parser.parse_args()
    parts = args.repository.split("/")
    if (len(parts) != 2 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}", parts[0])
            or not re.fullmatch(r"[A-Za-z0-9_.-]+", parts[1]) or parts[1] in {".", ".."}):
        parser.error("--repository must be a valid owner/repository pair")
    owner, repository = parts
    pages_url = args.pages_url
    if not pages_url:
        suffix = "" if repository.lower() == f"{owner.lower()}.github.io" else repository + "/"
        pages_url = f"https://{owner.lower()}.github.io/" + suffix
    parsed = urlsplit(pages_url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        parser.error("--pages-url must be an HTTPS base URL without credentials, query, or fragment")
    pages_url = pages_url.rstrip("/") + "/"
    path = ROOT / "knowledge/knowledge-base.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["meta"]["githubUrl"] = f"https://github.com/{args.repository}"
    data["meta"]["liveUrl"] = pages_url
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"repository": data["meta"]["githubUrl"], "pages": pages_url,
                      "note": "Configured URLs only; this command does not create or deploy a repository."}, ensure_ascii=False))


if __name__ == "__main__":
    main()
