#!/usr/bin/env python3
"""Deterministic static + Worker build. No package downloads or external requests."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for arguments in [
    ["scripts/enrich_examples.py"],
    ["scripts/validate_assets.py"],
    ["scripts/build_site.py"],
    ["scripts/build_mcp.py", "--data", "knowledge/knowledge-base.json", "--html", "dist-static/index.html", "--output", "dist/server/index.js"],
]:
    subprocess.run([sys.executable, *arguments], cwd=ROOT, check=True)
config=ROOT/".openai/hosting.json"
if config.exists():
    target=ROOT/"dist/.openai"
    target.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(config,target/"hosting.json")
print(json.dumps({"static":"dist-static/index.html","worker":"dist/server/index.js"}))
