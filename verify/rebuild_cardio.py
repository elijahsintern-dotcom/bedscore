"""Cardiology calculators, second independent build. Sources: SOURCES.md. Stdlib only.

Arithmetic is exact (Fraction); results are Decimal, rounded half-up once, at the end.
Flags in haemo() and the dose band in crcl() are read from the unrounded value. Bad input raises ValueError.
"""
from decimal import Decimal, localcontext
from fractions import Fraction
from math import floor

UMOL_PER_MGDL = Fraction("88.4")


# ---------- input checks and rounding ----------

def _num(x, name, lo=None, hi=None, positive=False):
    """Exact Fraction from an int, float (as printed), Decimal or Fraction."""
    if isinstance(x, bool) or not isinstance(x, (int, float, Decimal, Fraction)):
        raise ValueError(f"{name} must be a number")
    try:
        v = Fraction(str(x)) if isinstance(x, float) else Fraction(x)
    except (ValueError, OverflowError):
        raise ValueError(f"{name} must be a finite number") from None
    if positive and v <= 0:
        raise ValueError(f"{name} must be above 0")
    if lo is not None and v < lo or hi is not None and v > hi:
        raise ValueError(f"{name} is out of range")
    return v


def _flags(**kw):
    for name, v in kw.items():
        if not isinstance(v, bool):
            raise ValueError(f"{name} must be True or False")
    return list(kw.values())


def _round(v, dp=0):
    """Exact half-up rounding; whole numbers come back as int."""
    v = Fraction(v)
    n = floor(abs(v) * 10 ** dp + Fraction(1, 2))
    n = -n if v < 0 else n
    return n if dp == 0 else Decimal(n).scaleb(-dp)


# ---------- scores ----------

def rcri(surgery, ihd, hf, cva, insulin, creat_umol):
    """Lee 1999 items. Risk = CCS 2017 pooled MI, cardiac arrest or death at 30 days (%).

    Lee 1999's own rates are lower and count a different outcome (MI, pulmonary oedema,
    VF/primary cardiac arrest, complete heart block), validation cohort, n=1422:
    0: 0.4%, 1: 0.9%, 2: 6.6% (7% in the abstract), >=3: 11.0%.
    """
    items = _flags(surgery=surgery, ihd=ihd, hf=hf, cva=cva, insulin=insulin)
    high_creat = _num(creat_umol, "creat_umol", positive=True) > 2 * UMOL_PER_MGDL  # >176.8
    score = sum(items) + high_creat
    risk = [Decimal("3.9"), Decimal("6.0"), Decimal("10.1"), Decimal("15.0")][min(score, 3)]
    return {"score": score, "risk": risk, "elevated": score > 1}


def dasi(selfcare, indoors, blocks, stairs, run, light, moderate, heavy, yard, sex,
         moderate_sport, strenuous_sport):
    answers = _flags(selfcare=selfcare, indoors=indoors, blocks=blocks, stairs=stairs, run=run,
                     light=light, moderate=moderate, heavy=heavy, yard=yard, sex=sex,
                     moderate_sport=moderate_sport, strenuous_sport=strenuous_sport)
    weights = "2.75 1.75 2.75 5.50 8.00 2.70 3.50 8.00 4.50 5.25 6.00 7.50".split()
    score = sum((Decimal(w) for w, yes in zip(weights, answers) if yes), Decimal("0.00"))
    return {"score": score, "poor": score <= 34}


# (lower edge, points): a value takes the last row whose lower edge it reaches.
_AGE = [(0, 0), (30, 8), (40, 25), (50, 41), (60, 58), (70, 75), (80, 91), (90, 100)]
_HR = [(0, 0), (50, 3), (70, 9), (90, 15), (110, 24), (150, 38), (200, 46)]
_SBP = [(0, 58), (80, 53), (100, 43), (120, 34), (140, 24), (160, 10), (200, 0)]
_CREAT = [(0, 1), ("0.4", 4), ("0.8", 7), ("1.2", 10), ("1.6", 13), (2, 21), (4, 28)]
_KILLIP = {1: 0, 2: 20, 3: 39, 4: 59}


def _band(v, table):
    return [pts for edge, pts in table if v >= Fraction(edge)][-1]


