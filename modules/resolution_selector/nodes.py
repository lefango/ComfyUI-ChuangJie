"""Resolution-only extraction of ximiao H3's generation settings.

Grid/area semantics derived from ComfyUI-ximiao-H3-Toolbox refs/core.py.
Copyright (C) 2026 NikoDemon80. Modifications: ChuangJie, 2026-12-04.
SPDX-License-Identifier: GPL-3.0-only
"""
import math

RATIOS = {
    "1:1": (1, 1), "5:4": (5, 4), "4:3": (4, 3), "3:2": (3, 2),
    "16:9": (16, 9), "1.85:1": (1.85, 1), "2:1": (2, 1),
    "21:9": (21, 9), "2.39:1": (2.39, 1),
}


def number(value, minimum, maximum, label, integer=False):
    if isinstance(value, bool):
        raise ValueError(f"{label}必须为数值")
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f"{label}必须为数值") from None
    if not math.isfinite(result) or not minimum <= result <= maximum:
        raise ValueError(f"{label}须在 {minimum}～{maximum} 之间")
    if integer and result != int(result):
        raise ValueError(f"{label}必须为整数")
    return result


def snap(value):
    return max(32, int(round(value / 32)) * 32)


def plan_size(ratio="16:9", orientation="横", megapixels=2.0,
              custom_width=1344, custom_height=768):
    if ratio not in RATIOS and ratio != "自定义":
        raise ValueError("请选择有效画幅比例")
    if orientation not in ("横", "竖"):
        raise ValueError("方向须为横或竖")
    mp = number(megapixels, 0.1, 8.0, "像素量")
    cw = number(custom_width, 64, 8192, "自定义宽度", integer=True)
    ch = number(custom_height, 64, 8192, "自定义高度", integer=True)
    if ratio == "自定义":
        width, height = snap(cw), snap(ch)
    else:
        long_side, short_side = RATIOS[ratio]
        scale = math.sqrt(mp * 1024 * 1024 / (long_side * short_side))
        width, height = snap(long_side * scale), snap(short_side * scale)
        if orientation == "竖":
            width, height = height, width
    return width, height


class ChuangJieResolutionSelector:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "ratio": (list(RATIOS) + ["自定义"], {"default": "16:9"}),
            "orientation": (["横", "竖"], {"default": "横"}),
            "megapixels": ("FLOAT", {"default": 2.0, "min": 0.1, "max": 8.0, "step": 0.01}),
            # Preserve raw integer inputs; snap once in plan_size, using half-even.
            "custom_width": ("INT", {"default": 1344, "min": 64, "max": 8192, "step": 1}),
            "custom_height": ("INT", {"default": 768, "min": 64, "max": 8192, "step": 1}),
        }}

    RETURN_TYPES = ("INT", "INT")
    RETURN_NAMES = ("宽度", "高度")
    FUNCTION = "select"
    # Ask ComfyUI to replay this intermediate node's UI on cache hits too.
    HAS_INTERMEDIATE_OUTPUT = True
    CATEGORY = "创界节点/图像工具"
    DESCRIPTION = "按画幅比例和像素量计算宽高，支持自定义尺寸；所有输出按32像素对齐。仅输出尺寸，不创建图像或潜空间。"

    def select(self, ratio, orientation, megapixels, custom_width, custom_height):
        result = plan_size(ratio, orientation, megapixels, custom_width, custom_height)
        return {"ui": {"resolution": list(result)}, "result": result}
