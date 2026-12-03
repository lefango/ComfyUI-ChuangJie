"""Independent UI node backed by the existing console's native LoRA chain."""
import hashlib
from .backend import native_config, has_entries, shared_loader_type


class ChuangJieLoRAManager:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "state": ("STRING", {"default": "", "multiline": False}),
            },
            "optional": {"clip": ("CLIP",)},
        }

    RETURN_TYPES = ("MODEL", "CLIP")
    RETURN_NAMES = ("模型", "CLIP")
    FUNCTION = "execute"
    CATEGORY = "创界/LoRA"
    DESCRIPTION = "按卡片顺序应用真实 LoRA；资料与创界集成控制台互通，模型与 CLIP 强度独立。"

    @classmethod
    def VALIDATE_INPUTS(cls, state):
        try:
            config = native_config(state)
            return shared_loader_type().VALIDATE_INPUTS(config) if has_entries(config) else True
        except (ValueError, RuntimeError, OSError) as exc:
            return str(exc)

    @classmethod
    def IS_CHANGED(cls, state, **kwargs):
        config = native_config(state)
        if has_entries(config):
            return shared_loader_type().IS_CHANGED(config)
        return hashlib.sha256(config.encode('utf-8')).hexdigest()

    def __init__(self):
        self._loader = None

    def execute(self, model, state="", clip=None):
        config = native_config(state)
        if not has_entries(config):
            self._loader = None
            return model, clip
        if self._loader is None:
            self._loader = shared_loader_type()()
        loaded_model, loaded_clip, _ = self._loader.load(model=model, clip=clip, config=config)
        return loaded_model, loaded_clip
