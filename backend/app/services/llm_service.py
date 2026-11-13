import logging
from typing import Type, TypeVar, Any
from pydantic import BaseModel
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from app.core.config import settings
from app.core.exceptions import AppException

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


def _build_placeholder(schema: Type[BaseModel]) -> BaseModel:
    """Construct a valid instance of a Pydantic schema for offline mock runs."""
    import typing

    values = {}
    for name, field in schema.model_fields.items():
        if not field.is_required():
            continue
        annotation = field.annotation
        origin = typing.get_origin(annotation)

        if origin in (list, typing.List):
            values[name] = []
        elif origin in (dict, typing.Dict):
            values[name] = {}
        elif annotation is bool:
            values[name] = False
        elif annotation is int:
            values[name] = 0
        elif annotation is float:
            values[name] = 0.0
        elif isinstance(annotation, type) and issubclass(annotation, BaseModel):
            values[name] = _build_placeholder(annotation)
        else:
            values[name] = "MOCK"
    return schema(**values)

class LLMService:
    def __init__(self):
        self.provider = settings.LLM_PROVIDER.lower()
        self.model_name = settings.LLM_MODEL
        self._llm: BaseChatModel = self._initialize_llm()

    def _initialize_llm(self) -> BaseChatModel:
        try:
            if self.provider == "gemini":
                # Ensure we have the key, but do not log it
                api_key = settings.GEMINI_API_KEY or settings.LLM_API_KEY
                if not api_key:
                    logger.warning("LLM API key is missing. Network calls will fail.")
                
                return ChatGoogleGenerativeAI(
                    model=self.model_name,
                    api_key=api_key if api_key else "dummy_key_for_mocking",
                    temperature=settings.LLM_TEMPERATURE,
                    timeout=settings.LLM_TIMEOUT,
                    max_retries=1
                )
            elif self.provider == "groq":
                api_key = settings.LLM_API_KEY
                if not api_key:
                    logger.warning("Groq API key is missing. Network calls will fail.")

                return ChatGroq(
                    model=self.model_name,
                    api_key=api_key if api_key else "dummy_key_for_mocking",
                    temperature=settings.LLM_TEMPERATURE,
                    max_retries=2
                )
            elif self.provider == "mock":
                from langchain_core.language_models.chat_models import BaseChatModel
                from langchain_core.messages import AIMessage
                from langchain_core.outputs import ChatGeneration, ChatResult

                class MockChatModel(BaseChatModel):
                    @property
                    def _llm_type(self) -> str: return "mock"

                    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
                        message = AIMessage(content="Mock LLM Response")
                        return ChatResult(generations=[ChatGeneration(message=message)])

                    def with_structured_output(self, schema, **kwargs):
                        class MockStructured:
                            def invoke(self, prompt):
                                # Build a fully populated instance so downstream
                                # agents can read every field of the schema.
                                return _build_placeholder(schema)
                        return MockStructured()
                return MockChatModel()
            else:
                raise ValueError(f"Unsupported LLM provider: {self.provider}")
        except Exception as e:
            logger.error(f"Failed to initialize LLM provider '{self.provider}'.")
            raise AppException(
                message="Failed to initialize LLM service",
                error_code="LLM_INIT_ERROR"
            )

    def generate(self, prompt: str) -> str:
        """Generate a raw string response from the LLM."""
        import time, re
        max_retries = 6
        for attempt in range(max_retries):
            try:
                response = self._llm.invoke(prompt)
                return str(response.content)
            except Exception as e:
                err_str = str(e)
                is_retryable = any(
                    code in err_str
                    for code in ("429", "RESOURCE_EXHAUSTED", "503", "UNAVAILABLE", "504", "DEADLINE_EXCEEDED", "500", "502", "RateLimitError")
                ) or "RateLimitError" in type(e).__name__
                if is_retryable and attempt < max_retries - 1:
                    match = re.search(r'retry in (\d+)', err_str, re.IGNORECASE)
                    wait_time = int(match.group(1)) + 1 if match else min((attempt + 1) * 2, 10)
                    logger.warning(f"Transient LLM error ({err_str[:60]}...). Waiting {wait_time}s... (Attempt {attempt+1}/{max_retries})")
                    time.sleep(wait_time)
                    continue
                logger.error("Error during LLM generate call", exc_info=True)
                raise AppException(
                    message=f"Failed to generate response from LLM: {str(e)}",
                    error_code="LLM_GENERATION_ERROR"
                )

    def generate_structured(self, prompt: str, schema: Type[T]) -> T:
        """Generate a structured response parsed into a Pydantic model."""
        import time, re
        max_retries = 6
        for attempt in range(max_retries):
            try:
                structured_llm = self._llm.with_structured_output(schema)
                response = structured_llm.invoke(prompt)
                return response
            except Exception as e:
                err_str = str(e)
                # A single oversized request will never succeed by retrying.
                if "Request too large" in err_str or "413" in err_str:
                    logger.error("LLM request exceeded the model's size limit.")
                    raise AppException(
                        message=(
                            "The request was too large for the configured model. Reduce the amount "
                            "of clinical context or use a model with a larger token allowance."
                        ),
                        error_code="LLM_REQUEST_TOO_LARGE",
                    )
                is_retryable = any(
                    code in err_str
                    for code in ("429", "RESOURCE_EXHAUSTED", "503", "UNAVAILABLE", "504", "DEADLINE_EXCEEDED", "500", "502", "RateLimitError")
                ) or "RateLimitError" in type(e).__name__
                if is_retryable and attempt < max_retries - 1:
                    match = re.search(r'retry in (\d+)', err_str, re.IGNORECASE)
                    wait_time = int(match.group(1)) + 1 if match else min((attempt + 1) * 2, 10)
                    logger.warning(f"Transient LLM error ({err_str[:60]}...). Waiting {wait_time}s... (Attempt {attempt+1}/{max_retries})")
                    time.sleep(wait_time)
                    continue
                logger.error("Error during LLM generate_structured call", exc_info=True)
                raise AppException(
                    message=f"Failed to generate structured response from LLM: {str(e)}",
                    error_code="LLM_STRUCTURED_GENERATION_ERROR"
                )




