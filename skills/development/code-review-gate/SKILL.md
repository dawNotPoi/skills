---
name: code-review-gate
description: Pre-commit static code and UI review gate covering architecture boundaries, layering, code quality, dangerous operations, and strict separation of static review from runtime verification evidence. Use before committing code or when asked to review diffs.
---

# Code Review Gate

Perform a disciplined static review on the actual diff before committing or handing off changes. When invoked as a review-only request, do not edit files unless the user asks for fixes.

## Review process

1. Inspect the real diff (`git diff`, staged changes, or target patch) rather than relying on memory.
2. Check changes against the target project's rules, specs/PRDs, and the checklist below.
3. Separate **blocking issues** (bugs, regressions, security/permission leaks, contract drift) from **non-blocking suggestions**.
4. Report **static review results** and **runtime/build/visual verification evidence** separately.

## Checklist

### 1. Architecture and contracts (highest priority)
- [ ] Files live in the right layer and module directory; domain-specific code is not dumped into generic shared folders.
- [ ] No cross-layer shortcuts (for example routes directly querying the database) and no circular dependencies.
- [ ] No hardcoded secrets, credentials, or environment-specific endpoints.
- [ ] API, schema, permission, and behavior changes match the project's PRD/spec and do not introduce silent regressions.

### 2. Code quality and safety
- [ ] Single-file responsibilities stay cohesive; no unnecessary re-export barrels or over-fragmented wrappers.
- [ ] Types are explicit; no unchecked `any` casts or schema bypasses.
- [ ] Error handling is explicit (structured errors, logging where appropriate, no swallowed failures).
- [ ] Dangerous operations (deletions, overwrites, permission changes, destructive migrations) keep proper confirmation, authorization, and recovery semantics.
- [ ] No unrequested dependencies or heavyweight framework replacements introduced.

### 3. UI static review (when UI files changed)
- [ ] Controls correspond to real backend/business contracts (no dead buttons, fake search bars, or placeholder controls shipped as real UI).
- [ ] Interactive targets have sane hit areas, keyboard/focus handling, and do not rely exclusively on hover when touch or keyboard matters.
- [ ] Long text overflow, empty states, loading states, and error recovery are handled cleanly.
- [ ] Visual tokens, icons, and brand assets stay consistent with the project's design system.

## Verification evidence rule

- **Build / lint / typecheck success is not visual or behavioral acceptance.**
- If browser, simulator, or live runtime checks were not actually executed, explicitly state that only static review and build/typecheck were completed; never claim visual QA or runtime behavior passed without real evidence.
- When writing via remote "write-is-commit" APIs, complete the full static review **before** invoking the write tool.
