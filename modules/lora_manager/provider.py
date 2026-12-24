"""The main plugin includes the LoRA service and its native loader."""
from ..unified.lora.nodes import LoRAManager


def shared_loader_type():
    return LoRAManager
