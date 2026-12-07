"""Same-origin aiohttp API. JSON and image bodies are read with explicit limits."""
import asyncio
import json
import logging
import ipaddress
import base64
import uuid
from pathlib import Path
from urllib.parse import urlsplit
from .catalog import Catalog
from .core import Conflict, Invalid, Missing, MAX_JSON
from .covers import MAX_UPLOAD
from .service import Service
from .storage import Store
from .version import VERSION
from .identity import describe, environment_lock_path
from .process_lock import FileLock

PREFIX = "/cj-unified-loader-test/v1/loras"
_services = {}
_environment_leases = {}
INSTANCE_ID = uuid.uuid4().hex
IDENTITY_FIELDS = ('comfyPath', 'userDirectory', 'userId', 'libraryPath', 'roots', 'instanceId')


def local_client(request):
    try:
        remote = ipaddress.ip_address((request.remote or '').split('%')[0])
        if remote.is_loopback:
            return True
        transport = request.transport
        local = transport.get_extra_info('sockname') if transport else None
        # A same-host connection to a real LAN interface has that interface as
        # both TCP endpoints. Never trust Host, Forwarded or X-Forwarded-For.
        return bool(local and remote == ipaddress.ip_address(local[0].split('%')[0])
                    and not remote.is_unspecified)
    except ValueError:
        return False


def register():
    import folder_paths
    from server import PromptServer
    server = PromptServer.instance
    # Wait during plugin startup if an offline file transaction is still active.
    # The retained descriptor is released by the OS even after a hard process exit.
    lock_path = environment_lock_path(Path(folder_paths.__file__).parent)
    if str(lock_path) not in _environment_leases:
        lease = FileLock(lock_path)
        lease.acquire(timeout=120)
        _environment_leases[str(lock_path)] = lease

    def identity(request):
        user = server.user_manager.get_request_user_id(request)
        return describe(folder_paths, user)

    def get_service(request):
        # Use ComfyUI's own user validation, and isolate each user's shared library.
        user = server.user_manager.get_request_user_id(request)
        if not isinstance(user, str) or not user or any(x in user for x in ("/", "\\", ":", "..")) or user.startswith("__"):
            raise Invalid("无效用户")
        root = Path(folder_paths.get_user_directory()) / user / "unified-model-loader-test" / "loras"
        key = (user, str(root.resolve()))
        if key not in _services:
            def idle():
                running, pending = server.prompt_queue.get_current_queue()
                return not running and not pending
            _services[key] = Service(Store(root), Catalog(folder_paths), idle)
            # Prevent a new prompt from entering/running between idle validation
            # and the final filesystem/cache update. PromptQueue uses an RLock.
            if _services[key].filesystem:
                _services[key].filesystem.queue_lock = server.prompt_queue.mutex
        return _services[key]

    register_routes(server.routes, get_service, identity)


def register_routes(routes, get_service, get_identity=None):
    from aiohttp import web

    def current_identity(request):
        if get_identity:
            result = get_identity(request)
        else:
            service = get_service(request)
            result = describe(service.catalog.paths, service.store.root.parents[1].name)
        return dict(result, instanceId=INSTANCE_ID)

    def validate_identity(request):
        header = request.headers.get('X-CJ-LoRA-Identity')
        if header is None:
            return  # Native clients retain their existing request contract.
        try:
            if not header or len(header) > 16384:
                raise ValueError('identity header size')
            supplied = json.loads(base64.b64decode(header, validate=True).decode('utf-8'))
            actual = current_identity(request)
            if not isinstance(supplied, dict) or any(
                    type(supplied.get(k)) is not type(actual[k]) or supplied[k] != actual[k]
                    for k in IDENTITY_FIELDS):
                raise ValueError('identity mismatch')
        except (ValueError, TypeError, KeyError, UnicodeError, RecursionError) as exc:
            raise Conflict('服务实例或环境身份已变化，请重新核对连接；输入草稿仍保留，未提交本次修改。') from exc

    def guarded(handler):
        async def wrapped(request):
            try:
                if request.method != "GET":
                    origin = request.headers.get("Origin")
                    if origin and urlsplit(origin).netloc != request.host:
                        raise web.HTTPForbidden(text="仅允许同源请求")
                return await handler(request)
            except Conflict as exc:
                return web.json_response({"error": str(exc)}, status=409)
            except Missing as exc:
                return web.json_response({"error": str(exc)}, status=404)
            except OSError as exc:
                logging.exception('[LoRA Manager] local file operation failed')
                return web.json_response({"error": "本地文件操作未完成，可能被占用或目录不可写；请查看日志，释放占用后重试，恢复程序会处理未完成的事务。"}, status=409)
            except (Invalid, ValueError, TypeError, RecursionError) as exc:
                return web.json_response({"error": str(exc)}, status=400)
            except KeyError:
                return web.json_response({"error": "用户无效或请求字段缺失"}, status=403)
            except web.HTTPException:
                raise
            except Exception:
                logging.exception("[LoRA Manager] API operation failed")
                return web.json_response({"error": "操作失败。输入内容已保留，请查看 ComfyUI 后端日志后重试。"}, status=500)
        return wrapped

    async def read_limited(request, limit):
        chunks, size = [], 0
        async for data in request.content.iter_chunked(65536):
            size += len(data)
            if size > limit:
                raise web.HTTPRequestEntityTooLarge(max_size=limit, actual_size=size)
            chunks.append(data)
        return b"".join(chunks)

    @routes.get(PREFIX + "/status")
    @guarded
    async def status(request):
        get_service(request)
        return web.json_response({"ok": True, "version": VERSION, "schema": 1})

    @routes.get(PREFIX + '/identity')
    @guarded
    async def identity(request):
        # Identity discloses local absolute paths, so do not expose it remotely.
        local = local_client(request)
        origin = request.headers.get('Origin')
        if not local or (origin and urlsplit(origin).netloc != request.host):
            raise web.HTTPForbidden(text='身份描述仅供本机同源客户端使用')
        result = current_identity(request)
        return web.json_response(result, headers={'Cache-Control': 'no-store'})

    @routes.get(PREFIX + "/library")
    @guarded
    async def library(request):
        q = request.query
        service = get_service(request)
        result = await asyncio.to_thread(service.library, q.get("scope", "lora"), q.get("category", ""),
            q.get("q", ""), int(q.get("offset", 0)), int(q.get("limit", 48)), q.get("refresh") == "1")
        return web.json_response(result)

    @routes.post(PREFIX + "/{operation:lora|category|preset|preset-read|apply|delete|delete-empty-category|delete-lora-file|sync|relink|previews|folder|organize-preview|organize}")
    @guarded
    async def mutate(request):
        validate_identity(request)
        if request.content_type != "application/json":
            raise Invalid("需要 application/json 请求")
        body = json.loads(await read_limited(request, MAX_JSON))
        service = get_service(request)
        def dispatch():
            validate_identity(request)
            return service.dispatch(request.match_info['operation'], body)
        result = await asyncio.to_thread(dispatch)
        return web.json_response(result)

    @routes.post(PREFIX + "/covers")
    @guarded
    async def upload(request):
        validate_identity(request)
        service = get_service(request)
        data = await read_limited(request, MAX_UPLOAD)
        def save():
            with service.store.lock:
                validate_identity(request)
                return service.upload(data)
        return web.json_response(await asyncio.to_thread(save))

    @routes.get(PREFIX + "/covers/{key:[0-9a-f]{64}\\.png}")
    @guarded
    async def cover(request):
        path = get_service(request).store.root / "covers" / request.match_info["key"]
        if not path.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Content-Type": "image/png", "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=31536000, immutable"})
