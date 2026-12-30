from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.security import encrypt_secret
from app.db.session import get_db
from app.models.provider import Model, ModelProvider
from app.models.user import User
from app.repositories.provider_repository import ProviderRepository
from app.schemas.model import (
    ConnectivityTestRequest,
    ConnectivityTestResult,
    ModelIn,
    ModelOut,
    ModelUpdate,
    ProviderIn,
    ProviderOut,
    ProviderUpdate,
)
from app.services.model_gateway import ModelGateway

router = APIRouter(prefix="/models", tags=["models"], dependencies=[Depends(get_current_user)])


def _to_out(provider: ModelProvider) -> ProviderOut:
    return ProviderOut(
        id=provider.id,
        name=provider.name,
        base_url=provider.base_url,
        protocol=provider.protocol,
        api_key_masked="******" if provider.api_key_encrypted else "",
        enabled=provider.enabled,
        created_at=provider.created_at,
        models=[ModelOut.model_validate(m) for m in provider.models],
    )


@router.get("", response_model=list[ProviderOut])
async def list_providers(db: AsyncSession = Depends(get_db)) -> list[ProviderOut]:
    providers = await ProviderRepository(db).list_all()
    return [_to_out(p) for p in providers]


@router.post(
    "",
    response_model=ProviderOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_provider(payload: ProviderIn, db: AsyncSession = Depends(get_db)) -> ProviderOut:
    repo = ProviderRepository(db)
    if any(p.name == payload.name for p in await repo.list_all()):
        raise HTTPException(status.HTTP_409_CONFLICT, "服务商名称已存在")

    provider = ModelProvider(
        name=payload.name,
        base_url=payload.base_url.rstrip("/"),
        protocol=payload.protocol,
        api_key_encrypted=encrypt_secret(payload.api_key) if payload.api_key else "",
    )
    provider.models = [
        Model(
            model_name=m.model_name,
            display_name=m.display_name or m.model_name,
            model_type=m.model_type,
            context_length=m.context_length,
            default_temperature=m.default_temperature,
        )
        for m in payload.models
    ]
    created = await repo.create(provider)
    return _to_out(created)


@router.delete(
    "/{provider_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_provider(provider_id: int, db: AsyncSession = Depends(get_db)) -> None:
    repo = ProviderRepository(db)
    provider = await repo.get(provider_id)
    if provider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "服务商不存在")
    await repo.delete(provider)


@router.patch("/{provider_id}", response_model=ProviderOut)
async def update_provider(
    provider_id: int,
    payload: ProviderUpdate,
    db: AsyncSession = Depends(get_db),
) -> ProviderOut:
    repo = ProviderRepository(db)
    provider = await repo.get(provider_id)
    if provider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "服务商不存在")

    if payload.name is not None and payload.name != provider.name:
        if any(p.name == payload.name for p in await repo.list_all()):
            raise HTTPException(status.HTTP_409_CONFLICT, "服务商名称已存在")
        provider.name = payload.name
    if payload.base_url is not None:
        provider.base_url = payload.base_url.rstrip("/")
    if payload.protocol is not None:
        provider.protocol = payload.protocol
    if payload.api_key is not None:
        provider.api_key_encrypted = (
            encrypt_secret(payload.api_key) if payload.api_key else ""
        )
    if payload.enabled is not None:
        provider.enabled = payload.enabled

    return _to_out(await repo.save(provider))


@router.post(
    "/{provider_id}/models",
    response_model=ModelOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_model(
    provider_id: int,
    payload: ModelIn,
    db: AsyncSession = Depends(get_db),
) -> ModelOut:
    provider = await ProviderRepository(db).get(provider_id)
    if provider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "服务商不存在")

    model = Model(
        provider_id=provider.id,
        model_name=payload.model_name,
        display_name=payload.display_name or payload.model_name,
        model_type=payload.model_type,
        context_length=payload.context_length,
        default_temperature=payload.default_temperature,
    )
    db.add(model)
    await db.commit()
    await db.refresh(model)
    return ModelOut.model_validate(model)


async def _get_model_or_404(db: AsyncSession, provider_id: int, model_id: int) -> Model:
    model = await db.get(Model, model_id)
    if model is None or model.provider_id != provider_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "模型不存在")
    return model


@router.patch("/{provider_id}/models/{model_id}", response_model=ModelOut)
async def update_model(
    provider_id: int,
    model_id: int,
    payload: ModelUpdate,
    db: AsyncSession = Depends(get_db),
) -> ModelOut:
    model = await _get_model_or_404(db, provider_id, model_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(model, field, value)
    await db.commit()
    await db.refresh(model)
    return ModelOut.model_validate(model)


@router.delete(
    "/{provider_id}/models/{model_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_model(
    provider_id: int,
    model_id: int,
    db: AsyncSession = Depends(get_db),
) -> None:
    model = await _get_model_or_404(db, provider_id, model_id)
    await ProviderRepository(db).delete_model(model)


@router.post("/test", response_model=ConnectivityTestResult)
async def test_connectivity(
    payload: ConnectivityTestRequest, db: AsyncSession = Depends(get_db)
) -> ConnectivityTestResult:
    return await ModelGateway(db).test_connectivity(payload)


@router.get("/available", response_model=list[ModelOut])
async def list_available_models(db: AsyncSession = Depends(get_db)) -> list[ModelOut]:
    providers = await ProviderRepository(db).list_all()
    return [ModelOut.model_validate(m) for p in providers if p.enabled for m in p.models if m.enabled]
