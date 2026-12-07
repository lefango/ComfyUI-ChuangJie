"""Registered-root LoRA organization with a durable, reversible file journal.

Historical workflow aliases are deliberately not maintained. Only current library
records and the move list returned to open clients use the new file names.
"""
from contextlib import contextmanager, nullcontext
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import uuid

from .core import Conflict, Invalid, Missing

LOCK = threading.RLock()
MARKER = '.chuangjie-folder.json'
WEIGHTS = {'.safetensors', '.ckpt', '.pt', '.pth', '.bin'}
TEXT_FILES = {'触发词.txt': 'trigger', '备注.txt': 'notes'}


def component(value):
    if (not isinstance(value, str) or not value or value in ('.', '..')
            or value != value.strip() or value.endswith('.') or len(value) > 128
            or re.search(r'[<>:"/\\|?*\x00-\x1f]', value)
            or value.split('.')[0].upper() in {'CON', 'PRN', 'AUX', 'NUL',
                *(f'COM{i}' for i in range(1, 10)), *(f'LPT{i}' for i in range(1, 10))}):
        raise Invalid('名称不能用作文件夹名，请去掉路径符号、保留名称或首尾空格（最多128字符）')
    return value


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


class Journal:
    def __init__(self, owner):
        self.owner = owner
        self.key = uuid.uuid4().hex
        self.directory = owner.store.root/'migrations'/self.key
        self.directory.mkdir(parents=True)
        self.data = {'id': self.key, 'status': 'applying', 'operations': []}
        self.flush()

    def flush(self):
        temp = self.directory/'journal.tmp'
        with temp.open('w', encoding='utf-8') as stream:
            stream.write(json.dumps(self.data, ensure_ascii=False, indent=2))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, self.directory/'journal.json')
        self._sync_directory(self.directory)

    @staticmethod
    def _sync_directory(path):
        if os.name != 'nt':
            fd = os.open(path, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0))
            try:
                os.fsync(fd)
            finally:
                os.close(fd)

    def _state(self, path):
        self.owner.safe(path)
        if not path.exists():
            return None
        if not path.is_file():
            raise Conflict(f'恢复目标不是普通文件，已保留现场：{path}')
        return digest(path)

    def _atomic_write(self, path, data, expected, temp=None):
        temp = temp or path.with_name('.chuangjie-write-' + uuid.uuid4().hex + '.tmp')
        self.owner.safe(temp)
        created = False
        try:
            with temp.open('xb') as stream:
                created = True
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            if self._state(path) != expected:
                raise Conflict(f'写入前文件已变化，已保留现场：{path}')
            os.replace(temp, path)
            self._sync_directory(path.parent)
        finally:
            if created:
                temp.unlink(missing_ok=True)

    def record(self, operation):
        operation['undone'] = False
        self.data['operations'].append(operation)
        self.flush()  # write intent before touching model files

    def mkdir(self, path):
        self.owner.safe(path)
        if path.is_dir():
            return
        if path.exists():
            raise Conflict(f'目标被文件占用：{path}')
        if not path.parent.is_dir():
            self.mkdir(path.parent)
        self.record({'kind': 'mkdir', 'path': str(path)})
        path.mkdir()

    def move(self, source, target, *, purge=False):
        self.owner.safe(source)
        self.owner.safe(target)
        if source == target:
            return
        if target.exists():
            raise Conflict(f'目标已存在，未覆盖：{target}')
        self.mkdir(target.parent)
        op = {'kind': 'move', 'source': str(source), 'target': str(target), 'purge': purge}
        if purge:
            op['inventory'] = self._inventory(source)
        self.record(op)
        # Operations stay in their original registered root. Do not use shutil.move:
        # a partial cross-device copy must never be mistaken for an atomic rename.
        os.rename(source, target)

    def write(self, path, data, *, expected=...):
        before = self._state(path)
        if expected is not ... and before != expected:
            raise Conflict(f'文档在同步前已变化，未覆盖：{path}')
        after = hashlib.sha256(data).hexdigest() if data is not None else None
        if before == after:
            return
        backup = None
        if before is not None:
            backup = str(len(self.data['operations'])) + '.bak'
            original = path.read_bytes()
            if hashlib.sha256(original).hexdigest() != before:
                raise Conflict(f'备份前文件已变化，已保留现场：{path}')
            with (self.directory/backup).open('xb') as stream:
                stream.write(original)
                stream.flush()
                os.fsync(stream.fileno())
        self.mkdir(path.parent)
        temp = path.with_name('.chuangjie-write-' + uuid.uuid4().hex + '.tmp')
        self.record({'kind': 'write', 'path': str(path), 'backup': backup,
                     'before': before, 'after': after, 'temp': str(temp)})
        if data is None:
            if self._state(path) != before:
                raise Conflict(f'删除前文件已变化，已保留现场：{path}')
            path.unlink()
            self._sync_directory(path.parent)
        else:
            self._atomic_write(path, data, before, temp)

    def finish(self, status):
        if status == 'committed':
            for op in self.data['operations']:
                if not op.get('purge'):
                    continue
                target = Path(op['target'])
                self.owner.safe(target)
                if target.exists():
                    current = self._inventory(target)
                    expected = op.get('inventory')
                    if not isinstance(expected, dict) or any(expected.get(k) != v for k, v in current.items()):
                        raise Conflict(f'待删除文件已被外部修改，已保留现场：{target}')
                if target.is_dir():
                    for child in target.rglob('*'):
                        self.owner.safe(child)
                    shutil.rmtree(target)
                elif target.exists():
                    target.unlink()
        self.data['status'] = status
        self.flush()

    def _inventory(self, path):
        result = {}
        paths = [path, *path.rglob('*')] if path.is_dir() else [path]
        for item in paths:
            self.owner.safe(item)
            stat = item.stat()
            key = '.' if item == path else item.relative_to(path).as_posix()
            result[key] = [stat.st_dev, stat.st_ino, 'dir' if item.is_dir() else 'file']
            if not item.is_dir():
                if not item.is_file():
                    raise Conflict(f'目录包含不支持的文件，未删除：{item}')
                result[key] += [stat.st_size, stat.st_mtime_ns]
        return result

    def rollback(self):
        for op in reversed(self.data['operations']):
            if op.get('undone'):
                continue
            if op['kind'] == 'move':
                source, target = Path(op['source']), Path(op['target'])
                self.owner.safe(source)
                self.owner.safe(target)
                if target.exists() and not source.exists():
                    os.rename(target, source)
                elif source.exists() and target.exists():
                    raise Conflict('恢复时原位置与目标均存在，请保留现场并检查迁移日志')
                elif not source.exists():
                    raise Conflict('恢复时原位置与目标均缺失，请保留现场并检查迁移日志')
            elif op['kind'] == 'write':
                path = Path(op['path'])
                if 'before' not in op or 'after' not in op:
                    raise Conflict('旧迁移日志缺少写入摘要，已保留现场，请人工核对')
                current = self._state(path)
                if current not in (op['before'], op['after']):
                    raise Conflict(f'恢复时文件已被外部修改，已保留现场：{path}')
                if op.get('temp'):
                    temp = Path(op['temp'])
                    pending = self._state(temp)
                    if pending is not None:
                        if pending != op['after']:
                            raise Conflict(f'写入临时文件内容不完整或已变化，已保留现场：{temp}')
                        temp.unlink()
                if current != op['before']:
                    if op['before'] is not None:
                        original = (self.directory/op['backup']).read_bytes()
                        if hashlib.sha256(original).hexdigest() != op['before']:
                            raise Conflict('迁移备份校验失败，已保留现场')
                        self._atomic_write(path, original, current)
                    else:
                        path.unlink()
                        self._sync_directory(path.parent)
            elif op['kind'] == 'mkdir':
                path = Path(op['path'])
                self.owner.safe(path)
                if path.is_dir():
                    path.rmdir()  # never recursively delete a model directory
            else:
                raise Conflict('迁移日志含未知操作，已保留现场')
            op['undone'] = True
            try:
                self.flush()
            except BaseException:
                op['undone'] = False
                raise
        self.finish('rolled-back')


