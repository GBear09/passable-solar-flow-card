/**
 * Passable Solar Flow Card
 * Version: 1.1.0
 * GitHub: https://github.com/GBear09/passable-solar-flow-card
 *
 * Ultra-low-CPU Material 3 Expressive power flow card for Home Assistant.
 * Uses flat 2D SVG Hub Flow (zero WebGL, zero rAF loops, zero blur filters)
 * with source-to-sink oriented flow arrows and optional CSS pulse animation,
 * dynamic active appliance mini-cards, SPAN load groups, solar forecast,
 * daily net cost/credit, self-powered percentage, and off-grid backup estimates.
 */

const CARD_VERSION = "1.1.0";

const LitElement = Object.getPrototypeOf(
  customElements.get("ha-panel-lovelace") ||
    customElements.get("hui-entities-card") ||
    customElements.get("hui-masonry-view") ||
    customElements.get("hc-main")
);
const html = LitElement.prototype.html;
const css = LitElement.prototype.css;
const svg =
  LitElement.prototype.svg ||
  ((strings, ...values) => {
    const result = html(strings, ...values);
    if (result && typeof result === "object") {
      return Object.assign({}, result, { _$litType$: 2, type: "svg" });
    }
    return result;
  });

console.info(
  `%c PASSABLE-SOLAR-FLOW-CARD %c v${CARD_VERSION} IS LOADED `,
  "color: white; background: #0284c7; font-weight: bold; padding: 2px 6px; border-radius: 4px 0 0 4px;",
  "color: #0284c7; background: #e0f2fe; font-weight: bold; padding: 2px 6px; border-radius: 0 4px 4px 0;"
);

const DEFAULT_EXCLUDE_PATTERNS = [
  "current_power",
  "grid_power",
  "battery",
  "pv_power",
  "feed_through",
  "main_meter",
  "total",
];

const GROUP_FALLBACK_COLORS = ["#fb923c", "#38bdf8", "#22d3ee", "#a78bfa", "#34d399", "#f472b6"];

function _fireMoreInfo(el, entityId) {
  if (!entityId) return;
  el.dispatchEvent(
    new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    })
  );
}

function _navigate(path) {
  if (!path) return;
  window.history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
}

function _isValidNumber(val) {
  if (val === null || val === undefined || val === "" || val === "unavailable" || val === "unknown") {
    return false;
  }
  const n = Number(val);
  return Number.isFinite(n);
}

function _toKw(stateObj) {
  if (!stateObj || !_isValidNumber(stateObj.state)) return 0;
  const val = Number(stateObj.state);
  const unit = String(stateObj.attributes?.unit_of_measurement || "").trim().toLowerCase();
  if (unit === "w" || unit === "watt" || unit === "watts") return val / 1000;
  if (unit === "mw") return val * 1000;
  return val;
}

function _toNum(stateObj, fallback = 0) {
  if (!stateObj || !_isValidNumber(stateObj.state)) return fallback;
  return Number(stateObj.state);
}

function _fmtKw(kw, preferWattsBelowOne = false) {
  const abs = Math.abs(kw);
  if (preferWattsBelowOne && abs > 0.0005 && abs < 1) {
    return `${Math.round(kw * 1000)} W`;
  }
  if (abs < 0.005) return "0.00 kW";
  return `${kw.toFixed(2)} kW`;
}

function _fmtWatts(watts) {
  const abs = Math.abs(watts);
  if (abs >= 1000) return `${(watts / 1000).toFixed(2)} kW`;
  return `${Math.round(watts)} W`;
}

function _strokeWidth(kw) {
  if (kw < 0.02) return 1.5;
  return Math.min(5.5, Math.max(2, 1.8 + kw * 0.6));
}

function _pulseDuration(kw) {
  return Math.max(0.7, Math.min(2.2, 2.1 - kw * 0.22)).toFixed(2);
}

