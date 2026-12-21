# Changelog

All notable changes to **Passable Solar Flow Card** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-21

### Changed
- **Active Load Branches off Home Load**: Removed the separate Active Loads row below the diagram and rendered active high-draw appliances directly as **directional SVG branches off the Home Load node** (inspired by `power-flow-card-plus` individual devices).
  - Branches 1 & 2 flank Home Load (zero extra vertical height when 0–2 loads are active).
  - Branches 3 & 4 smoothly expand downward with curved SVG paths oriented strictly Home → Appliance so arrowheads and optional CSS pulse animation always flow outward.
  - Overflow count (`+N`) appears as a compact chip inside the Home Load header.

## [1.0.0] - 2026-12-21

### Added
- Initial release of **Passable Solar Flow Card** (`custom:passable-solar-flow-card`), an ultra-low-CPU Material 3 Expressive replacement for WebGL-heavy solar flow cards.
- **Hub Flow 2D SVG diagram** (Solar top, Grid left, Battery right, Home bottom) with source-to-sink oriented paths so directional arrows and optional CSS `stroke-dashoffset` pulse animations always move in the true direction of power flow.
- **Performance controls**: Zero `requestAnimationFrame` loops, zero WebGL, zero SVG blur/shadow filters, `shouldUpdate()` filtering on tracked entities with configurable `min_update_interval_ms`, and automatic animation pause on `document.hidden` / `prefers-reduced-motion: reduce`.
- **Animation mode toggle**: `static` (0% idle CPU, default) or `pulse` (lightweight CSS-only directional drift).
- **Dynamic Active Appliances section**: Automatically highlights appliances drawing above threshold (sorted descending by live power), with optional SPAN circuit auto-discovery, share-of-load progress bar, and compact idle row.
- **SPAN Load Groups breakdown**: Stacked proportional distribution bar and interactive group chips with derived residual `Other / Base` load.
- **Solar Forecast progress bar**: Daily generated vs. forecast kWh, remaining today, expected now, and tomorrow estimate.
- **Daily Net Cost / Credit & Self-Powered %**: Uses live utility import/export tariff rates and daily energy counters.
- **Off-Grid Outage Banner**: Detects both `binary_sensor` and `sensor` grid status entities and estimates battery backup runtime above reserve.
- **Visual UI Editor**: Collapsible M3 Outlined editor (`passable-solar-flow-card-editor`) with HA Sections `getGridOptions()` support.
