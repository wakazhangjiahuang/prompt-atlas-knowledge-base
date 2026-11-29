#!/usr/bin/env python3
"""Check current asset/data integrity without changing files or contacting services."""
import hashlib
import json
import struct
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
data=json.loads((ROOT/"knowledge/knowledge-base.json").read_text())
items=data["items"];by_id={item["id"]:item for item in items}
assert len(by_id)==len(items), "Duplicate item ID"
categories={x["id"] for x in data["categories"]};families={x["id"] for x in data["families"]};sources={x["id"] for x in data["sources"]}
records={x["id"]:x for x in data["sourceRecords"]}
assert len(records)==len(data["sourceRecords"]),"Duplicate source record ID"
for item in items:
    assert item["category"] in categories and item["family"] in families,item["id"]
    assert all(s in sources for s in item.get("sourceIds",[])),item["id"]
    assert all(r in records and records[r]["canonicalId"]==item["id"] for r in item.get("sourceRecordIds",[])),item["id"]
    assert item.get("instructionReviewStatus") in {"reviewed-specific","draft","unresolved"},item["id"]
    if item.get("instructionReviewStatus")=="reviewed-specific":
        assert item.get("reviewStatus")=="ready" and item.get("instruction"),item["id"]
for record in records.values():
    assert record["canonicalId"] in by_id and record["sourceId"] in sources,record["id"]
    assert record["id"] in by_id[record["canonicalId"]]["sourceRecordIds"],record["id"]
assets=data.get("assets",{})
for asset_id,asset in assets.items():
    path=(ROOT/asset["path"]).resolve()
    assert path.is_relative_to(ROOT) and path.is_file(),asset_id
    binary=path.read_bytes()
    assert hashlib.sha256(binary).hexdigest()==asset["sha256"],asset_id+" checksum"
    assert struct.unpack('>II',binary[16:24])==(asset["width"],asset["height"]),asset_id+" dimensions"
    assert len(binary)==asset["bytes"],asset_id+" bytes"
fingerprints=set();sample_count=0
for item in items:
    if item.get("exampleStatus")!="complete":continue
    assert item.get("exampleInput"),item["id"]+" input"
    if item["exampleKind"]=="image":
        assert item.get("exampleMedia",{}).get("images"),item["id"]
        assert all(m["assetId"] in assets for m in item["exampleMedia"]["images"]),item["id"]
    else:
        assert item.get("exampleOutput"),item["id"]+" output"
    if item.get("galleryVisibility")=="reference":
        assert item["exampleReferenceId"] in by_id,item["id"]
        continue
    fingerprint=json.dumps([item["exampleKind"],item["exampleInput"],item["exampleOutput"],item.get("exampleMedia")],ensure_ascii=False,sort_keys=True)
    assert fingerprint not in fingerprints,"Duplicate gallery sample"
    fingerprints.add(fingerprint);sample_count+=1
assert sample_count==data["meta"]["gallerySampleCount"],"Gallery count mismatch"
assert not any(i.get("exampleKind")=="image" for i in items if i["code"]=="PATTERN"),"Data PATTERN bound to visual"
print(json.dumps({"status":"passed","items":len(items),"sourceRecords":len(records),"distinctGallerySamples":sample_count,"verifiedMedia":len(assets)},ensure_ascii=False))
