---
name: spec-driven-workflow
description: Spec-first engineering workflow for feature delivery, PRD single source of truth, long discussion logs, change records, coding discipline, and user-approved commits. Use when implementing or maintaining features in a project that values spec-code consistency and structured handoffs.
---

# Spec-Driven Workflow

Use this workflow to keep product specs, engineering discussions, implementation, review, and commits aligned without relying on chat history as the source of truth.

## Workflow stages

```text
Align on plan
-> Update PRD / spec (single source of truth, when behavior or contracts change)
-> Implement code
-> Pre-commit review (use code-review-gate when available)
-> Verify (lint / typecheck / build / runtime checks)
-> Update change log (when requested or before commit)
-> User-confirmed commit
```

Small, unambiguous, already-authorized edits (such as copy tweaks or localized bug fixes that do not alter contracts) may skip heavy ceremony and take the fast path.

## 1. Spec as single source of truth

- Treat the target project's module PRD, spec, or plan documents (for example `docs/<module>/PRD.md`) as the single source of truth for requirements, API contracts, permissions, edge cases, and interaction semantics.
- Read the relevant spec before writing code so existing components, APIs, and constraints are reused instead of reinvented.
- When requirements, defaults, validation bounds, error codes, or interaction rules change, update the spec first and keep spec and code changes in the same commit.
- Never silently invent unapproved product behavior for implementation convenience, and never use existing buggy code to redefine the spec. If code and spec conflict, surface the conflict to the user and align both.
- After editing, explicitly report which spec sections were updated alongside the code changes.

## 2. Long discussion distillation (`discussion.md`)

When an architecture or feature discussion grows long, distill decisions into an append-only module discussion log (for example `docs/<module>/discussion.md`) so the next session or agent does not need to re-read full chat transcripts.

Trigger a discussion log update when any of the following occur:
- A discussion runs past ~20 turns without concluding.
- Three or more material design decisions have been made.
- The user asks to save notes or pause and continue later.
- A session ends with unresolved design work.

Keep entries concise: record **Decided (with 1-line rationale)**, **Open questions**, **Key context for next agent (branch, related spec, core tension, key files)**, and a **3-5 sentence summary**. Never paste raw chat transcripts, and never use `discussion.md` to replace the authoritative PRD/spec.

## 3. Coding discipline

Adapt to the target repository's existing language and conventions; apply these defaults unless project rules specify otherwise:

- **Cohesion over mechanical splitting**: keep hand-written source files focused on a clear responsibility (soft ceiling ~1500 lines including comments/blank lines). Do not cram code to lower line counts, and do not split tightly coupled logic into meaningless forwarding wrappers.
- **Layer boundaries**: respect the project's layering (for example Route -> Controller/Service -> Model) and avoid cross-layer shortcuts or circular dependencies.
- **Types and safety**: avoid `any` in TypeScript; give exported functions, types, and components explicit contracts. Never hardcode secrets or environment-specific config; read from validated `env`/config modules.
- **Documentation comments**: add JSDoc/TSDoc for exported functions (documenting parameters and return values) and for non-obvious internal logic (state transitions, side effects, edge cases). Explain intent and constraints rather than restating the code.
- **Safe deletion**: verify no callers remain before deleting code; ask when uncertain.

## 4. Change log and controlled commits

- Maintain daily or project-standard change logs (for example `docs/changes/YYYY-MM-DD.md`) only when requested or when preparing a commit, recording changed files, reason, and review outcome.
- **Never commit automatically** unless the user explicitly asks to commit.
- Before committing:
  1. Ensure spec updates and change logs (if used by the project) are included.
  2. Run `git status` and summarize changed files.
  3. Present the proposed commit message (`<type>(<scope>): <subject>`) and wait for user confirmation before staging/committing when approval is required.
