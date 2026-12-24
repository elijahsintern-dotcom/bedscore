"""Compare the app's engine with rebuild.py and rebuild_cardio.py, both of which another builder wrote from the sources alone.

Run from anywhere: python3 verify/compare.py
"""
import collections
import decimal
import json
import multiprocessing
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
        hr, qt = cardio.Fraction(str(args[0])), cardio.qt_from_small_boxes(args[1])
        want = small_box_qtc(hr, qt)
        return all(value == want[key] for key, value in got) and len(got) == 4, want
    want = getattr(cardio, name)(*args)
    if name == "crcl":
        label, action = got[1:]
        doses = [("Below 15", ["avoid DOACs"]),
                 ("15 to just under 30", ["don’t use dabigatran", "apixaban 2.5 mg twice daily", "rivaroxaban 15 mg", "edoxaban 30 mg"]),
                 ("30 to 50", ["rivaroxaban is 15 mg", "edoxaban 30 mg", "Dabigatran is 150 mg", "Apixaban is 5 mg"]),
                 ("Above 50", ["Rivaroxaban is 20 mg", "Edoxaban is 60 mg", "Dabigatran is 150 mg", "Apixaban is 5 mg"])][want["band"]]
        return got[0] == float(want["crcl"]) and label == doses[0] and all(d in action for d in doses[1]), want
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
        ok = ok and risk.startswith({"low": "Under 1%", "intermediate": "1 to 3%", "high": "Over 3%"}[want["group"]])
    elif name == "has_bled":
        rate = want["rate"]
        ok = ok and (label == "High bleeding risk") == want["high"]
        ok = ok and (risk.startswith("Too few") if rate is None else risk.startswith(f"{rate} "))
    elif name == "h2fpef":
        ok = ok and label == {"low": ["HFpEF unlikely", "HFpEF less likely"][min(got[0], 1)], "intermediate": "Uncertain", "high": "HFpEF likely"}[want["group"]]
    else:
        ok = ok and label.startswith("Left heart disease very likely") == want["positive"]
    return ok, want


def haemo_ok(got, want):
    label = {key: text for key, _, text in got}
    return len(got) == 8 and all(value == float(want[key]) for key, value, _ in got) and all([
        label["ci"] == ("Below 2.2" if want["ci_low"] else {"low": "Below normal", "normal": "Normal", "high": "High"}[want["ci_status"]]),
        label["cpo"].startswith("Low") == want["cpo_low"],
        label["papi"] == ("Very low, below 1.0" if want["papi_very_low"] else "Low, below 2.0" if want["papi_low"] else "2.0 or more"),
        (label["mpap"] == "Raised") == want["ph"],
        (label["pvr"] == "Raised") == want["pvr_raised"],
        *(label[key].lower() == want[f"{key}_status"] for key in ("svr", "lvswi", "rvswi")),
    ])


def small_box_qtc(hr, qt):
    """The four formulas at an exact QT from small boxes, which rebuild.qtc can't take because it wants a typed number."""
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
                 and (label == "On the short side") == (value <= 390)
                 and (label == "Very prolonged") == (value > 500) for key, value, label in got) and len(got) == 4
    else:
        ok = got[0] == want["egfr"] and got[1].split(",")[0] == want["stage"]
    return None if ok else f"{name}{tuple(args)}: app {got}, rebuild {want}"


def check(line):
    name, args, got = json.loads(line)
    return name, problem(name, args, got)


def main():
    rebuild._checks()
    cardio._checks()
    node = subprocess.Popen(["node", str(HERE / "dump.mjs")], stdout=subprocess.PIPE, text=True)
    counts, bad = collections.Counter(), []
    with multiprocessing.Pool() as pool:
        for name, difference in pool.imap(check, node.stdout, chunksize=2000):
            counts[name] += 1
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
