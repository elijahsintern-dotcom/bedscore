"""Compare the app's engine with rebuild.py, which another builder wrote from the sources alone.

Run from anywhere: python3 verify/compare.py
"""
import collections
import json
import pathlib
import subprocess
import sys

import rebuild

HERE = pathlib.Path(__file__).parent
CURB_GROUPS = {"low": "Low risk", "intermediate": "Intermediate risk", "high": "High risk"}
CHA_ACTIONS = {"none": "No anticoagulant.", "individualise": "Decide on anticoagulation", "anticoagulate": "Start an oral anticoagulant"}


def problem(name, args, got):
    """Say how the app's answer differs, or return None."""
    want = getattr(rebuild, name)(*args)
    if name == "curb65":
        ok = got[0] == want["score"] and got[1] == CURB_GROUPS[want["group"]]
        if want["group"] != "high":
            ok = ok and f"{want['mortality']}%" in got[2]
    elif name == "cha2ds2va":
        ok = got[0] == want["score"] and got[1].startswith(CHA_ACTIONS[want["group"]])
    elif name == "qtc":
        ok = all(value == want[key] and (label in ("Prolonged", "Very prolonged")) == want["prolonged"][key]
                 and (label == "Very prolonged") == (value > 500) for key, value, label in got) and len(got) == 4
    else:
        ok = got[0] == want["egfr"] and got[1].split(",")[0] == want["stage"]
    return None if ok else f"{name}{tuple(args)}: app {got}, rebuild {want}"


def main():
    rebuild._checks()
    node = subprocess.Popen(["node", str(HERE / "dump.mjs")], stdout=subprocess.PIPE, text=True)
    counts, bad = collections.Counter(), []
    for line in node.stdout:
        name, args, got = json.loads(line)
        counts[name] += 1
        difference = problem(name, args, got)
        if difference:
            bad.append(difference)
    if node.wait() or len(counts) != 4:
        sys.exit("The app's engine stopped early, so nothing was confirmed.")
    for name, n in counts.items():
        print(f"{name}: {n:,} cases compared")
    print(f"{len(bad)} differences")
    print("\n".join(bad[:20]))
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
