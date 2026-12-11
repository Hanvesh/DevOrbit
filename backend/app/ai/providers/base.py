from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class ProviderResult:
    text: str
    input_units: int | None = None
    output_units: int | None = None
    usage_source: str = "LOCALLY_ESTIMATED"


class AIProvider(ABC):
    name: str
    unit: str = "tokens"
    is_paid: bool = True
    def estimate_units(self, prompt: str, system: str | None = None) -> int:
        """Return conservative units for budget reservation before generation."""
        full_context = f"{system or ''}\n{prompt}"
        return max(1, int(len(full_context) / 4 * 1.25) + 1) + getattr(
            self, "max_output_tokens", 0
        )

    @abstractmethod
    async def health_check(self) -> bool: ...

    @abstractmethod
    async def generate(self, prompt: str, system: str | None = None) -> ProviderResult: ...
