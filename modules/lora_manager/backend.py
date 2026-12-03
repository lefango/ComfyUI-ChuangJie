"""Adapt workflow snapshots to the already installed console's LoRA loader."""
import importlib
import json
import math
import re

MAX_ENTRIES = 512
MAX_STATE_BYTES = 16 * 1024 * 1024


def shared_loader_type():
    import nodes
    manager = nodes.NODE_CLASS_MAPPINGS.get('CJUnifiedModelLoaderTest')
    if manager is None:
        raise RuntimeError('请先启用创界集成控制台，LoRA 管理器需要其现有资料服务与加载器。')
    # The main plugin subclasses the console in its root adapter. Resolve the
    # defining runtime in that registered class's MRO, not the adapter package.
    provider = next((base for base in manager.__mro__
                     if base.__module__.endswith('.runtime')), manager)
    package = provider.__module__.rsplit('.', 1)[0]
    try:
        return importlib.import_module(package + '.lora.nodes').LoRAManager
    except (ImportError, AttributeError) as exc:
        raise RuntimeError('当前创界集成控制台缺少兼容的 LoRA 加载器，请更新后重试。') from exc


def _file(value):
    if not isinstance(value, str) or not value or len(value) > 1024:
        raise ValueError('LoRA 文件标识无效')
    value = value.replace('\\', '/')
    if any(part in ('', '.', '..') for part in value.split('/')) or re.search(r'[:\x00-\x1f]', value):
        raise ValueError('LoRA 文件名须为注册目录内的相对路径')
    return value


def native_config(raw):
    if raw in ('', None):
        raw = {'version': 2, 'entries': []}
    if isinstance(raw, str):
        if len(raw.encode('utf-8')) > MAX_STATE_BYTES:
            raise ValueError('LoRA 节点配置过大')
        try:
            raw = json.loads(raw)
        except (ValueError, RecursionError) as exc:
            raise ValueError('LoRA 节点配置不是有效 JSON') from exc
    if not isinstance(raw, dict) or type(raw.get('version')) is not int or raw['version'] not in (1, 2):
        raise ValueError('LoRA 节点配置版本无效')
    entries = raw.get('entries')
    if not isinstance(entries, list) or len(entries) > MAX_ENTRIES:
        raise ValueError(f'LoRA 条目最多 {MAX_ENTRIES} 项')
    result, seen = [], set()
    for item in entries:
        if not isinstance(item, dict) or type(item.get('on')) is not bool:
            raise ValueError('LoRA 启停配置无效')
        ident = item.get('id')
        if raw['version'] == 1 or (isinstance(ident, str) and ident.startswith('legacy:')):
            if item['on']:
                raise ValueError('旧工作流含未关联的第 2 批示例。请在素材库关闭示例，再启用真实 LoRA。')
            continue
        name = _file(ident)
        if name in seen:
            raise ValueError(f'LoRA 重复：{name}')
        seen.add(name)
        weights = []
        for key in ('model', 'clip'):
            value = item.get(key, 1)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not -100 <= value <= 100:
                raise ValueError('LoRA 强度须为 -100 至 100 的有限数值')
            weights.append(float(value))
        if item['on']:
            result.append({'file': name, 'enabled': True, 'strength_model': weights[0],
                           'strength_clip': weights[1], 'name': name, 'trigger': ''})
    # Display metadata is deliberately excluded: editing a cover must not reload weights.
    return json.dumps({'version': 1, 'entries': result, 'preset': None}, ensure_ascii=False, separators=(',', ':'))


def has_entries(config):
    return bool(json.loads(config)['entries'])