def grace(age, hr, sbp, creat_mgdl, killip, arrest, st, enzymes):
    """Granger 2003 in-hospital nomogram (1-372). Groups are for NSTE-ACS only."""
    arrest, st, enzymes = _flags(arrest=arrest, st=st, enzymes=enzymes)
    k = _num(killip, "killip")
    if k not in _KILLIP:
        raise ValueError("killip must be 1, 2, 3 or 4")
    score = (_band(_num(age, "age", 0, 130), _AGE)
             + _band(_num(hr, "hr", 0), _HR)
             + _band(_num(sbp, "sbp", 0), _SBP)
             + _band(_num(creat_mgdl, "creat_mgdl", positive=True), _CREAT)
             + _KILLIP[k] + 39 * arrest + 28 * st + 14 * enzymes)
    group = "low" if score <= 108 else "intermediate" if score <= 140 else "high"
    return {"score": score, "group": group}


def has_bled(sbp, dialysis_or_transplant, creat_umol, liver, stroke, bleeding, labile_inr,
             age, drugs, drinks_per_week):
    """Pisters 2010. Rate = major bleeds per 100 patient-years; None above 5 (n=2, no bleeds)."""
    renal, liver, stroke, bleeding, labile_inr, drugs = _flags(
        dialysis_or_transplant=dialysis_or_transplant, liver=liver, stroke=stroke,
        bleeding=bleeding, labile_inr=labile_inr, drugs=drugs)
    creat = _num(creat_umol, "creat_umol", positive=True)
    score = ((_num(sbp, "sbp", positive=True) > 160) + (renal or creat >= 200) + liver + stroke
             + bleeding + labile_inr + (_num(age, "age", 0, 130) > 65) + drugs
             + (_num(drinks_per_week, "drinks_per_week", 0) >= 8))
    rates = ["1.13", "1.02", "1.88", "3.74", "8.70", "12.50"]
    return {"score": score, "rate": Decimal(rates[score]) if score <= 5 else None,
            "high": score >= 3}


def crcl(scr, unit, age, weight, sex):
    """Cockcroft-Gault, mL/min to 1 place. Derived in adults aged 18-92.

    Dose band: 0 below 15, 1 from 15 to under 30, 2 from 30 to 50, 3 above 50 (ACE 2023 Table 2).
    """
    scr = _num(scr, "scr", positive=True)
    if unit not in ("umol/L", "mg/dL"):
        raise ValueError('unit must be "umol/L" or "mg/dL"')
    if sex not in ("m", "f"):
        raise ValueError('sex must be "m" or "f"')
    if unit == "umol/L":
        scr /= UMOL_PER_MGDL
    v = (140 - _num(age, "age", 0, 130)) * _num(weight, "weight", positive=True) / (72 * scr)
    if sex == "f":
        v *= Fraction("0.85")
    return {"crcl": _round(v, 1), "band": (v >= 15) + (v >= 30) + (v > 50)}


def h2fpef(bmi, n_antihypertensives, af, pasp, age, ee):
    (af,) = _flags(af=af)
    n = _num(n_antihypertensives, "n_antihypertensives", 0)
    if n.denominator != 1:
        raise ValueError("n_antihypertensives must be a whole number")
    score = (2 * (_num(bmi, "bmi", positive=True) > 30) + (n >= 2) + 3 * af
             + (_num(pasp, "pasp", 0) > 35) + (_num(age, "age", 0, 130) > 60)
             + (_num(ee, "ee", positive=True) > 9))
    return {"score": score,
            "group": "low" if score <= 1 else "intermediate" if score <= 5 else "high"}


def optics(bmi, diabetes, af, dyslipidaemia, valve_surgery, la_dilated, sv1_rv6_mm):
    """Positive (>=104) predicts post-capillary PH; below 104 rules nothing out."""
    dm, af, lipid, valve, la = _flags(
        diabetes=diabetes, af=af, dyslipidaemia=dyslipidaemia, valve_surgery=valve_surgery,
        la_dilated=la_dilated)
    ecg = _num(sv1_rv6_mm, "sv1_rv6_mm", 0)
    points = (22 * (_num(bmi, "bmi", positive=True) >= 30) + 26 * dm + 21 * af + 17 * lipid
              + 56 * valve + 21 * la)
    score = points + ecg
    out = int(score) if score.denominator == 1 else (
        Decimal(score.numerator) / Decimal(score.denominator))
    return {"score": out, "positive": score >= 104}


