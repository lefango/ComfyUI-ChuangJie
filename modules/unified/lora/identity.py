"""Shared local identity and environment start/write rendezvous protocol."""
from pathlib import Path
from .core import Invalid


def canonical(path):
    return str(Path(path).resolve())


def user_id(user):
    if (not isinstance(user, str) or not user or len(user) > 128 or user.startswith('__')
            or any(x in user for x in ('/', '\\', ':', '..', '\0')) or user in ('.', '..')):
        raise Invalid('无效用户')
    return user


def environment_lock_path(comfy):
    # Environment-local, independent of user, port and OS temporary-directory settings.
    return Path(comfy).resolve()/'.chuangjie-lora-environment.lock'


def describe(paths, user='default', comfy=None, service_path=None):
    user = user_id(user)
    comfy = canonical(comfy or Path(paths.__file__).parent)
    directory = Path(paths.get_user_directory()).resolve()
    roots = list(dict.fromkeys(canonical(p) for p in paths.get_folder_paths('loras')))
    if not roots or any(a != b and Path(a).is_relative_to(Path(b)) for a in roots for b in roots):
        raise Invalid('LoRA 根目录缺失或嵌套，无法安全匹配资料库')
    return {'protocol': 1, 'comfyPath': comfy, 'userDirectory': str(directory), 'userId': user,
            'libraryPath': str(directory/user/'unified-model-loader-test'/'loras'), 'roots': roots,
            'servicePath': canonical(service_path or Path(__file__).parent),
            'environmentLockPath': str(environment_lock_path(comfy)),
            'capabilities': {'crossProcessLock': True, 'offlineProofRequired': True,
                             'stableCategoryIdRequired': True, 'requestReceipts': False}}