class Filesystem:
    def __init__(self, store, catalog, idle_check):
        self.store, self.catalog, self.idle_check = store, catalog, idle_check
        self.plans = {}

    def roots(self):
        roots = list(dict.fromkeys(Path(p).resolve() for p in self.catalog.paths.get_folder_paths('loras')))
        if not roots:
            raise Invalid('未配置 LoRA 根目录')
        if any(a != b and a.is_relative_to(b) for a in roots for b in roots):
            raise Invalid('LoRA 根目录存在嵌套，请将重叠配置分开后再整理')
        return roots

    def physical(self, file):
        paths = [root/file for root in self.roots() if (root/file).is_file()]
        if len(paths) > 1:
            raise Conflict(f'多个 LoRA 根目录存在相同相对路径，请先处理重复文件：{file}')
        return paths

    def companions(self, source):
        """Only move companions with one unambiguous sibling weight owner."""
        weights = [p for p in source.parent.iterdir() if p.suffix.lower() in WEIGHTS and p.is_file()]
        selected, ambiguous = [], []
        for path in source.parent.iterdir():
            if not path.is_file() or path.suffix.lower() not in {'.png','.jpg','.jpeg','.webp','.json','.txt'}:
                continue
            owners = [p for p in weights if path.name.startswith(p.stem+'.') or path.name.startswith(p.name+'.')]
            if source in owners:
                (selected if len(owners) == 1 else ambiguous).append(path)
            elif not owners and path.name in TEXT_FILES:
                ambiguous.append(path)
        return sorted(selected), sorted(ambiguous)

    def safe(self, path):
        path = Path(path).absolute()
        roots = self.roots()
        root = next((r for r in sorted(roots, key=lambda r: len(r.parts), reverse=True)
                     if path.is_relative_to(r)), None)
        if root is None:
            raise Invalid('文件操作超出已注册 LoRA 根目录')
        cursor = path
        while cursor != root:
            if cursor.is_symlink() or (hasattr(cursor, 'is_junction') and cursor.is_junction()):
                raise Invalid('不移动符号链接或目录联接，请使用真实 LoRA 目录')
            cursor = cursor.parent
        if not path.resolve().is_relative_to(root):
            raise Invalid('文件路径超出 LoRA 根目录')
        if len(str(path)) > 240:
            raise Invalid('目标路径过长，请缩短分类或模型显示名称')
        return root

    def category_parts(self, ident, categories):
        lookup = {c['id']: c for c in categories if c['scope'] == 'lora'}
        parts, seen = [], set()
        while ident:
            if ident in seen or ident not in lookup:
                raise Invalid('分类层级不存在或形成循环，请刷新资料')
            seen.add(ident)
            item = lookup[ident]
            parts.insert(0, component(item['name']))
            ident = item['parent']
        return parts

    def target(self, record, categories):
        self.physical(record['file'])
        source = self.catalog.resolve(record['file']).absolute()
        root = self.safe(source)
        ids = record.get('categories', [])
        parts = self.category_parts(ids[0], categories) if ids else ['未分类']
        target = root.joinpath(*parts, component(record['name']), source.name)
        self.safe(target)
        return source, target, root

    def marker(self, directory):
        path = directory/MARKER
        self.safe(path)
        if not path.exists():
            return None
        try:
            value = json.loads(path.read_text(encoding='utf-8'))
            if isinstance(value, dict):
                return value
        except (ValueError, OSError):
            pass
        raise Conflict(f'目录标记损坏，未改动：{directory}')

    def mark(self, tx, directory, kind, ident, cover):
        old = self.marker(directory)
        if old and kind == 'category' and old.get('kind') == kind:
            # The system uncategorized bucket shares its physical directory with
            # a user category of that name. Its cover belongs to the user category.
            if ident == '__uncategorized' and directory.name == '未分类':
                return
            if old.get('id') in ('__uncategorized', '__released'):
                old = dict(old, id=ident)
        if old and (old.get('kind'), old.get('id')) != (kind, ident):
            raise Conflict(f'文件夹已被其他分类或模型使用：{directory}')
        path = directory/'cover.png'
        previous = old.get('cover') if old else None
        if path.exists() and (cover != previous or not old):
            if not previous or digest(path) != previous:
                raise Conflict(f'已有独立封面，未覆盖：{path}')
        if cover:
            self.store._cover(cover)
            data = (self.store.root/'covers'/cover).read_bytes()
            # Only overwrite a file written by this plugin, or identical content.
            if path.exists() and digest(path) != hashlib.sha256(data).hexdigest():
                if not previous or digest(path) != previous:
                    raise Conflict(f'封面已被外部修改，未覆盖：{path}')
            tx.write(path, data)
            cover_hash = hashlib.sha256(data).hexdigest()
        else:
            if previous and path.exists():
                if digest(path) != previous:
                    raise Conflict(f'封面已被外部修改，未移除：{path}')
                tx.write(path, None)
            cover_hash = None
        tx.write(directory/MARKER, json.dumps(dict(old or {}, kind=kind, id=ident,
            cover=cover_hash), ensure_ascii=False).encode('utf-8'))

    def text_plan(self, directory, record, marker, companions=None):
        owned = (marker or {}).get('texts', {})
        if not isinstance(owned, dict):
            raise Conflict(f'文档同步标记损坏，未改动：{directory}')
        result = []
        for name, field in TEXT_FILES.items():
            path = directory/name
            self.safe(path)
            existing = (companions or {}).get(name, path)
            self.safe(existing)
            if existing.exists() and not existing.is_file():
                raise Conflict(f'文档位置被其他项目占用：{existing}')
            data = record.get(field, '').encode('utf-8')
            wanted = hashlib.sha256(data).hexdigest()
            current = digest(existing) if existing.exists() else None
            if current is not None and current != wanted and current != owned.get(name):
                raise Conflict(f'已有独立或外部修改的文档，未覆盖：{existing}')
            result.append((path, data, current, wanted))
        return result

    def sync_texts(self, tx, directory, record):
        marker = self.marker(directory)
        plan = self.text_plan(directory, record, marker)
        for path, data, current, _ in plan:
            tx.write(path, data, expected=current)
        tx.write(directory/MARKER, json.dumps(dict(marker, texts={
            path.name: wanted for path, _, _, wanted in plan}), ensure_ascii=False).encode('utf-8'))

    def ensure_categories(self, tx, root, categories, ident=None):
        path = root
        lookup = {c['id']: c for c in categories if c['scope'] == 'lora'}
        chain = []
        while ident:
            c = lookup[ident]
            chain.insert(0, c)
            ident = c['parent']
        if not chain:
            chain = [{'name': '未分类', 'id': '__uncategorized', 'cover': None}]
        for cat in chain:
            path /= component(cat['name'])
            tx.mkdir(path)
            self.mark(tx, path, 'category', cat['id'], cat.get('cover'))

    def recover(self):
        with self.store.lock:
            return self._recover_locked()

    def _recover_locked(self):
        directory = self.store.root/'migrations'
        for path in directory.glob('*/journal.json'):
            data = json.loads(path.read_text(encoding='utf-8'))
            if data['status'] != 'applying':
                continue
            with self.store.connect() as db:
                committed = db.execute("SELECT 1 FROM records WHERE kind='filesystem-commit' AND id=?",
                                       (data['id'],)).fetchone()
            tx = object.__new__(Journal)
            tx.owner, tx.key, tx.directory, tx.data = self, data['id'], path.parent, data
            if committed:
                tx.finish('committed')
            else:
                tx.rollback()
        self.catalog.refresh()

    def recover_pending(self):
        with LOCK, getattr(self, 'queue_lock', nullcontext()), self.store.lock:
            pending = any(json.loads(p.read_text(encoding='utf-8')).get('status') == 'applying'
                          for p in (self.store.root/'migrations').glob('*/journal.json'))
            if pending:
                if not self.idle_check():
                    raise Conflict('有待恢复的文件整理，请在生成队列空闲后刷新')
                self.recover()

    @contextmanager
    def transaction(self):
        with LOCK, getattr(self, 'queue_lock', nullcontext()), self.store.lock:
            if not self.idle_check():
                raise Conflict('正在生成或队列尚未清空，请在空闲后整理或移动 LoRA')
            self.roots()
            self.recover()
            tx = Journal(self)
            try:
                with self.store.connect() as db:
                    yield tx, db
                    db.execute("INSERT INTO records VALUES ('filesystem-commit',?,1,'{}')", (tx.key,))
            except BaseException:
                tx.rollback()
                self.catalog.refresh()
                raise
            else:
                tx.finish('committed')
                self.catalog.refresh()

    def rekey(self, db, old, new):
        if old == new:
            return
        if db.execute("SELECT 1 FROM records WHERE kind='lora' AND id=?", (new,)).fetchone():
            raise Conflict(f'新路径已有独立资料，未合并：{new}')
        row = db.execute("SELECT body FROM records WHERE kind='lora' AND id=?", (old,)).fetchone()
        if row:
            body = json.loads(row[0])
            body['file'] = new
            db.execute("UPDATE records SET id=?,body=? WHERE kind='lora' AND id=?",
                       (new, json.dumps(body, ensure_ascii=False), old))

    def move_model(self, tx, db, record, categories):
        source, target, root = self.target(record, categories)
        new = target.relative_to(root).as_posix()
        if new != record['file'] and new in self.catalog.scan(True):
            raise Conflict(f'其他 LoRA 根已存在相同相对路径，未移动：{new}')
        ids = record.get('categories', [])
        self.ensure_categories(tx, root, categories, ids[0] if ids else None)
        owned = self.marker(source.parent)
        dedicated = owned and owned.get('kind') == 'lora' and owned.get('id') == source.name
        if source.parent != target.parent:
            if target.parent.exists():
                raise Conflict(f'模型文件夹已存在，未覆盖：{target.parent}')
            if dedicated:
                if any(p != source and p.suffix.lower() in WEIGHTS for p in source.parent.iterdir()):
                    raise Conflict('模型独立文件夹中存在其他权重，请先分开整理')
                for path in source.parent.rglob('*'):
                    self.safe(path)
                tx.move(source.parent, target.parent)
            else:
                tx.mkdir(target.parent)
                for sidecar in self.companions(source)[0]:
                    tx.move(sidecar, target.parent/sidecar.name)
                tx.move(source, target)
        elif not dedicated:
            # Never claim an existing category directory as a single-model folder.
            if owned or any(p != source and p.suffix.lower() in WEIGHTS for p in source.parent.iterdir()):
                raise Conflict('目标目录不是独立模型目录，请调整显示名称')
        self.mark(tx, target.parent, 'lora', source.name, record.get('cover'))
        self.sync_texts(tx, target.parent, record)
        self.rekey(db, record['file'], new)
        return {'old_file': record['file'], 'file': new}

    def save_lora(self, body):
        with self.transaction() as (tx, db):
            # Validate the complete record and revision before touching any files.
            saved = self.store.save_lora(body)
            move = self.move_model(tx, db, saved, self.store.list('category'))
            result = self.store.get('lora', move['file'])
        return dict(result, old_file=move['old_file'], moves=[move] if move['old_file'] != move['file'] else [])

    def save_category(self, body):
        with self.transaction() as (tx, db):
            before = self.store.list('category')
            old = next((c for c in before if c['id'] == body.get('id')), None)
            saved = self.store.save_category(body)
            after = self.store.list('category')
            # Physical siblings must be unique even for older shared clients.
            if any(c['id'] != saved['id'] and c['scope'] == 'lora' and
                   c['parent'] == saved['parent'] and c['name'].casefold() == saved['name'].casefold()
                   for c in after):
                raise Conflict('同一目录已存在同名分类（不区分大小写）')
            new_parts = self.category_parts(saved['id'], after)
            moves = []
            names = self.catalog.scan(True)
            for root in self.roots():
                target = root.joinpath(*new_parts)
                source = root.joinpath(*self.category_parts(old['id'], before)) if old else None
                if source and source != target and source.is_dir():
                    if old['name'] == '未分类' and old['parent'] is None:
                        raise Conflict('该目录与系统未分类共用，请先把模型分到其他分类后再重命名')
                    marker = self.marker(source)
                    if not marker or marker.get('kind') != 'category' or marker.get('id') != saved['id']:
                        raise Conflict(f'原分类目录尚未托管，请先整理本地文件：{source}')
                    if target.exists():
                        raise Conflict(f'目标分类目录已存在，未合并：{target}')
                    old_prefix = source.relative_to(root).as_posix() + '/'
                    new_prefix = target.relative_to(root).as_posix() + '/'
                    for path in source.rglob('*'):
                        self.safe(path)
                    root_moves = []
                    for name in names:
                        if name.startswith(old_prefix):
                            self.physical(name)
                            resolved = self.catalog.resolve(name).absolute()
                            if self.safe(resolved) == root:
                                new = new_prefix + name[len(old_prefix):]
                                if new in names:
                                    raise Conflict(f'其他 LoRA 根已存在相同相对路径：{new}')
                                self.rekey(db, name, new)
                                root_moves.append({'old_file': name, 'file': new})
                    tx.move(source, target)
                    moves.extend(root_moves)
                if root == self.roots()[0] or target.exists():
                    self.ensure_categories(tx, root, after, saved['id'])
        return dict(saved, moves=moves)

    def delete_category(self, body):
        category = self.store.get('category', body.get('id'))
        if category['scope'] != 'lora':
            self.store.delete('category', body.get('id'), body.get('revision'))
            return {'ok': True}
        with self.transaction() as (tx, db):
            before = self.store.list('category')
            self.store.delete('category', body.get('id'), body.get('revision'))
            remaining = {c['id'] for c in self.store.list('category')}
            for cat in before:
                if cat['scope'] != 'lora' or cat['id'] in remaining:
                    continue
                for root in self.roots():
                    directory = root.joinpath(*self.category_parts(cat['id'], before))
                    marker = self.marker(directory)
                    if marker and marker.get('kind') == 'category' and marker.get('id') == cat['id']:
                        # Retain models and covers; permit a new category to adopt
                        # the released directory and its known plugin-owned cover.
                        tx.write(directory/MARKER, json.dumps(dict(marker, id='__released')).encode())
        return {'ok': True}

    def stage_deletion(self, tx, path):
        target = path.with_name('.chuangjie-deleted-' + uuid.uuid4().hex)
        tx.move(path, target, purge=True)

    def delete_empty_category(self, body):
        with self.transaction() as (tx, db):
            cats = self.store._list(db, 'category')
            cat = self.store._get(db, 'category', body.get('id'))
            if cat['scope'] != 'lora':
                raise Invalid('只能删除 LoRA 分类')
            if type(body.get('revision')) is not int or body['revision'] != cat['revision']:
                raise Conflict('分类已变化，请刷新后重试')
            if any(c['parent'] == cat['id'] for c in cats) or any(cat['id'] in r['categories'] for r in self.store._list(db, 'lora')):
                raise Conflict('分类包含 LoRA 或子分类，请先移出后再删除')
            if cat['parent'] is None and cat['name'] == '未分类':
                raise Conflict('分类目录与系统未分类共用，不能删除')
            directories = []
            for root in self.roots():
                directory = root.joinpath(*self.category_parts(cat['id'], cats))
                self.safe(directory)
                if not directory.exists():
                    continue
                if not directory.is_dir():
                    raise Conflict('分类位置不是目录，未删除')
                marker = self.marker(directory)
                if not marker or (marker.get('kind'), marker.get('id')) != ('category', cat['id']):
                    raise Conflict('分类目录未托管或属于其他分类，未删除')
                for item in directory.iterdir():
                    self.safe(item)
                    if item.name == MARKER and item.is_file():
                        continue
                    if item.name == 'cover.png' and item.is_file() and marker.get('cover') and digest(item) == marker['cover']:
                        continue
                    raise Conflict('分类目录包含其他文件或子目录，请先移出后再删除')
                directories.append(directory)
            for directory in directories:
                self.stage_deletion(tx, directory)
            db.execute("DELETE FROM records WHERE kind='category' AND id=?", (cat['id'],))
        return {'ok': True}

    def delete_lora_file(self, body):
        from .core import filename
        file = filename(body.get('file'))
        with self.transaction() as (tx, db):
            row = db.execute("SELECT revision FROM records WHERE kind='lora' AND id=?", (file,)).fetchone()
            if type(body.get('revision')) is not int or body['revision'] != (row[0] if row else 0):
                raise Conflict('LoRA 资料已变化，请刷新后重试')
            paths = self.physical(file)
            if not paths:
                raise Missing('LoRA 文件不存在，请刷新资料')
            source = paths[0].absolute()
            root = self.safe(source)
            marker = self.marker(source.parent) if source.parent != root else None
            owned = marker and (marker.get('kind'), marker.get('id')) == ('lora', source.name)
            target = source
            if owned:
                for path in source.parent.rglob('*'):
                    self.safe(path)
                    if path != source and path.is_file() and path.suffix.lower() in WEIGHTS:
                        raise Conflict('模型目录包含其他权重，请先分开后再删除')
                target = source.parent
            self.stage_deletion(tx, target)
            db.execute("DELETE FROM records WHERE kind='lora' AND id=?", (file,))
        return {'ok': True, 'deleted_file': file}

    def snapshot(self):
        categories = self.store.list('category')
        records = {r['file']: r for r in self.store.list('lora')}
        names = self.catalog.refresh()
        items, signature = [], []
        targets = set()
        for file in sorted(names):
            record = records.get(file, {'file': file, 'name': Path(file).stem,
                                       'categories': [], 'cover': None, 'revision': 0})
            row = {'file': file, 'target': '', 'status': 'ready'}
            try:
                source, target, root = self.target(record, categories)
                row.update(source=str(source), target=str(target))
                marker = self.marker(source.parent)
                dedicated = marker and marker.get('kind') == 'lora' and marker.get('id') == source.name
                companions, ambiguous = self.companions(source)
                actual = sorted(source.parent.rglob('*')) if dedicated else [source, *companions]
                for path in actual:
                    self.safe(path)
                row['companions'] = [str(p) for p in actual if p != source]
                row['preserved'] = [str(p) for p in ambiguous] if not dedicated else []
                tree = [[str(p), p.is_dir(), p.stat().st_size, p.stat().st_mtime_ns, p.stat().st_ctime_ns]
                        for p in actual]
                key = str(target.parent).casefold()
                if key in targets:
                    raise Conflict('多个 LoRA 将使用同一个模型文件夹，请先调整显示名称')
                targets.add(key)
                if target.parent.exists() and target.parent != source.parent:
                    raise Conflict('目标模型文件夹已存在')
                text_plan = self.text_plan(source.parent if dedicated else target.parent, record,
                                           marker if dedicated or source == target else None,
                                           {p.name: p for p in companions} if not dedicated and source != target else None)
                row['text_updates'] = [str(target.parent/path.name)
                                       for path, _, current, wanted in text_plan if current != wanted]
                stat = source.stat()
                signature.append([file, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns,
                                  record, str(target), tree,
                                  [[str(path), current, wanted] for path, _, current, wanted in text_plan]])
                if source == target and not row['text_updates']:
                    row['status'] = 'unchanged'
            except (Invalid, Conflict, Missing, OSError) as exc:
                row.update(status='blocked', error=str(exc))
            items.append(row)
        token = hashlib.sha256(json.dumps([categories, signature, items], sort_keys=True,
            ensure_ascii=False).encode()).hexdigest()
        return items, token

    def preview(self):
        with LOCK, getattr(self, 'queue_lock', nullcontext()), self.store.lock:
            if not self.idle_check():
                raise Conflict('正在生成或队列尚未清空，请在空闲后整理 LoRA')
            self.recover()
            items, token = self.snapshot()
            if any(i['status'] == 'blocked' for i in items):
                token = None
            return {'items': items, 'token': token}

    def organize(self, body):
        token = body.get('token')
        if not isinstance(token, str) or len(token) != 64:
            raise Invalid('请先预览本地文件整理计划')
        with self.transaction() as (tx, db):
            items, current = self.snapshot()
            if token != current or any(i['status'] == 'blocked' for i in items):
                raise Conflict('预览后文件或资料已变化，请重新预览')
            categories = self.store.list('category')
            moves = []
            for row in items:
                file = row['file']
                existing = db.execute("SELECT 1 FROM records WHERE kind='lora' AND id=?", (file,)).fetchone()
                record = self.store.get('lora', file) if existing else self.store.save_lora({
                    'file': file, 'name': Path(file).stem, 'revision': 0})
                move = self.move_model(tx, db, record, categories)
                if move['old_file'] != move['file']:
                    moves.append(move)
        return {'moves': moves, 'count': len(items),
                'text_count': sum(len(row['text_updates']) for row in items)}

    def folder(self, body):
        path = self.catalog.resolve(body.get('file')).absolute().parent
        self.safe(path)
        if sys.platform == 'win32':
            os.startfile(str(path))
        else:
            subprocess.Popen(['open' if sys.platform == 'darwin' else 'xdg-open', str(path)],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {'path': str(path), 'opened': True}
