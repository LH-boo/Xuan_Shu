import asyncio
import json
import sys
from pathlib import Path

import httpx

PROTOCOL_VERSION = "2024-11-05"
CLIENT_INFO = {"name": "xuanshu", "version": "0.1.0"}
INITIALIZE_PARAMS = {
    "protocolVersion": PROTOCOL_VERSION,
    "capabilities": {},
    "clientInfo": CLIENT_INFO,
}


def parse_rpc_body(response: httpx.Response) -> dict:
    """兼容普通 JSON 与 SSE 两种响应体，取最后一条 JSON-RPC 结果。"""
    if "text/event-stream" in response.headers.get("content-type", ""):
        latest: dict = {}
        for line in response.text.splitlines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if not raw or raw == "[DONE]":
                continue
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(data, dict) and ("result" in data or "error" in data):
                latest = data
        return latest
    if not response.content:
        return {}
    try:
        data = response.json()
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def _extract_error(body: dict) -> str:
    error = body.get("error")
    message = error.get("message") if isinstance(error, dict) else str(error)
    return message or "MCP Server 返回错误"


class HttpMcpClient:
    """Streamable HTTP 传输：initialize 握手 + Mcp-Session-Id 会话。"""

    def __init__(self, url: str) -> None:
        self.url = url
        self.session_id: str | None = None
        self._initialized = False
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def _post(self, payload: dict, expect_response: bool = True) -> dict:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id

        response = await self._client.post(self.url, json=payload, headers=headers)
        session_id = response.headers.get("mcp-session-id")
        if session_id:
            self.session_id = session_id

        if response.status_code >= 400:
            raise RuntimeError(f"HTTP {response.status_code}")
        if not expect_response:
            return {}
        return parse_rpc_body(response)

    async def _initialize(self) -> None:
        body = await self._post(
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": INITIALIZE_PARAMS}
        )
        if "error" in body:
            # 简易服务不支持握手，直接按裸 JSON-RPC 继续
            return
        try:
            await self._post(
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                expect_response=False,
            )
        except RuntimeError:
            pass

    async def request(self, method: str, params: dict) -> dict:
        if not self._initialized:
            self._initialized = True
            try:
                await self._initialize()
            except (RuntimeError, httpx.HTTPError):
                pass

        body = await self._post(
            {"jsonrpc": "2.0", "id": 2, "method": method, "params": params}
        )
        if "error" in body:
            raise RuntimeError(_extract_error(body))
        result = body.get("result")
        return result if isinstance(result, dict) else {}


class StdioMcpClient:
    """stdio 传输：启动子进程，按行收发 JSON-RPC。"""

    def __init__(self, command: str, args: list[str]) -> None:
        self.command = command
        self.args = args
        self.process: asyncio.subprocess.Process | None = None
        self._next_id = 0
        self._initialized = False

    async def _ensure_started(self) -> None:
        if self.process is not None:
            return
        self.process = await asyncio.create_subprocess_exec(
            self.command,
            *self.args,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )

    async def _send(self, payload: dict) -> None:
        if self.process is None or self.process.stdin is None:
            raise RuntimeError("MCP 进程未启动")
        data = json.dumps(payload, ensure_ascii=False) + "\n"
        self.process.stdin.write(data.encode("utf-8"))
        await self.process.stdin.drain()

    async def _read(self, request_id: int, timeout: float = 60.0) -> dict:
        if self.process is None or self.process.stdout is None:
            raise RuntimeError("MCP 进程未启动")
        while True:
            line = await asyncio.wait_for(self.process.stdout.readline(), timeout)
            if not line:
                raise RuntimeError("MCP 进程已退出")
            text = line.decode("utf-8", errors="replace").strip()
            if not text:
                continue
            try:
                data = json.loads(text)
            except json.JSONDecodeError:
                continue
            if not isinstance(data, dict) or data.get("id") != request_id:
                continue
            if "error" in data:
                raise RuntimeError(_extract_error(data))
            result = data.get("result")
            return result if isinstance(result, dict) else {}

    async def _rpc(self, method: str, params: dict, notify: bool = False) -> dict:
        payload: dict = {"jsonrpc": "2.0", "method": method, "params": params}
        if notify:
            await self._send(payload)
            return {}
        self._next_id += 1
        payload["id"] = self._next_id
        await self._send(payload)
        return await self._read(self._next_id)

    async def _initialize(self) -> None:
        try:
            await self._rpc("initialize", INITIALIZE_PARAMS)
            await self._rpc("notifications/initialized", {}, notify=True)
        except (RuntimeError, asyncio.TimeoutError):
            pass

    async def request(self, method: str, params: dict) -> dict:
        await self._ensure_started()
        if not self._initialized:
            self._initialized = True
            await self._initialize()
        return await self._rpc(method, params)

    async def aclose(self) -> None:
        if self.process is None:
            return
        if self.process.returncode is None:
            try:
                if self.process.stdin is not None:
                    self.process.stdin.close()
                self.process.terminate()
                await asyncio.wait_for(self.process.wait(), 5)
            except (ProcessLookupError, asyncio.TimeoutError):
                try:
                    self.process.kill()
                except ProcessLookupError:
                    pass


def build_mcp_client(
    transport: str, url: str, command: str, args: list[str] | None
) -> HttpMcpClient | StdioMcpClient:
    if transport == "stdio":
        if command == "python" and args == ["-m", "app.transit_example"]:
            script = Path(__file__).resolve().parents[1] / "transit_example.py"
            return StdioMcpClient(sys.executable, [str(script)])
        return StdioMcpClient(command, list(args or []))
    return HttpMcpClient(url)
