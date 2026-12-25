"""Load a launcher material without copying it into ComfyUI/input."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
from typing import Any

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"}
ENVIRONMENT_ROOTS = ("CHUANGJIE_IMAGE_LIBRARY", "CHUANGJIE_MATERIALS_ROOT", "CHUANGJIE_INSTALLATION_ROOT")


def _without_reparse_points(path: Path, *, include_self: bool = True) -> None:
    current = path if include_self else path.parent
    while True:
        is_junction = getattr(current, "is_junction", lambda: False)
        if current.exists() and (current.is_symlink() or is_junction()):
            raise ValueError(f"素材库路径包含链接或重解析点：{current}")
        parent = current.parent
        if parent == current:
            break
        current = parent


def _normal_root(value: str | os.PathLike[str], *, materials_root: bool = False) -> Path | None:
    try:
        path = Path(value).expanduser()
        if materials_root:
            path = path / "image_library"
        path = path.absolute()
        if path.is_dir() and (path / ".library.json").is_file():
            _without_reparse_points(path)
            return path
    except (OSError, ValueError):
        return None
    return None


def _library_candidates() -> list[Path]:
    candidates: list[Path] = []
    seen: set[str] = set()

    def add(path: Path | None) -> None:
        if path is None:
            return
        key = os.path.normcase(str(path))
        if key not in seen:
            seen.add(key)
            candidates.append(path)

    for name in ENVIRONMENT_ROOTS:
        value = os.environ.get(name, "").strip()
        if value:
            add(_normal_root(value, materials_root=name != "CHUANGJIE_IMAGE_LIBRARY"))

    try:
        import folder_paths
        folders = getattr(folder_paths, "folder_names_and_paths", {})
        for key in ("image_library", "images", "materials"):
            for folder in folders.get(key, ([],))[0]:
                add(_normal_root(folder, materials_root=key == "materials"))
    except (ImportError, AttributeError, OSError, TypeError, ValueError):
        pass

    try:
        for location in (Path.cwd(), Path(__file__).resolve()):
            for parent in (location, *location.parents):
                add(_normal_root(parent / "materials" / "image_library"))
    except OSError:
        pass
    return candidates


def _library_root() -> Path:
    candidates = _library_candidates()
    if candidates:
        return candidates[0]
    raise ValueError("找不到创界图片库。请设置 CHUANGJIE_IMAGE_LIBRARY，或在 extra_model_paths.yaml 中配置 image_library。")


def _read_library(root: Path) -> dict[str, Any]:
    index = root / ".library.json"
    _without_reparse_points(index)
    try:
        value = json.loads(index.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"图片库索引读取失败：{exc}") from exc
    if not isinstance(value, dict) or value.get("version") != 1 or not isinstance(value.get("materials"), list):
        raise ValueError("图片库索引格式无效，仅支持版本 1。")
    return value


def _safe_relative(root: Path, value: str) -> Path:
    windows_path = PureWindowsPath(value) if isinstance(value, str) else None
    if (not isinstance(value, str) or not value or "\x00" in value
            or Path(value).is_absolute()
            or (windows_path is not None and (windows_path.is_absolute() or bool(windows_path.drive)))):
        raise ValueError("图片库文件路径无效。")
    parts = value.replace("\\", "/").split("/")
    if any(not part or part in (".", "..") for part in parts):
        raise ValueError("图片库文件路径包含非法段。")
    path = (root / Path(*parts)).absolute()
    _without_reparse_points(path)
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise ValueError("图片库文件路径超出图片库。") from exc
    if path.suffix.lower() not in IMAGE_EXTENSIONS or not path.is_file():
        raise ValueError("图片库图片不存在或格式不受支持。")
    return path


def _material_path(material_id: str) -> Path:
    root = _library_root()
    materials = _read_library(root)["materials"]
    if not isinstance(material_id, str):
        raise ValueError("图片素材标识无效。")
    if material_id.startswith("path:"):
        return _safe_relative(root, material_id[5:])
    if material_id.startswith("id:"):
        material_id = material_id[3:]
    matches = [item for item in materials if isinstance(item, dict) and item.get("id") == material_id]
    if len(matches) != 1:
        raise ValueError("图片素材不存在，请刷新节点后重新选择。")
    cover = matches[0].get("cover")
    if not isinstance(cover, str):
        raise ValueError("图片素材没有原图文件。")
    return _safe_relative(root, cover)


def _load_file(path: Path):
    import numpy as np
    import torch
    from PIL import Image, ImageOps, ImageSequence
    import comfy.model_management
    import node_helpers

    image = node_helpers.pillow(Image.open, path)
    output_images = []
    output_masks = []
    width = height = None
    dtype = comfy.model_management.intermediate_dtype()
    device = comfy.model_management.intermediate_device()
    for frame in ImageSequence.Iterator(image):
        frame = node_helpers.pillow(ImageOps.exif_transpose, frame)
        rgb = frame.convert("RGB")
        if not output_images:
            width, height = rgb.size
        if rgb.size != (width, height):
            continue
        array = np.asarray(rgb).astype(np.float32) / 255.0
        output_images.append(torch.from_numpy(array)[None,].to(dtype=dtype))
        if "A" in frame.getbands():
            mask = np.asarray(frame.getchannel("A")).astype(np.float32) / 255.0
            output_masks.append((1.0 - torch.from_numpy(mask)).unsqueeze(0).to(dtype=dtype))
        else:
            output_masks.append(torch.zeros((1, rgb.height, rgb.width), dtype=dtype))
    if not output_images:
        raise ValueError("图片文件不包含可读取的图像帧。")
    return (torch.cat(output_images, dim=0).to(device=device, dtype=dtype),
            torch.cat(output_masks, dim=0).to(device=device, dtype=dtype))


class ChuangJieMaterialImage:
    CATEGORY = "创界节点/图像工具"
    FUNCTION = "load_image"
    RETURN_TYPES = ("IMAGE", "MASK")
    RETURN_NAMES = ("图像", "遮罩")
    DESCRIPTION = "直接读取创界启动器图片库中的原图，不复制到 ComfyUI/input。"

    @classmethod
    def INPUT_TYPES(cls):
        options: list[str] = []
        try:
            root = _library_root()
            for item in _read_library(root)["materials"]:
                if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                    continue
                try:
                    _safe_relative(root, item.get("cover"))
                except (TypeError, ValueError):
                    continue
                options.append(item["id"])
        except ValueError:
            pass
        return {"required": {"material_id": (options or [""], {"tooltip": "按素材 ID 读取图片库原图，刷新节点列表可加载新素材"})}}

    @classmethod
    def VALIDATE_INPUTS(cls, material_id):
        try:
            _material_path(material_id)
            return True
        except (OSError, ValueError) as exc:
            return str(exc)

    @classmethod
    def IS_CHANGED(cls, material_id):
        try:
            path = _material_path(material_id)
            digest = hashlib.sha256()
            with path.open("rb") as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(block)
            return digest.hexdigest()
        except (OSError, ValueError):
            return float("nan")

    def load_image(self, material_id):
        return _load_file(_material_path(material_id))
