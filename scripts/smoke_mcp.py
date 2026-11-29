#!/usr/bin/env python3
"""Verify a real dataset across stdio and actual local Worker HTTP requests."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import selectors
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
from test_protocol import StdioClient, request, MODERN  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--html", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8"))
    items = data["items"]
    expected = sorted(item["id"] for item in items)
    assert expected and len(expected) == len(set(expected)), "Data IDs must be unique and nonempty."
    renderable = lambda item: item.get("reviewStatus") == "ready" and bool(item.get("prompt") or item.get("instruction")) and ("instructionReviewStatus" not in item or item["instructionReviewStatus"] == "reviewed-specific")
    ready = next((item for item in items if renderable(item)), None)
    review = next((item for item in items if item.get("reviewStatus") != "ready"), None)
    draft = next((item for item in items if item.get("reviewStatus") == "ready" and item.get("instructionReviewStatus") == "draft" and (item.get("prompt") or item.get("instruction"))), None)
    with tempfile.TemporaryDirectory(prefix="atlas-real-smoke-") as temp:
        worker = Path(temp) / "worker.mjs"
        built = subprocess.run([sys.executable, str(ROOT / "scripts" / "build_mcp.py"), "--data", str(args.data), "--html", str(args.html), "--output", str(worker)], capture_output=True, text=True, check=True)
        build_info = json.loads(built.stdout)
        server = subprocess.Popen(["node", str(ROOT / "tests" / "http_bridge.mjs"), str(worker)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        selector = selectors.DefaultSelector()
        selector.register(server.stdout, selectors.EVENT_READ)
        assert selector.select(10), "HTTP bridge did not start."
        base = "http://127.0.0.1:" + str(json.loads(server.stdout.readline())["port"])
        selector.close()
        stdio = StdioClient(args.data)
        try:
            def online(message):
                headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": MODERN, "Mcp-Method": message["method"]}
                if message["method"] in ("tools/call", "resources/read"):
                    headers["Mcp-Name"] = message["params"]["uri" if message["method"] == "resources/read" else "name"]
                req = urllib.request.Request(base + "/mcp", data=json.dumps(message, ensure_ascii=False).encode(), headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=10) as response:
                    return json.load(response)

            results = []
            for transport, call in [("stdio", stdio.call), ("http", online)]:
                discovered = call(request("server/discover"))["result"]
                assert MODERN in discovered["supportedVersions"]
                tools = call(request("tools/list"))["result"]["tools"]
                assert [tool["name"] for tool in tools] == ["get", "list", "render_prompt", "search"]
                gathered, cursor, pages = [], None, 0
                while True:
                    arguments = {"limit": 50}
                    if cursor:
                        arguments["cursor"] = cursor
                    response = call(request("tools/call", {"name": "list", "arguments": arguments}))["result"]
                    assert not response["isError"], response
                    payload = response["structuredContent"]
                    gathered.extend(item["id"] for item in payload["items"])
                    pages += 1
                    cursor = payload.get("nextCursor")
                    if not cursor:
                        break
                assert gathered == expected, "Pagination omitted, duplicated or reordered real entries."
                resources, cursor = [], None
                while True:
                    response = call(request("resources/list", {"cursor": cursor} if cursor else {}))["result"]
                    resources.extend(resource["uri"] for resource in response["resources"])
                    cursor = response.get("nextCursor")
                    if not cursor:
                        break
                assert len(resources) == len(items) + 5 and len(set(resources)) == len(resources)
                sample = ready or items[0]
                fetched = call(request("tools/call", {"name": "get", "arguments": {"id": sample["id"]}}))["result"]["structuredContent"]
                assert fetched["entry"] == sample
                source_resource = call(request("resources/read", {"uri": "atlas://sources"}))["result"]
                assert json.loads(source_resource["contents"][0]["text"]) == data.get("sources", [])
                search = call(request("tools/call", {"name": "search", "arguments": {"query": sample.get("code") or sample.get("title"), "limit": 50}}))["result"]
                assert not search["isError"] and search["structuredContent"]["total"] > 0
                rendered_id = None
                if ready:
                    result = call(request("tools/call", {"name": "render_prompt", "arguments": {"id": ready["id"], "task": "验证提示词拼装", "material": "这是协议烟测材料。"}}))["result"]
                    assert not result["isError"] and result["structuredContent"]["modelInvoked"] is False
                    rendered_id = ready["id"]
                if review:
                    result = call(request("tools/call", {"name": "render_prompt", "arguments": {"id": review["id"]}}))["result"]
                    assert result["isError"] and result["structuredContent"]["error"]["code"] == "ENTRY_NOT_READY"
                if draft:
                    result = call(request("tools/call", {"name": "render_prompt", "arguments": {"id": draft["id"]}}))["result"]
                    assert result["isError"] and result["structuredContent"]["error"]["code"] == "RULE_NOT_REVIEWED"
                    readable = call(request("tools/call", {"name": "get", "arguments": {"id": draft["id"]}}))["result"]["structuredContent"]
                    assert readable["entry"] == draft and readable["canRender"] is False
                results.append({"transport": transport, "itemCount": len(gathered), "pages": pages, "resources": len(resources), "getId": sample["id"], "renderedId": rendered_id, "blockedReviewId": review["id"] if review else None, "blockedDraftId": draft["id"] if draft else None})
            with urllib.request.urlopen(base + "/api/knowledge", timeout=10) as response:
                assert json.load(response) == data
            with urllib.request.urlopen(base + "/", timeout=10) as response:
                assert response.read().decode() == args.html.read_text(encoding="utf-8")
        finally:
            stdio.close()
            server.terminate()
            server.wait(timeout=5)
            error = server.stderr.read()
            server.stdout.close()
            server.stderr.close()
            assert not error, error
    report = {"testedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(), "result": "passed", "data": str(args.data.resolve()), "dataSha256": hashlib.sha256(args.data.read_bytes()).hexdigest(), "datasetVersion": data.get("meta", {}).get("version"), "buildBytes": build_info["bytes"], "definitionReadyCount": sum(item.get("reviewStatus") == "ready" for item in items), "renderableCount": sum(renderable(item) for item in items), "transports": results, "htmlAndJsonRoutes": "verified", "productionDeploymentVerified": False}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
