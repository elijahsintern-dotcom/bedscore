# Sources

Pages were read through WebFetch, which summarises; I did not see page images.

## CURB-65: Lim 2003, Thorax 58:377
| Used | Where |
|---|---|
| Urea >7; RR >=30; SBP <90 or DBP <=60; age >=65; confusion; 1 point each | Fig 2 of the PDF; signs confirmed in the web version (doi 10.1136/thorax.58.5.377), Methods/abstract |
| 0-1: 1.5% (5/324); 2: 9.2% (17/184); 3+: 22% (47/210) | Fig 2 |
| 0-1 likely home; 2 consider hospital supervised (short stay or supervised outpatient); 3+ hospital as severe pneumonia, assess for ICU especially if 4 or 5 | Fig 2, layout jumbled, matched to the Discussion |
| Confusion = Mental Test Score <=8, or new disorientation in person, place or time | Fig 2 footnote |

- PDF text prints ">30", "<60", ">65" in abstract and tables but >=, <=, >= in the figures. The web version has >=30, <=60, >=65, so the PDF text layer appears to lose the "or equal" bar.
- Abstract per-score figures (0.7, 3.2, 3, 17, 41.5, 57%) differ from Table 4 derivation deaths (0.7, 2.1, 9.2, 14.5, 40, 14%). They cannot be the same outcome; not resolved. Not used.
- `icu` is true for 4-5 only: my reading of "especially if 4 or 5". A score of 3 is also in the "assess for ICU" group.
- Figure 2 being the derivation cohort is inferred from 324+184+210 = 718.

## CHA2DS2-VA
| Used | Where |
|---|---|
| HF 1, hypertension 1, age >=75 2, diabetes 1, stroke/TIA/arterial thromboembolism 2, vascular 1, age 65-74 1 | ESC 2024, Table 10; same points on NZ Heart Foundation CHA2DS2-VA sheet |
| Maximum 8 | Arithmetic (age bands exclude each other) |
| 0: no anticoagulants; 1: consider; >=2: start | ACE Singapore guidance (updated 28 Nov 2023), Fig 1 |

- ACE calls it "modified CHA2DS2-VASc (mCHA2DS2-VASc)", predating ESC 2024. ACE lists "prior stroke or TIA" without systemic embolism; ESC includes it. ESC followed.
- ACE vascular disease: prior MI, PAD, aortic plaque. ESC is wider (also angina, revascularisation, and more). ACE heart failure includes hypertrophic cardiomyopathy.
- ACE point values were scrambled in the text on two of three reads; points rest on ESC.
- At score 1 ACE names higher risk: age 65-74; HF >=35 y; hypertension or diabetes >=50 y; vascular >=55 y. Not in the function's output.
- Mechanical valve or moderate-severe mitral stenosis: ACE says anticoagulate whatever the score (warfarin). The function has no input for this.

## QTc
| Used | Where |
|---|---|
| Bazett QT/RR^1/2; Fridericia QT/RR^1/3; Framingham QT+0.154(1-RR), seconds | PMC4937268, Methods, "QT Correction" |
| Framingham in ms: QT+0.154(1000-RR) | PMC4724451 |
| Hodges QT+1.75(HR-60) ms | PMC4937268 as corrected by PMC6201387; equals QT+105(1/RR-1) in PMC4724451 |
| Prolonged: >=460 women, >=450 men | AHA/ACCF/HRS 2009 part IV, hrsonline.org PDF, p. e246; also cited in PMC4724451 |

- Hodges: the original paper has 0.00175 (seconds); its published correction has 1.75 (right only with QT in ms), though the paper says its formulas are in seconds. Both agree once units are handled.
- Fridericia exponent: 1/3 in PMC4937268, 0.33 in PMC4724451. 1/3 used.
- PMC4937268 uses 470 ms for women as its "clinical standard"; AHA says 460. AHA used.
- AHA advises linear regression, not Bazett, and no rate correction when RR varies a lot (e.g. AF).
- Applying the limits to the rounded value is from the task, not a source.

## eGFR
| Used | Where |
|---|---|
| 142; kappa 0.7 F/0.9 M; alpha -0.241 F/-0.302 M; -1.200; 0.9938^age; 1.012 F | kidney.org CKD-EPI 2021 page; NIDDK adult equations page |
| umol/L / 88.4 = mg/dL; age 18+ | NIDDK page |
| G1 >=90, G2 60-89, G3a 45-59, G3b 30-44, G4 15-29, G5 <15 | KDIGO 2024 figure (PMC10928012 fig 2); kidney.org "How to classify CKD" |
| Whole-number rounding | KDIGO 2024 summary, Table 11 |

- Half-up on ties is from the task; no source states a tie rule.
- Under 18 raises ValueError (my choice). G1/G2 alone is not CKD without other markers (own knowledge).
