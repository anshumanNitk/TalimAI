"""Step 4 checks: Sarvam adapter (real invoke + structured output)."""

import pytest
from pydantic import BaseModel

from app.core.config import Settings
from app.services.sarvam_service import SarvamConfigurationError, SarvamService


class CapitalCity(BaseModel):
    city: str
    country: str


def test_missing_key_raises():
    settings = Settings(sarvam_api_key=None)
    svc = SarvamService(settings)
    with pytest.raises(SarvamConfigurationError):
        svc.build_chat_model()


def test_build_chat_model_uses_config():
    settings = Settings(sarvam_api_key="dummy-key")
    svc = SarvamService(settings)
    llm = svc.build_chat_model()
    assert llm.model_name == settings.sarvam_chat_model
    assert llm.max_tokens == settings.sarvam_chat_max_tokens


@pytest.mark.live
def test_real_invoke():
    svc = SarvamService()
    response = svc.invoke(
        [
            ("system", "You are a concise test assistant. Reply in one sentence."),
            ("human", "What is a learning objective?"),
        ],
        max_tokens=512,
    )
    assert response.content
    assert response.response_metadata.get("finish_reason") in ("stop", "length")


@pytest.mark.live
def test_real_structured_output():
    svc = SarvamService()
    result = svc.invoke_structured(
        [
            ("system", "Return the capital city and country as JSON."),
            ("human", "What is the capital of France?"),
        ],
        CapitalCity,
        max_tokens=128,
    )
    assert isinstance(result, CapitalCity)
    assert result.city.lower() == "paris"
    assert result.country.lower() == "france"
