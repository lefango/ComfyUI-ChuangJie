"""Register the ChuangJie nodes and their shared services."""
from .modules.lora_manager.nodes import ChuangJieLoRAManager as _ChuangJieLoRAManager
from .modules.resolution_selector.nodes import ChuangJieResolutionSelector as _ChuangJieResolutionSelector
from .modules.unified.lora.api import PREFIX as LORA_PREFIX, register as _register_lora
from .modules.visual_save.api import PREFIX as SAVE_PREFIX, register as _register_visual_save
from .modules.visual_save.nodes import VisualSaveImage as _VisualSaveImage
from .modules.material_image.nodes import ChuangJieMaterialImage as _ChuangJieMaterialImage


class VisualSaveImage(_VisualSaveImage):
    CATEGORY = "创界节点/图像工具"


class ChuangJieLoRAManager(_ChuangJieLoRAManager):
    CATEGORY = "创界节点/模型工具"


class ChuangJieResolutionSelector(_ChuangJieResolutionSelector):
    CATEGORY = "创界节点/图像工具"


class ChuangJieMaterialImage(_ChuangJieMaterialImage):
    CATEGORY = "创界节点/图像工具"


NODE_CLASS_MAPPINGS = {
    "VisualSaveImage": VisualSaveImage,
    "ChuangJieLoRAManager": ChuangJieLoRAManager,
    "ChuangJieResolutionSelector": ChuangJieResolutionSelector,
    "ChuangJieMaterialImage": ChuangJieMaterialImage,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "VisualSaveImage": "创界保存图像",
    "ChuangJieLoRAManager": "创界 LoRA 管理器",
    "ChuangJieResolutionSelector": "创界分辨率选择",
    "ChuangJieMaterialImage": "创界加载素材图像",
}
WEB_DIRECTORY = "./web"
__version__ = "0.5.50"


def _register():
    from server import PromptServer
    server = PromptServer.instance
    if getattr(server, "_chuangjie_registered", False):
        return
    prefixes = (LORA_PREFIX + "/", SAVE_PREFIX + "/")
    if any(getattr(route, "path", "").startswith(prefixes) for route in server.routes):
        raise RuntimeError(
            "创界发现独立节点扩展的重复路由。请停止 ComfyUI，将重复的独立包 "
            "ComfyUI-Visual-Save-Image、ComfyUI-Unified-Model-Loader-Test、"
            "ComfyUI-ChuangJie-Visual-Save-Image 或 ComfyUI-ChuangJie-Integrated-Console "
            "移出 custom_nodes，再重启。"
        )
    _register_lora()
    _register_visual_save()
    server._chuangjie_registered = True


_register()
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
