# Bedscore

A light web app of clinical calculators that its owner can add to, change and annotate. Built for one doctor first, with a public link that colleagues can open.

## Language

**Calculator**:
One clinical tool that turns a set of patient inputs into a Result, such as CURB-65 or QTc. Covers both points-based scores and formulas.
_Avoid_: Score, tool, algorithm (as names for the whole thing)

**Personal Note**:
The owner's own short text on a Calculator, with links if wanted. Never contains photos or patient details.
_Avoid_: Pearl, comment, annotation

**Result**:
What a Calculator gives for the inputs entered now. It is never kept once the user moves on.
_Avoid_: Record, history

**Result Summary**:
A one-line text version of a Result, made to be pasted into clinical notes.
_Avoid_: Report, export

**Draft**:
A new Calculator prepared by Claude from a source paper, which the owner has not yet approved.
_Avoid_: Pending, unverified calculator

**Version**:
One published variant of a Calculator, such as Bazett or Fridericia for QTc. All Versions are shown together, with one marked as the default.
_Avoid_: Formula option, edition

**Guideline Action**:
What the Calculator's source paper, or else a named and dated guideline, says to do at a given Result. Shown beside the Result with its source.
_Avoid_: Advice, recommendation, management

**Local Edit**:
A change the owner makes to a Calculator in the app. It stays on that device, is marked as edited, and can be undone to restore the published original.
_Avoid_: Customisation, fork

**Default Answer**:
The answer an input starts with, always the healthier option (for example, eGFR above 30: yes).
_Avoid_: Blank, unanswered

**Release Check**:
The full set of steps a Calculator must pass before it is published or republished. Any disagreement blocks release.
_Avoid_: Review, QA
