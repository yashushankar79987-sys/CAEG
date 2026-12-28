# Solid Edge 2D Drafting Studio

A browser-based 2D CAD drafting application modeled after **Siemens Solid Edge 2D Drafting**.

## Features & Tools
- **Draw Tools:** Line (`L`) with continuous chaining, Rectangle by 2 Points (`R`), Rectangle by Center, Circle by Center (`C`), Circle by 3 Points, Arc by 3 Points (`A`), Regular Polygon (3–12 sides), Reference Point (`P`), and 1-click `XY` Reference Line (`VP`/`HP`).
- **Solid Edge Dynamic Input HUD:** Live `Length` / `Angle` / `Width` / `Height` / `Radius` inputs near the cursor — press `Tab` or type digits directly and press `Enter` for exact dimensions.
- **Modify Tools:** Trim (`T`), Extend (`E`), Fillet (`F`), Chamfer, Offset (`O`), Mirror (`M`), Move/Copy (`V`), and Rotate.
- **IntelliSketch Snapping:** Endpoint, Midpoint, Center, Intersection, Horizontal/Vertical alignment guides, Angle increment guides (`15°`, `30°`, `45°`), and Grid snap.
- **Dimension & Annotation:** Smart Dimension (`D`) for Linear length, Circle/Arc Radius & Diameter, and Angle Between two lines, plus notation Text/Labels (`X`, `Y`, `VP`, `HP`, `a'`, `a`, `b'`, `b`).
- **Line Styles:** Visible Edge, Projection/Thin, Hidden Dashed, and Center Axis (Dash-Dot).
- **PathFinder & Properties:** Entity tree, coordinate/length/angle/style editor, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), SVG/PNG/JSON export, and Light Sheet vs. Blueprint theme.
- **Mobile Touch Version (`mobile.html`):** Auto-opens on screens `≤ 768px` (or via **📱 Mobile View**). Includes 1-finger drawing/editing, 2-finger pinch-to-zoom & pan, bottom thumb tool strip, slide-up `Draw` / `Modify` / `Snaps & View` / `Inspector` drawers, touch Dynamic Input HUD with `Apply`, and PWA manifest (`manifest.webmanifest`).

## Run Locally
```powershell
cd C:\Users\yashu\.gemini\antigravity\scratch\solid-edge-practice
node server.mjs
```
Then open `http://127.0.0.1:4173` in your browser.
