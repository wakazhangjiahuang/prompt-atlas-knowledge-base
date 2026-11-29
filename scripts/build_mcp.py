#!/usr/bin/env python3
"""Build one dependency-free Worker module from reviewed JSON + standalone HTML.

Does not edit hosting.json, authenticate, install packages, or deploy anything.
"""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--html", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--runtime", type=Path, default=Path(__file__).resolve().parent.parent / "mcp" / "worker-runtime.mjs")
    parser.add_argument("--allow-origin", action="append", default=[])
    args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("items"), list):
        parser.error("Knowledge base must contain an items array.")
    ids = [item.get("id") for item in data["items"]]
    if any(not isinstance(value, str) for value in ids) or len(ids) != len(set(ids)):
        parser.error("Entry IDs must be present and unique.")
    html = args.html.read_text(encoding="utf-8")
    if "<html" not in html.lower():
        parser.error("--html must be a complete standalone HTML document.")
    origins = []
    for origin in args.allow_origin:
        from urllib.parse import urlsplit
        parsed = urlsplit(origin)
        if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.path not in ("", "/") or parsed.query or parsed.fragment or parsed.username or origin == "*":
            parser.error("--allow-origin must be one exact http(s) origin, never a wildcard.")
        origins.append((parsed.scheme + "://" + parsed.netloc).lower())
    # Keep Chinese as UTF-8; double ASCII escaping would needlessly inflate the bundle.
    encode = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    output = args.runtime.read_text(encoding="utf-8") + "\n// Build-time data only. No runtime fetch or evaluated template code.\n"
    output += "const ATLAS_DATA = JSON.parse(" + encode(encode(data)) + ");\n"
    output += "const ATLAS_HTML = " + encode(html) + ";\n"
    output += "export default createAtlasWorker(ATLAS_DATA, ATLAS_HTML, " + encode({"allowedOrigins": sorted(set(origins))}) + ");\n"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(output, encoding="utf-8")
    print(json.dumps({"output": str(args.output.resolve()), "items": len(ids), "bytes": args.output.stat().st_size, "dependencies": 0}, ensure_ascii=False))


if __name__ == "__main__":
    main()
