"""Make a labelling aid: frames from a clip at the times you give, tiled into one JPEG with the second printed on each.

  python contact_sheet.py clip.mp4 sheet.jpg 3 10 17 24 31 38

Needs opencv-python. Local only; the clip is never uploaded anywhere. Use it to read off `atS` while labelling, and to pick
evidence frames for the demo.
"""
import sys

import cv2
import numpy as np


def main(video: str, out: str, times: list[float], cols: int = 4, w: int = 320) -> None:
    v = cv2.VideoCapture(video)
    tiles = []
    for t in times:
        v.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, f = v.read()
        if not ok:
            continue
        f = cv2.resize(f, (w, int(w * f.shape[0] / f.shape[1])))
        cv2.putText(f, f"{t:g}s", (8, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (0, 255, 255), 2)
        tiles.append(f)
    if not tiles:
        raise SystemExit("no frames could be read")
    h = min(t.shape[0] for t in tiles)
    tiles = [t[:h] for t in tiles]
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(out, np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]))


if __name__ == "__main__":
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3:]])
