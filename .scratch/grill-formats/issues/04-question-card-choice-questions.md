# 04: The Question card for choice Questions

**What to build:** A choice Question shows its options as radio buttons (Single choice) or checkboxes (Multiple choice), with Submit, Hint and Give up. Once answered, each pick is marked right or wrong, the right options are marked, and the explanation and quote follow. An Open answer works as today. Spec: `.scratch/grill-formats/spec.md` (Question card).

**Blocked by:** 02 (the record and the answer command)

**Status:** ready-for-agent

- [ ] Options are rendered through MathText, so `$…$` maths shows. Radio buttons for Single choice, checkboxes for Multiple choice, with a "Pick all that apply" note.
  - Submit is enabled once something is picked.
  - There is no busy wait for a choice Answer. A Hint still shows busy, as today.
- [ ] After the Answer, or a Give up:
  - the picks are marked ✓ or ✗;
  - the right options are marked;
  - the Verdict, the explanation (the feedback, with Simplify) and the quote with its source link are shown, reusing the existing feedback component.
- [ ] Reuse Learn's Quiz pieces where it's clean. Keep keyboard and screen-reader use: a fieldset with a legend, and labelled inputs.
- [ ] Strings in both Languages.
- [ ] Component tests for Single and Multiple, before and after answering, in English and Chinese. Plus an API round-trip test if the page wiring needs one.
- [ ] Guide 04: the choice Question card, with exact English labels.

## Comments
