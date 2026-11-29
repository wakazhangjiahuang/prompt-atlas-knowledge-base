#!/usr/bin/env python3
"""Build the same data into an offline HTML and a GitHub Pages static artifact."""
import base64
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    data = json.loads((ROOT / "knowledge/knowledge-base.json").read_text())
    for asset in data.get("assets", {}).values():
        path = ROOT / asset["path"]
        if not path.is_file():
            raise FileNotFoundError(path)
        asset["src"] = f"data:{asset['mediaType']};base64,"+base64.b64encode(path.read_bytes()).decode()
    serialized = json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False).replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
    html=(ROOT / "web/index.template.html").read_text()
    assert html.count("__KNOWLEDGE_DATA__") == 1
    html=html.replace("__KNOWLEDGE_DATA__",serialized)
    css=(ROOT / "web/app.css").read_text()
    assert "</style" not in css.lower()
    html=html.replace('<link rel="stylesheet" href="./app.css">', '<style>\n'+css+'\n</style>')
    scripts=[]
    for name in ["demo-renderers.js", "app.js"]:
        content=(ROOT / "web" / name).read_text()
        assert "</script" not in content.lower()
        html=html.replace(f'<script src="./{name}" defer></script>', "")
        scripts.append('<script>\n'+content+'\n</script>')
    html=html.replace("</body>","\n".join(scripts)+"\n</body>")
    assert "__KNOWLEDGE_DATA__" not in html
    assert not re.search(r'<(?:script|link)\b[^>]*(?:src|href)="https?://',html)
    target=ROOT/"dist-static"
    target.mkdir(exist_ok=True)
    (target/"index.html").write_text(html)
    (target/".nojekyll").write_text("")
    shutil.copyfile(target/"index.html", ROOT/"gpt-prompt-atlas.html")
    if (ROOT/"index.html").exists():
        shutil.copyfile(target/"index.html", ROOT/"index.html")
    print(json.dumps({"html":str(target/"index.html"),"bytes":len(html.encode()),
                      "items":len(data["items"]),"samples":data["meta"]["gallerySampleCount"],
                      "embeddedImages":len(data.get("assets",{})),"externalDependencies":0},ensure_ascii=False))


if __name__ == "__main__":
    main()
