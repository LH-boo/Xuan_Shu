"""Read-only stdio MCP example. Run from backend with python -m app.transit_example."""

import csv
import json
import sys
from pathlib import Path


DATA = Path(__file__).with_name("transit_orders.csv")


def lookup(sku):
    orders = []
    with DATA.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            if row["sku"].strip().upper() == sku and row["order"].strip():
                orders.append({"order": row["order"], "quantity": int(row["quantity"]), "eta": row["eta"]})
    return orders


TOOL = {
    "name": "get_in_transit",
    "description": "按商品编码查询本地 CSV 在途订单，可输入 HX-1001 或 HX-2002。",
    "inputSchema": {
        "type": "object",
        "properties": {"sku": {"type": "string", "minLength": 1}},
        "required": ["sku"],
    },
}


def dispatch(method, params):
    if method == "initialize":
        return {
            "protocolVersion": "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "transit-example", "version": "1.0.0"},
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method != "tools/call":
        raise NotImplementedError
    if not isinstance(params, dict) or params.get("name") != TOOL["name"]:
        raise ValueError("未知工具")
    args = params.get("arguments")
    sku = args.get("sku") if isinstance(args, dict) else None
    if not isinstance(sku, str) or not sku.strip():
        raise ValueError("请输入商品编码 sku")
    sku = sku.strip().upper()
    try:
        orders = lookup(sku)
    except (OSError, KeyError, ValueError, csv.Error) as exc:
        raise ValueError(f"无法读取 transit_orders.csv：{exc}") from exc
    text = json.dumps({"sku": sku, "orders": orders}, ensure_ascii=False)
    return {"content": [{"type": "text", "text": text}]}


def main():
    for line in sys.stdin.buffer:
        response = {"jsonrpc": "2.0", "id": None}
        try:
            request = json.loads(line)
            if not isinstance(request, dict) or not isinstance(request.get("method"), str):
                response["error"] = {"code": -32600, "message": "Invalid request"}
            elif "id" not in request:
                continue
            else:
                response["id"] = request["id"]
                response["result"] = dispatch(request["method"], request.get("params", {}))
        except (json.JSONDecodeError, UnicodeDecodeError):
            response["error"] = {"code": -32700, "message": "Parse error"}
        except NotImplementedError:
            response["error"] = {"code": -32601, "message": "Method not found"}
        except ValueError as exc:
            response["error"] = {"code": -32602, "message": str(exc)}
        print(json.dumps(response), flush=True)


if __name__ == "__main__":
    main()
