"""Shared chat/task runtime. No tool is available without an explicit binding."""
import json
from dataclasses import dataclass, field

import httpx
from sqlalchemy import select

from app.models.agent import Agent, agent_tools
from app.models.mcp import McpServer, McpTool
from app.models.user import User
from app.schemas.mcp import McpToolCallRequest
from app.services.mcp_service import McpService


@dataclass
class Meter:
    counts: dict = field(default_factory=dict)
    missing: int = 0
    calls: int = 0

    def record(self, usage):
        self.calls += 1
        values = {}
        for key, alias in (("prompt_tokens", "input_tokens"),
                           ("completion_tokens", "output_tokens"),
                           ("total_tokens", "total_tokens")):
            value = (usage or {}).get(key, (usage or {}).get(alias))
            if isinstance(value, int) and value >= 0:
                values[key] = value
        if "total_tokens" not in values and len(values) == 2:
            values["total_tokens"] = sum(values.values())
        if "total_tokens" not in values:
            self.missing += 1
        for key, value in values.items():
            self.counts[key] = self.counts.get(key, 0) + value

    def snapshot(self):
        return dict(self.counts, calls=self.calls, missing=self.missing)


async def bindings(db, user_id, agent_id):
    if not agent_id:
        return {}
    rows = await db.scalars(select(McpTool).join(McpServer)
        .join(agent_tools, agent_tools.c.tool_id == McpTool.id)
        .join(Agent, Agent.id == agent_tools.c.agent_id)
        .where(Agent.id == agent_id, Agent.enabled.is_(True), Agent.user_id == user_id,
               McpServer.user_id == user_id,
               McpServer.enabled.is_(True), McpTool.enabled.is_(True))
        .execution_options(populate_existing=True))
    return {f"mcp_{t.id}": t for t in rows}


def specs(tools):
    return [{"type": "function", "function": {
        "name": alias, "description": f"{t.name}: {t.description}",
        "parameters": t.input_schema or {"type": "object", "properties": {}}
    }} for alias, t in tools.items()]


async def execute(db, user_id, agent_id, offered, calls, messages):
    if len(calls) > 4:
        raise ValueError("工具数量超限")
    messages.append({"role": "assistant", "content": None, "tool_calls": calls})
    completed = []
    for call in calls:
        name = call["function"]["name"]
        available = await bindings(db, user_id, agent_id)
        if name not in offered or name not in available:
            raise ValueError("工具未授权或已停用")
        tool = available[name]
        args = json.loads(call["function"]["arguments"] or "{}")
        if not isinstance(args, dict):
            raise ValueError("工具参数必须为对象")
        result = await McpService(db).call_tool(
            await db.get(User, user_id), tool.server_id, tool.name,
            McpToolCallRequest(arguments=args))
        messages.append({"role": "tool", "tool_call_id": call["id"],
                         "content": json.dumps(result.result, ensure_ascii=False)[:12000]})
        completed.append(tool.name)
    return completed


async def complete(client, url, headers, body, db, user_id, agent_id, on_tools=None):
    """Non-streaming task path, at most three batches of tool calls."""
    meter = Meter()
    tools = await bindings(db, user_id, agent_id)
    for turn in range(4):
        payload = dict(body)
        if tools and turn < 3:
            payload["tools"] = specs(tools)
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()
        meter.record(data.get("usage"))
        msg = data["choices"][0]["message"]
        if not msg.get("tool_calls"):
            return (msg.get("content") or "").strip(), meter.snapshot()
        if turn == 3:
            raise ValueError("工具轮次超限")
        names = await execute(db, user_id, agent_id, tools, msg["tool_calls"], body["messages"])
        if on_tools:
            await on_tools(names)


def merge_delta(pending, fragments):
    for part in fragments:
        call = pending.setdefault(part["index"], {
            "type": "function", "id": "", "function": {"name": "", "arguments": ""}})
        call["id"] += part.get("id") or ""
        for key in ("name", "arguments"):
            call["function"][key] += (part.get("function") or {}).get(key) or ""


async def stream_round(client, url, headers, payload):
    # Some compatible providers reject include_usage. Retry only a rejected request.
    for include in (True, False):
        request = dict(payload)
        if include:
            request["stream_options"] = {"include_usage": True}
        async with client.stream("POST", url, headers=headers, json=request) as response:
            if include and response.status_code in (400, 422):
                detail = (await response.aread()).lower()
                if b"stream_options" in detail or b"include_usage" in detail:
                    continue
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if raw == "[DONE]":
                    return
                if raw:
                    yield json.loads(raw)
            return
