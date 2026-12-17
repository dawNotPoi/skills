# Development

[development-discovery](development-discovery/SKILL.md) guides a developer from
an incomplete project or feature idea to explicit decisions, a specification,
and a scoped implementation plan. It checks readiness rather than requiring
an interview for every edit.

[project-agent-bootstrap](project-agent-bootstrap/SKILL.md) initializes or
refactors a repository's long-lived Agent instruction layer. It separates one
canonical project memory from thin Claude/Cursor/other host adapters, reusable
Skills, project-specific Skill adapters, and feature docs so instructions do not
drift into duplicated prompt stacks.

[learn-codebase](learn-codebase/SKILL.md) builds an evidence-backed mental model.
Use its guided-learning mode only when learning is the user's goal. Existing
feature work normally needs a narrow repository inspection, not a full lesson.

[spec-driven-workflow](spec-driven-workflow/SKILL.md) keeps specs/PRDs as the
single source of truth across feature delivery, distills long discussions into
module discussion logs, enforces coding discipline, and gates commits behind
explicit user approval.

[code-review-gate](code-review-gate/SKILL.md) provides a pre-commit static code
and UI review checklist that strictly separates static review findings from
build, runtime, or visual verification evidence.

[react-component-architecture](react-component-architecture/SKILL.md) defines a
layered React packaging convention using PascalCase component folders, single
default-export `index.tsx` entries, co-located private hooks/models/styles, and
pure TypeScript domain engines separated from React hooks.

After readiness, combine `spec-driven-workflow` and `code-review-gate` with
the relevant UI or engineering specialist skills.
