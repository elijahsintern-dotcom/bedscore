"""Independent rebuild of four calculators from published sources (see SOURCES.md)."""
from decimal import Decimal, ROUND_HALF_UP, localcontext


def _dec(name, value, minimum=0, strict=True):
    """Exact decimal of the number as typed; ValueError if unusable."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a number")
    d = Decimal(str(value))
    if not d.is_finite() or d < minimum or (strict and d == minimum):
        raise ValueError(f"{name} out of range")
    return d


def _half_up(x):
    # Strip error far below any real digit first, so exact halves round up.
    return int(x.quantize(Decimal("1e-20")).quantize(Decimal(1), ROUND_HALF_UP))


def curb65(confusion, urea, rr, sbp, dbp, age):
    urea, rr = _dec("urea", urea), _dec("rr", rr, strict=False)
    sbp, dbp = _dec("sbp", sbp), _dec("dbp", dbp, strict=False)
    age = _dec("age", age, strict=False)
    score = sum([bool(confusion), urea > 7, rr >= 30,
                 sbp < 90 or dbp <= 60, age >= 65])
    if score <= 1:
        group, mortality = "low", 1.5
    elif score == 2:
        group, mortality = "intermediate", 9.2
    else:
        group, mortality = "high", 22.0
    return {"score": score, "group": group, "mortality": mortality,
            "icu": score >= 4}


def cha2ds2va(hf, htn, age, dm, stroke, vasc):
    age = _dec("age", age, strict=False)
    age_points = 2 if age >= 75 else 1 if age >= 65 else 0
    score = (bool(hf) + bool(htn) + age_points + bool(dm)
             + 2 * bool(stroke) + bool(vasc))
    group = ("none", "individualise", "anticoagulate")[min(score, 2)]
    return {"score": score, "group": group}


def qtc(hr, qt, sex):
    if sex not in ("m", "f"):
        raise ValueError("sex must be 'm' or 'f'")
    hr, qt = _dec("hr", hr), _dec("qt", qt)
    with localcontext() as ctx:
        ctx.prec = 50
        rr = 60 / hr  # seconds
        out = {
            "bazett": _half_up(qt / rr.sqrt()),
            "fridericia": _half_up(qt / rr ** (Decimal(1) / 3)),
            "framingham": _half_up(qt + 154 * (1 - rr)),
            "hodges": _half_up(qt + Decimal("1.75") * (hr - 60)),
        }
    limit = 450 if sex == "m" else 460
    out["prolonged"] = {k: v >= limit for k, v in out.items()}
    return out


def egfr(creatinine, unit, age, sex):
    if sex not in ("m", "f"):
        raise ValueError("sex must be 'm' or 'f'")
    if unit not in ("umol/L", "mg/dL"):
        raise ValueError("unit must be 'umol/L' or 'mg/dL'")
    scr = _dec("creatinine", creatinine)
    age = _dec("age", age, minimum=18, strict=False)  # equation is for adults
    with localcontext() as ctx:
        ctx.prec = 50
        if unit == "umol/L":
            scr /= Decimal("88.4")
        kappa, alpha, factor = (
            (Decimal("0.7"), Decimal("-0.241"), Decimal("1.012")) if sex == "f"
            else (Decimal("0.9"), Decimal("-0.302"), Decimal(1)))
        ratio = scr / kappa
        value = _half_up(142 * min(ratio, Decimal(1)) ** alpha
                         * max(ratio, Decimal(1)) ** Decimal("-1.200")
                         * Decimal("0.9938") ** age * factor)
    for floor, stage in ((90, "G1"), (60, "G2"), (45, "G3a"), (30, "G3b"), (15, "G4")):
        if value >= floor:
            return {"egfr": value, "stage": stage}
    return {"egfr": value, "stage": "G5"}


def _checks():
    def c(score, group, mort, icu):
        return {"score": score, "group": group, "mortality": mort, "icu": icu}
    # Just inside normal on every item, then each item exactly at its threshold.
    assert curb65(False, 7, 29, 90, 61, 64) == c(0, "low", 1.5, False)
    for a in [(True, 7, 29, 90, 61, 64), (False, 7.1, 29, 90, 61, 64),
              (False, 7, 30, 90, 61, 64), (False, 7, 29, 89, 61, 64),
              (False, 7, 29, 90, 60, 64), (False, 7, 29, 90, 61, 65),
              (False, 7, 29, 89, 60, 64)]:
        assert curb65(*a) == c(1, "low", 1.5, False), a
    assert curb65(True, 8, 20, 120, 80, 50) == c(2, "intermediate", 9.2, False)
    assert curb65(True, 8, 30, 120, 80, 50) == c(3, "high", 22.0, False)
    assert curb65(True, 8, 30, 80, 80, 50) == c(4, "high", 22.0, True)
    assert curb65(True, 8, 30, 80, 50, 70) == c(5, "high", 22.0, True)

    f = False
    for a, score, group in [
            ((f, f, 64, f, f, f), 0, "none"), ((f, f, 65, f, f, f), 1, "individualise"),
            ((f, f, 74, f, f, f), 1, "individualise"), ((f, f, 75, f, f, f), 2, "anticoagulate"),
            ((True, f, 50, f, f, f), 1, "individualise"), ((f, True, 50, f, f, f), 1, "individualise"),
            ((f, f, 50, True, f, f), 1, "individualise"), ((f, f, 50, f, True, f), 2, "anticoagulate"),
            ((f, f, 50, f, f, True), 1, "individualise"), ((True, True, 80, True, True, True), 8, "anticoagulate")]:
        assert cha2ds2va(*a) == {"score": score, "group": group}, a

    def q(hr, qt, sex):
        r = qtc(hr, qt, sex)
        return tuple(r[k] for k in ("bazett", "fridericia", "framingham", "hodges")), \
            tuple(r["prolonged"].values())
    # RR 1 s: every formula returns QT. Limits are inclusive.
    assert q(60, 449, "m") == ((449,) * 4, (False,) * 4)
    assert q(60, 450, "m") == ((450,) * 4, (True,) * 4)
    assert q(60, 459, "f") == ((459,) * 4, (False,) * 4)
    assert q(60, 460, "f") == ((460,) * 4, (True,) * 4)
    # RR 0.6: 360/0.774597=464.8; 360/0.843433=426.8; 360+154*0.4=421.6; 360+1.75*40=430
    assert q(100, 360, "m") == ((465, 427, 422, 430), (True, False, False, False))
    # RR 1.25: 400/1.118034=357.8; 400/1.077217=371.3; 400-38.5=361.5 (half up); 400-21=379
    assert q(48, 400, "f") == ((358, 371, 362, 379), (False,) * 4)
    # Hodges 446+3.5=449.5 rounds up to 450 and so counts as prolonged in a man
    assert qtc(62, 446, "m")["hodges"] == 450 and qtc(62, 446, "m")["prolonged"]["hodges"]

    # 0.9938^50 = exp(50 * -0.0062193) = 0.73274
    for a, value, stage in [
            ((0.9, "mg/dL", 50, "m"), 104, "G1"),    # 142*0.73274 = 104.05
            ((0.7, "mg/dL", 50, "f"), 105, "G1"),    # *1.012 = 105.30
            ((1.8, "mg/dL", 50, "m"), 45, "G3a"),    # 104.05*2^-1.2 = 45.29
            ((159.12, "umol/L", 50, "m"), 45, "G3a"),  # 1.8*88.4
            ((0.45, "mg/dL", 50, "m"), 128, "G1"),   # 104.05*2^0.302 = 128.28
            ((0.35, "mg/dL", 50, "f"), 124, "G1"),   # 105.30*2^0.241 = 124.44
            ((9.0, "mg/dL", 50, "m"), 7, "G5")]:     # 104.05*10^-1.2 = 6.57
        assert egfr(*a) == {"egfr": value, "stage": stage}, (a, egfr(*a))
    for a in [(0, "mg/dL", 50, "m"), (1, "mg/dl", 50, "m"), (1, "mg/dL", 17, "m")]:
        try:
            egfr(*a)
        except ValueError:
            continue
        raise AssertionError(a)
    print("All checks pass")


if __name__ == "__main__":
    _checks()
