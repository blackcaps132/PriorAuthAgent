import pytest
from unittest.mock import MagicMock, patch
from pydantic import BaseModel
from app.services.llm_service import LLMService
from app.core.exceptions import AppException

class DummySchema(BaseModel):
    result: str

@pytest.fixture
def mock_llm_instance():
    with patch("app.services.llm_service.ChatGoogleGenerativeAI") as mock_class:
        mock_instance = MagicMock()
        mock_class.return_value = mock_instance
        yield mock_instance

def test_llm_service_initialization(mock_llm_instance):
    # Should use the mock instead of real network call
    service = LLMService()
    assert service._llm == mock_llm_instance

def test_generate(mock_llm_instance):
    # Mock the invoke return value
    mock_response = MagicMock()
    mock_response.content = "Mocked response"
    mock_llm_instance.invoke.return_value = mock_response

    service = LLMService()
    result = service.generate("Test prompt")
    
    assert result == "Mocked response"
    mock_llm_instance.invoke.assert_called_once_with("Test prompt")

def test_generate_structured(mock_llm_instance):
    # Mock the structured output
    mock_structured_llm = MagicMock()
    expected_output = DummySchema(result="structured mock")
    mock_structured_llm.invoke.return_value = expected_output
    
    mock_llm_instance.with_structured_output.return_value = mock_structured_llm
    
    service = LLMService()
    result = service.generate_structured("Test prompt", DummySchema)
    
    assert isinstance(result, DummySchema)
    assert result.result == "structured mock"
    mock_structured_llm.invoke.assert_called_once_with("Test prompt")

def test_generate_error(mock_llm_instance):
    mock_llm_instance.invoke.side_effect = Exception("Network error")
    
    service = LLMService()
    with pytest.raises(AppException) as excinfo:
        service.generate("Test prompt")
        
    assert excinfo.value.error_code == "LLM_GENERATION_ERROR"