function _cleanSpanName(entityId, keyword, stateObj) {
  const friendly = stateObj?.attributes?.friendly_name;
  if (friendly) {
    return friendly
      .replace(/\s*\(Power\)\s*/gi, "")
      .replace(/\bSPAN Panel\s*/gi, "")
      .replace(/\s+Power$/i, "")
      .trim();
  }
  return entityId
    .replace(new RegExp(`^sensor\\.${keyword}_`, "i"), "")
    .replace(/_power$/i, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function _guessIcon(name) {
  const n = (name || "").toLowerCase();
  if (n.includes("ev") || n.includes("car") || n.includes("charger")) return "mdi:ev-station";
  if (n.includes("dryer")) return "mdi:tumble-dryer";
  if (n.includes("washer") || n.includes("laundry")) return "mdi:washing-machine";
  if (n.includes("dishwasher")) return "mdi:dishwasher";
  if (n.includes("range") || n.includes("oven") || n.includes("stove")) return "mdi:stove";
  if (n.includes("microwave")) return "mdi:microwave";
  if (n.includes("fridge") || n.includes("refrigerator")) return "mdi:fridge";
  if (n.includes("ac ") || n.includes("condenser") || n.includes("hvac") || n.includes("air handler") || n.includes("heat pump")) return "mdi:hvac";
  if (n.includes("light")) return "mdi:lightbulb";
  if (n.includes("water heater") || n.includes("boiler")) return "mdi:water-boiler";
  return "mdi:flash";
}

class PassableSolarFlowCard extends LitElement {
  static getConfigElement() {
    return document.createElement("passable-solar-flow-card-editor");
  }

  static getStubConfig() {
    return {
      title: "Energy Flow",
      animation_mode: "static",
      min_update_interval_ms: 1000,
      solar_power_entity: "sensor.my_home_solar_power",
      solar_today_entity: "sensor.my_home_solar_generated",
      solar_nameplate_entity: "sensor.span_panel_pv_nameplate_capacity",
      battery_power_entity: "sensor.my_home_battery_power",
      battery_soc_entity: "sensor.my_home_percentage_charged",
      battery_capacity_kwh: 13.5,
      battery_invert_sign: false,
      grid_power_entity: "sensor.my_home_grid_power",
      grid_status_entity: "binary_sensor.power_grid_status",
      grid_invert_sign: false,
      home_power_entity: "sensor.my_home_load_power",
      home_today_entity: "sensor.my_home_home_usage",
      show_self_powered: true,
      show_cost: true,
      show_forecast: true,
      show_load_groups: true,
      show_active_appliances: true,
      show_nav_buttons: true,
      active_threshold_w: 150,
      max_active_appliances: 4,
      idle_appliances_mode: "compact",
      span_auto_discover: false,
      span_entity_keyword: "span_panel",
      span_auto_threshold_w: 250,
    };
  }

  static get properties() {
    return {
      hass: {},
      config: {},
      _pageHidden: { state: true },
    };
  }

  constructor() {
    super();
    this._pageHidden = typeof document !== "undefined" ? document.hidden : false;
    this._lastRenderTs = 0;
    this._trackedEntities = [];
    this._prevSnapshots = new Map();
    this._onVisibilityChange = () => {
      this._pageHidden = document.hidden;
    };
  }

  connectedCallback() {
    super.connectedCallback();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Invalid configuration for passable-solar-flow-card.");
    }
    this.config = {
      title: "Energy Flow",
      animation_mode: "static",
      min_update_interval_ms: 1000,
      battery_capacity_kwh: 13.5,
      battery_invert_sign: false,
      grid_invert_sign: false,
      show_self_powered: true,
      show_cost: true,
      show_forecast: true,
      show_load_groups: true,
      show_active_appliances: true,
      show_nav_buttons: true,
      active_threshold_w: 150,
      max_active_appliances: 4,
      idle_appliances_mode: "compact",
      span_auto_discover: false,
      span_entity_keyword: "span_panel",
      span_auto_threshold_w: 250,
      ...config,
    };
    this._trackedEntities = this._computeTrackedEntities();
    this._prevSnapshots = new Map();
    this._lastRenderTs = 0;
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: "auto",
      min_rows: 4,
    };
  }

  _computeTrackedEntities() {
    const c = this.config || {};
    const set = new Set();
    const scalarKeys = [
      "solar_power_entity",
      "solar_today_entity",
      "solar_nameplate_entity",
      "solar_forecast_today_entity",
      "solar_forecast_remaining_entity",
      "solar_forecast_now_entity",
      "solar_forecast_tomorrow_entity",
      "battery_power_entity",
      "battery_soc_entity",
      "battery_reserve_entity",
      "battery_charged_today_entity",
      "battery_discharged_today_entity",
      "grid_power_entity",
      "grid_status_entity",
      "grid_imported_today_entity",
      "grid_exported_today_entity",
      "import_rate_entity",
      "export_rate_entity",
      "home_power_entity",
      "home_today_entity",
    ];
    for (const k of scalarKeys) {
      if (c[k]) set.add(c[k]);
    }
    for (const g of c.load_groups || []) {
      for (const e of g.entities || []) {
        if (e) set.add(e);
      }
    }
    for (const a of c.appliances || []) {
      if (a.entity) set.add(a.entity);
      for (const e of a.entities || []) {
        if (e) set.add(e);
      }
    }
    return Array.from(set);
  }

  _isExcludedSpanEntity(entityId) {
    const patterns = this.config.span_exclude_patterns || DEFAULT_EXCLUDE_PATTERNS;
    const lower = entityId.toLowerCase();
    return patterns.some((p) => lower.includes(String(p).toLowerCase()));
  }

  _hasRelevantChange(hass) {
    if (!hass || !hass.states) return false;
    let changed = false;

    for (const id of this._trackedEntities) {
      const s = hass.states[id]?.state;
      if (this._prevSnapshots.get(id) !== s) {
        this._prevSnapshots.set(id, s);
        changed = true;
      }
    }

    if (this.config.span_auto_discover) {
      const kw = this.config.span_entity_keyword || "span_panel";
      const prefix = `sensor.${kw}_`;
      for (const id of Object.keys(hass.states)) {
        if (id.startsWith(prefix) && id.endsWith("_power") && !this._isExcludedSpanEntity(id)) {
          const s = hass.states[id]?.state;
          if (this._prevSnapshots.get(id) !== s) {
            this._prevSnapshots.set(id, s);
            changed = true;
          }
        }
      }
    }

    return changed;
  }

  shouldUpdate(changedProperties) {
    if (changedProperties.has("config") || changedProperties.has("_pageHidden")) {
      this._lastRenderTs = Date.now();
      return true;
    }
    if (changedProperties.has("hass")) {
      const minMs = Number(this.config?.min_update_interval_ms ?? 1000);
      const now = Date.now();
      if (!this._hasRelevantChange(this.hass)) {
        return false;
      }
      if (this._lastRenderTs > 0 && now - this._lastRenderTs < minMs) {
        return false;
      }
      this._lastRenderTs = now;
      return true;
    }
    return true;
  }

  _getState(entityId) {
    if (!entityId || !this.hass?.states) return null;
    return this.hass.states[entityId] || null;
  }

  _isOffGrid() {
    const s = this._getState(this.config.grid_status_entity);
    if (!s) return false;
    const val = String(s.state || "").toLowerCase();
    if (s.entity_id.startsWith("binary_sensor.")) {
      return val === "off";
    }
    return val === "off_grid" || val === "off-grid" || val === "islanded" || val === "disconnected" || val === "off";
  }

  _computeMetrics() {
    const c = this.config;
    const solarKw = Math.max(0, _toKw(this._getState(c.solar_power_entity)));

    // Powerwall convention default: negative = charging, positive = discharging
    let rawBattKw = _toKw(this._getState(c.battery_power_entity));
    if (c.battery_invert_sign) rawBattKw = -rawBattKw;
    const battChargingKw = rawBattKw < -0.005 ? Math.abs(rawBattKw) : 0;
    const battDischargingKw = rawBattKw > 0.005 ? rawBattKw : 0;

    // Grid convention default: negative = exporting, positive = importing
    let rawGridKw = _toKw(this._getState(c.grid_power_entity));
    if (c.grid_invert_sign) rawGridKw = -rawGridKw;
    const offGrid = this._isOffGrid();
    const gridImportKw = !offGrid && rawGridKw > 0.005 ? rawGridKw : 0;
    const gridExportKw = !offGrid && rawGridKw < -0.005 ? Math.abs(rawGridKw) : 0;

    const homeEntityState = this._getState(c.home_power_entity);
    let homeKw = homeEntityState
      ? Math.max(0, _toKw(homeEntityState))
      : Math.max(0, solarKw + battDischargingKw - battChargingKw + gridImportKw - gridExportKw);

    const soc = Math.max(0, Math.min(100, _toNum(this._getState(c.battery_soc_entity), 0)));
    const reservePct = Math.max(0, Math.min(100, _toNum(this._getState(c.battery_reserve_entity), 10)));
    const capacityKwh = Number(c.battery_capacity_kwh) > 0 ? Number(c.battery_capacity_kwh) : 13.5;
    const usableKwh = capacityKwh * Math.max(0, soc - reservePct) / 100;
    const dischargeRate = battDischargingKw > 0.05 ? battDischargingKw : homeKw;
    const backupHours = dischargeRate > 0.05 ? usableKwh / dischargeRate : 99;

    const solarTodayKwh = _toNum(this._getState(c.solar_today_entity), null);
    const nameplateKw = _toKw(this._getState(c.solar_nameplate_entity));
    const solarPctCap = nameplateKw > 0 ? Math.min(100, Math.round((solarKw / nameplateKw) * 100)) : null;

    const forecastTodayKwh = _toNum(this._getState(c.solar_forecast_today_entity), null);
    const forecastRemKwh = _toNum(this._getState(c.solar_forecast_remaining_entity), null);
    const forecastNowKw = c.solar_forecast_now_entity ? _toKw(this._getState(c.solar_forecast_now_entity)) : null;
    const forecastTomorrowKwh = _toNum(this._getState(c.solar_forecast_tomorrow_entity), null);

    const gridImpToday = _toNum(this._getState(c.grid_imported_today_entity), null);
    const gridExpToday = _toNum(this._getState(c.grid_exported_today_entity), null);
    const homeTodayKwh = _toNum(this._getState(c.home_today_entity), null);

    const importRate = _toNum(this._getState(c.import_rate_entity), null);
    const exportRate = _toNum(this._getState(c.export_rate_entity), null);
    let netDailyUsd = null;
    if (gridImpToday !== null && gridExpToday !== null && importRate !== null && exportRate !== null) {
      netDailyUsd = gridExpToday * exportRate - gridImpToday * importRate;
    }

    const selfPoweredPct =
      homeKw > 0.01
        ? Math.round(Math.max(0, Math.min(100, ((homeKw - gridImportKw) / homeKw) * 100)))
        : 100;

    return {
      solarKw,
      battChargingKw,
      battDischargingKw,
      battAbsKw: Math.max(battChargingKw, battDischargingKw),
      gridImportKw,
      gridExportKw,
      gridAbsKw: Math.max(gridImportKw, gridExportKw),
      homeKw,
      offGrid,
      soc,
      reservePct,
      backupHours,
      solarTodayKwh,
      solarPctCap,
      forecastTodayKwh,
      forecastRemKwh,
      forecastNowKw,
      forecastTomorrowKwh,
      gridImpToday,
      gridExpToday,
      homeTodayKwh,
      netDailyUsd,
      selfPoweredPct,
    };
  }

  _computeLoadGroups(homeKw) {
    const groups = [];
    let summedKw = 0;

    (this.config.load_groups || []).forEach((g, idx) => {
      let groupKw = 0;
      let peakEntity = null;
      let peakKw = -1;
      for (const id of g.entities || []) {
        const kw = Math.max(0, _toKw(this._getState(id)));
        groupKw += kw;
        if (kw > peakKw) {
          peakKw = kw;
          peakEntity = id;
        }
      }
      summedKw += groupKw;
      groups.push({
        name: g.name || `Group ${idx + 1}`,
        icon: g.icon || "mdi:flash",
        color: g.color || GROUP_FALLBACK_COLORS[idx % GROUP_FALLBACK_COLORS.length],
        kw: groupKw,
        entity: peakEntity || (g.entities || [])[0] || null,
      });
    });

    const otherKw = Math.max(0, homeKw - summedKw);
    if (groups.length > 0 && otherKw > 0.005) {
      groups.push({
        name: "Base",
        icon: "mdi:home-outline",
        color: "var(--m3-outline)",
        kw: otherKw,
        entity: this.config.home_power_entity || null,
      });
    }

    const total = Math.max(0.001, homeKw, summedKw);
    return { groups, total, otherKw };
  }

  _computeActiveAppliances(homeKw) {
    const c = this.config;
    const defaultThresholdW = Number(c.active_threshold_w ?? 150);
    const maxItems = Math.max(1, Number(c.max_active_appliances ?? 4));
    const coveredEntities = new Set();
    const active = [];

    for (const a of c.appliances || []) {
      const entityList = a.entities && a.entities.length > 0 ? a.entities : a.entity ? [a.entity] : [];
      if (entityList.length === 0) continue;

      let totalKw = 0;
      let peakEntity = entityList[0];
      let peakKw = -1;
      for (const id of entityList) {
        coveredEntities.add(id);
        const kw = Math.max(0, _toKw(this._getState(id)));
        totalKw += kw;
        if (kw > peakKw) {
          peakKw = kw;
          peakEntity = id;
        }
      }

      const watts = totalKw * 1000;
      const threshold = Number(a.threshold_w ?? defaultThresholdW);
      if (watts >= threshold) {
        active.push({
          name: a.name || _cleanSpanName(peakEntity, c.span_entity_keyword, this._getState(peakEntity)),
          icon: a.icon || _guessIcon(a.name || peakEntity),
          color: a.color || null,
          watts,
          kw: totalKw,
          entity: peakEntity,
          sharePct: homeKw > 0.01 ? Math.min(100, Math.round((totalKw / homeKw) * 100)) : 0,
        });
      }
    }

    if (c.span_auto_discover && this.hass?.states) {
      const keyword = c.span_entity_keyword || "span_panel";
      const prefix = `sensor.${keyword}_`;
      const autoThresholdW = Number(c.span_auto_threshold_w ?? 250);
      for (const id of Object.keys(this.hass.states)) {
        if (!id.startsWith(prefix) || !id.endsWith("_power")) continue;
        if (coveredEntities.has(id) || this._isExcludedSpanEntity(id)) continue;
        const st = this.hass.states[id];
        const kw = Math.max(0, _toKw(st));
        const watts = kw * 1000;
        if (watts >= autoThresholdW) {
          const name = _cleanSpanName(id, keyword, st);
          active.push({
            name,
            icon: _guessIcon(name),
            color: null,
            watts,
            kw,
            entity: id,
            sharePct: homeKw > 0.01 ? Math.min(100, Math.round((kw / homeKw) * 100)) : 0,
          });
        }
      }
    }

    active.sort((a, b) => b.watts - a.watts);
    const overflow = Math.max(0, active.length - maxItems);
    return { items: active.slice(0, maxItems), overflow, totalCount: active.length };
  }

  _handleNodeTap(entityId, navPath) {
    if (navPath) {
      _navigate(navPath);
    } else if (entityId) {
      _fireMoreInfo(this, entityId);
    }
  }

  _arrowPolygon(x, y, dir, color) {
    const s = 4.6;
    let pts = "";
    if (dir === "down") pts = `${x - s},${y - s} ${x + s},${y - s} ${x},${y + s}`;
    if (dir === "up") pts = `${x - s},${y + s} ${x + s},${y + s} ${x},${y - s}`;
    if (dir === "right") pts = `${x - s},${y - s} ${x - s},${y + s} ${x + s},${y}`;
    if (dir === "left") pts = `${x + s},${y - s} ${x + s},${y + s} ${x - s},${y}`;
    return svg`<polygon points="${pts}" fill="${color}" />`;
  }

  /**
   * Renders a directional SVG flow segment ALWAYS oriented from source (x1,y1) -> sink (x2,y2).
   * Because @keyframes psfc-dash-flow animates stroke-dashoffset from 0 -> -24, the pulse
   * ALWAYS travels strictly in the source -> sink direction (matching the arrowhead).
   */
  _renderBusLine(x1, y1, x2, y2, kw, color, arrowPos, arrowDir, isDashedStatic = false) {
    const active = kw >= 0.02;
    const isPulse = active && this.config.animation_mode === "pulse" && !this._pageHidden;
    if (isDashedStatic) {
      return svg`
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
              stroke="${color}" stroke-width="1.5" stroke-dasharray="4 4" stroke-opacity="0.6" stroke-linecap="round" />
      `;
    }
    if (!active) {
      return svg`
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
              stroke="var(--m3-outline-variant)" stroke-width="1.5" stroke-opacity="0.55" stroke-linecap="round" />
      `;
    }
    const sw = _strokeWidth(kw).toFixed(1);
    const dur = _pulseDuration(kw);
    return svg`
      ${isPulse
        ? svg`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
                    stroke="${color}" stroke-width="${sw}" stroke-linecap="round"
                    class="flow-pulse" style="--flow-dur: ${dur}s" />`
        : svg`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
                    stroke="${color}" stroke-width="${sw}" stroke-linecap="round" />`}
      ${this._arrowPolygon(arrowPos.x, arrowPos.y, arrowDir, color)}
    `;
  }

  /**
   * Renders a directional SVG curved branch path ALWAYS oriented from source -> sink.
   * Negative stroke-dashoffset animates strictly along path direction (Home -> Appliance).
   */
  _renderBranchPath(d, kw, color, arrowPos, arrowDir) {
    const active = kw >= 0.02;
    const isPulse = active && this.config.animation_mode === "pulse" && !this._pageHidden;
    const sw = Math.min(4.2, Math.max(2, _strokeWidth(kw) * 0.85)).toFixed(1);
    const dur = _pulseDuration(kw);
    return svg`
      ${isPulse
        ? svg`<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}"
                    stroke-linecap="round" class="flow-pulse" style="--flow-dur: ${dur}s" />`
        : svg`<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}"
                    stroke-linecap="round" />`}
      ${this._arrowPolygon(arrowPos.x, arrowPos.y, arrowDir, color)}
    `;
  }

  _renderBranchNode(item, slotClass, accentColor) {
    return html`
      <button
        type="button"
        class="branch-node ${slotClass}"
        style="--branch-accent: ${accentColor};"
        title="${item.name} (${_fmtWatts(item.watts)} · ${item.sharePct}%)"
        @click=${() => _fireMoreInfo(this, item.entity)}
      >
        <ha-ripple></ha-ripple>
        <div class="branch-head">
          <ha-icon class="branch-icon" icon="${item.icon}"></ha-icon>
          <span class="branch-name">${item.name}</span>
        </div>
        <div class="branch-metrics">
          <span class="branch-watts tabular">${_fmtWatts(item.watts)}</span>
          <span class="branch-share tabular">${item.sharePct}%</span>
        </div>
        <div class="branch-bar">
          <div class="branch-bar-fill" style="width:${item.sharePct}%;"></div>
        </div>
      </button>
    `;
  }

  _renderHubFlow(m) {
    const c = this.config;
    const solarActive = m.solarKw >= 0.02;
    const gridActive = !m.offGrid && m.gridAbsKw >= 0.02;
    const battActive = m.battAbsKw >= 0.02;
    const homeActive = m.homeKw >= 0.02;

    const gridColor = m.offGrid
      ? "var(--m3-danger)"
      : m.gridExportKw >= 0.02
      ? "var(--psfc-export)"
      : "var(--psfc-grid)";
    const gridLabel = m.offGrid
      ? "Offline"
      : m.gridExportKw >= 0.02
      ? "Exporting"
      : m.gridImportKw >= 0.02
      ? "Importing"
      : "Idle";
    const gridIcon = m.offGrid ? "mdi:transmission-tower-off" : "mdi:transmission-tower";

    const battColor =
      m.battChargingKw >= 0.02
        ? "var(--psfc-batt)"
        : m.battDischargingKw >= 0.02
        ? "var(--psfc-solar)"
        : "var(--m3-on-surface-variant)";
    const battLabel = m.offGrid
      ? `~${Math.min(99, m.backupHours).toFixed(1)}h est`
      : m.battChargingKw >= 0.02
      ? "Charging"
      : m.battDischargingKw >= 0.02
      ? "Discharging"
      : "Standby";
    const battIcon =
      m.battChargingKw >= 0.02
        ? "mdi:battery-charging"
        : m.soc <= 20
        ? "mdi:battery-low"
        : m.soc <= 55
        ? "mdi:battery-medium"
        : "mdi:battery-high";

    // Active appliance branches off the Home Load box
    const branchData = c.show_active_appliances
      ? this._computeActiveAppliances(m.homeKw)
      : { items: [], overflow: 0, totalCount: 0 };
    const branches = branchData.items;
    const bCount = branches.length;
    const hasLowerRow = bCount >= 3;
    const stageHeight = hasLowerRow ? 356 : 274;
    const hasFlankers = bCount >= 1;
    const homeLeftEdge = hasFlankers ? 120 : 108;
    const homeRightEdge = hasFlankers ? 240 : 252;
    const branchAccent = (item, idx) => item.color || GROUP_FALLBACK_COLORS[idx % GROUP_FALLBACK_COLORS.length];

    // Strictly orient every SVG line from SOURCE -> SINK so negative dashoffset matches the arrow!
    const gridLine = m.offGrid
      ? this._renderBusLine(108, 134, 180, 134, 0, "var(--m3-danger)", { x: 144, y: 134 }, "left", true)
      : m.gridExportKw >= 0.02
      ? this._renderBusLine(180, 134, 108, 134, m.gridExportKw, "var(--psfc-export)", { x: 140, y: 134 }, "left")
      : this._renderBusLine(108, 134, 180, 134, m.gridImportKw, "var(--psfc-grid)", { x: 148, y: 134 }, "right");

    const battLine =
      m.battChargingKw >= 0.02
        ? this._renderBusLine(180, 134, 252, 134, m.battChargingKw, "var(--psfc-batt)", { x: 218, y: 134 }, "right")
        : this._renderBusLine(252, 134, 180, 134, m.battDischargingKw, "var(--psfc-solar)", { x: 214, y: 134 }, "left");

    const hubDotColor = m.offGrid
      ? "var(--m3-danger)"
      : solarActive
      ? "var(--psfc-solar)"
      : "var(--m3-on-surface-variant)";

    return html`
      <div class="hub-stage" style="height: ${stageHeight}px;">
        <svg class="hub-svg" viewBox="0 0 360 ${stageHeight}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          ${this._renderBusLine(180, 68, 180, 134, m.solarKw, "var(--psfc-solar)", { x: 180, y: 102 }, "down")}
          ${gridLine}
          ${battLine}
          ${this._renderBusLine(180, 134, 180, 204, m.homeKw, "var(--psfc-home)", { x: 180, y: 170 }, "down")}

          <!-- Active Load Branches (strictly Home -> Appliance) -->
          ${bCount >= 1
            ? this._renderBusLine(homeLeftEdge, 237, 92, 237, branches[0].kw, branchAccent(branches[0], 0), { x: 104, y: 237 }, "left")
            : ""}
          ${bCount >= 2
            ? this._renderBusLine(homeRightEdge, 237, 268, 237, branches[1].kw, branchAccent(branches[1], 1), { x: 256, y: 237 }, "right")
            : ""}
          ${bCount === 3
            ? this._renderBusLine(180, 270, 180, 300, branches[2].kw, branchAccent(branches[2], 2), { x: 180, y: 287 }, "down")
            : ""}
          ${bCount >= 4
            ? svg`
                ${this._renderBranchPath("M 160 270 C 160 288, 90 280, 90 300", branches[2].kw, branchAccent(branches[2], 2), { x: 90, y: 294 }, "down")}
                ${this._renderBranchPath("M 200 270 C 200 288, 270 280, 270 300", branches[3].kw, branchAccent(branches[3], 3), { x: 270, y: 294 }, "down")}
              `
            : ""}

          <circle cx="180" cy="134" r="7" fill="var(--m3-surface-high)" stroke="var(--m3-outline-variant)" stroke-width="1.5" />
          <circle cx="180" cy="134" r="2.8" fill="${hubDotColor}" />
        </svg>

        <!-- Solar Node (Top) -->
        <button
          type="button"
          class="flow-node node-solar ${solarActive ? "is-active" : ""}"
          @click=${() => this._handleNodeTap(c.solar_power_entity, c.solar_navigation_path)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label solar-text"><ha-icon icon="mdi:solar-power-variant"></ha-icon>Solar</span>
            ${m.solarPctCap !== null ? html`<span class="node-meta tabular">${m.solarPctCap}%</span>` : ""}
          </div>
          <div class="node-value tabular">${_fmtKw(m.solarKw)}</div>
          ${m.solarTodayKwh !== null
            ? html`<div class="node-sub tabular">${m.solarTodayKwh.toFixed(1)} kWh today</div>`
            : html`<div class="node-sub">${solarActive ? "Producing" : "Idle"}</div>`}
        </button>

        <!-- Grid Node (Middle-Left) -->
        <button
          type="button"
          class="flow-node node-grid ${m.offGrid ? "is-danger" : m.gridExportKw >= 0.02 ? "is-export" : gridActive ? "is-active" : ""}"
          @click=${() => this._handleNodeTap(c.grid_power_entity, c.grid_navigation_path)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label" style="color: ${gridColor}"><ha-icon icon="${gridIcon}"></ha-icon>Grid</span>
          </div>
          <div class="node-value tabular">${m.offGrid ? "Offline" : _fmtKw(m.gridAbsKw)}</div>
          <div class="node-sub">${gridLabel}</div>
        </button>

        <!-- Battery Node (Middle-Right) -->
        <button
          type="button"
          class="flow-node node-battery ${battActive ? (m.battChargingKw >= 0.02 ? "is-charging" : "is-discharging") : ""}"
          @click=${() => this._handleNodeTap(c.battery_power_entity || c.battery_soc_entity, c.battery_navigation_path)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label" style="color: ${battColor}"><ha-icon icon="${battIcon}"></ha-icon>${c.battery_label || "PW3"}</span>
            <span class="node-soc tabular">${Math.round(m.soc)}%</span>
          </div>
          <div class="node-value tabular">${_fmtKw(m.battAbsKw)}</div>
          <div class="mini-bar">
            <div class="mini-bar-fill" style="width:${m.soc}%; background:${m.soc <= 15 ? "var(--m3-danger)" : battColor}"></div>
          </div>
          <div class="node-sub tabular">${battLabel}</div>
        </button>

        <!-- Home Node (Bottom-Center) -->
        <button
          type="button"
          class="flow-node node-home ${homeActive ? "is-active" : ""} ${hasFlankers ? "has-branches" : ""}"
          @click=${() => this._handleNodeTap(c.home_power_entity, c.home_navigation_path)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label home-text"><ha-icon icon="mdi:home-lightning-bolt"></ha-icon>${hasFlankers ? "Home" : "Home Load"}</span>
            ${branchData.overflow > 0
              ? html`<span class="overflow-chip tabular">+${branchData.overflow}</span>`
              : !hasFlankers && m.homeTodayKwh !== null
              ? html`<span class="node-meta tabular">${m.homeTodayKwh.toFixed(1)} kWh</span>`
              : ""}
          </div>
          <div class="node-value tabular">${_fmtKw(m.homeKw)}</div>
          ${hasFlankers && m.homeTodayKwh !== null
            ? html`<div class="node-sub tabular">${m.homeTodayKwh.toFixed(1)} kWh</div>`
            : ""}
        </button>

        <!-- Active Load Branch Nodes -->
        ${bCount >= 1 ? this._renderBranchNode(branches[0], "branch-left", branchAccent(branches[0], 0)) : ""}
        ${bCount >= 2 ? this._renderBranchNode(branches[1], "branch-right", branchAccent(branches[1], 1)) : ""}
        ${bCount === 3 ? this._renderBranchNode(branches[2], "branch-bottom-center", branchAccent(branches[2], 2)) : ""}
        ${bCount >= 4
          ? html`
              ${this._renderBranchNode(branches[2], "branch-bottom-left", branchAccent(branches[2], 2))}
              ${this._renderBranchNode(branches[3], "branch-bottom-right", branchAccent(branches[3], 3))}
            `
          : ""}
      </div>
    `;
  }

  _renderLoadGroups(homeKw) {
    if (!this.config.show_load_groups || !(this.config.load_groups || []).length) return "";
    const { groups, total } = this._computeLoadGroups(homeKw);
    return html`
      <div class="section-block">
        <div class="section-head">
          <span class="section-title">SPAN Load Groups</span>
          <span class="section-meta tabular">${_fmtKw(homeKw, true)}</span>
        </div>
        <div class="dist-bar">
          ${groups.map((g) => {
            const pct = (g.kw / total) * 100;
            return pct > 0.4
              ? html`<div class="dist-seg" style="width:${pct.toFixed(1)}%; background:${g.color};" title="${g.name}: ${_fmtKw(g.kw, true)}"></div>`
              : "";
          })}
        </div>
        <div class="group-grid">
          ${groups.map((g) => {
            const pct = Math.round((g.kw / total) * 100);
            return html`
              <button
                type="button"
                class="group-chip"
                @click=${() => _fireMoreInfo(this, g.entity)}
              >
                <ha-ripple></ha-ripple>
                <span class="group-left">
                  <span class="group-dot" style="background:${g.color};"></span>
                  <span class="group-name">${g.name}</span>
                </span>
                <span class="group-right tabular">${_fmtKw(g.kw, true)} <span class="group-pct">${pct}%</span></span>
              </button>
            `;
          })}
        </div>
      </div>
    `;
  }

  _renderForecast(m) {
    if (!this.config.show_forecast) return "";
    if (m.forecastTodayKwh === null || m.forecastTodayKwh <= 0) return "";
    const gen = m.solarTodayKwh ?? 0;
    const pct = Math.max(0, Math.min(100, Math.round((gen / m.forecastTodayKwh) * 100)));
    return html`
      <div class="section-block">
        <div class="section-head">
          <span class="section-title">Today's Solar Forecast</span>
          <span class="section-meta tabular">${gen.toFixed(2)} / ${m.forecastTodayKwh.toFixed(2)} kWh (${pct}%)</span>
        </div>
        <div class="forecast-bar">
          <div class="forecast-fill" style="width:${pct}%;"></div>
        </div>
        <div class="forecast-meta tabular">
          <span>
            ${m.forecastRemKwh !== null ? `Rem: ${m.forecastRemKwh.toFixed(2)} kWh` : ""}
            ${m.forecastNowKw !== null ? ` · Exp now ${m.forecastNowKw.toFixed(2)} kW` : ""}
          </span>
          ${m.forecastTomorrowKwh !== null ? html`<span>Tmrw: ${m.forecastTomorrowKwh.toFixed(1)} kWh</span>` : ""}
        </div>
      </div>
    `;
  }

  render() {
    if (!this.hass || !this.config) return html``;
    const m = this._computeMetrics();
    const navButtons = this.config.show_nav_buttons ? this.config.nav_buttons || [] : [];

    const hasCost = this.config.show_cost && m.netDailyUsd !== null;
    const costLabel = hasCost
      ? m.netDailyUsd >= 0
        ? `+$${m.netDailyUsd.toFixed(2)} credit today`
        : `-$${Math.abs(m.netDailyUsd).toFixed(2)} net today`
      : null;

    return html`
      <ha-card>
        <div class="card-inner">
          <!-- Header -->
          <div class="header">
            <div class="header-left">
              <div class="title-row">
                <h2 class="title">${this.config.title || "Energy Flow"}</h2>
                ${this.config.show_self_powered
                  ? html`<span class="self-chip tabular">${m.selfPoweredPct}% self</span>`
                  : ""}
              </div>
              <div class="subtitle tabular">
                ${hasCost
                  ? html`<span class="${m.netDailyUsd >= 0 ? "cost-credit" : "cost-net"}">${costLabel}</span>`
                  : ""}
                ${m.gridExpToday !== null && m.gridImpToday !== null
                  ? html`${hasCost ? " · " : ""}↑${m.gridExpToday.toFixed(1)} ↓${m.gridImpToday.toFixed(1)} kWh`
                  : ""}
              </div>
            </div>
            ${navButtons.length > 0
              ? html`
                  <div class="nav-group">
                    ${navButtons.map(
                      (btn) => html`
                        <button
                          type="button"
                          class="nav-btn"
                          title="${btn.label || btn.name || ""}"
                          aria-label="${btn.label || btn.name || ""}"
                          @click=${() => _navigate(btn.navigation_path)}
                        >
                          <ha-ripple></ha-ripple>
                          <ha-icon icon="${btn.icon || "mdi:open-in-new"}"></ha-icon>
                        </button>
                      `
                    )}
                  </div>
                `
              : ""}
          </div>

          <!-- Off-Grid Outage Banner -->
          ${m.offGrid
            ? html`
                <div class="outage-banner" role="alert">
                  <div class="outage-icon">
                    <ha-icon icon="mdi:transmission-tower-off"></ha-icon>
                  </div>
                  <div class="outage-body">
                    <div class="outage-title">OFF-GRID · BATTERY BACKUP</div>
                    <div class="outage-sub tabular">
                      ${this.config.battery_label || "Battery"} ${Math.round(m.soc)}% (${Math.round(m.reservePct)}% reserve) · ~${Math.min(99, m.backupHours).toFixed(1)} hrs at ${_fmtKw(m.homeKw)}
                    </div>
                  </div>
                </div>
              `
            : ""}

          <!-- Directional Hub Flow SVG Diagram (with active load branches off Home) -->
          ${this._renderHubFlow(m)}

          <!-- SPAN Load Groups Distribution -->
          ${this._renderLoadGroups(m.homeKw)}

          <!-- Solar Forecast Progress -->
          ${this._renderForecast(m)}
        </div>
      </ha-card>
    `;
  }

  static get styles() {
    return css`
      :host {
        display: block;

        /* Material 3 Expressive Surface Hierarchy */
        --m3-surface-low: var(--md-sys-color-surface-container-low, var(--card-background-color, #ffffff));
        --m3-surface: var(--md-sys-color-surface-container, var(--secondary-background-color, #f4f6f9));
        --m3-surface-high: var(--md-sys-color-surface-container-high, var(--divider-color, #e6eaf0));
        --m3-surface-highest: var(--md-sys-color-surface-container-highest, #dde3ec);
        --m3-on-surface: var(--md-sys-color-on-surface, var(--primary-text-color));
        --m3-on-surface-variant: var(--md-sys-color-on-surface-variant, var(--secondary-text-color));
        --m3-outline: var(--md-sys-color-outline, var(--divider-color));
        --m3-outline-variant: var(--md-sys-color-outline-variant, var(--divider-color));

        /* Material 3 Accent & Semantic Roles */
        --m3-primary: var(--md-sys-color-primary, var(--primary-color, #03a9f4));
        --m3-good: var(--success-color, #16a34a);
        --m3-warn: var(--warning-color, #d97706);
        --m3-danger: var(--error-color, #dc2626);
        --m3-info: var(--info-color, #0284c7);

        /* Energy Role Colors */
        --psfc-solar: var(--solar-color, #f59e0b);
        --psfc-solar-bg: color-mix(in srgb, var(--psfc-solar) 14%, var(--m3-surface-low));
        --psfc-grid: var(--grid-color, #3b82f6);
        --psfc-grid-bg: color-mix(in srgb, var(--psfc-grid) 13%, var(--m3-surface-low));
        --psfc-export: var(--m3-good);
        --psfc-export-bg: color-mix(in srgb, var(--psfc-export) 14%, var(--m3-surface-low));
        --psfc-batt: var(--battery-color, #22c55e);
        --psfc-batt-bg: color-mix(in srgb, var(--psfc-batt) 13%, var(--m3-surface-low));
        --psfc-home: var(--home-color, #8b5cf6);
        --psfc-home-bg: color-mix(in srgb, var(--psfc-home) 12%, var(--m3-surface-low));
        --psfc-danger-bg: color-mix(in srgb, var(--m3-danger) 14%, var(--m3-surface-low));

        /* Material 3 Expressive Shape Scale */
        --m3-radius-card: var(--ha-card-border-radius, var(--md-sys-shape-corner-extra-large, 28px));
        --m3-radius-lg: var(--md-sys-shape-corner-large, 16px);
        --m3-radius-md: var(--md-sys-shape-corner-medium, 12px);
        --m3-radius-sm: var(--md-sys-shape-corner-small, 8px);
        --m3-radius-full: var(--md-sys-shape-corner-full, 9999px);

        /* Material 3 Expressive Spring Motion */
        --m3-spatial-fast: var(--md-sys-motion-expressive-spatial-fast, 350ms cubic-bezier(0.42, 1.67, 0.21, 0.90));
        --m3-effects-fast: var(--md-sys-motion-expressive-effects-fast, 150ms cubic-bezier(0.31, 0.94, 0.34, 1.00));
        --m3-focus-ring: var(--wa-focus-ring, 3px solid var(--md-sys-color-secondary, var(--m3-primary)));
      }

      button {
        font: inherit;
        color: inherit;
      }

      button:focus-visible {
        outline: var(--m3-focus-ring);
        outline-offset: 2px;
      }

      .tabular {
        font-variant-numeric: tabular-nums;
      }

      ha-card {
        border-radius: var(--m3-radius-card);
        background: var(--ha-card-background, var(--m3-surface-low));
        box-shadow: var(--ha-card-box-shadow, var(--md-sys-elevation-level1, 0 2px 4px rgba(0, 0, 0, 0.08)));
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 45%, transparent);
        color: var(--m3-on-surface);
        overflow: hidden;
      }

      .card-inner {
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      /* Header */
      .header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .header-left {
        min-width: 0;
        flex: 1;
      }
      .title-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }
      .title {
        margin: 0;
        font-size: var(--md-sys-typescale-title-medium-size, 17px);
        font-weight: 600;
        line-height: 1.25;
        letter-spacing: -0.01em;
        color: var(--m3-on-surface);
      }
      .self-chip {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: var(--m3-radius-full);
        background: color-mix(in srgb, var(--psfc-export) 16%, transparent);
        color: var(--psfc-export);
        letter-spacing: 0.02em;
      }
      .subtitle {
        margin-top: 3px;
        font-size: 12px;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .cost-credit {
        color: var(--psfc-export);
        font-weight: 600;
      }
      .cost-net {
        color: var(--m3-on-surface-variant);
        font-weight: 500;
      }
      .nav-group {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .nav-btn {
        position: relative;
        overflow: hidden;
        width: 34px;
        height: 34px;
        border-radius: var(--m3-radius-full);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        background: var(--m3-surface-high);
        color: var(--m3-on-surface);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        transition: background var(--m3-effects-fast), transform var(--m3-spatial-fast);
      }
      .nav-btn ha-icon {
        --mdc-icon-size: 17px;
      }
      .nav-btn:hover {
        background: var(--m3-surface-highest);
      }
      .nav-btn:active {
        transform: scale(0.93);
      }

      /* Outage Banner */
      .outage-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: var(--m3-radius-lg);
        background: var(--psfc-danger-bg);
        border: 1px solid color-mix(in srgb, var(--m3-danger) 45%, transparent);
      }
      .outage-icon {
        width: 34px;
        height: 34px;
        border-radius: var(--m3-radius-full);
        background: color-mix(in srgb, var(--m3-danger) 20%, transparent);
        color: var(--m3-danger);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .outage-icon ha-icon {
        --mdc-icon-size: 18px;
      }
      .outage-body {
        min-width: 0;
      }
      .outage-title {
        font-size: 12px;
        font-weight: 700;
        color: var(--m3-danger);
        letter-spacing: 0.03em;
      }
      .outage-sub {
        font-size: 12px;
        color: var(--m3-on-surface);
        margin-top: 1px;
      }

      /* Directional Hub Flow */
      .hub-stage {
        position: relative;
        width: 100%;
        max-width: 360px;
        margin: 0 auto;
        user-select: none;
      }
      .hub-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }
      @keyframes psfc-dash-flow {
        to {
          stroke-dashoffset: -24;
        }
      }
      .flow-pulse {
        stroke-dasharray: 7 5;
        animation: psfc-dash-flow var(--flow-dur, 1.4s) linear infinite;
      }

      .flow-node {
        position: absolute;
        overflow: hidden;
        border-radius: var(--m3-radius-lg);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 70%, transparent);
        padding: 8px 10px;
        text-align: left;
        cursor: pointer;
        background: var(--m3-surface);
        box-sizing: border-box;
        transition: transform var(--m3-spatial-fast), border-color var(--m3-effects-fast);
      }
      .flow-node:hover {
        transform: translateY(-1px);
      }
      .flow-node:active {
        transform: scale(0.97);
      }

      .node-solar {
        top: 0;
        left: 50%;
        transform: translateX(-50%);
        width: 138px;
        height: 68px;
        background: var(--psfc-solar-bg);
      }
      .node-solar:hover {
        transform: translate(-50%, -1px);
      }
      .node-solar:active {
        transform: translateX(-50%) scale(0.97);
      }
      .node-solar.is-active {
        border-color: color-mix(in srgb, var(--psfc-solar) 65%, transparent);
      }

      .node-grid {
        left: 0;
        top: 100px;
        width: 108px;
        height: 68px;
        background: var(--psfc-grid-bg);
      }
      .node-grid:hover {
        transform: translateY(-1px);
      }
      .node-grid:active {
        transform: scale(0.97);
      }
      .node-grid.is-active {
        border-color: color-mix(in srgb, var(--psfc-grid) 65%, transparent);
      }
      .node-grid.is-export {
        background: var(--psfc-export-bg);
        border-color: color-mix(in srgb, var(--psfc-export) 65%, transparent);
      }
      .node-grid.is-danger {
        background: var(--psfc-danger-bg);
        border-color: color-mix(in srgb, var(--m3-danger) 70%, transparent);
      }

      .node-battery {
        right: 0;
        top: 100px;
        width: 108px;
        height: 68px;
        background: var(--psfc-batt-bg);
      }
      .node-battery:hover {
        transform: translateY(-1px);
      }
      .node-battery:active {
        transform: scale(0.97);
      }
      .node-battery.is-charging {
        border-color: color-mix(in srgb, var(--psfc-batt) 65%, transparent);
      }
      .node-battery.is-discharging {
        background: var(--psfc-solar-bg);
        border-color: color-mix(in srgb, var(--psfc-solar) 65%, transparent);
      }

      .node-home {
        top: 204px;
        left: 50%;
        transform: translateX(-50%);
        width: 144px;
        height: 66px;
        background: var(--psfc-home-bg);
      }
      .node-home.has-branches {
        width: 120px;
        padding: 7px 9px;
      }
      .node-home:hover {
        transform: translate(-50%, -1px);
      }
      .node-home:active {
        transform: translateX(-50%) scale(0.97);
      }
      .node-home.is-active {
        border-color: color-mix(in srgb, var(--psfc-home) 65%, transparent);
      }
      .overflow-chip {
        font-size: 11px;
        font-weight: 700;
        padding: 0 5px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-high);
        color: var(--m3-on-surface-variant);
      }

      /* Active Load Branch Nodes */
      .branch-node {
        position: absolute;
        overflow: hidden;
        border-radius: var(--m3-radius-md);
        border: 1px solid color-mix(in srgb, var(--branch-accent, var(--psfc-home)) 55%, var(--m3-outline-variant));
        background: color-mix(in srgb, var(--branch-accent, var(--psfc-home)) 11%, var(--m3-surface-low));
        padding: 6px 8px;
        text-align: left;
        cursor: pointer;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        transition: transform var(--m3-spatial-fast), background var(--m3-effects-fast);
      }
      .branch-node:hover {
        transform: translateY(-1px);
        background: color-mix(in srgb, var(--branch-accent, var(--psfc-home)) 17%, var(--m3-surface-low));
      }
      .branch-node:active {
        transform: scale(0.96);
      }
      .branch-left {
        left: 0;
        top: 207px;
        width: 92px;
        height: 60px;
      }
      .branch-right {
        right: 0;
        top: 207px;
        width: 92px;
        height: 60px;
      }
      .branch-bottom-center {
        top: 300px;
        left: 50%;
        transform: translateX(-50%);
        width: 150px;
        height: 54px;
      }
      .branch-bottom-center:hover {
        transform: translate(-50%, -1px);
      }
      .branch-bottom-center:active {
        transform: translateX(-50%) scale(0.96);
      }
      .branch-bottom-left {
        left: 16px;
        top: 300px;
        width: 148px;
        height: 54px;
      }
      .branch-bottom-right {
        right: 16px;
        top: 300px;
        width: 148px;
        height: 54px;
      }
      .branch-head {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      .branch-icon {
        --mdc-icon-size: 13px;
        color: var(--branch-accent, var(--psfc-home));
        flex-shrink: 0;
      }
      .branch-name {
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--m3-on-surface);
      }
      .branch-metrics {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 4px;
      }
      .branch-watts {
        font-size: 12px;
        font-weight: 700;
        color: var(--m3-on-surface);
        white-space: nowrap;
      }
      .branch-share {
        font-size: 11px;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
      }
      .branch-bar {
        width: 100%;
        height: 3px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-high);
        overflow: hidden;
      }
      .branch-bar-fill {
        height: 100%;
        border-radius: var(--m3-radius-full);
        background: var(--branch-accent, var(--psfc-home));
        transition: width var(--m3-effects-fast);
      }

      .node-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }
      .node-label {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
      }
      .node-label ha-icon {
        --mdc-icon-size: 14px;
      }
      .solar-text {
        color: var(--psfc-solar);
      }
      .home-text {
        color: var(--psfc-home);
      }
      .node-meta,
      .node-soc {
        font-size: 12px;
        color: var(--m3-on-surface-variant);
      }
      .node-soc {
        font-weight: 700;
        color: var(--m3-on-surface);
      }
      .node-value {
        font-size: 15px;
        font-weight: 700;
        line-height: 1.25;
        margin-top: 2px;
        color: var(--m3-on-surface);
      }
      .node-sub {
        font-size: 11px;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        margin-top: 1px;
      }

      .mini-bar {
        width: 100%;
        height: 4px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-high);
        overflow: hidden;
        margin-top: 4px;
      }
      .mini-bar-fill {
        height: 100%;
        border-radius: var(--m3-radius-full);
        transition: width var(--m3-effects-fast);
      }

      /* Section Blocks */
      .section-block {
        padding-top: 12px;
        border-top: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
      }
      .section-title {
        font-weight: 600;
        color: var(--m3-on-surface-variant);
      }
      .section-meta {
        font-weight: 600;
        color: var(--m3-on-surface);
      }
      /* Load Groups */
      .dist-bar {
        display: flex;
        width: 100%;
        height: 10px;
        border-radius: var(--m3-radius-full);
        overflow: hidden;
        gap: 2px;
        background: var(--m3-surface-high);
      }
      .dist-seg {
        height: 100%;
        transition: width var(--m3-effects-fast);
      }
      .group-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }
      .group-chip {
        position: relative;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 7px 9px;
        border-radius: var(--m3-radius-md);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        background: var(--m3-surface);
        font-size: 12px;
        cursor: pointer;
        min-width: 0;
        transition: background var(--m3-effects-fast), transform var(--m3-spatial-fast);
      }
      .group-chip:hover {
        background: var(--m3-surface-high);
      }
      .group-chip:active {
        transform: scale(0.97);
      }
      .group-left {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .group-dot {
        width: 8px;
        height: 8px;
        border-radius: var(--m3-radius-full);
        flex-shrink: 0;
      }
      .group-name {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-weight: 500;
      }
      .group-right {
        font-weight: 600;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .group-pct {
        color: var(--m3-on-surface-variant);
        font-weight: 500;
        margin-left: 2px;
      }

      /* Forecast */
      .forecast-bar {
        width: 100%;
        height: 8px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-high);
        overflow: hidden;
      }
      .forecast-fill {
        height: 100%;
        border-radius: var(--m3-radius-full);
        background: var(--psfc-solar);
        transition: width var(--m3-effects-fast);
      }
      .forecast-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        color: var(--m3-on-surface-variant);
      }

      @media (prefers-reduced-motion: reduce) {
        .flow-pulse {
          animation: none !important;
          stroke-dasharray: none !important;
        }
        .flow-node,
        .branch-node,
        .nav-btn,
        .group-chip,
        .mini-bar-fill,
        .branch-bar-fill,
        .dist-seg,
        .forecast-fill {
          transition: none !important;
        }
      }
    `;
  }
}

