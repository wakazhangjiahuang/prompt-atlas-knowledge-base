#!/usr/bin/env python3
"""Attach explicit, reviewed example recipes; never infer examples from categories."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "knowledge/knowledge-base.json"


def normalize(value):
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]", "", str(value).lower())


def main():
    data = json.loads(DATA.read_text())
    recipes = json.loads((ROOT / "knowledge/example-recipes.json").read_text())["recipes"]
    overrides = json.loads((ROOT / "knowledge/instruction-overrides.json").read_text())["items"]
    manifest = json.loads((ROOT / "assets/examples/manifest.json").read_text())
    assets = {asset["id"]: asset for asset in manifest["assets"]}
    matches = []
    used_recipes = set()
    for item in data["items"]:
        item.update(overrides.get(item["id"], {}))
        if item.get("reviewStatus") != "ready":
            item["instructionReviewStatus"] = "unresolved"
        elif item.get("instructionSpecificity") in {"item-specific", "curated-template"} or item["id"].startswith("guide-"):
            item["instructionReviewStatus"] = "reviewed-specific"
        else:
            item["instructionReviewStatus"] = "draft"
        for key in list(item):
            if key.startswith("example") or key in {"featuredOrder", "galleryVisibility"}:
                del item[key]
        item.update(exampleKind="none", exampleStatus="missing", exampleInput="", exampleOutput="",
                    exampleMissingReason="已有来源与中文整理，尚未制作这条用途的完整输入和输出样例。")
        if item.get("reviewStatus") != "ready":
            continue
        names = {normalize(item.get("code", "")), *(normalize(v) for v in item.get("aliases", []))}
        candidates = []
        for index, recipe in enumerate(recipes):
            if item["id"] in recipe.get("excludeIds", []):
                continue
            if recipe.get("itemIds") and item["id"] not in recipe["itemIds"]:
                continue
            if recipe.get("familyMatch") and item.get("family") not in recipe["familyMatch"]:
                continue
            if not names.intersection(normalize(v) for v in recipe.get("codes", [])):
                continue
            candidates.append((index, recipe))
        if not candidates:
            continue
        if len(candidates) > 1:
            raise ValueError(f"Ambiguous recipe for {item['id']}: {[i for i,_ in candidates]}")
        index, recipe = candidates[0]
        for key, value in recipe.items():
            if key.startswith("example") or key == "featuredOrder":
                item[key] = value
        item.pop("exampleMissingReason", None)
        item["exampleStatus"] = "complete"
        item["exampleRecipeId"] = f"example-{index+1:03d}"
        item["exampleProvenance"] = "constructed"
        item["exampleProduction"] = "generated-visual-sample" if item["exampleKind"] == "image" else "authored-demonstration"
        item["exampleTestStatus"] = "not-model-effect-tested"
        item["exampleLabel"] = "图像用途示例" if item["exampleKind"] == "image" else "用途示例"
        if item["exampleKind"] == "image":
            for media in item.get("exampleMedia", {}).get("images", []):
                assert media["assetId"] in assets, media
                assert (ROOT / assets[media["assetId"]]["path"]).is_file(), media
        else:
            assert item["exampleInput"] and item["exampleOutput"], item["id"]
        used_recipes.add(index)
        matches.append({"id": item["id"], "code": item["code"], "title": item["title"],
                        "family": item["family"], "kind": item["exampleKind"], "recipe": index+1})
    groups = {}
    by_id = {item["id"]: item for item in data["items"]}
    for match in matches:
        item = by_id[match["id"]]
        fingerprint = json.dumps([item["exampleKind"], item["exampleInput"], item["exampleOutput"], item.get("exampleMedia")], ensure_ascii=False, sort_keys=True)
        groups.setdefault(fingerprint, []).append(item)
    for group in groups.values():
        group.sort(key=lambda item: (not bool(item.get("curatedIds")), item.get("implementationType") == "extension", item["id"]))
        primary = group[0]
        for item in group:
            item["galleryVisibility"] = "primary" if item is primary else "reference"
            if item is not primary:
                item["exampleReferenceId"] = primary["id"]
    data["assets"] = {key: {**value, "src": value["path"]} for key,value in assets.items()}
    data["buildPrompt"] = (ROOT / "docs/asset-gallery-build-prompt.md").read_text()
    data["meta"].update(title="Prompt Atlas · 提示词应用图库", version="3.0.0", checkedAt="2026-11-29",
                        liveUrl=data["meta"].get("liveUrl", ""),
                        githubUrl=data["meta"].get("githubUrl", ""),
                        gallerySampleCount=len(groups), exampleRecipeCount=len(used_recipes),
                        imageSampleCount=sum(m["kind"] == "image" for m in matches),
                        examplePolicy="本项目编写或生成的用途示例，未进行统一模型效果对照测试。")
    data["coverage"]["sampleCompleteItems"] = len(matches)
    data["coverage"]["galleryDistinctSamples"] = len(groups)
    data["coverage"]["actualModelEffectTestedItems"] = 0
    data["coverage"]["instructionReviewedItems"] = sum(item.get("instructionReviewStatus") == "reviewed-specific" for item in data["items"])
    data["coverage"]["instructionDraftItems"] = sum(item.get("instructionReviewStatus") == "draft" for item in data["items"])
    data["coverage"]["instructionReviewPolicy"] = "名称与定义核对、任务规则逐条审校、样例制作、模型效果实测分别记录；家族规则草案不可直接通过MCP构建。"
    data["coverage"]["sampleKinds"] = dict(Counter(m["kind"] for m in matches))
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n")
    report = {"canonicalItems": len(data["items"]), "sampleCompleteItems": len(matches), "galleryDistinctSamples": len(groups),
              "recipeCount": len(recipes), "usedRecipes": len(used_recipes),
              "unusedRecipes": [r["codes"] for n,r in enumerate(recipes) if n not in used_recipes],
              "kinds": dict(Counter(m["kind"] for m in matches)), "matches": matches,
              "knowledgeSha256": hashlib.sha256(DATA.read_bytes()).hexdigest()}
    path=ROOT/"research/example-coverage.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k != "matches"},ensure_ascii=False))


if __name__ == "__main__":
    main()