# ---------- haemodynamics ----------

def _status(v, lo, hi):
    return "low" if v < lo else "high" if v > hi else "normal"


def haemo(co, height_cm, weight_kg, hr, sbp, dbp, rap, pas, pad, pawp):
    """Pressures mmHg, CO L/min. PAPi is None when RAP <= 0 (undefined)."""
    co, height, weight, hr = (_num(v, n, positive=True) for v, n in (
        (co, "co"), (height_cm, "height_cm"), (weight_kg, "weight_kg"), (hr, "hr")))
    sbp, dbp, pas, pad, pawp = (_num(v, n, 0) for v, n in (
        (sbp, "sbp"), (dbp, "dbp"), (pas, "pas"), (pad, "pad"), (pawp, "pawp")))
    rap = _num(rap, "rap", -10)
    if sbp < dbp or pas < pad:
        raise ValueError("systolic pressure is below diastolic")
    map_, mpap = dbp + (sbp - dbp) / 3, pad + (pas - pad) / 3
    if map_ < rap or map_ < pawp:
        raise ValueError("MAP is below RAP or PAWP")
    if mpap < pawp or mpap < rap:
        raise ValueError("mean PA pressure is below PAWP or RAP")

    with localcontext() as ctx:  # Du Bois; the only irrational step, 50 digits
        ctx.prec = 50
        h, w = (Decimal(v.numerator) / Decimal(v.denominator) for v in (height, weight))
        bsa = Fraction(Decimal("0.007184") * w ** Decimal("0.425") * h ** Decimal("0.725"))
    svi = co / bsa / hr * 1000

    exact = {
        "bsa": bsa,
        "ci": co / bsa,
        "svr": (map_ - rap) * 80 / co,
        "pvr": (mpap - pawp) / co,
        "mpap": mpap,
        "papi": (pas - pad) / rap if rap > 0 else None,
        "cpo": map_ * co / 451,
        "lvswi": svi * (map_ - pawp) * Fraction("0.0136"),
        "rvswi": svi * (mpap - rap) * Fraction("0.0136"),
    }
    places = {"svr": 0, "mpap": 1, "lvswi": 0, "rvswi": 1}
    r = {k: None if v is None else _round(v, places.get(k, 2)) for k, v in exact.items()}
    papi = exact["papi"]
    r.update(
        ci_low=exact["ci"] < Fraction("2.2"),
        ci_status=_status(exact["ci"], Fraction("2.5"), 4),
        cpo_low=exact["cpo"] <= Fraction("0.6"),
        papi_low=None if papi is None else papi < 2,  # SCAI 2026
        papi_very_low=None if papi is None else papi < 1,
        ph=mpap > 20,
        pvr_raised=exact["pvr"] > 2,
        svr_status=_status(exact["svr"], 800, 1200),
        lvswi_status=_status(exact["lvswi"], 50, 62),
        rvswi_status=_status(exact["rvswi"], 5, 10),
    )
    return r


# ---------- ECG at 25 mm/s: 1 small box = 40 ms ----------

def hr_from_small_boxes(n):
    """Beats/min from small boxes in one R-R interval."""
    return 1500 / _num(n, "n", positive=True)


def qt_from_small_boxes(n):
    """Milliseconds."""
    return 40 * _num(n, "n", positive=True)


# ---------- checks ----------

