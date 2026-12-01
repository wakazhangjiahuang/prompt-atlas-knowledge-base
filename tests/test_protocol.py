#!/usr/bin/env python3
"""Run real stdio and loopback HTTP protocol checks; standard library only."""
import copy
import importlib.util
import json
import os
from pathlib import Path
import selectors
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
MODERN = "2026-07-28"
LEGACY = "2025-11-25"
META = {"io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": {"name": "atlas-protocol-test", "version": "1.0.0"}}
SPEC = importlib.util.spec_from_file_location("atlas_stdio", ROOT / "mcp" / "stdio_server.py")
PYCORE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PYCORE)


def request(method, params=None, request_id=1, modern=True):
    params = copy.deepcopy(params or {})
    if modern:
        params["_meta"] = copy.deepcopy(META)
    return {"jsonrpc": "2.0", "id": request_id, "method": method, "params": params}


def fixture():
    items = []
    for index in range(65):
        items.append({"id": f"entry-{index:03}", "code": f"/code{index}", "title": "代码审查 " + str(index), "category": "code" if index % 2 == 0 else "research", "family": "review", "implementationType": "community-shorthand", "meaning": "检查事实和边界", "instruction": "请检查{{任务}}，以{{受众}}能理解的方式说明；依据{{材料}}。", "acceptance": "保留事实，不虚报执行结果。", "limitation": "仅为提示词文本；效果未实测。", "reviewStatus": "needs-review" if index == 1 else "ready", "sourceIds": ["S01"], "aliases": ["audit"], "evidenceStatus": "definition-reviewed"})
    items[2]["instruction"] = "只保留原逻辑添加注释。"
    items[3]["instruction"] = ""
    items[4].pop("reviewStatus")
    items[5]["instructionReviewStatus"] = "draft"
    items[6]["instructionReviewStatus"] = "reviewed-specific"
    items[7]["instructionReviewStatus"] = "unresolved"
    items[8]["instructionReviewStatus"] = None
    items[6]["curatedTemplates"] = [{"id": "sample", "title": "审校模板", "prompt": "针对{{任务}}，用{{受众}}能理解的方式审查。依据{{材料}}。"}]
    return {"meta": {"version": "test-2026-11-29", "reviewedEffectCount": 0}, "categories": [{"id": "code"}, {"id": "research"}], "families": [{"id": "review"}], "sources": [{"id": "S01", "title": "Synthetic test source", "url": "https://example.com/source", "observationScope": "测试夹具"}], "items": items, "coverage": {"records": 65}}


