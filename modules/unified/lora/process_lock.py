"""Reentrant per-path OS locks. Never unlink a lock file (including on exit)."""
import errno
import os
from pathlib import Path
import threading
import time

_registry = {}
_registry_guard = threading.Lock()


class FileLock:
    def __new__(cls, path, timeout=15):
        key = os.path.normcase(str(Path(path).resolve()))
        with _registry_guard:
            if key not in _registry:
                value = super().__new__(cls)
                value.path, value.timeout = Path(key), timeout
                value._mutex, value._depth, value._stream = threading.RLock(), 0, None
                _registry[key] = value
            return _registry[key]

    def acquire(self, timeout=None):
        timeout = self.timeout if timeout is None else timeout
        deadline = time.monotonic() + timeout
        if not self._mutex.acquire(timeout=max(0, timeout)):
            raise TimeoutError('资料库正被其他进程使用，请保留草稿后重试')
        try:
            if self._depth == 0:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                stream = self.path.open('a+b')
                try:
                    if os.fstat(stream.fileno()).st_size == 0:
                        stream.write(b'\0')
                        stream.flush()
                    while True:
                        try:
                            stream.seek(0)
                            if os.name == 'nt':
                                import msvcrt
                                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
                            else:
                                import fcntl
                                fcntl.lockf(stream, fcntl.LOCK_EX | fcntl.LOCK_NB, 1, 0)
                            break
                        except OSError as exc:
                            if exc.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                                raise
                            if time.monotonic() >= deadline:
                                raise TimeoutError('资料库正被其他进程使用，请保留草稿后重试') from exc
                            time.sleep(.025)
                    self._stream = stream
                except BaseException:
                    stream.close()
                    raise
            self._depth += 1
            return self
        except BaseException:
            self._mutex.release()
            raise

    def release(self):
        try:
            self._depth -= 1
            if self._depth == 0:
                stream, self._stream = self._stream, None
                try:
                    stream.seek(0)
                    if os.name == 'nt':
                        import msvcrt
                        msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
                    else:
                        import fcntl
                        fcntl.lockf(stream, fcntl.LOCK_UN, 1, 0)
                finally:
                    stream.close()
        finally:
            self._mutex.release()

    def __enter__(self):
        return self.acquire()

    def __exit__(self, *args):
        self.release()
