# Planning decisions

Settled by the owner, 2026-12-22 SGT:

1. Audience: the owner first; code public, with a link colleagues can open.
2. Devices: phone and own laptop. Hospital computers are out of scope.
3. Adding and changing: Claude drafts new calculators from the paper and the owner approves; small edits happen in the app.
4. First set: CHA2DS2-VA, HAS-BLED, GRACE, HEART, Wells (PE and DVT), CURB-65, CKD-EPI 2021, Cockcroft-Gault, MELD, QTc with several formulas (Bazett etc.), RCRI, PESI and sPESI (both on one page).
5. Personal notes: text with links, no photos.
6. Results: copy a one-line summary. No stored results or patient data.

Round 2:

7. Versions of a calculator: all results shown together, one marked default. QTc default is Bazett, with a warning at fast or slow heart rates.
8. With the result: score, risk, source, AND what the guideline says to do (the owner chose this over score and risk only).
9. Phone to laptop: save a backup file and load it on the other device. No sign-in. Optional sync later.
10. In-app edits affect only that device, are marked, and can be restored. Notes are private.
11. Accuracy bar: no room for error. Automatic tests, then the owner's approval, plus a separate agent audit (owner's request). Process agreed in 13.
12. Code: new public GitHub repository, hosted on GitHub Pages, labelled work in progress.

Round 3:

13. Release check: (a) every cut-off, point and action listed beside the source text; (b) two agents build separately from the paper, outputs compared over every input combination for point scores and a wide range plus all cut-offs for formulas; (c) a third agent audits against the paper; (d) the owner checks and approves. Repeated for every change to a published calculator.
14. Sign-off: the owner only. Personal use for at least about 6 months. Revisit a second doctor before sharing with colleagues.
15. Source of actions: ideally the score's own paper. Otherwise Singapore guidelines, then ESC/AHA/ACC. NICE is least relevant.
16. In-app edits may change cut-offs; the checked original result is always shown beside the edited one.
17. Inputs start on the healthier answer (the owner chose this over requiring every answer).
18. SI units by default, tap to switch, warning for implausible values.
19. "Last checked" date, with a visible flag after 12 months.

Round 4 (the owner agreed to all; shared understanding confirmed 2026-12-22 SGT):

20. If a newer guideline differs from the score's paper, show the paper's action with a clear "newer guideline differs" line under it.
21. When ESC and ACC/AHA disagree and there is no Singapore guideline, ESC leads and the ACC/AHA version is shown below it.
22. Yes/no items start on the healthier answer. Numbers and sex must be entered before a result appears. "N items left at default" shows beside the result and in the copied summary.
23. First version: CURB-65, CHA2DS2-VA, QTc and CKD-EPI 2021. The rest follow in batches.
24. Papers and approvals go through this project. "Removing" a calculator hides it on that device and can be undone. Labelled as a personal tool. No tracking, ads or sign-in; works offline.

After the mockups (2026-12-22 SGT):

25. Name: BedScore. Style: the clean list.
26. Results with a normal value, such as QTc and eGFR, show a bar with the limit marked on it.

After trying the first version (2026-12-22 SGT):

27. QTc: heart rate and QT can each be typed as small boxes at 25 mm/s. It has a guide to measuring the QT, and each formula has a note on what it's good and bad for.
28. Cardiology set added: RCRI, DASI, GRACE, HAS-BLED, creatinine clearance, H2FPEF, OPTICS and right heart catheter numbers.
29. The home screen shows a simple figure in a bed holding up a score.
30. Clearance and catheter cut-offs use the exact number, not the rounded one shown, so rounding can't move a patient into the wrong dose band (found by the audit).
31. Left out on purpose: SG-FRS-2023, because its exact tables could not be found (use the official calculator), and an infusion dose converter, because dilutions differ between hospitals.
32. In-app editing of cut-offs is removed (replaces 10, 16 and the second half of 3). Only three calculators had it, and changes to a calculator go through the release check instead.
33. The app opens from its saved copy and updates in the background. The owner accepts that a correction shows one opening late.
34. "What to do" shows the action and anything unsafe to miss. Comparisons between guidelines and background are folded under More detail.
35. The personal note sits just under the result.
36. No result shows until something is answered. One button answers everything at the healthier default.
37. A calculator opens on its score and its inputs. Notes, who it's for, guides and sources sit at the bottom (replaces 35).
38. Every point score opens at 0 with its result showing (replaces 36). DASI therefore starts at 0, with every activity at no (replaces the healthier default for DASI).
39. QTc takes heart rate in beats a minute only. The QT can still be typed in small boxes (replaces part of 27).
40. The home graphic and icon show the patient from the front, holding a score card (replaces 29).
41. Hints under inputs are kept to a line or two, without dropping any criterion. A selected answer is red only when it scores points. Anything in "Who it's for" that is unsafe to miss is repeated under What to do.
42. Calculators that start with a number open with the keypad ready.