class StdioClient:
    def __init__(self, data_path):
        self.process = subprocess.Popen([sys.executable, str(ROOT / "mcp" / "stdio_server.py"), "--data", str(data_path)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8")
        self.selector = selectors.DefaultSelector()
        self.selector.register(self.process.stdout, selectors.EVENT_READ)

    def send(self, value):
        self.process.stdin.write(json.dumps(value, ensure_ascii=False) + "\n")
        self.process.stdin.flush()

    def call(self, value):
        self.send(value)
        return self.read()

    def read(self):
        if not self.selector.select(5):
            raise AssertionError("stdio response timed out")
        line = self.process.stdout.readline()
        if not line:
            raise AssertionError("stdio server closed unexpectedly")
        return json.loads(line)

    def close(self):
        self.process.stdin.close()
        self.process.wait(timeout=5)
        stderr = self.process.stderr.read()
        self.selector.close()
        self.process.stdout.close()
        self.process.stderr.close()
        if self.process.returncode != 0 or stderr:
            raise AssertionError(f"Unexpected stdio exit {self.process.returncode}: {stderr}")


class ProtocolTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="atlas-mcp-test-")
        cls.directory = Path(cls.temp.name)
        cls.data = fixture()
        cls.data_path = cls.directory / "knowledge-base.json"
        cls.data_path.write_text(json.dumps(cls.data, ensure_ascii=False), encoding="utf-8")
        html = cls.directory / "index.html"
        html.write_text('<!doctype html><html lang="zh"><title>Atlas protocol fixture</title><p>Local preview</p></html>', encoding="utf-8")
        cls.worker = cls.directory / "worker.mjs"
        build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build_mcp.py"), "--data", str(cls.data_path), "--html", str(html), "--output", str(cls.worker), "--allow-origin", "https://allowed.example"], text=True, capture_output=True, check=True)
        cls.build_info = json.loads(build.stdout)
        cls.server = subprocess.Popen(["node", str(ROOT / "tests" / "http_bridge.mjs"), str(cls.worker)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        selector = selectors.DefaultSelector()
        selector.register(cls.server.stdout, selectors.EVENT_READ)
        if not selector.select(5):
            cls.server.terminate()
            raise AssertionError("HTTP bridge startup timed out")
        port = json.loads(cls.server.stdout.readline())["port"]
        selector.close()
        cls.base = f"http://127.0.0.1:{port}"
        cls.core = PYCORE.AtlasService(cls.data)

    @classmethod
    def tearDownClass(cls):
        cls.server.terminate()
        cls.server.wait(timeout=5)
        stderr = cls.server.stderr.read()
        cls.server.stdout.close()
        cls.server.stderr.close()
        cls.temp.cleanup()
        if stderr:
            raise AssertionError("HTTP bridge stderr: " + stderr)

    def setUp(self):
        self.client = StdioClient(self.data_path)

    def tearDown(self):
        self.client.close()

    def http(self, value=None, *, method="POST", path="/mcp", extra=None, raw=None):
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if isinstance(value, dict):
            version = value.get("params", {}).get("_meta", {}).get("io.modelcontextprotocol/protocolVersion")
            if version:
                headers["MCP-Protocol-Version"] = version
                headers["Mcp-Method"] = value["method"]
                if value["method"] in ("tools/call", "resources/read", "prompts/get"):
                    headers["Mcp-Name"] = value["params"].get("uri" if value["method"] == "resources/read" else "name", "")
        if extra:
            for key, val in extra.items():
                if val is None:
                    headers.pop(key, None)
                else:
                    headers[key] = val
        body = raw if raw is not None else json.dumps(value, ensure_ascii=False).encode() if value is not None else None
        req = urllib.request.Request(self.base + path, data=body, method=method, headers=headers)
        try:
            response = urllib.request.urlopen(req, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            content = response.read().decode()
            try:
                result = json.loads(content) if content else None
            except json.JSONDecodeError:
                result = content
            return response.status, dict(response.headers), result

    def payload(self, result):
        self.assertNotIn("error", result)
        self.assertFalse(result["result"].get("isError", False), result)
        payload = result["result"]["structuredContent"]
        self.assertEqual(json.loads(result["result"]["content"][0]["text"]), payload)
        return payload

    def tool_request(self, name, args=None, modern=True, request_id=1):
        return request("tools/call", {"name": name, "arguments": args or {}}, request_id=request_id, modern=modern)

    def test_01_legacy_initialize_and_tools(self):
        premature = request("tools/list", modern=False)
        self.assertEqual(self.client.call(premature)["error"]["code"], -32600)
        premature["params"]["_meta"] = {"io.modelcontextprotocol/protocolVersion": LEGACY}
        self.assertEqual(self.client.call(premature)["error"]["code"], -32600)
        init = request("initialize", {"protocolVersion": LEGACY, "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}, modern=False)
        result = self.client.call(init)
        self.assertEqual(result["result"]["protocolVersion"], LEGACY)
        self.client.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        tools = self.client.call(request("tools/list", request_id=2, modern=False))
        self.assertEqual(tools["id"], 2)
        self.assertEqual([t["name"] for t in tools["result"]["tools"]], ["get", "list", "render_prompt", "search"])
        found = self.payload(self.client.call(self.tool_request("get", {"id": "entry-000"}, modern=False)))
        self.assertTrue(found["canRender"])
        status, _, online = self.http(init)
        self.assertEqual(status, 200)
        self.assertEqual(online, result)
        status, _, online = self.http(request("tools/list", modern=False), extra={"MCP-Protocol-Version": LEGACY})
        self.assertEqual(status, 200)
        self.assertEqual(len(online["result"]["tools"]), 4)

    def test_02_modern_discovery_and_metadata(self):
        message = request("server/discover")
        stdio = self.client.call(message)
        status, _, online = self.http(message)
        self.assertEqual(status, 200)
        self.assertEqual(stdio, online)
        self.assertEqual(online["result"]["supportedVersions"], [MODERN, LEGACY])
        self.assertEqual(online["result"]["resultType"], "complete")
        self.assertEqual(online["result"]["cacheScope"], "private")
        self.assertEqual(online["result"]["ttlMs"], 0)
        message = request("tools/list")
        self.assertEqual(self.client.call(message), self.http(message)[2])

    def test_03_search_filters_and_exact_ranking(self):
        for args, expected in [({"query": "/code0"}, "entry-000"), ({"query": "代码审查", "category": "code", "sourceId": "S01"}, "entry-000"), ({"query": "audit", "kind": "community-shorthand"}, "entry-000"), ({"query": "audit", "reviewStatus": "needs-review"}, "entry-001"), ({"query": "audit", "instructionReviewStatus": "reviewed-specific"}, "entry-006")]:
            message = self.tool_request("search", args)
            local = self.payload(self.client.call(message))
            online = self.payload(self.http(message)[2])
            self.assertEqual(local, online)
            self.assertEqual(local["items"][0]["id"], expected)
        empty = self.payload(self.client.call(self.tool_request("search", {"query": "no-such-term"})))
        self.assertEqual(empty["items"], [])
        self.assertNotIn("nextCursor", empty)

    def test_04_list_pagination_and_cursor_binding(self):
        args, all_ids = {"limit": 7, "category": "code"}, []
        while True:
            message = self.tool_request("list", args)
            result = self.payload(self.client.call(message))
            self.assertEqual(result, self.payload(self.http(message)[2]))
            all_ids.extend(item["id"] for item in result["items"])
            if "nextCursor" not in result:
                break
            args["cursor"] = result["nextCursor"]
        self.assertEqual(len(all_ids), 33)
        self.assertEqual(len(set(all_ids)), 33)
        first = self.payload(self.client.call(self.tool_request("list", {"limit": 3})))
        changed = self.client.call(self.tool_request("list", {"limit": 3, "category": "research", "cursor": first["nextCursor"]}))
        self.assertTrue(changed["result"]["isError"])
        self.assertEqual(changed["result"]["structuredContent"]["error"]["code"], "INVALID_CURSOR")

    def test_05_resource_list_pagination_read_and_templates(self):
        args, uris = {}, []
        while True:
            message = request("resources/list", args)
            local = self.client.call(message)
            self.assertEqual(local, self.http(message)[2])
            result = local["result"]
            uris.extend(resource["uri"] for resource in result["resources"])
            if "nextCursor" not in result:
                break
            args["cursor"] = result["nextCursor"]
        self.assertEqual(len(uris), 70)
        self.assertEqual(len(set(uris)), 70)
        for uri in ["atlas://meta", "atlas://entries/entry-000", "atlas://sources", "atlas://coverage"]:
            message = request("resources/read", {"uri": uri})
            local = self.client.call(message)
            self.assertEqual(local, self.http(message)[2])
            self.assertEqual(local["result"]["contents"][0]["uri"], uri)
        message = request("resources/templates/list")
        self.assertEqual(self.client.call(message), self.http(message)[2])

    def test_06_render_is_literal_and_includes_boundaries(self):
        args = {"id": "entry-000", "task": "审查改动", "material": "原始材料", "variables": {"受众": "{{禁止二次替换}} $(echo unsafe)"}, "mode": "brief"}
        message = self.tool_request("render_prompt", args)
        payload = self.payload(self.client.call(message))
        self.assertEqual(payload, self.payload(self.http(message)[2]))
        self.assertIn("{{禁止二次替换}} $(echo unsafe)", payload["prompt"])
        self.assertIn("【验收标准】", payload["prompt"])
        self.assertIn("【适用边界】", payload["prompt"])
        self.assertIn("https://example.com/source", payload["prompt"])
        self.assertEqual(payload["unresolvedVariables"], [])
        self.assertFalse(payload["modelInvoked"])
        self.assertEqual(payload["execution"], "text-only")
        unresolved = self.payload(self.client.call(self.tool_request("render_prompt", {"id": "entry-000"})))
        self.assertEqual(unresolved["unresolvedVariables"], ["任务", "受众", "材料"])
        selected_args = {"id": "entry-006", "task": "执行任务", "templateId": "sample", "variables": {"受众": "新手", "材料": "样本资料"}}
        selected_message = self.tool_request("render_prompt", selected_args)
        selected_local = self.payload(self.client.call(selected_message))
        self.assertEqual(selected_local, self.payload(self.http(selected_message)[2]))
        self.assertEqual(selected_local["templateId"], "sample")
        self.assertEqual(selected_local["templateTitle"], "审校模板")
        self.assertIn("新手", selected_local["prompt"])
        self.assertIn("执行任务", selected_local["prompt"])
        self.assertIn("样本资料", selected_local["prompt"])
        self.assertNotIn("{{", selected_local["prompt"])
        missing = self.client.call(self.tool_request("render_prompt", {"id": "entry-006", "templateId": "missing"}))
        self.assertTrue(missing["result"]["isError"])
        self.assertEqual(missing["result"]["structuredContent"]["error"]["code"], "TEMPLATE_NOT_FOUND")

    def test_07_review_required_or_empty_instruction_cannot_render(self):
        for entry_id in ["entry-001", "entry-003", "entry-004"]:
            message = self.tool_request("render_prompt", {"id": entry_id})
            local = self.client.call(message)
            self.assertEqual(local, self.http(message)[2])
            self.assertTrue(local["result"]["isError"])
            self.assertEqual(local["result"]["structuredContent"]["error"]["code"], "ENTRY_NOT_READY")
            self.assertNotIn("prompt", local["result"]["structuredContent"])
            item = self.payload(self.client.call(self.tool_request("get", {"id": entry_id})))
            self.assertFalse(item["canRender"])

    def test_08_tool_parameter_failures(self):
        for name, args in [("search", {}), ("search", {"query": ""}), ("list", {"limit": 0}), ("list", {"limit": True}), ("list", {"limit": 51}), ("list", {"cursor": "bad"}), ("get", {"id": "unknown"}), ("get", {"id": "entry-000", "write": True}), ("render_prompt", {"id": "entry-000", "variables": {"x": 3}}), ("render_prompt", {"id": "entry-000", "mode": "execute"}), ("render_prompt", {"id": "entry-006", "templateId": "missing"})]:
            message = self.tool_request(name, args)
            local = self.client.call(message)
            self.assertEqual(local, self.http(message)[2])
            self.assertTrue(local["result"]["isError"], (name, args, local))

    def test_09_protocol_failures(self):
        cases = [(request("bad/method"), -32601), (self.tool_request("exec", {"command": "echo unsafe"}), -32602), (request("resources/read", {"uri": "file:///etc/passwd"}), -32602), (request("resources/list", {"cursor": "not-a-cursor"}), -32602), (request("tools/call", {"name": "get", "arguments": []}), -32602)]
        for message, code in cases:
            local = self.client.call(message)
            self.assertEqual(local["error"]["code"], code)
            self.assertEqual(local, self.http(message)[2])
        self.client.process.stdin.write("{broken json\n")
        self.client.process.stdin.flush()
        self.assertEqual(self.client.read()["error"]["code"], -32700)
        status, _, result = self.http(raw=b"{broken json")
        self.assertEqual(status, 400)
        self.assertEqual(result["error"]["code"], -32700)
        status, _, result = self.http(raw=b"[]")
        self.assertEqual(result["error"]["code"], -32600)

    def test_10_http_headers_and_origins(self):
        message = self.tool_request("get", {"id": "entry-000"})
        for extra in [{"Mcp-Name": "list"}, {"Mcp-Name": None}, {"Mcp-Method": "search"}, {"MCP-Protocol-Version": None}]:
            status, _, result = self.http(message, extra=extra)
            self.assertEqual(status, 400)
            self.assertEqual(result["error"]["code"], -32020)
        status, _, _ = self.http(message, extra={"Origin": "https://untrusted.example"})
        self.assertEqual(status, 403)
        status, headers, _ = self.http(message, extra={"Origin": "https://allowed.example"})
        self.assertEqual(status, 200)
        self.assertEqual(headers["access-control-allow-origin"], "https://allowed.example")
        self.assertEqual(self.http(message, extra={"Accept": "application/json"})[0], 406)
        self.assertEqual(self.http(message, extra={"Content-Type": "text/plain"})[0], 415)

    def test_11_metadata_versions_and_notification(self):
        message = request("server/discover")
        message["params"]["_meta"].pop("io.modelcontextprotocol/clientCapabilities")
        self.assertEqual(self.client.call(message)["error"]["code"], -32602)
        self.assertEqual(self.http(message)[2]["error"]["code"], -32602)
        message = request("server/discover")
        message["params"]["_meta"]["io.modelcontextprotocol/protocolVersion"] = "1900-01-01"
        self.assertEqual(self.client.call(message)["error"]["code"], -32022)
        self.assertEqual(self.http(message)[2]["error"]["code"], -32022)
        notification = request("notifications/cancelled")
        notification.pop("id")
        self.client.send(notification)
        result = self.client.call(request("ping", request_id="after-notification"))
        self.assertEqual(result["id"], "after-notification")
        status, _, body = self.http(notification)
        self.assertEqual((status, body), (202, None))

    def test_12_worker_routes_and_size_limit(self):
        status, headers, body = self.http(method="GET", path="/")
        self.assertEqual(status, 200)
        self.assertIn("<html", body)
        status, _, body = self.http(method="GET", path="/api/knowledge")
        self.assertEqual(status, 200)
        self.assertEqual(body, self.data)
        self.assertEqual(self.http(method="GET", path="/missing")[0], 404)
        self.assertEqual(self.http(method="GET", path="/mcp")[0], 405)
        self.assertEqual(self.http(method="DELETE", path="/mcp")[0], 405)
        status, _, result = self.http(raw=b" " * 262145)
        self.assertEqual(status, 400)
        self.assertIn("256 KiB", result["error"]["message"])

    def test_13_definition_ready_does_not_approve_draft_rule(self):
        for entry_id in ["entry-005", "entry-007", "entry-008"]:
            message = self.tool_request("render_prompt", {"id": entry_id, "task": "不能让现成变量绕过审核"})
            local = self.client.call(message)
            self.assertEqual(local, self.http(message)[2])
            self.assertTrue(local["result"]["isError"])
            error = local["result"]["structuredContent"]["error"]
            self.assertEqual(error["code"], "RULE_NOT_REVIEWED")
            self.assertIn("可用get读取定义与出处", error["message"])
            self.assertNotIn("prompt", local["result"]["structuredContent"])
            readable = self.payload(self.client.call(self.tool_request("get", {"id": entry_id})))
            self.assertEqual(readable, self.payload(self.http(self.tool_request("get", {"id": entry_id}))[2]))
            self.assertEqual(readable["reviewStatus"], "ready")
            self.assertFalse(readable["canRender"])
            self.assertTrue(readable["entry"]["instruction"])
            self.assertTrue(readable["sources"])
        # Drafts remain searchable and listable; the same gate must be advertised.
        for message in [self.tool_request("search", {"query": "/code5"}), self.tool_request("list", {"limit": 10})]:
            local = self.payload(self.client.call(message))
            self.assertEqual(local, self.payload(self.http(message)[2]))
            draft = next(item for item in local["items"] if item["id"] == "entry-005")
            self.assertEqual(draft["instructionReviewStatus"], "draft")
            self.assertFalse(draft["canRender"])
        # Explicitly reviewed rules work, while older records keep compatibility.
        for entry_id, expected_status in [("entry-006", "reviewed-specific"), ("entry-000", "legacy-unspecified")]:
            message = self.tool_request("render_prompt", {"id": entry_id})
            local = self.payload(self.client.call(message))
            self.assertEqual(local, self.payload(self.http(message)[2]))
            self.assertEqual(local["instructionReviewStatus"], expected_status)
            self.assertEqual(local["execution"], "text-only")


if __name__ == "__main__":
    unittest.main(verbosity=2)
