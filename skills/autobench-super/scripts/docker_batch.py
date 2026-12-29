#!/usr/bin/env python3
"""Inspect or release explicitly disposable Docker resources after a batch drains."""

import argparse
import fcntl
import json
import os
import re
import secrets
import stat
import subprocess
from pathlib import Path

KINDS = ("container", "network", "volume", "image")
KEY = "io.penguinharness.disposable"


def batch_lock(root, *, exclusive=False, create=False):
    """Use one private marker in the trusted coordinator's directory, never the task."""
    marker = root / ".docker-batch"
    if create:
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Publish an initialized token atomically, even for simultaneous first trials.
        if not marker.exists():
            temp = root / (".docker-batch-" + secrets.token_hex(8))
            with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
                stream.write(secrets.token_hex(16))
            try:
                os.link(temp, marker)
            except FileExistsError:
                pass
            finally:
                temp.unlink()
    fd = os.open(marker, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd) as stream:
        info = os.fstat(fd)
        if info.st_uid != os.getuid() or not stat.S_ISREG(info.st_mode):
            raise ValueError("Expected a batch marker owned by the coordinator")
        lock = fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH
        try:
            fcntl.flock(fd, lock | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise RuntimeError("Batch is busy. Wait for active work to finish.") from error
        token = stream.read(33)
        if not re.fullmatch("[0-9a-f]{32}", token):
            raise ValueError("Invalid batch marker")
        return os.dup(fd), token


def labels(token):
    # An image's labels can be inherited by a container. Distinguish the kinds.
    return {kind: f"{KEY}={token}-{kind}" for kind in KINDS}


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def inventory(token):
    selected = {kind: [] for kind in KINDS}
    for kind, label in labels(token).items():
        flags = ["--all", "--no-trunc"] if kind in ("image", "container") else []
        if kind == "network":
            flags = ["--no-trunc"]
        listing = docker(kind, "ls", *flags, "--quiet", "--filter", "label=" + label)
        for ident in sorted(set(listing.splitlines())):
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:-]*", ident):
                raise ValueError("Invalid Docker identifier")
            item, = json.loads(docker(kind, "inspect", ident))
            meta = item.get("Config") if kind in ("container", "image") else item
            if (meta.get("Labels") or {}).get(KEY) != label.split("=", 1)[1]:
                raise ValueError("Resource label changed")
            if kind == "container" and item["State"]["Status"] not in ("exited", "dead"):
                raise RuntimeError(f"Batch is still active ({ident})")
            if kind == "image" and len(item.get("RepoTags") or []) > 1:
                raise RuntimeError(f"Preserving a multiply tagged image ({ident})")
            selected[kind].append(ident)
    return selected


def cleanup(token, apply):
    selected = inventory(token)
    if apply:
        for kind, ids in selected.items():
            for ident in ids:
                # No force, no host-wide prune, no removal of unlabelled parent images.
                flags = ["--no-prune"] if kind == "image" else []
                docker(kind, "rm", *flags, ident)
    return selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("labels", "plan", "clean"))
    parser.add_argument("batch", type=Path, help="Trusted batch directory on this host")
    args = parser.parse_args()
    init = args.action == "labels"
    lock, token = batch_lock(args.batch, create=init, exclusive=not init)
    try:
        result = labels(token) if init else cleanup(token, args.action == "clean")
        print(json.dumps({args.action: result}))
    finally:
        os.close(lock)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Docker batch operation stopped: {error}")
