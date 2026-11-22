# 03: A call failing on a retired model points to Settings

**What to build:** When a Claude call fails because the SDK says the Model is unavailable or unknown (it was retired, say, and the learner hasn't pressed Update models), the error the learner sees ends with "Choose another Model in Settings (try Update models)". Nothing switches by itself, and other failures look exactly as they do today. Spec: `.scratch/model-and-directions/spec.md` (Retired model).

**Blocked by:** 01

**Status:** ready-for-agent

- [x] A failed Claude call whose SDK error says the model is unavailable or unknown shows the learner's usual error plus the Settings hint, in both Languages. Check the real SDK's wording for this error, and record what was matched.
- [x] Other failures are unchanged, and the Model and Effort Settings are never changed by a failure.
- [x] API test with a scripted runner that fails with a model-unavailable error, and with an unrelated error.
- [x] Guides: 03 (the retired-model hint).

## Comments

- 2026-11-22: Built.
  - **What was matched, and why** (Agent SDK 0.3.307, bundling Claude Code 2.1.307):
    - The SDK has no error result subtype for a bad Model: `SDKResultError.subtype` is only `error_during_execution`, `error_max_turns`, `error_max_budget_usd` or `error_max_structured_output_retries`. A failed API call comes back as an `assistant` message with `error: SDKAssistantMessageError`, whose values include `model_not_found`, and its text as content; the result after it has `is_error: true` and no structured output.
    - The CLI (in `@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe`) gives `model_not_found` for a 404 `not_found_error` on `model:` (and Bedrock's "model id" errors). Its words, with `--model` as the SDK-mode command: "There's an issue with the selected model (<model>). It may not exist or you may not have access to it. Run --model to pick a different model.", or, when it knows a newer model of the family, "The model <model> is not available on your <provider> deployment. Try --model to switch to <newer>, or ask your admin to enable this model." Bedrock's is "API Error (<model>): <message>." with no fixed words.
    - So the SDK runner matches the structured flag, which covers every wording, and the step caller also matches those two wordings in any error's message, for an error that reaches it some other way (and for the scripted runner). No automated test covers the flag path, as it needs the real login and a Model it refuses.
  - **New exports**:
    - `ModelUnavailableError` (`server/claude/runner.ts`): thrown by `sdkRunner` (`runQuery`) when an `assistant` message has `error: "model_not_found"` and no successful result follows, with that message's text (or "The model <model> is unavailable." when it has none).
    - `isModelUnavailable(error)` and `withModelHint(request, work)` (`server/claude/stepCaller.ts`). `withModelHint` wraps `runner.run` in `callStep` and `runner.compact` in `modeSteps.compact`. On a model failure it throws a plain `Error` (cause: the original) whose message is `server.modelUnavailable(<SDK text>)`, in the call's Language; every other failure, a cancel included, is rethrown untouched.
  - **Strings** (`server.modelUnavailable(reason)`): "<reason as a sentence> Choose another Model in Settings (try Update models)." / "<reason as a sentence>请在设置里选择其他模型（可以试试“更新模型”）。" The Chinese matches ticket 01's 设置 and 更新模型.
  - **Decisions where the spec was silent**:
    - The hint is in the Language the call was made in (the call reads it as it starts), not the Language when the error is shown; the SDK's own text stays as the SDK wrote it (English).
    - The hint ends with a full stop, and the SDK text is made a sentence first (`sentence`), as `filesNotWritten` does.
    - Retry resends the same command, which runs on whatever Model is in Settings by then.
    - The SDK runner's other failure messages are unchanged: only the `model_not_found` case gains the SDK's text.
    - A Translate run that fails on the Model after some pieces already failed shows the hint inside `translation.stopped(...)`, so there it is not the last sentence.
  - **Tests**: `server/api/retiredModel.test.ts` (both wordings, Chinese, a `ModelUnavailableError` in other words, a failed Compact, Settings unchanged across a restart, and three unrelated failures shown as before).
  - **Guides**: 03 §3.2 (the retired-model paragraph after the stream reading).
- 2026-11-22: Review fixes. `ModelUnavailableError` now carries the call's Model and the SDK's words, if any. With no words, the step caller says "The model <model> is unavailable." / "模型 <model> 不可用。" (`server.modelNotAvailable`) before the Settings hint, so the runner no longer words it in English. Tested in both Languages.
