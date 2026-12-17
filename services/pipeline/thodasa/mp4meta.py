"""Read an MP4's duration from its 'mvhd' box without ffmpeg.

Used by CostGuard so the duration cap is enforced from the file itself, not from a number
the browser claims. Works on a byte window: the first 256 KB, or the last 256 KB when the
'moov' box sits at the end of the file.
"""
from __future__ import annotations

import struct

WINDOW = 256 * 1024


class Mp4Error(ValueError):
    pass


def _boxes(buf: bytes, start: int = 0, end: int | None = None):
    end = len(buf) if end is None else end
    pos = start
    while pos + 8 <= end:
        size, kind = struct.unpack(">I4s", buf[pos:pos + 8])
        header = 8
        if size == 1:
            if pos + 16 > end:
                return
            size = struct.unpack(">Q", buf[pos + 8:pos + 16])[0]
            header = 16
        elif size == 0:
            size = end - pos
        if size < header:
            return
        yield kind.decode("latin-1"), pos + header, min(pos + size, end)
        pos += size


def duration_seconds(buf: bytes) -> float | None:
    """Return duration in seconds, or None if no complete 'moov/mvhd' is inside `buf`."""
    for kind, body, end in _boxes(buf):
        if kind != "moov":
            continue
        for k2, b2, _e2 in _boxes(buf, body, end):
            if k2 != "mvhd":
                continue
            version = buf[b2]
            if version == 1:
                timescale, duration = struct.unpack(">IQ", buf[b2 + 20:b2 + 32])
            else:
                timescale, duration = struct.unpack(">II", buf[b2 + 12:b2 + 20])
            if timescale == 0:
                raise Mp4Error("mvhd timescale is 0")
            return duration / timescale
    return None


def duration_from_ranges(head: bytes, tail: bytes | None = None) -> float:
    d = duration_seconds(head)
    if d is None and tail is not None:
        # a tail window can start mid-box; scan for the 'moov' marker and parse from 4 bytes before it
        i = tail.find(b"moov")
        if i >= 4:
            d = duration_seconds(tail[i - 4:])
    if d is None:
        raise Mp4Error("could not find a duration in this file; send it to the manual path")
    return d


def make_mvhd_box(timescale: int, duration: int, version: int = 0) -> bytes:
    """Build a minimal 'moov/mvhd' for tests."""
    if version == 1:
        body = bytes([1, 0, 0, 0]) + struct.pack(">QQ", 0, 0) + struct.pack(">IQ", timescale, duration) + b"\0" * 80
    else:
        body = bytes([0, 0, 0, 0]) + struct.pack(">II", 0, 0) + struct.pack(">II", timescale, duration) + b"\0" * 80
    mvhd = struct.pack(">I4s", 8 + len(body), b"mvhd") + body
    return struct.pack(">I4s", 8 + len(mvhd), b"moov") + mvhd
