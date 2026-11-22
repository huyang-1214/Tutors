# 03: A call failing on a retired model points to Settings

**What to build:** When a Claude call fails because the SDK says the Model is unavailable or unknown (it was retired, say, and the learner hasn't pressed Update models), the error the learner sees ends with "Choose another Model in Settings (try Update models)". Nothing switches by itself, and other failures look exactly as they do today. Spec: `.scratch/model-and-directions/spec.md` (Retired model).

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] A failed Claude call whose SDK error says the model is unavailable or unknown shows the learner's usual error plus the Settings hint, in both Languages. Check the real SDK's wording for this error, and record what was matched.
- [ ] Other failures are unchanged, and the Model and Effort Settings are never changed by a failure.
- [ ] API test with a scripted runner that fails with a model-unavailable error, and with an unrelated error.
- [ ] Guides: 03 (the retired-model hint).
