#!/usr/bin/python3 -I
"""Installed root-owned. The only caller input is a tenant UUID on stdin."""
import base64
import ctypes
import os
from pathlib import Path
import pwd
import select
import signal
import stat
import sys
import uuid

ROOT = "/opt/northstar/workflow-guest"
libc = ctypes.CDLL(None, use_errno=True)


def checked(result, operation):
    if result < 0:
        raise OSError(ctypes.get_errno(), operation)


def account(tenant):
    # All 128 bits fit in a Linux login name. Enumerate the local account file:
    # two names for one uid would silently collapse the tenant boundary.
    name = "nswf-" + base64.b32encode(tenant.bytes).decode().lower().rstrip("=")
    entry = pwd.getpwnam(name)
    uid = entry.pw_uid
    if not (60000 <= uid < 65000 and entry.pw_gid == uid
            and uid != int(os.environ["SUDO_UID"])
            and [p.pw_name for p in pwd.getpwall() if p.pw_uid == uid] == [name]):
        raise ValueError("guest account unavailable")
    return uid


def trusted_type(path, *allowed):
    info = path.lstat()
    kind = stat.S_IFMT(info.st_mode)
    if info.st_uid != 0 or info.st_mode & 0o022 or kind not in allowed:
        raise PermissionError(f"unsafe workflow guest runtime: {path}")
    return kind


def verify_runtime():
    root = Path(ROOT)
    # Check from the top down so a guest cannot replace an inspected path.
    for directory in (*reversed(root.parents), root):
        trusted_type(directory, stat.S_IFDIR)
    for name in ("loader", "node", "guard.so", "worker.mjs"):
        trusted_type(root / name, stat.S_IFREG)
    directories = [root]
    while directories:
        for path in directories.pop().iterdir():
            if trusted_type(path, stat.S_IFREG, stat.S_IFDIR) == stat.S_IFDIR:
                directories.append(path)


def enter(uid):
    # The namespace init dies with all descendants when the monitor kills it.
    keyutils = ctypes.CDLL("libkeyutils.so.1", use_errno=True)
    checked(keyutils.keyctl_join_session_keyring(None), "join fresh session keyring")
    checked(libc.mount(None, b"/", None, (1 << 18) | 16384, None), "make mounts private")  # MS_PRIVATE | MS_REC
    os.chroot(ROOT)
    os.chdir("/")
    checked(libc.mount(b"proc", b"/proc", b"proc", 2 | 4 | 8, b"hidepid=2"), "mount private proc")
    os.dup2(1, 0)  # stdout and stderr are /dev/null; fd 3 is the sole IPC socket
    os.setgroups([])
    os.setresgid(uid, uid, uid)
    os.setresuid(uid, uid, uid)
    checked(libc.prctl(38, 1, 0, 0, 0), "set no-new-privileges")  # PR_SET_NO_NEW_PRIVS
    os.execve("/loader", ["/loader", "--preload", "/guard.so", "/node",
              "--max-old-space-size=32", "--stack-size=2048", "/worker.mjs"], {})


def main():
    if len(sys.argv) != 1 or os.geteuid() != 0:
        return 1
    signal.alarm(5)
    raw = sys.stdin.buffer.readline(38)
    tenant = uuid.UUID(raw[:-1].decode("ascii"))
    if raw != (str(tenant) + "\n").encode():
        return 1
    uid = account(tenant)
    verify_runtime()
    # sudo may add its own descriptors. Do not carry any into the guest.
    os.closerange(4, os.sysconf("SC_OPEN_MAX"))
    os.unshare(os.CLONE_NEWNS | os.CLONE_NEWNET | os.CLONE_NEWPID | os.CLONE_NEWIPC)
    pid = os.fork()
    if pid == 0:
        try:
            enter(uid)
        except OSError as failure:
            os.write(2, f"workflow sandbox setup failed: {failure}\n".encode())
        os._exit(1)
    signal.alarm(0)
    os.close(3)
    ended = os.pidfd_open(pid)
    try:
        # stdin is the supervisor's lifetime pipe. EOF (including parent death)
        # orders a kill even if the guest never reads IPC or returns to Node.
        poll = select.poll()
        poll.register(0, select.POLLIN)
        poll.register(ended, select.POLLIN)
        events = poll.poll(10000)
        if any(fd == ended for fd, _ in events):
            return os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    finally:
        try:
            signal.pidfd_send_signal(ended, signal.SIGKILL)
        except ProcessLookupError:
            pass
        try:
            os.waitpid(pid, 0)
        except ChildProcessError:
            pass
    return 1


if __name__ == "__main__":
    sys.exit(main())
