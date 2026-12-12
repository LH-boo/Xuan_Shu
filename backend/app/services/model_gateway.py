import time

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_secret
from app.repositories.provider_repository import ProviderRepository
from app.schemas.model import ConnectivityTestRequest, ConnectivityTestResult


class ModelGateway:
    """模型网关：屏蔽厂商差异，统一连通性检测与后续调用入口。"""

    def __init__(self, db: AsyncSession) -> None:
        self.providers = ProviderRepository(db)

    async def _resolve_key(self, payload: ConnectivityTestRequest) -> str:
        if payload.api_key:
            return payload.api_key
        if payload.provider_id:
            provider = await self.providers.get(payload.provider_id)
            if provider:
                return decrypt_secret(provider.api_key_encrypted) or ""
        return ""

    async def test_connectivity(self, payload: ConnectivityTestRequest) -> ConnectivityTestResult:
        api_key = await self._resolve_key(payload)
        url = payload.base_url.rstrip("/") + "/models"
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get(url, headers=headers)
            latency = int((time.perf_counter() - started) * 1000)
            if response.status_code < 400:
                return ConnectivityTestResult(ok=True, latency_ms=latency, detail="连接成功")
            return ConnectivityTestResult(
                ok=False,
                latency_ms=latency,
                detail=f"服务返回 {response.status_code}：{response.text[:200]}",
            )
        except httpx.HTTPError as exc:
            latency = int((time.perf_counter() - started) * 1000)
            return ConnectivityTestResult(ok=False, latency_ms=latency, detail=f"请求失败：{exc}")