class PassableSolarFlowCardEditor extends LitElement {
  static get properties() {
    return {
      hass: {},
      config: {},
      _openSections: { state: true },
    };
  }

  constructor() {
    super();
    this._openSections = { general: true };
  }

  setConfig(config) {
    this.config = { ...config };
  }

  _toggleSection(key) {
    this._openSections = { ...this._openSections, [key]: !this._openSections[key] };
  }

  _update(key, value) {
    const next = { ...(this.config || {}) };
    if (value === "" || value === undefined || value === null) {
      delete next[key];
    } else {
      next[key] = value;
    }
    this.config = next;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: next },
        bubbles: true,
        composed: true,
      })
    );
  }

  _renderText(label, key, placeholder = "") {
    return html`
      <label class="field">
        <span class="field-label">${label}</span>
        <input
          type="text"
          class="m3-input"
          .value=${this.config?.[key] ?? ""}
          placeholder="${placeholder}"
          @change=${(e) => this._update(key, e.target.value.trim())}
        />
      </label>
    `;
  }

  _renderNumber(label, key, fallback = 0, step = "any") {
    return html`
      <label class="field">
        <span class="field-label">${label}</span>
        <input
          type="number"
          step="${step}"
          class="m3-input"
          .value=${this.config?.[key] ?? fallback}
          @change=${(e) => this._update(key, e.target.value === "" ? undefined : Number(e.target.value))}
        />
      </label>
    `;
  }

  _renderToggle(label, key, defaultVal = true) {
    const checked = this.config?.[key] ?? defaultVal;
    return html`
      <label class="toggle-row">
        <span>${label}</span>
        <input
          type="checkbox"
          .checked=${Boolean(checked)}
          @change=${(e) => this._update(key, e.target.checked)}
        />
      </label>
    `;
  }

  _renderSection(id, title, body) {
    const open = Boolean(this._openSections[id]);
    return html`
      <div class="ed-section">
        <button type="button" class="ed-section-head" @click=${() => this._toggleSection(id)}>
          <span>${title}</span>
          <ha-icon icon="${open ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon>
        </button>
        ${open ? html`<div class="ed-section-body">${body}</div>` : ""}
      </div>
    `;
  }

  render() {
    if (!this.config) return html``;
    const animMode = this.config.animation_mode || "static";
    const idleMode = this.config.idle_appliances_mode || "compact";

    return html`
      <div class="editor-root">
        ${this._renderSection(
          "general",
          "General & Motion",
          html`
            ${this._renderText("Title", "title", "Energy Flow")}
            <label class="field">
              <span class="field-label">Animation Mode</span>
              <select
                class="m3-input"
                .value=${animMode}
                @change=${(e) => this._update("animation_mode", e.target.value)}
              >
                <option value="static">Static (0% idle CPU)</option>
                <option value="pulse">CSS Pulse (directional drift)</option>
              </select>
            </label>
            ${this._renderNumber("Min update interval (ms)", "min_update_interval_ms", 1000, 100)}
            <div class="toggle-grid">
              ${this._renderToggle("Self-powered %", "show_self_powered", true)}
              ${this._renderToggle("Net cost / credit", "show_cost", true)}
              ${this._renderToggle("Solar forecast", "show_forecast", true)}
              ${this._renderToggle("SPAN load groups", "show_load_groups", true)}
              ${this._renderToggle("Active appliances", "show_active_appliances", true)}
              ${this._renderToggle("Quick nav buttons", "show_nav_buttons", true)}
            </div>
          `
        )}

        ${this._renderSection(
          "solar",
          "Solar & Forecast",
          html`
            ${this._renderText("Solar Power Entity", "solar_power_entity", "sensor.my_home_solar_power")}
            ${this._renderText("Solar Today (kWh)", "solar_today_entity", "sensor.my_home_solar_generated")}
            ${this._renderText("Nameplate Capacity", "solar_nameplate_entity", "sensor.span_panel_pv_nameplate_capacity")}
            ${this._renderText("Forecast Today", "solar_forecast_today_entity", "sensor.energy_production_today")}
            ${this._renderText("Forecast Remaining", "solar_forecast_remaining_entity", "sensor.energy_production_today_remaining")}
            ${this._renderText("Forecast Now", "solar_forecast_now_entity", "sensor.power_production_now")}
            ${this._renderText("Forecast Tomorrow", "solar_forecast_tomorrow_entity", "sensor.energy_production_tomorrow")}
          `
        )}

        ${this._renderSection(
          "battery",
          "Battery / Storage",
          html`
            ${this._renderText("Battery Power Entity", "battery_power_entity", "sensor.my_home_battery_power")}
            ${this._renderText("Battery SOC Entity", "battery_soc_entity", "sensor.my_home_percentage_charged")}
            ${this._renderText("Backup Reserve Entity", "battery_reserve_entity", "sensor.my_home_vpp_backup_reserve")}
            ${this._renderText("Battery Label", "battery_label", "PW3")}
            ${this._renderNumber("Capacity (kWh)", "battery_capacity_kwh", 13.5, 0.1)}
            ${this._renderToggle("Invert battery sign (+ = charging)", "battery_invert_sign", false)}
          `
        )}

        ${this._renderSection(
          "grid",
          "Grid & Tariff",
          html`
            ${this._renderText("Grid Power Entity", "grid_power_entity", "sensor.my_home_grid_power")}
            ${this._renderText("Grid Status Entity", "grid_status_entity", "binary_sensor.power_grid_status")}
            ${this._renderText("Imported Today (kWh)", "grid_imported_today_entity", "sensor.my_home_grid_imported")}
            ${this._renderText("Exported Today (kWh)", "grid_exported_today_entity", "sensor.my_home_grid_exported")}
            ${this._renderText("Import Rate ($/kWh)", "import_rate_entity", "sensor.national_grid_electric_import_rate")}
            ${this._renderText("Export Rate ($/kWh)", "export_rate_entity", "sensor.national_grid_electric_export_rate")}
            ${this._renderToggle("Invert grid sign (+ = exporting)", "grid_invert_sign", false)}
          `
        )}

        ${this._renderSection(
          "appliances",
          "Home & Active Appliances",
          html`
            ${this._renderText("Home Power Entity", "home_power_entity", "sensor.my_home_load_power")}
            ${this._renderText("Home Usage Today (kWh)", "home_today_entity", "sensor.my_home_home_usage")}
            ${this._renderNumber("Active Threshold (W)", "active_threshold_w", 150, 10)}
            ${this._renderNumber("Max Active Cards", "max_active_appliances", 4, 1)}
            <label class="field">
              <span class="field-label">When Idle</span>
              <select
                class="m3-input"
                .value=${idleMode}
                @change=${(e) => this._update("idle_appliances_mode", e.target.value)}
              >
                <option value="compact">Compact idle summary row</option>
                <option value="hide">Hide section</option>
              </select>
            </label>
            ${this._renderToggle("Auto-discover SPAN power circuits", "span_auto_discover", false)}
            ${this._renderText("SPAN Entity Keyword", "span_entity_keyword", "span_panel")}
            ${this._renderNumber("SPAN Auto-discover Threshold (W)", "span_auto_threshold_w", 250, 10)}
            <p class="hint">
              Configure detailed <code>appliances</code>, <code>load_groups</code>, and <code>nav_buttons</code> arrays in YAML.
            </p>
          `
        )}
      </div>
    `;
  }

  static get styles() {
    return css`
      .editor-root {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .ed-section {
        border: 1px solid var(--md-sys-color-outline-variant, var(--divider-color));
        border-radius: 12px;
        overflow: hidden;
      }
      .ed-section-head {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        border: 0;
        background: var(--md-sys-color-surface-container, var(--secondary-background-color));
        color: var(--primary-text-color);
        font: inherit;
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
      }
      .ed-section-body {
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .field-label {
        font-size: 12px;
        color: var(--secondary-text-color);
        font-weight: 500;
      }
      .m3-input {
        width: 100%;
        min-height: 44px;
        padding: 8px 12px;
        border-radius: 4px;
        border: 1px solid var(--md-sys-color-outline, var(--divider-color));
        background: transparent;
        color: var(--primary-text-color);
        font: inherit;
        font-size: 14px;
        box-sizing: border-box;
      }
      .m3-input:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, var(--primary-color));
        outline-offset: -1px;
      }
      .toggle-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 13px;
        color: var(--primary-text-color);
        cursor: pointer;
      }
      .hint {
        margin: 2px 0 0;
        font-size: 12px;
        color: var(--secondary-text-color);
      }
    `;
  }
}

if (!customElements.get("passable-solar-flow-card")) {
  customElements.define("passable-solar-flow-card", PassableSolarFlowCard);
}
if (!customElements.get("passable-solar-flow-card-editor")) {
  customElements.define("passable-solar-flow-card-editor", PassableSolarFlowCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "passable-solar-flow-card")) {
  window.customCards.push({
    type: "passable-solar-flow-card",
    name: "Passable Solar Flow Card",
    description:
      "Ultra-low-CPU Material 3 Expressive power flow card with directional Hub Flow, dynamic active appliances, SPAN load groups, and solar forecast.",
    preview: true,
    documentationURL: "https://github.com/GBear09/passable-solar-flow-card",
  });
}
