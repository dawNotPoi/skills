# Design Tokens & SVG Building Blocks

Use these tokens as the default visual system for `handdrawn-svg-diagram` so diagrams across a tutorial series or blog share one cohesive aesthetic.

## 1. Typography & Sketch Filter (`<defs>`)

```xml
<defs>
  <style>
    @import url('https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.7.0/style.css');
    .hand {
      font-family: 'LXGW WenKai Screen', 'LXGW WenKai', 'Excalifont', 'Virgil', 'KaiTi', 'STKaiti', 'Segoe Print', cursive, sans-serif;
    }
    .mono {
      font-family: 'JetBrains Mono', 'Cascadia Code', ui-monospace, Consolas, monospace;
    }
  </style>

  <!-- Subtle hand-drawn displacement: apply to shapes/paths only, never to text -->
  <filter id="sketch" x="-3%" y="-3%" width="106%" height="106%">
    <feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="2" seed="7" result="noise"/>
    <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.5" xChannelSelector="R" yChannelSelector="G"/>
  </filter>

  <!-- Open hand-drawn V arrowhead (duplicate per semantic stroke color) -->
  <marker id="arrBlue" viewBox="0 0 14 14" refX="10" refY="7" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
    <path d="M 2 3 Q 7 6 11 7 Q 6 8.5 2.5 11.5" fill="none" stroke="#2B6CB0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  </marker>
</defs>
```

## 2. Warm Paper & Semantic Color Palette

| Semantic Role | Fill | Stroke / Accent | Primary Text | Secondary Text |
| --- | --- | --- | --- | --- |
| **Paper Canvas** | `#FAF8F5` | `#EAE4DA` (inner frame) | `#1F2937` | `#6B7280` |
| **Compile / Build / Input (Amber)** | `#FEF5E4` | `#C26A18` | `#7C2D12` | `#92400E` |
| **Macro Flow / Runtime (Blue)** | `#EDF5FD` / `#F1F7FE` | `#2B6CB0` / `#63A4E5` | `#1E3A8A` | `#1E40AF` |
| **Core Engine / State / Queue (Purple)** | `#F3EEFC` | `#6B46C1` / `#8B6CD9` | `#3B0764` | `#5B21B6` |
| **Output / DOM / Storage (Green)** | `#E3F6EC` / `#F0FDF4` | `#2F855A` | `#1C4532` | `#276749` |
| **Warning / Callout / Diff (Rose)** | `#FFF1F2` | `#BE185D` | `#881337` | `#9F1239` |
| **Code Evidence Block (Slate)** | `#1E293B` | none | `#E2E8F0` | `#94A3B8` (comments) |

Code syntax accent colors inside `#1E293B` blocks:
- Keywords / tags: `#7DD3FC`
- Strings / props: `#FDE68A`
- Identifiers / keys: `#F472B6`
- Functions / refs: `#6EE7B7`
- Imports / symbols: `#C4B5FD`

## 3. Mode B: Minimalist Editorial Data Chart Tokens

For benchmark and metric comparison SVGs:

- **Canvas**: `#FFFFFF` or `#FAF8F5`, no drop shadows, no outer box clutter.
- **Horizontal gridlines**: `stroke="#E5E7EB" stroke-width="1"`, light y-axis ticks in `#9CA3AF`.
- **Baseline bars**: `#CBD5E1` (neutral cool gray) with top corner radius `rx="6"`.
- **Highlight bars** (winning / target series): `#E11D48` (editorial coral-red) or `#2563EB` (crisp blue).
- **Direct labels**: Place exact formatted numbers (`12.4 ms`, `3.2x`) directly above each bar in `.mono` bold so readers never have to eyeball gridlines.

## 4. XML Validation Commands

Run one of these after creating or editing any `.svg`:

```powershell
# Windows PowerShell
$ErrorActionPreference = 'Stop'
[xml](Get-Content 'path/to/diagram.svg' -Raw -Encoding UTF8) | Out-Null
Write-Output 'SVG_XML_OK'
```

```bash
# Python (cross-platform)
python3 -c "import xml.etree.ElementTree as ET; ET.parse('path/to/diagram.svg'); print('SVG_XML_OK')"
```
