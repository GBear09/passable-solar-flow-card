# Passable Solar Flow Card

An ultra-low-CPU, **Material 3 Expressive** power flow card for Home Assistant designed for always-on wall dashboards. Built with **LitElement + flat 2D SVG**—zero WebGL, zero `requestAnimationFrame` loops, zero blur/glow filters—while preserving rich detail for Solar PV, Battery (Powerwall/ESS), Grid import/export, SPAN load groups, active high-draw appliances, solar forecasts, and outage backup estimates.

## Features

- **Directional Hub Flow (2D SVG):** Four-node layout (**Solar** top, **Grid** left, **Battery** right, **Home** bottom) where every active bus segment is oriented from **source → sink**, guaranteeing both directional arrowheads and optional CSS pulse animation always point in the true direction of power flow.
- **Ultra-Low CPU Rendering:**
  - `animation_mode: static` (default): **0% idle CPU**, proportional stroke widths + crisp directional chevrons.
  - `animation_mode: pulse`: lightweight CSS-only `stroke-dashoffset` flow that pauses automatically when the tab is hidden (`document.hidden`) and disables under `prefers-reduced-motion: reduce`.
  - `shouldUpdate()` skips irrelevant `hass` state updates and throttles updates via `min_update_interval_ms` (default `1000`).
- **Dynamic Active Load Branches:** Up to 4 high-draw appliances branch directly off the **Home Load** node as clickable M3 pills (no separate row!). Branches 1–2 flank Home with zero extra card height; branches 3–4 expand downward with curved directional SVG paths. Supports optional SPAN circuit auto-discovery.
- **SPAN Load Groups Breakdown:** Stacked proportional bar and chips for custom groups plus automatically derived `Other / Base` load.
- **Solar Forecast Progress:** Generated vs. forecast today, remaining today, expected now, and tomorrow estimate.
- **Daily Net Cost / Credit & Self-Powered %:** Live estimate from utility import/export tariff sensors and daily energy counters.
- **Off-Grid Outage Banner:** Works with both `binary_sensor` (`on`/`off`) and `sensor` (`on_grid`/`off_grid`/`islanded`) grid status entities, estimating backup hours above reserve.
- **Visual UI Editor & Sections Support:** Full collapsible M3 Outlined editor and `getGridOptions()`.

## Installation (HACS / Home Assistant Marketplace)

1. Open **HACS / Marketplace** in Home Assistant.
2. Add custom repository: `https://github.com/GBear09/passable-solar-flow-card` (Category: **Dashboard / Lovelace**).
3. Install **Passable Solar Flow Card** and refresh your browser cache.

## Example Configuration

```yaml
type: custom:passable-solar-flow-card
title: Energy Flow
animation_mode: static # static | pulse
min_update_interval_ms: 1000

# Solar
solar_power_entity: sensor.my_home_solar_power
solar_today_entity: sensor.my_home_solar_generated
solar_nameplate_entity: sensor.span_panel_pv_nameplate_capacity
solar_forecast_today_entity: sensor.energy_production_today
solar_forecast_remaining_entity: sensor.energy_production_today_remaining
solar_forecast_now_entity: sensor.power_production_now
solar_forecast_tomorrow_entity: sensor.energy_production_tomorrow

# Battery
battery_power_entity: sensor.my_home_battery_power # negative = charging, positive = discharging
battery_invert_sign: false
battery_soc_entity: sensor.my_home_percentage_charged
battery_reserve_entity: sensor.my_home_vpp_backup_reserve
battery_charged_today_entity: sensor.my_home_battery_charged
battery_discharged_today_entity: sensor.my_home_battery_discharged
battery_capacity_kwh: 13.5

# Grid
grid_power_entity: sensor.my_home_grid_power # negative = exporting, positive = importing
grid_invert_sign: false
grid_status_entity: binary_sensor.power_grid_status
grid_imported_today_entity: sensor.my_home_grid_imported
grid_exported_today_entity: sensor.my_home_grid_exported
import_rate_entity: sensor.national_grid_electric_import_rate
export_rate_entity: sensor.national_grid_electric_export_rate

# Home
home_power_entity: sensor.my_home_load_power
home_today_entity: sensor.my_home_home_usage

# Feature toggles
show_self_powered: true
show_cost: true
show_forecast: true
forecast_position: inline # inline (corner tiles next to Solar) | bottom
show_load_groups: true
load_groups_layout: grid # grid | compact
show_active_appliances: true
show_nav_buttons: true

# Quick nav buttons
nav_buttons:
  - icon: mdi:solar-power-variant
    label: Solar Stats
    navigation_path: /dashboard-home/solar-stats
  - icon: mdi:battery-high
    label: Home Battery
    navigation_path: /dashboard-home/home-battery

# Active appliances
active_threshold_w: 150
max_active_appliances: 4
idle_appliances_mode: compact # compact | hide
span_auto_discover: true
span_entity_keyword: span_panel
span_auto_threshold_w: 250
appliances:
  - name: Kia EV9
    icon: mdi:ev-station
    entity: sensor.span_panel_kia_ev9_power
    threshold_w: 200
  - name: Induction Range
    icon: mdi:stove
    entity: sensor.span_panel_induction_range_power
  - name: Dryer
    icon: mdi:tumble-dryer
    entity: sensor.span_panel_dryer_power
  - name: Upstairs HVAC
    icon: mdi:hvac
    entities:
      - sensor.span_panel_ac_condenser_power
      - sensor.span_panel_air_handler_attic_power

# Load groups
load_groups:
  - name: Appliances
    icon: mdi:fridge
    color: "#fb923c"
    entities:
      - sensor.span_panel_dryer_power
      - sensor.span_panel_dishwasher_power
      - sensor.span_panel_microwave_power
      - sensor.span_panel_induction_range_power
      - sensor.span_panel_lights_outlets_laundry_room_power
  - name: HVAC
    icon: mdi:hvac
    color: "#38bdf8"
    entities:
      - sensor.span_panel_ac_condenser_power
      - sensor.span_panel_ac_condenser_2_power
      - sensor.span_panel_air_handler_attic_power
      - sensor.span_panel_air_handler_basement_power
  - name: EV Charger
    icon: mdi:ev-station
    color: "#22d3ee"
    entities:
      - sensor.span_panel_kia_ev9_power
```

## License

MIT — Copyright (c) 2026 GBear09
