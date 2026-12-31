# Changelog

All notable changes to **Passable Solar Flow Card** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.3] - 2026-12-31

### Changed
- **Passable Mobile Bottom-Sheet Popup Parity**: Upgraded the Solar Forecast vs. Actual modal to match other Passable cards—docked bottom sheet with drag handle and bottom safe-area padding on mobile (`<= 768px`), swipe-down-to-dismiss with horizontal chart-scrub lock and haptic feedback, animated enter/exit transitions, shared ref-counted background scroll lock (`window.__passableScrollLocks`) and overlay scroll guard, connected Material 3 Expressive Today/Tomorrow `.popup-tabs`, tap-to-inspect chart support, and a 2-column stats grid on narrow screens (`<= 600px`) while preserving v1.4.2 touch ghost-click protection.

## [1.4.2] - 2026-12-29

### Fixed
- **Solar Popup Touch Ghost-Click Self-Dismiss**: Switched hub-node tap handling from `@pointerup` to `@click` (preserving 500 ms long-press hold actions), added `touch-action: manipulation` on interactive flow nodes, and guarded `.popup-scrim` backdrop dismissal against stray/immediate post-open clicks so the Solar Forecast modal no longer flashes and disappears on touchscreens.
- **Fast, Cached Solar Forecast Modal Loading**: Parallelized `energy/solar_forecast` and actual-solar WebSocket queries, switched actual power history to pre-aggregated 5-minute `recorder/statistics_during_period` (with `significant_changes_only: true` history fallback and live current-slot fill), added a 2-minute stale-while-revalidate cache, and added a request-ID race guard to prevent blank or delayed charts on repeated opens.

## [1.4.1] - 2026-12-21

### Changed
- **Expected-Now Solar kW in Solar Node**: Moved `solar_forecast_now_entity` (`~0.77`) next to the live kW reading inside the **Solar** node so actual vs. expected power are compared side by side (automatically hidden when expected output is below `0.01 kW`).
- **Tomorrow Corner Tile**: Simplified the top-right **Tomorrow** forecast tile sub-label to `Est. yield` so it only shows tomorrow's data.

## [1.4.0] - 2026-12-21

### Added
- **Inline Corner Solar Forecast (`forecast_position: "inline"`, default)**: Moves today's forecast progress (top-left) and tomorrow's forecast / expected now (top-right) into the previously blank upper corners flanking the **Solar** node, removing the bottom forecast row. Tapping either corner tile opens the interactive Solar Forecast modal directly on Today or Tomorrow.
- **Compact 1-Line SPAN Load Groups (`load_groups_layout: "compact"`)**: Optional single-line inline legend strip below the stacked proportional bar to save vertical space while keeping tap-to-inspect and readable `12px` text.
- Added `Solar Forecast Position` and `SPAN Load Groups Layout` dropdowns to the visual UI editor.

### Changed
- Tightened the Hub Flow SVG vertical spacing (`294px → 250px`, `380px → 324px` with 3–4 active branches) and card padding without reducing node font sizes.
- Zero-load SPAN groups now render as `0 W` instead of `0.00 kW` for compact alignment.

## [1.3.0] - 2026-12-21

### Added
- **Home Source-Mix Distribution Bar**: Added a live 3-segment proportional bar inside the **Home** node (`show_home_source_mix`, enabled by default) visualizing the exact share of power coming from **Solar** (amber), **Battery** (green), and **Grid** (blue), with an accessible tooltip showing percentages.
- Added `Home source-mix bar` toggle to the visual UI editor.

### Changed
- Slightly increased **Home** node height (`72px → 78px`) and shifted branch connector y-coordinates (`250 → 253`, lower branches `314 → 320`) so the source-mix bar and daily kWh sub-label fit cleanly with zero clipping.

## [1.2.0] - 2026-12-21

### Added
- **Solar Forecast vs. Actual Progress Modal**: Tapping the Solar node opens a Helios-style interactive SVG chart comparing Forecast (dashed amber) against Actual today production (filled amber curve), with sunrise/sunset night-band shading, Today/Tomorrow toggle, hover/tap readout, pace vs. forecast percentage, and quick link to Solar Stats.
- **Per-Branch `secondary_info` & Conditional Visibility**: Active load branches now support `secondary_info` (entity/attribute, e.g. EV battery %, HVAC temp), `visibility` conditions (`state` / `numeric_state`), `display_zero`, and `accept_negative` (bidirectional flow into Home for future V2H).
- **Noise Tolerance Thresholds**: Configurable `solar_tolerance_w`, `grid_tolerance_w`, `battery_tolerance_w`, and `home_tolerance_w` filter CT/inverter jitter.
- **Idle Line Modes & Node Dimming**: `idle_line_mode` (`hide` | `dashed` | `muted`, default `hide`) and `dim_idle_nodes` (default `true`) keep the focus on active flows.
- **Relative Flow Speed Scaling & Decimals**: `flow_rate_model` (`relative` | `linear`, default `relative`) scales CSS pulse speed based on live power balance; `kilo_decimals` controls kW precision.
- **Configurable `tap_action` / `hold_action` per Node** and optional future-ready `auxiliary` header pill.

### Fixed
- **Excluded Redundant SPAN Aggregates**: Added `site_power`, `power_flow`, and `meter_power` to default SPAN auto-discovery exclusions so `Site` no longer duplicates `Home Load`.
- **PW3 Bottom Label Clipping**: Increased node heights (`Solar: 74px`, `Grid/Battery: 76px`, `Home: 72px`, side branches `68px`) with adjusted SVG bus coordinates so `Charging` / `Discharging` labels never clip.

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