def _checks():
    n = 0

    def eq(got, want):
        nonlocal n
        n += 1
        assert got == want, f"check {n}: got {got}, want {want}"

    def bad(f, *a):
        nonlocal n
        n += 1
        try:
            f(*a)
        except ValueError:
            return
        raise AssertionError(f"check {n}: {f.__name__}{a} accepted")

    T, F, D = True, False, Decimal

    # RCRI
    for k, risk in enumerate("3.9 6.0 10.1 15.0 15.0 15.0".split()):
        eq(rcri(*[i < k for i in range(5)], 80),
           {"score": k, "risk": D(risk), "elevated": k >= 2})
    eq(rcri(T, T, T, T, T, 300)["score"], 6)
    eq([rcri(F, F, F, F, F, c)["score"] for c in (176, 176.8, 176.9, 177)], [0, 0, 1, 1])

    # DASI: each weight alone, all, and either side of 34
    one = "2.75 1.75 2.75 5.50 8.00 2.70 3.50 8.00 4.50 5.25 6.00 7.50".split()
    for i, w in enumerate(one):
        eq(dasi(*[j == i for j in range(12)])["score"], D(w))
    eq(dasi(*[T] * 12), {"score": D("58.20"), "poor": F})
    eq(dasi(*[F] * 12), {"score": D("0"), "poor": T})
    # 2.75+1.75+5.5+8+3.5+8+4.5 = 34.00; swap yard 4.5 for sex 5.25 = 34.75
    eq(dasi(T, T, F, T, T, F, T, T, T, F, F, F), {"score": D("34.00"), "poor": T})
    eq(dasi(T, T, F, T, T, F, T, T, F, T, F, F), {"score": D("34.75"), "poor": F})
    # 58.20 minus run 8, heavy 8, light 2.70, yard 4.50 = 35.00; minus indoors too = 33.25
    eq(dasi(T, T, T, T, F, F, T, F, F, T, T, T), {"score": D("35.00"), "poor": F})
    eq(dasi(T, F, T, T, F, F, T, F, F, T, T, T), {"score": D("33.25"), "poor": T})

    # GRACE. Base: age 29, HR 49, SBP 200, creat 0.39, Killip 1 = 1 point
    def g(age=29, hr=49, sbp=200, cr=0.39, k=1, a=F, s=F, e=F):
        return grace(age, hr, sbp, cr, k, a, s, e)["score"]
    eq(g(), 1)
    eq([g(age=a) - 1 for a in (29, 30, 39, 40, 49, 50, 59, 60, 69, 70, 79, 80, 89, 90)],
       [0, 8, 8, 25, 25, 41, 41, 58, 58, 75, 75, 91, 91, 100])
    eq([g(hr=h) - 1 for h in (49, 50, 69, 70, 89, 90, 109, 110, 149, 150, 199, 200)],
       [0, 3, 3, 9, 9, 15, 15, 24, 24, 38, 38, 46])
    eq([g(sbp=s) - 1 for s in (79, 80, 99, 100, 119, 120, 139, 140, 159, 160, 199, 200)],
       [58, 53, 53, 43, 43, 34, 34, 24, 24, 10, 10, 0])
    eq([g(cr=c) for c in (.39, .4, .79, .8, 1.19, 1.2, 1.59, 1.6, 1.99, 2, 3.99, 4)],
       [1, 4, 4, 7, 7, 10, 10, 13, 13, 21, 21, 28])
    eq([g(k=k) - 1 for k in (1, 2, 3, 4)], [0, 20, 39, 59])
    eq([g(a=T) - 1, g(s=T) - 1, g(e=T) - 1], [39, 28, 14])
    eq(grace(95, 210, 70, 5, 4, T, T, T), {"score": 372, "group": "high"})
    eq(grace(65, 75, 125, 1.0, 1, F, F, F), {"score": 108, "group": "low"})           # 58+9+34+7
    eq(grace(75, 75, 145, 0.3, 1, F, F, F), {"score": 109, "group": "intermediate"})  # 75+9+24+1
    eq(grace(65, 95, 125, 3, 1, F, F, F)["score"], 128)                    # 58+15+34+21
    eq(grace(65, 75, 105, 1.3, 2, F, F, F), {"score": 140, "group": "intermediate"})  # 58+9+43+10+20
    eq(grace(75, 75, 145, 1.7, 2, F, F, F), {"score": 141, "group": "high"})  # 75+9+24+13+20

    # HAS-BLED
    def hb(sbp=160, dt=F, cr=199, li=F, st=F, bl=F, inr=F, age=65, dr=F, al=7):
        return has_bled(sbp, dt, cr, li, st, bl, inr, age, dr, al)
    eq(hb(), {"score": 0, "rate": D("1.13"), "high": F})
    for kw in ({"sbp": 161}, {"dt": T}, {"cr": 200}, {"li": T}, {"st": T}, {"bl": T},
               {"inr": T}, {"age": 66}, {"dr": T}, {"al": 8}):
        eq(hb(**kw), {"score": 1, "rate": D("1.02"), "high": F})
    eq(hb(dt=T, cr=500)["score"], 1)
    eq(hb(li=T, st=T), {"score": 2, "rate": D("1.88"), "high": F})
    eq(hb(li=T, st=T, bl=T), {"score": 3, "rate": D("3.74"), "high": T})
    eq(hb(li=T, st=T, bl=T, inr=T)["rate"], D("8.70"))
    eq(hb(li=T, st=T, bl=T, inr=T, dr=T)["rate"], D("12.50"))
    eq(hb(li=T, st=T, bl=T, inr=T, dr=T, al=8), {"score": 6, "rate": None, "high": T})
    eq(has_bled(170, T, 300, T, T, T, T, 80, T, 20)["score"], 9)

    # Cockcroft-Gault
    eq(crcl(1, "mg/dL", 40, 72, "m"), {"crcl": 100, "band": 3})
    eq(crcl(88.4, "umol/L", 40, 72, "m"), {"crcl": 100, "band": 3})
    eq(crcl(1, "mg/dL", 40, 72, "f"), {"crcl": 85, "band": 3})
    eq(crcl(1, "mg/dL", 50, 72, "f"), {"crcl": D("76.5"), "band": 3})
    eq(crcl(2, "mg/dL", 75, 72, "m"), {"crcl": D("32.5"), "band": 2})
    eq(crcl(100, "umol/L", 70, 70, "m"), {"crcl": D("60.2"), "band": 3})    # 70*70*88.4/7200 = 60.16
    # Age 68 at 1 mg/dL: clearance equals weight, so each side of every cut-off can be typed.
    eq([crcl(1, "mg/dL", 68, w, "m")["band"] for w in (14.99, 15, 29.99, 30, 50, 50.01)], [0, 1, 1, 2, 2, 3])

    # H2FPEF
    eq(h2fpef(30, 1, F, 35, 60, 9), {"score": 0, "group": "low"})
    eq(h2fpef(30.1, 1, F, 35, 60, 9), {"score": 2, "group": "intermediate"})
    eq([h2fpef(*a)["score"] for a in ((30, 2, F, 35, 60, 9), (30, 1, T, 35, 60, 9),
        (30, 1, F, 36, 60, 9), (30, 1, F, 35, 61, 9), (30, 1, F, 35, 60, 9.1))], [1, 3, 1, 1, 1])
    eq(h2fpef(30, 2, F, 35, 60, 9)["group"], "low")
    eq(h2fpef(31, 1, T, 35, 60, 9), {"score": 5, "group": "intermediate"})
    eq(h2fpef(31, 2, T, 35, 60, 9), {"score": 6, "group": "high"})
    eq(h2fpef(40, 3, T, 50, 80, 20), {"score": 9, "group": "high"})

    # OPTICS
    eq([optics(*a)["score"] for a in (
        (29.9, F, F, F, F, F, 0), (30, F, F, F, F, F, 0), (20, T, F, F, F, F, 0),
        (20, F, T, F, F, F, 0), (20, F, F, T, F, F, 0), (20, F, F, F, T, F, 0),
        (20, F, F, F, F, T, 0), (20, F, F, F, F, F, 12))], [0, 22, 26, 21, 17, 56, 21, 12])
    eq(optics(30, T, T, F, F, T, 13), {"score": 103, "positive": F})   # 90 + 13
    eq(optics(30, T, T, F, F, T, 13.5), {"score": D("103.5"), "positive": F})
    eq(optics(30, T, T, F, F, T, 14), {"score": 104, "positive": T})
    eq(optics(30, T, T, T, T, T, 0)["score"], 163)

    # Haemodynamics. 170 cm 70 kg: BSA = 0.007184 * 6.0828 * 41.40 = 1.81
    def h(co=5, hr=70, sbp=120, dbp=75, rap=5, pas=25, pad=10, pawp=10, ht=170, wt=70):
        return haemo(co, ht, wt, hr, sbp, dbp, rap, pas, pad, pawp)
    a = h()   # MAP 90, mPAP 15, CI 2.763, SVI 39.5
    eq({k: a[k] for k in ("bsa", "ci", "svr", "pvr", "mpap", "papi", "cpo", "lvswi", "rvswi")},
       {"bsa": D("1.81"), "ci": D("2.76"), "svr": 1360, "pvr": D("1.0"), "mpap": 15,
        "papi": D("3.00"), "cpo": D("1.00"), "lvswi": 43, "rvswi": D("5.4")})
    eq([a[k] for k in ("svr_status", "lvswi_status", "rvswi_status")], ["high", "low", "normal"])
    eq([a[k] for k in ("ci_low", "cpo_low", "papi_low", "ph", "pvr_raised")], [F] * 5)
    # Flags use the exact value: mPAP 20 is not raised, 20.33 is; PVR 2 is not raised, 2.04 is.
    eq([(h(pas=s, pad=d)["mpap"], h(pas=s, pad=d)["ph"]) for s, d in ((32, 14), (32, 14.5))],
       [(20, F), (D("20.3"), T)])
    eq([(h(pas=32, pad=14, pawp=w)["pvr"], h(pas=32, pad=14, pawp=w)["pvr_raised"])
        for w in (10, 9.8)], [(D("2.0"), F), (D("2.04"), T)])
    # PAPi, pulse 20: RAP 10 -> 2; 10.02 -> 1.996, shown as 2.00 but low; 20 -> 1; 20.1 -> 0.995
    eq([(h(pas=40, pad=20, rap=r)["papi_low"], h(pas=40, pad=20, rap=r)["papi_very_low"])
        for r in (10, 10.02, 20, 20.1)], [(F, F), (T, F), (T, F), (T, T)])
    eq([h(rap=0)["papi"], h(rap=0)["papi_low"]], [None, None])
    # CPO at MAP 45.1 is CO/10
    eq([h(co=c, sbp=45.1, dbp=45.1)["cpo_low"] for c in (6, 6.04)], [T, F])
    # CI: BSA 1.8097: CO 3.98 -> 2.199; CO 3.99 -> 2.205
    eq([h(co=c)["ci_low"] for c in (3.98, 3.99)], [T, F])
    # SVR at CO 8 is 10*(MAP-RAP)
    eq([(h(co=8, sbp=m, dbp=m, rap=0)["svr"], h(co=8, sbp=m, dbp=m, rap=0)["svr_status"])
        for m in (79.9, 80, 120, 120.1)],
       [(799, "low"), (800, "normal"), (1200, "normal"), (1201, "high")])
    eq([_status(v, 50, 62) for v in (49, 50, 62, 63)], ["low", "normal", "normal", "high"])
    eq([_status(D(v), 5, 10) for v in ("4.9", "5.0", "10.0", "10.1")],
       ["low", "normal", "normal", "high"])

    # ECG
    eq([hr_from_small_boxes(b) for b in (5, 15, 20, 25, 7)], [300, 100, 75, 60, Fraction(1500, 7)])
    eq([qt_from_small_boxes(b) for b in (10, 11.5)], [400, 460])

    # Bad input
    for v in (None, "80", True, float("nan"), float("inf"), Decimal("NaN"), 0, -1):
        bad(rcri, F, F, F, F, F, v)
        bad(crcl, v, "mg/dL", 50, 70, "m")
        bad(hr_from_small_boxes, v)
    bad(rcri, 1, F, F, F, F, 80)
    bad(dasi, *[F] * 11, "yes")
    bad(grace, 60, 80, 120, 1, 0, F, F, F)
    bad(grace, 60, 80, 120, 1, 5, F, F, F)
    bad(grace, 60, 80, 120, 1, 2.5, F, F, F)
    bad(grace, -1, 80, 120, 1, 1, F, F, F)
    bad(has_bled, 120, F, 80, F, F, F, F, 60, F, -1)
    bad(crcl, 1, "mmol/L", 50, 70, "m")
    bad(crcl, 1, "mg/dL", 50, 70, "x")
    bad(crcl, 1, "mg/dL", 141, 70, "m")
    bad(h2fpef, 30, 1.5, F, 30, 60, 9)
    bad(optics, 30, F, F, F, F, F, -1)
    for kw in ({"co": 0}, {"hr": 0}, {"ht": 0}, {"wt": -1}, {"sbp": 70}, {"pas": 9},
               {"pawp": 20}, {"rap": 16}, {"sbp": 5, "dbp": 5}):
        try:
            h(**kw)
        except ValueError:
            n += 1
        else:
            raise AssertionError(f"haemo accepted {kw}")
    return n


if __name__ == "__main__":
    print(_checks(), "checks passed")
