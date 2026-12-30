"""Run directly with Python. Uses an in-memory DB, local stdio and no remote model."""
import asyncio
import json
import os
from unittest.mock import patch

import httpx


async def main():
    os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
    from app.db.session import engine, init_db
    from app.main import app

    assert engine.url.database == ":memory:"
    await init_db()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://local/api/v1/") as api:
        async def post(path, **data):
            response = await api.post(path, json=data)
            response.raise_for_status()
            return response.json()

        login = dict(username="localcheck", password="local-check-only")
        await post("auth/register", email="localcheck@example.org", **login)
        token = await post("auth/login", **login)
        api.headers["Authorization"] = "Bearer " + token["access_token"]
        server = await post("mcp/servers", name="transit", transport="stdio",
                            command="python", args=["-m", "app.transit_example"])
        path = f"mcp/servers/{server['id']}"
        synced = await post(path + "/sync")
        tool = synced["tools"][0]
        assert tool["name"] == "get_in_transit"
        call = path + "/tools/get_in_transit/call"
        result = await post(call, arguments={"sku": "HX-1001"})
        assert json.loads(result["result"]["content"][0]["text"])["orders"][0]["quantity"] == 4
        assert (await api.get("mcp/logs")).json()[0]["status"] == "success"
        print("OK: login, local MCP discovery, order lookup and logs")
        note = await post("memory", title="handover", content="check orders", tags=["night"])
        assert (await api.get("memory?keyword=orders")).json()[0]["id"] == note["id"]
        print("OK: memory create and search")

        provider = await post("models", name="offline", base_url="https://example.invalid",
                              models=[{"model_name": "offline"}])
        model_id = provider["models"][0]["id"]
        assert (await api.post("skills", json={"name": "empty", "content": "  "})).status_code == 400
        skill = await post("skills", name="format", enabled=False)
        skill_path = f"skills/{skill['id']}"
        assert (await api.patch(skill_path, json={"enabled": True})).status_code == 400
        instruction = "Use numbered sections"
        (await api.patch(skill_path, json={"enabled": True, "content": instruction})).raise_for_status()
        assert (await api.patch(skill_path, json={"content": " "})).status_code == 400
        other = await post("skills", name="other", content="unused")
        ids = [skill["id"], other["id"]]
        assert (await api.post("agents", json={"name": "extra", "skill_limit": 1,
                                               "skill_ids": ids})).status_code == 400
        agent = await post("agents", name="helper", model_id=model_id, tool_ids=[tool["id"]],
                           skill_limit=1, skill_ids=[skill["id"], skill["id"]])
        assert agent["skill_limit"] == 1 and agent["skill_ids"] == [skill["id"]]
        agent_path = f"agents/{agent['id']}"
        for update in ({"skill_limit": 0}, {"skill_ids": ids}):
            assert (await api.patch(agent_path, json=update)).status_code == 400
        print("OK: skill drafts, activation and per-agent limits")
        offered = []
        injected = []

        def respond(request):
            messages = json.loads(request.content)["messages"]
            injected.append(any(m["role"] == "system" and instruction in m["content"] for m in messages))
            offered.append(bool(json.loads(request.content).get("tools")))
            return httpx.Response(200, text='data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n')

        client = httpx.AsyncClient
        def offline(**kwargs):
            return client(transport=httpx.MockTransport(respond), **kwargs)

        with patch("httpx.AsyncClient", side_effect=offline):
            body = dict(model_id=model_id, content="hello", agent_id=agent["id"])
            first = await api.post("chat/stream", json=body)
            assert "event: done" in first.text, first.text
            body["conversation_id"] = (await api.get("chat/conversations")).json()[0]["id"]
            body["agent_id"] = None
            second = await api.post("chat/stream", json=body)
            assert "event: done" in second.text, second.text
        assert offered == [True, False], offered
        assert injected == [True, False], injected
        print("OK: bound skill reaches the model only in agent mode")
        print("OK: direct model mode drops prior agent tools")
        with patch("app.services.mcp_service._request", return_value={"isError": True,
                   "content": [{"type": "text", "text": "invalid order"}]}):
            assert (await api.post(call, json={"arguments": {}})).status_code == 502
            assert (await api.get("mcp/logs")).json()[0]["status"] == "error"
        with patch("app.services.mcp_service._request", return_value={}):
            assert (await api.post(path + "/sync")).status_code == 502
        assert (await api.get(path + "/tools")).json()[0]["id"] == tool["id"]
        print("OK: failed calls and invalid sync preserve tools")

        from app.services.task_service import _running
        assert (await api.post("tasks", json={"input": "   ", "agent_id": agent["id"]})).status_code == 422
        for content, status in [("ok", "completed"), ("", "failed")]:
            with patch("app.services.task_service.complete", return_value=(content, {})):
                task = await post("tasks", agent_id=agent["id"], input="order")
                await asyncio.gather(*list(_running))
            events = (await api.get(f"tasks/{task['id']}/events")).text
            assert "event: done" in events and f'"status": "{status}"' in events
            assert ("event: answer" if content else "event: error") in events
        print("OK: task success, failure and event replay")
        response = await api.patch(f"models/{provider['id']}", json={"enabled": False})
        response.raise_for_status()
        assert (await api.get("models/available")).json() == []
        print("OK: disabled provider removed from model picker")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
