"""Snugnote Local's newline-delimited MCP adapter. Start serve.py before connecting."""
from functools import partial
import json
import os
import sys
from urllib import error, request

TOOLS = [
    {
        "name": name, "description": description,
        "inputSchema": {
            "type": "object",
            "properties": {key: {"type": "string", "description": hint} for key, hint in fields.items()},
            "required": list(fields), "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": name != "create_note", "destructiveHint": False, "openWorldHint": False},
    }
    for name, description, fields in [
        ("search_notes", "Find local notes by title or text.", {"query": "Text to search for"}),
        ("read_note", "Read a local note by the ID returned by search.", {"id": "Snugnote page ID"}),
        ("create_note", "Save a new local note. Existing notes are never replaced.", {"title": "Note title", "text": "Note text"}),
    ]
]
SERVER = {"name": "snugnote-local", "version": "1.0.0"}
PROTOCOLS = ("2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28")


def run_tool(store, params):
    """Run inside the viewer's storage lock so editor saves and MCP writes are serialized."""
    name, args = params.get("name"), params.get("arguments", {})
    tool = next((tool for tool in TOOLS if tool["name"] == name), None)
    if not tool:
        raise ValueError("Unknown tool")
    fields = set(tool["inputSchema"]["properties"])
    if not isinstance(args, dict) or set(args) != fields or not all(isinstance(v, str) for v in args.values()):
        raise ValueError("Invalid tool arguments")

    if name == "search_notes":
        query = args["query"].strip().casefold()
        if not query:
            raise ValueError("Enter a search query")
        results = []
        for item in list(store.items.values()):
            if item.get("kind") != "page":
                continue
            body = store.search.get(item["id"], "")
            offset = body.casefold().find(query)
            if offset >= 0 or query in item.get("title", "").casefold():
                results.append({"id": item["id"], "title": item["title"],
                                "excerpt": body[max(0, offset - 45):max(0, offset) + 130]})
            if len(results) == 25:
                break
        return results

    if name == "read_note":
        from export_md import page_markdown

        page_id = args["id"]
        if store.items.get(page_id, {}).get("kind") != "page":
            raise ValueError("Note not found")
        from pathlib import Path
        if Path(page_id).name != page_id:
            raise ValueError("Invalid note ID")
        return {"id": page_id, "markdown": page_markdown(store.load_page(page_id))[:100000]}

    title = args["title"].strip()
    if not title or len(title) > 300 or len(args["text"]) > 100000:
        raise ValueError("Use a title of 1–300 characters and text of at most 100,000 characters")
    import uuid
    from serve import text_rt

    blocks = [{"object": "block", "id": str(uuid.uuid4()), "type": "paragraph",
               "paragraph": {"rich_text": text_rt(line), "color": "default"}, "has_children": False}
              for line in args["text"].splitlines()]
    page = store.create(None, title, False, blocks=blocks)
    return {"id": page["id"], "title": page["title"]}


def call_viewer(port, params):
    url = f"http://127.0.0.1:{port}/api/assistant"
    req = request.Request(url, data=json.dumps(params).encode(), headers={
        "Content-Type": "application/json", "X-Notion-Local": "1",
    })
    try:
        with request.urlopen(req, timeout=10) as response:
            return json.load(response)
    except error.HTTPError as exc:
        raise ValueError(json.load(exc).get("error", "Snugnote could not complete the request")) from exc
    except (error.URLError, TimeoutError) as exc:
        raise ValueError("Start Snugnote Local before connecting the assistant") from exc


def respond(message, call_tool):
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
        return {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request"}}
    if "id" not in message:
        return None
    method = message["method"]
    params = message.get("params", {})
    response = {"jsonrpc": "2.0", "id": message["id"]}
    if not isinstance(params, dict):
        response["error"] = {"code": -32602, "message": "Invalid params"}
    elif method == "initialize":
        version = params.get("protocolVersion")
        response["result"] = {"protocolVersion": version if version in PROTOCOLS[:-1] else PROTOCOLS[-2],
                              "capabilities": {"tools": {}}, "serverInfo": SERVER}
    elif method == "server/discover":
        response["result"] = {"protocolVersion": PROTOCOLS[-1], "capabilities": {"tools": {}}, "serverInfo": SERVER}
    elif method == "ping":
        response["result"] = {}
    elif method == "tools/list":
        response["result"] = {"tools": TOOLS}
    elif method == "tools/call":
        try:
            content = json.dumps(call_tool(params), ensure_ascii=False)
            response["result"] = {"content": [{"type": "text", "text": content}]}
        except ValueError as exc:
            response["result"] = {"isError": True, "content": [{"type": "text", "text": str(exc)}]}
    else:
        response["error"] = {"code": -32601, "message": "Method not found"}
    return response


def main():
    port = int(os.environ.get("PORT", "8765"))
    for line in sys.stdin:
        try:
            message = json.loads(line)
        except ValueError:
            response = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}
        else:
            response = respond(message, partial(call_viewer, port))
        if response is not None:
            print(json.dumps(response, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
