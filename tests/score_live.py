"""Compare Chrome overlay transcripts to manual text in playback order."""

import json
import math
import re
import statistics
import sys
import unicodedata
from pathlib import Path


def normalize(text):
    clean = unicodedata.normalize("NFKC", text)
    return "".join(c for c in clean if not c.isspace() and not unicodedata.category(c).startswith("P"))


def distance(ref, hyp):
    costs = list(range(len(hyp) + 1))
    for i, a in enumerate(ref, 1):
        row = [i]
        for j, b in enumerate(hyp, 1):
            row.append(min(row[-1] + 1, costs[j] + 1, costs[j - 1] + (a != b)))
        costs = row
    return costs[-1]


def timings(label, measurements):
    values = sorted(measurements)
    if values:
        print(label, "n", len(values), "min", values[0], "median", statistics.median(values),
              "p95", values[math.ceil(.95 * len(values)) - 1], "max", values[-1])


def score(report, transcripts):
    autoplay = "lines" in report
    rows = report["lines"] if autoplay else report["rows"]
    print("Segments", len(rows), "with translation", sum(bool(r.get("translation")) for r in rows))
    if transcripts:
        ref = normalize("".join(Path(f).read_text(encoding="utf-8-sig") for f in transcripts))
        key = "original" if autoplay else "text"
        hyp = normalize("".join(row[key] for row in rows))
        edits = distance(ref, hyp)
        print("Character error rate", edits, "/", len(ref), f"= {edits / len(ref):.1%}")
    if autoplay:
        print("Playback ended", report["ended"], "player changes", report["events"], "tab captures", report["captures"])
        return
    timings("Recognition (ms)", (int(re.search(r" (\d+) ms", r["status"])[1]) for r in rows))
    timings("From VAD to current line (ms)", (int(re.search(r"cuối đoạn (\d+) ms", r["status"])[1]) for r in rows))
    if len(rows) == len(report["ends"]):
        timings("From reference end to translation (ms)", (r["delayMs"] for r in rows if "delayMs" in r))


if __name__ == "__main__":
    score(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), sys.argv[2:])
