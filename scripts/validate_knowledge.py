#!/usr/bin/env python3
"""Read-only validation of the existing v3 knowledge-base snapshot.

Usage:
    python scripts/validate_knowledge.py --data knowledge/knowledge-base.json

This command reads only the supplied JSON. It does not rebuild, enrich, fetch,
write, or replace any dataset. The semantic checks intentionally preserve the
known v3 corpus boundaries and homonym decisions.
"""

import argparse
import json
import sys
from pathlib import Path


class ValidationError(Exception):
    """A dataset invariant or a known semantic distinction was lost."""


def check(condition, message):
    if not condition:
        raise ValidationError(message)


def validate(data):
    entries = data["items"]
    items = {item["id"]: item for item in entries}
    records = data["sourceRecords"]
    check(len(items) == len(entries), "Duplicate canonical item IDs.")
    check(len(records) == 1924, "The v3 snapshot must cover 1,924 source records.")
    check(len(records) == len({r["id"] for r in records}), "Duplicate source record IDs.")
    check(
        all(r["canonicalId"] in items for r in records),
        "A source record points to a missing canonical item.",
    )
    listed_record_ids = [rid for item in entries for rid in item["sourceRecordIds"]]
    check(
        len(listed_record_ids) == len(records)
        and set(listed_record_ids) == {r["id"] for r in records},
        "Source records are missing, duplicated, or orphaned in item mappings.",
    )
    check(
        all("definition" not in r and "description" not in r for r in records),
        "Public source records must not contain the cached original descriptions.",
    )

    def matched(source_id, code):
        return [
            items[r["canonicalId"]]
            for r in records
            if r["sourceId"] == source_id and r["originalCode"] == code
        ]

    def canonical_id(source_id, code):
        results = matched(source_id, code)
        check(bool(results), f"Missing source evidence: {source_id} {code!r}.")
        return results[0]["id"]

    separate_pairs = [
        (("C02", "/mirror"), ("C08", "/mirror")),
        (("C02", "/simplify"), ("C03", "\\simplify")),
        (("C10", "/wireframe"), ("C13", "/wireframe")),
        (("C02", "/memory"), ("C13", "/memory")),
        (("C02", "DEBUG"), ("C12", "/Debug")),
        (("C02", "TLDR"), ("C08", "/tldr")),
    ]
    for left, right in separate_pairs:
        check(
            canonical_id(*left) != canonical_id(*right),
            f"Distinct meanings or implementations were merged: {left} / {right}.",
        )
    check(matched("C02", "/mirror")[0]["family"] == "tone", "C02 /mirror must refer to writing style.")
    check(matched("C08", "/mirror")[0]["family"] == "reflection", "C08 /mirror must refer to reflecting thoughts.")
    check(matched("C02", "PATTERN")[0]["category"] == "research", "PATTERN is data analysis, not textile pattern design.")
    check(matched("C02", "EL10")[0]["code"] == "EL10", "The source spelling EL10 was silently changed.")
    check(canonical_id("C02", "EL10") != canonical_id("C11", "ELI10"), "EL10 and ELI10 must retain their source-scoped definitions.")
    check(canonical_id("C02", "SOCRATIC") == canonical_id("C08", "/socrates"), "The reviewed Socratic alias mapping was lost.")
    check(len({x["id"] for x in matched("C03", "\\academic")}) == 2, "Academic language and academic research must remain distinct.")
    check(len({r["canonicalId"] for r in records if r["sourceId"] == "C14"}) == 89, "The image repository's five repeated names were not preserved correctly.")

    curated = data["curatedItems"]
    check(len(curated) == 40 and all(x["canonicalIds"] for x in curated), "Every original curated entry must have a canonical mapping.")
    for implementation_type, expected in [("official-feature", 5), ("research-method", 4), ("custom-template", 2)]:
        count = sum(x["implementationType"] == implementation_type for x in entries)
        check(count == expected, f"Expected {expected} {implementation_type} entries; got {count}.")

    source_ids = {s["id"] for s in data["sources"]}
    category_ids = {c["id"] for c in data["categories"]}
    family_ids = {f["id"] for f in data["families"]}
    for item in entries:
        label = item["id"]
        check(item["category"] in category_ids and item["family"] in family_ids, f"Invalid classification: {label}.")
        check(bool(item["sourceIds"]) and all(s in source_ids for s in item["sourceIds"]), f"Missing source reference: {label}.")
        check(bool(item["sourceLocations"]), f"Missing source location: {label}.")
        check(bool(item["meaning"] and item["acceptance"] and item["limitation"]), f"Incomplete task definition: {label}.")
        check(item["reviewStatus"] in ["ready", "needs-review"], f"Unknown review state: {label}.")
        check(bool(item["instruction"]) == (item["reviewStatus"] == "ready"), f"Render permission conflicts with review state: {label}.")
    return len(items), len(records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path, help="Path to the existing final knowledge-base JSON; read only.")
    args = parser.parse_args()
    try:
        with args.data.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
        item_count, record_count = validate(data)
    except (OSError, json.JSONDecodeError, KeyError, TypeError, IndexError, ValidationError) as error:
        print(f"FAIL: {args.data}: {error}", file=sys.stderr)
        return 1
    print(f"PASS: {item_count} canonical items; {record_count} source records; coverage, provenance and semantic checks.")
    print(f"Read-only input: {args.data}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
