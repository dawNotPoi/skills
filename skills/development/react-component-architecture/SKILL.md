---
name: react-component-architecture
description: Layered React component packaging and directory ownership conventions using PascalCase feature/component folders with single default-export index.tsx, co-located private hooks/models/styles, pure TS domain engines separated from React hooks, and no multi-component barrel re-exports. Use when creating, splitting, or refactoring React pages and composite components.
---

# React Component Architecture

Use this convention when creating, splitting, moving, or refactoring React route views and composite components so component ownership stays local, readable, and free of sprawling shared folders.

Respect existing repository conventions first: apply this structure to new or actively refactored modules rather than bulk-renaming unrelated legacy directories.

## Five core rules

1. **Composite component packages (`PascalCase/` + single-component `index.tsx`)**
   - Any route view or composite component that owns private subcomponents, styles, hooks, or models lives in a `PascalCase` directory named after the component.
   - `index.tsx` assembles internal pieces and default-exports **one** main component matching the folder name (`export default function <FolderName>`).
   - Router configs import only the view package entry (for example `import("./views/MeetingRoom")`) without reaching into internal files.
   - **Never** turn `index.tsx` into a multi-component barrel file (`export { A, B, C }`).

2. **Hierarchical tree encapsulation**
   - Simple private leaf components live as `PascalCase.tsx` inside their owning package and are declared at module top level (never defined inside a parent render function).
   - Sub-regions with multiple parts become nested `PascalCase/index.tsx` sub-packages.
   - Small leaves shared by sibling packages are lifted to the nearest common parent package. **Never import another sibling package's private files.**

3. **Co-locate by real scope**
   - Hooks (`useXxx.ts`), pure helper models (`camelCase.ts`), and component styles (`style.css`) used by a single package stay inside that package.
   - Logic mounted only during one workflow phase belongs inside that phase's package.
   - Promote code to top-level shared directories (`src/components/`, `src/hooks/`, `src/lib/`) only when reused across multiple views. Shared layers **must never** import from `views/`.

4. **Separate pure TypeScript domain engines from React hooks**
   - Framework-independent logic (media capture, WebRTC/networking, state machines, protocol parsers, caches) lives in dedicated `camelCase/` engine directories (for example `media/`, `rtc/`, `engine/`).
   - `hooks/` contains only React hooks (`use*.ts`). Do not hide non-React classes or protocol engines inside `hooks/`.

5. **Gradual migration**
   - Apply this architecture to newly created or refactored views/components.
   - Do not mass-rename stable legacy directories or change existing CSS class names during unrelated tasks.

## Naming quick reference

| Artifact | Convention | Example |
| --- | --- | --- |
| View / composite component folder | `PascalCase/` | `views/MeetingRoom/`, `MeetingSession/` |
| Package entry | `index.tsx` (single default export) | `MeetingSession/index.tsx` |
| Private leaf component | `PascalCase.tsx` | `ParticipantAvatar.tsx` |
| React hook | `useXxx.ts` | `useMeetingPing.ts` |
| Pure model / engine / helper | `camelCase.ts` | `connectionStatus.ts`, `peerNetwork.ts` |
| Pure TS domain engine folder | `camelCase/` | `media/`, `rtc/` |
| Package-local stylesheet | `style.css` | `MeetingLobby/style.css` |

## Example layout

```text
MeetingRoom/
├── index.tsx                  # Route entry composing phases
├── types.ts                   # Cross-phase shared types
├── media/                     # Pure TS engine shared across phases
├── hooks/                     # Cross-phase React hooks only
└── components/
    ├── MeetingAccess/         # Phase 1 with private hook + model
    ├── MeetingLobby/          # Phase 2 with local style.css
    └── MeetingSession/        # Phase 3
        ├── index.tsx
        ├── style.css
        ├── rtc/               # Pure TS WebRTC / signaling engine
        ├── hooks/             # Session-only React hooks
        ├── model/             # Session-only pure models
        ├── MeetingTopBar/
        └── MeetingSidePanel/  # Nested sub-packages for tabs/panels
```

## Self-check before finishing

- [ ] Composite component folder is `PascalCase`, and `index.tsx` default-exports one matching component (no multi-export barrel).
- [ ] No cross-sibling private imports and no deep relative climbs into private files.
- [ ] Package-private hooks, pure models, and styles are co-located inside their owning package.
- [ ] Non-hook TypeScript engines are separated from `hooks/`.
- [ ] Shared layers do not import from `views/`; routers import only view package entries.
