---
name: handdrawn-svg-diagram
description: Create publication-grade hand-drawn paper-style SVG architecture diagrams and minimalist editorial SVG data charts for Markdown tutorials, technical blogs, and docs. Use when the user wants warm, clear, colorful, hand-lettered diagrams (Excalidraw-style with LXGW WenKai typography) or clean benchmark charts embedded in Markdown without relying on rigid Mermaid boxes or bitmap screenshots. Do not use for interactive HTML apps or production UI components.
---

# Hand-Drawn Paper SVG Diagrams

Generate crisp, self-contained `.svg` diagrams that look like warm technical book illustrations rather than stiff corporate flowcharts, and embed them cleanly into Markdown (`![title](./assets/name.svg)`).

Before writing SVG code, read [references/design-tokens.md](references/design-tokens.md) for the exact color palette, typography stack, sketch filter, arrow markers, and XML safety rules.

## Choose The Right Mode

Pick the mode that matches what the diagram is proving:

| Mode | Best for | Visual language |
| --- | --- | --- |
| **A. Hand-drawn paper diagram** | Architecture layers, macro/micro cycles, execution pipelines, state machines, memory layouts | Warm paper ground (`#FAF8F5`), `LXGW WenKai` hand-lettered Chinese/English font, soft pastel fills, subtle `#sketch` hand-drawn stroke filter, curved Bézier arrows, free-floating annotations, dark code-evidence blocks |
| **B. Editorial data chart** | Benchmarks, latency, hit rates, before/after comparisons | Flat SVG without shadows or heavy borders, subtle horizontal gridlines, rounded bars, direct numeric labels on top of bars, restrained two-color contrast (neutral gray baseline + one accent highlight) |

If a diagram mixes a conceptual architecture with a benchmark, split them into two focused SVGs rather than cramming both into one canvas.

## Design Before Coding SVG

1. **Make a visual argument, not a card grid**: Choose a spatial structure that mirrors the mechanism (concentric/nested orbits for macro vs. micro cycles, left-to-right assembly line for compiler pipelines, tree/linked nodes for data structures).
2. **Default to free-floating text**: Titles, subtitles, phase labels, and margin notes should float directly on the paper background. Add boxes only when grouping elements, anchoring arrows, or representing a concrete system entity.
3. **Include concrete evidence artifacts**: For technical diagrams, show real syntax, function calls, symbols, or data payloads inside compact dark slate code blocks (`#1E293B`) instead of abstract placeholders like `Input` or `Process`.
4. **Keep hierarchy readable at 100% width**: Use generous canvas widths (`1080–1180px`), clear font-size hierarchy (title `24–28px`, section `15–17px`, body `13–14px`, code `11.5–12.5px`), and comfortable whitespace so text never crowds borders or crosses arrows.

## Authoring Rules

- **Warm paper + soft semantics**: Use `#FAF8F5` background with `#EAE4DA` inner frame. Assign each semantic role one soft pastel fill + darker matching stroke from [references/design-tokens.md](references/design-tokens.md); avoid neon gradients and heavy drop shadows.
- **Hand-lettered typography**: Load `LXGW WenKai Screen` via `@import` inside `<defs><style>` with graceful local fallbacks (`'LXGW WenKai Screen', 'LXGW WenKai', 'Excalifont', 'Virgil', 'KaiTi', 'STKaiti', 'Segoe Print', cursive, sans-serif`). Pair with crisp monospace for code and identifiers.
- **Organic lines without losing sharpness**: Apply `filter="url(#sketch)"` (`scale="1.4"` to `1.8`) to shapes and arrows, **never** to text elements (text must stay razor-sharp). Prefer quadratic/cubic curves (`Q` / `C`) and open hand-drawn V arrowheads over stiff right-angle polylines.
- **Standalone & portable**: Always set `xmlns="http://www.w3.org/2000/svg"`, `viewBox`, `width`, and `height`. Keep all styles and markers self-contained inside `<defs>` so the SVG renders identically in GitHub, VS Code, Typora, Obsidian, and browsers.

## Mandatory XML & Visual Sanity Gate

Before finishing any `.svg` file, verify all of the following:

1. **Strict XML parse check**: Parse every written `.svg` with an XML parser (for example PowerShell `[xml](Get-Content file.svg -Raw -Encoding UTF8)` or Python `xml.etree.ElementTree.parse("file.svg")`).
2. **Zero illegal XML constructs**:
   - Never put `--` inside XML comments (`<!-- ... -->`) — e.g. write `(surface-paper)`, never `(--surface-paper)`.
   - Escape all literal `<`, `>`, and `&` inside `<text>` nodes as `&lt;`, `&gt;`, and `&amp;`.
3. **Collision & overflow check**: Confirm every `<text>` coordinate sits comfortably inside its container width/height, code lines do not clip past the dark code box, and arrows do not cut across text.
4. **Markdown link check**: Verify the relative path in Markdown matches the exact saved filename.
