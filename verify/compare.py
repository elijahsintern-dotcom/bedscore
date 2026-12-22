"""Compare the app's engine with rebuild.py and rebuild_cardio.py, both of which another builder wrote from the sources alone.

Run from anywhere: python3 verify/compare.py
"""
import collections
import decimal
import json
import pathlib
import subprocess
import sys

import rebuild
import rebuild_cardio as cardio

HERE = pathlib.Path(__file__).parent
CURB_GROUPS = {"low": "Low risk", "intermediate": "Intermediate risk", "high": "High risk"}
CHA_ACTIONS = {"none": "No anticoagulant", "individualise": "Decide on anticoagulation", "anticoagulate": "Start an oral anticoagulant"}


def cardio_ok(name, args, got):
    if name == "boxes":
        hr, qt = cardio.hr_from_small_boxes(args[0]), cardio.qt_from_small_boxes(args[1])
        want = small_box_qtc(hr, qt)
        return all(value == want[key] for key, value in got) and len(got) == 4, want
    want = getattr(cardio, name)(*args)
    if name == "crcl":
        return got[0] == want["crcl"], want
    if name == "haemo":
        return haemo_ok(got, want), want
    ok = float(want["score"]) == got[0]
    label, risk = got[1:]
    if name == "rcri":
        ok = ok and risk.startswith(f"{want['risk']}%") and (label == "Elevated risk") == want["elevated"]
    elif name == "dasi":
        ok = ok and (label == "Poor fitness") == want["poor"]
    elif name == "grace":
        ok = ok and label == f"{want['group'].capitalize()} risk"
    elif name == "has_bled":
        rate = want["rate"]
        ok = ok and (label == "High bleeding risk") == want["high"]
        ok = ok and (risk.startswith("Too few") if rate is None else risk.startswith(f"{rate} "))
    elif name == "h2fpef":
        ok = ok and label == {"low": "HFpEF unlikely", "intermediate": "Uncertain", "high": "HFpEF likely"}[want["group"]]
    else:
        ok = ok and label.startswith("Left heart disease very likely") == want["positive"]
    return ok, want


def haemo_ok(got, want):
    label = {key: text for key, _, text in got}
    return len(got) == 8 and all(value == float(want[key]) for key, value, _ in got) and all([
        label["ci"].startswith("Low") == want["ci_low"],
        label["cpo"].startswith("Low") == want["cpo_low"],
        ("ow" in label["papi"]) == want["papi_low"],
        (label["mpap"] == "Raised") == want["ph"],
        (label["pvr"] == "Raised") == want["pvr_raised"],
        *(label[key].lower() == want[f"{key}_status"] for key in ("svr", "lvswi", "rvswi")),
    ])


def small_box_qtc(hr, qt):
    """The four formulas at an exact rate, which rebuild.qtc can't take because it wants a typed number."""
    with decimal.localcontext() as ctx:
        ctx.prec = 40
        rate, qt = (decimal.Decimal(v.numerator) / v.denominator for v in (hr, qt))
        rr = 60 / rate
        exact = {"bazett": qt / rr.sqrt(), "fridericia": qt / rr ** (decimal.Decimal(1) / 3),
                 "framingham": qt + 154 * (1 - rr), "hodges": qt + decimal.Decimal("1.75") * (rate - 60)}
        return {k: rebuild._half_up(v) for k, v in exact.items()}


def problem(name, args, got):
    """Say how the app's answer differs, or return None."""
    if name == "boxes" or hasattr(cardio, name):
        ok, want = cardio_ok(name, args, got)
        return None if ok else f"{name}{tuple(args)}: app {got}, rebuild {want}"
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
    cardio._checks()
    node = subprocess.Popen(["node", str(HERE / "dump.mjs")], stdout=subprocess.PIPE, text=True)
    counts, bad = collections.Counter(), []
    for line in node.stdout:
        name, args, got = json.loads(line)
        counts[name] += 1
        difference = problem(name, args, got)
        if difference:
            bad.append(difference)
    if node.wait() or len(counts) != 13:
        sys.exit("The app's engine stopped early, so nothing was confirmed.")
    for name, n in counts.items():
        print(f"{name}: {n:,} cases compared")
    print(f"{len(bad)} differences")
    print("\n".join(bad[:20]))
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
