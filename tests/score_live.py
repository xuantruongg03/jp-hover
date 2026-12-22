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
        timed = [row for row in rows if "translatedAt" in row and "start" in row and "end" in row]
        if timed:
            timings("From cue onset to translation (ms)", (round(1000 * (r["translatedAt"] - r["start"])) for r in timed))
            print("Translated before cue end and within 1 second",
                  sum(0 <= r["translatedAt"] - r["start"] < 1 and r["translatedAt"] < r["end"] for r in timed),
                  "of", len(rows))
        print("Playback ended", report["ended"], "player changes", report["events"], "tab captures", report["captures"])
        return
    timings("Recognition (ms)", (int(re.search(r" (\d+) ms", r["status"])[1]) for r in rows))
    timings("From VAD to current line (ms)", (int(re.search(r"cuối đoạn (\d+) ms", r["status"])[1]) for r in rows))
    timings("From VAD to final translation (ms)", (
        int(re.search(r"cuối đoạn (\d+) ms", r["status"])[1]) for r in rows if r.get("translation")))
    if len(rows) == len(report["ends"]):
        timings("From reference end to translation (ms)", (r["delayMs"] for r in rows if "delayMs" in r))


def score_playlist(paths):
    """Score every file even when an earlier cue misses the deadline."""
    total = on_time = translated = first_ok = 0
    for path in paths:
        report = json.loads(Path(path).read_text(encoding="utf-8"))
        rows = report["lines"]
        times = []
        ref = report.get("referenceOnsetMs")
        for i, row in enumerate(rows):
            total += 1
            if not row.get("translation") or row.get("translatedAt") is None:
                continue
            translated += 1
            start = row["start"] * 1000
            origin = ref if i == 0 and ref is not None else start
            lag = row["translatedAt"] * 1000 - origin
            ok = (abs(start - origin) < 500 and 0 <= lag < 1000
                  and row["translatedAt"] < row["end"])
            on_time += ok
            if i == 0:
                first_ok += ok
            times.append((i, round(lag), ok))
        first = times[0][1] if times and times[0][0] == 0 else "missing"
        print(Path(path).name, "opening", first, "ms", "(reference)" if ref is not None else "(detected)",
              "in time", sum(t[2] for t in times), "/", len(rows))
    print("Opening in time", first_ok, "/", len(paths), "translated", translated, "/", total,
          "in time", on_time, "/", total)
    # Timing and coverage only. The text still requires a semantic review.
    return bool(paths) and first_ok == len(paths) and on_time == total


if __name__ == "__main__":
    if sys.argv[1:2] == ["--playlist"]:
        sys.exit(0 if score_playlist(sys.argv[2:]) else 1)
    score(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), sys.argv[2:])
