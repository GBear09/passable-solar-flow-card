/**
 * Passable Solar Flow Card
 * Version: 1.4.3
 * GitHub: https://github.com/GBear09/passable-solar-flow-card
 *
 * Ultra-low-CPU Material 3 Expressive power flow card for Home Assistant.
 * Uses flat 2D SVG Hub Flow (zero WebGL, zero rAF loops, zero blur filters)
 * with source-to-sink oriented flow arrows and optional CSS pulse animation,
 * dynamic active appliance mini-cards, SPAN load groups, solar forecast,
 * daily net cost/credit, self-powered percentage, and off-grid backup estimates.
 */

const CARD_VERSION = "1.4.3";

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
  "site_power",
  "grid_power",
  "battery",
  "pv_power",
  "power_flow",
  "meter_power",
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

function _fmtKw(kw, preferWattsBelowOne = false, kiloDecimals = 2) {
  const abs = Math.abs(kw);
  const d = Math.max(0, Math.min(3, Number.isFinite(Number(kiloDecimals)) ? Number(kiloDecimals) : 2));
  if (preferWattsBelowOne && abs < 1) {
    return `${Math.round(kw * 1000)} W`;
  }
  if (abs < 0.005) return `${(0).toFixed(d)} kW`;
  return `${kw.toFixed(d)} kW`;
}

function _fmtWatts(watts, kiloDecimals = 2) {
  const abs = Math.abs(watts);
  const d = Math.max(0, Math.min(3, Number.isFinite(Number(kiloDecimals)) ? Number(kiloDecimals) : 2));
  if (abs >= 1000) return `${(watts / 1000).toFixed(d)} kW`;
  return `${Math.round(watts)} W`;
}

function _strokeWidth(kw) {
  if (kw < 0.02) return 1.5;
  return Math.min(5.5, Math.max(2, 1.8 + kw * 0.6));
}

function _pulseDuration(kw, cfg = {}, refKw = null) {
  const minRate = Math.max(0.35, Number(cfg.min_flow_rate ?? 0.65));
  const maxRate = Math.max(minRate + 0.1, Number(cfg.max_flow_rate ?? 2.6));
  const model = cfg.flow_rate_model || "relative";
  let ratio = 0;
  if (model === "relative" && refKw && refKw > 0.05) {
    ratio = Math.max(0, Math.min(1, kw / refKw));
  } else {
    const maxExp = Math.max(0.5, Number(cfg.max_expected_kw ?? 8.74));
    ratio = Math.max(0, Math.min(1, kw / maxExp));
  }
  return (maxRate - ratio * (maxRate - minRate)).toFixed(2);
}

function _fmtHourLabel(h) {
  const hr = ((Math.round(h) % 24) + 24) % 24;
  if (hr === 0) return "12 AM";
  if (hr === 12) return "12 PM";
  return hr < 12 ? `${hr} AM` : `${hr - 12} PM`;
}

function _fmtTimeFromHour(h) {
  const totalMin = Math.max(0, Math.min(1439, Math.round(h * 60)));
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  const period = hh < 12 ? "AM" : "PM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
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
      forecast_position: "inline",
      show_load_groups: true,
      load_groups_layout: "grid",
      show_active_appliances: true,
      show_home_source_mix: true,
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
      _forecastModalOpen: { state: true },
      _forecastModalClosing: { state: true },
      _forecastLoading: { state: true },
      _forecastError: { state: true },
      _forecastData: { state: true },
      _forecastHoverIdx: { state: true },
      _forecastDay: { state: true },
    };
  }

  constructor() {
    super();
    this._pageHidden = typeof document !== "undefined" ? document.hidden : false;
    this._lastRenderTs = 0;
    this._trackedEntities = [];
    this._prevSnapshots = new Map();
    this._forecastModalOpen = false;
    this._forecastModalClosing = false;
    this._closeModalTimer = null;
    this._swipeResetTimer = null;
    this._scrollLockedElements = null;
    this._scrollGuardOverlay = null;
    this._guardTouchY = 0;
    this._guardTouchX = 0;
    this._popupTouchStartY = undefined;
    this._popupTouchStartX = undefined;
    this._popupTouchCurrentY = undefined;
    this._popupTouchTarget = null;
    this._popupTouchInScroll = false;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;
    this._forecastLoading = false;
    this._forecastError = null;
    this._forecastData = null;
    this._forecastHoverIdx = null;
    this._forecastDay = "today";
    this._holdTimer = null;
    this._holdTriggeredAt = 0;
    this._modalOpenedAt = 0;
    this._scrimPointerDown = false;
    this._forecastFetchedAt = 0;
    this._forecastDayKey = null;
    this._forecastReqId = 0;
    this._onOverlayWheel = this._onOverlayWheel.bind(this);
    this._onOverlayTouchStart = this._onOverlayTouchStart.bind(this);
    this._onOverlayTouchMove = this._onOverlayTouchMove.bind(this);
    this._handlePopupTouchStart = this._handlePopupTouchStart.bind(this);
    this._handlePopupTouchMove = this._handlePopupTouchMove.bind(this);
    this._handlePopupTouchEnd = this._handlePopupTouchEnd.bind(this);
    this._handlePopupTouchCancel = this._handlePopupTouchCancel.bind(this);
    this._onVisibilityChange = () => {
      this._pageHidden = document.hidden;
    };
    this._onKeyDown = (ev) => {
      if (ev.key === "Escape" && this._forecastModalOpen) {
        this._closeSolarForecastModal();
      }
    };
  }

  connectedCallback() {
    super.connectedCallback();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
      window.addEventListener("keydown", this._onKeyDown);
    }
  }

  updated() {
    if (this._forecastModalOpen) {
      this._attachOverlayScrollGuard();
    } else {
      this._detachOverlayScrollGuard();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
      window.removeEventListener("keydown", this._onKeyDown);
    }
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    clearTimeout(this._closeModalTimer);
    clearTimeout(this._swipeResetTimer);
    this._detachOverlayScrollGuard();
    this._unlockBackgroundScroll();
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Invalid configuration for passable-solar-flow-card.");
    }
    const prevSolarEntity = this.config?.solar_power_entity;
    this.config = {
      title: "Energy Flow",
      animation_mode: "static",
      flow_rate_model: "relative",
      min_flow_rate: 0.65,
      max_flow_rate: 2.6,
      max_expected_kw: 8.74,
      kilo_decimals: 2,
      idle_line_mode: "hide",
      dim_idle_nodes: true,
      solar_tolerance_w: 20,
      grid_tolerance_w: 25,
      battery_tolerance_w: 25,
      home_tolerance_w: 10,
      min_update_interval_ms: 1000,
      battery_capacity_kwh: 13.5,
      battery_invert_sign: false,
      grid_invert_sign: false,
      show_self_powered: true,
      show_cost: true,
      show_forecast: true,
      forecast_position: "inline",
      show_load_groups: true,
      load_groups_layout: "grid",
      show_active_appliances: true,
      show_home_source_mix: true,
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
    if (prevSolarEntity !== this.config.solar_power_entity) {
      this._forecastFetchedAt = 0;
      this._forecastDayKey = null;
      this._forecastData = null;
      this._forecastReqId = (this._forecastReqId || 0) + 1;
    }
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
      if (typeof a.secondary_info === "string" && a.secondary_info) {
        set.add(a.secondary_info);
      } else if (a.secondary_info?.entity) {
        set.add(a.secondary_info.entity);
      }
      for (const cond of a.visibility || []) {
        const ce = cond.entity || cond.entity_id;
        if (ce) set.add(ce);
      }
    }
    if (c.auxiliary?.entity) set.add(c.auxiliary.entity);
    set.add("sun.sun");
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
    if (
      changedProperties.has("config") ||
      changedProperties.has("_pageHidden") ||
      changedProperties.has("_forecastModalOpen") ||
      changedProperties.has("_forecastModalClosing") ||
      changedProperties.has("_forecastLoading") ||
      changedProperties.has("_forecastError") ||
      changedProperties.has("_forecastData") ||
      changedProperties.has("_forecastHoverIdx") ||
      changedProperties.has("_forecastDay")
    ) {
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
    const solarTolKw = Math.max(0, Number(c.solar_tolerance_w ?? 20)) / 1000;
    const gridTolKw = Math.max(0, Number(c.grid_tolerance_w ?? 25)) / 1000;
    const battTolKw = Math.max(0, Number(c.battery_tolerance_w ?? 25)) / 1000;
    const homeTolKw = Math.max(0, Number(c.home_tolerance_w ?? 10)) / 1000;

    let solarKw = Math.max(0, _toKw(this._getState(c.solar_power_entity)));
    if (solarKw < solarTolKw) solarKw = 0;

    // Powerwall convention default: negative = charging, positive = discharging
    let rawBattKw = _toKw(this._getState(c.battery_power_entity));
    if (c.battery_invert_sign) rawBattKw = -rawBattKw;
    if (Math.abs(rawBattKw) < battTolKw) rawBattKw = 0;
    const battChargingKw = rawBattKw < 0 ? Math.abs(rawBattKw) : 0;
    const battDischargingKw = rawBattKw > 0 ? rawBattKw : 0;

    // Grid convention default: negative = exporting, positive = importing
    let rawGridKw = _toKw(this._getState(c.grid_power_entity));
    if (c.grid_invert_sign) rawGridKw = -rawGridKw;
    if (Math.abs(rawGridKw) < gridTolKw) rawGridKw = 0;
    const offGrid = this._isOffGrid();
    const gridImportKw = !offGrid && rawGridKw > 0 ? rawGridKw : 0;
    const gridExportKw = !offGrid && rawGridKw < 0 ? Math.abs(rawGridKw) : 0;

    const homeEntityState = this._getState(c.home_power_entity);
    let homeKw = homeEntityState
      ? Math.max(0, _toKw(homeEntityState))
      : Math.max(0, solarKw + battDischargingKw - battChargingKw + gridImportKw - gridExportKw);
    if (homeKw < homeTolKw) homeKw = 0;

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

    // Live proportional source-mix feeding Home Load (Solar -> Battery -> Grid)
    const solarToHome = Math.min(solarKw, homeKw);
    const remAfterSolar = Math.max(0, homeKw - solarToHome);
    const battToHome = Math.min(battDischargingKw, remAfterSolar);
    const remAfterBatt = Math.max(0, remAfterSolar - battToHome);
    const gridToHome = Math.min(gridImportKw, remAfterBatt);
    const mixTotal = solarToHome + battToHome + gridToHome;
    let sourceMix = { solarPct: 0, battPct: 0, gridPct: 0, hasData: false };
    if (mixTotal > 0.005) {
      const solarPct = Math.round((solarToHome / mixTotal) * 100);
      const battPct = Math.round((battToHome / mixTotal) * 100);
      const gridPct = Math.max(0, 100 - solarPct - battPct);
      sourceMix = { solarPct, battPct, gridPct, hasData: true };
    }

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
      sourceMix,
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

  _checkVisibility(conditions) {
    if (!Array.isArray(conditions) || conditions.length === 0) return true;
    for (const cond of conditions) {
      const entityId = cond.entity || cond.entity_id;
      if (!entityId) continue;
      const st = this._getState(entityId);
      if (!st) return false;
      if (cond.condition === "numeric_state") {
        const num = Number(st.state);
        if (!Number.isFinite(num)) return false;
        if (cond.above !== undefined && !(num > Number(cond.above))) return false;
        if (cond.below !== undefined && !(num < Number(cond.below))) return false;
      } else if (cond.condition === "state") {
        const expected = Array.isArray(cond.state) ? cond.state.map(String) : [String(cond.state)];
        if (!expected.includes(String(st.state))) return false;
      }
    }
    return true;
  }

  _formatSecondaryInfo(secCfg) {
    if (!secCfg) return null;
    const cfg = typeof secCfg === "string" ? { entity: secCfg } : secCfg;
    if (!cfg.entity) return null;
    const st = this._getState(cfg.entity);
    if (!st) return null;
    const raw = cfg.attribute ? st.attributes?.[cfg.attribute] : st.state;
    if (raw === undefined || raw === null || raw === "unavailable" || raw === "unknown" || raw === "") {
      return null;
    }
    const unit = cfg.unit ?? cfg.unit_of_measurement ?? (cfg.attribute ? "" : st.attributes?.unit_of_measurement || "");
    const prefix = cfg.prefix || "";
    const suffix = cfg.suffix || "";
    if (_isValidNumber(raw)) {
      const num = Number(raw);
      const dec = cfg.decimals !== undefined ? Number(cfg.decimals) : Number.isInteger(num) ? 0 : 1;
      return `${prefix}${num.toFixed(dec)}${unit}${suffix}`;
    }
    return `${prefix}${raw}${unit ? ` ${unit}` : ""}${suffix}`;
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
      for (const id of entityList) coveredEntities.add(id);

      if (!this._checkVisibility(a.visibility)) continue;

      let totalKw = 0;
      let peakEntity = entityList[0];
      let peakAbsKw = -1;
      for (const id of entityList) {
        let kw = _toKw(this._getState(id));
        if (!a.accept_negative) kw = Math.max(0, kw);
        totalKw += kw;
        if (Math.abs(kw) > peakAbsKw) {
          peakAbsKw = Math.abs(kw);
          peakEntity = id;
        }
      }

      const isFeedingHome = Boolean(a.accept_negative && totalKw < -0.005);
      const absKw = Math.abs(totalKw);
      const absWatts = absKw * 1000;
      const threshold = Number(a.threshold_w ?? defaultThresholdW);
      if (absWatts >= threshold || a.display_zero === true) {
        active.push({
          name: a.name || _cleanSpanName(peakEntity, c.span_entity_keyword, this._getState(peakEntity)),
          icon: a.icon || _guessIcon(a.name || peakEntity),
          color: a.color || null,
          watts: totalKw * 1000,
          absWatts,
          kw: absKw,
          isFeedingHome,
          isIdle: absWatts < 10,
          secondary: this._formatSecondaryInfo(a.secondary_info),
          entity: peakEntity,
          sharePct: homeKw > 0.01 ? Math.min(100, Math.round((absKw / homeKw) * 100)) : 0,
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
            absWatts: watts,
            kw,
            isFeedingHome: false,
            isIdle: false,
            secondary: null,
            entity: id,
            sharePct: homeKw > 0.01 ? Math.min(100, Math.round((kw / homeKw) * 100)) : 0,
          });
        }
      }
    }

    active.sort((a, b) => b.absWatts - a.absWatts);
    const overflow = Math.max(0, active.length - maxItems);
    return { items: active.slice(0, maxItems), overflow, totalCount: active.length };
  }

  _executeAction(actionCfg, defaultEntityId, fallbackNavPath) {
    const act = actionCfg || (fallbackNavPath ? { action: "navigate", navigation_path: fallbackNavPath } : { action: "more-info" });
    if (!act || act.action === "none") return;
    if (act.action === "solar-forecast") {
      this._openSolarForecastModal();
    } else if (act.action === "navigate" && act.navigation_path) {
      _navigate(act.navigation_path);
    } else if (act.action === "more-info") {
      _fireMoreInfo(this, act.entity || defaultEntityId);
    }
  }

  _clearHoldTimer() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  _onNodePointerDown(ev, holdAction, defaultEntityId) {
    if (ev && ev.button !== undefined && ev.button !== 0) return;
    this._clearHoldTimer();
    if (!holdAction || holdAction.action === "none") return;
    this._holdTimer = setTimeout(() => {
      this._holdTriggeredAt = Date.now();
      this._holdTimer = null;
      this._executeAction(holdAction, defaultEntityId, null);
    }, 500);
  }

  _onNodeClick(ev, tapAction, defaultEntityId, fallbackNavPath) {
    this._clearHoldTimer();
    if (this._holdTriggeredAt && Date.now() - this._holdTriggeredAt < 600) {
      this._holdTriggeredAt = 0;
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    this._executeAction(tapAction, defaultEntityId, fallbackNavPath);
  }

  _fireHaptic(type = "light") {
    const event = new Event("haptic", { bubbles: true, composed: true });
    event.detail = type;
    this.dispatchEvent(event);
  }

  _lockBackgroundScroll() {
    if (this._scrollLockedElements) return;
    const lockMap = (window.__passableScrollLocks =
      window.__passableScrollLocks || new Map());
    const targets = new Set();
    if (document.documentElement) targets.add(document.documentElement);
    if (document.body) targets.add(document.body);
    if (document.scrollingElement) targets.add(document.scrollingElement);

    let node = this.parentNode;
    while (node) {
      if (node.nodeType === 1) {
        const oy = window.getComputedStyle(node).overflowY;
        if (oy === "auto" || oy === "scroll" || oy === "overlay" || node.id === "view") {
          targets.add(node);
        }
      }
      node = node.parentNode || node.host || null;
    }

    const locked = [];
    targets.forEach((el) => {
      let entry = lockMap.get(el);
      if (!entry) {
        entry = {
          count: 0,
          overflow: el.style.overflow,
          overflowY: el.style.overflowY,
          overscrollBehavior: el.style.overscrollBehavior,
        };
        lockMap.set(el, entry);
      }
      if (entry.count === 0) {
        el.style.overflowY = "hidden";
        el.style.overscrollBehavior = "none";
      }
      entry.count += 1;
      locked.push(el);
    });
    this._scrollLockedElements = locked;
  }

  _unlockBackgroundScroll() {
    if (!this._scrollLockedElements) return;
    const lockMap = window.__passableScrollLocks;
    this._scrollLockedElements.forEach((el) => {
      const entry = lockMap && lockMap.get(el);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count <= 0) {
        el.style.overflow = entry.overflow;
        el.style.overflowY = entry.overflowY;
        el.style.overscrollBehavior = entry.overscrollBehavior;
        lockMap.delete(el);
      }
    });
    this._scrollLockedElements = null;
  }

  _attachOverlayScrollGuard() {
    const overlay = this.shadowRoot?.querySelector(".popup-overlay");
    if (overlay === this._scrollGuardOverlay) return;
    this._detachOverlayScrollGuard();
    if (!overlay) return;
    overlay.addEventListener("wheel", this._onOverlayWheel, { passive: false });
    overlay.addEventListener("touchstart", this._onOverlayTouchStart, { passive: true });
    overlay.addEventListener("touchmove", this._onOverlayTouchMove, { passive: false });
    this._scrollGuardOverlay = overlay;
  }

  _detachOverlayScrollGuard() {
    if (!this._scrollGuardOverlay) return;
    this._scrollGuardOverlay.removeEventListener("wheel", this._onOverlayWheel);
    this._scrollGuardOverlay.removeEventListener("touchstart", this._onOverlayTouchStart);
    this._scrollGuardOverlay.removeEventListener("touchmove", this._onOverlayTouchMove);
    this._scrollGuardOverlay = null;
  }

  _findModalScrollContainer(ev, overlay) {
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    const contentEl = overlay ? overlay.querySelector(".popup-content") : null;
    if (!contentEl || !path.includes(contentEl)) return null;
    for (const el of path) {
      if (el === overlay) break;
      if (!el || el.nodeType !== 1 || !contentEl.contains(el)) continue;
      const oy = window.getComputedStyle(el).overflowY;
      if (
        (oy === "auto" || oy === "scroll" || oy === "overlay") &&
        el.scrollHeight > el.clientHeight + 1
      ) {
        return el;
      }
    }
    return null;
  }

  _isInteractiveDragTarget(ev) {
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    return path.some((el) => {
      if (!el || el.nodeType !== 1) return false;
      return (
        el.tagName === "INPUT" ||
        el.tagName === "SELECT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "HA-SLIDER"
      );
    });
  }

  _onOverlayWheel(ev) {
    const scroller = this._findModalScrollContainer(ev, this._scrollGuardOverlay);
    if (!scroller) {
      if (ev.cancelable) ev.preventDefault();
      return;
    }
    const atTop = scroller.scrollTop <= 0;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    if ((ev.deltaY < 0 && atTop) || (ev.deltaY > 0 && atBottom)) {
      if (ev.cancelable) ev.preventDefault();
    }
  }

  _onOverlayTouchStart(ev) {
    if (ev.touches && ev.touches.length === 1) {
      this._guardTouchY = ev.touches[0].clientY;
      this._guardTouchX = ev.touches[0].clientX;
    }
  }

  _onOverlayTouchMove(ev) {
    if (!ev.touches || ev.touches.length !== 1 || this._isInteractiveDragTarget(ev)) {
      return;
    }
    const curY = ev.touches[0].clientY;
    const curX = ev.touches[0].clientX;
    const dy = curY - this._guardTouchY;
    const dx = curX - this._guardTouchX;
    this._guardTouchY = curY;
    this._guardTouchX = curX;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 4) return;
    const scroller = this._findModalScrollContainer(ev, this._scrollGuardOverlay);
    if (!scroller) {
      if (ev.cancelable) ev.preventDefault();
      return;
    }
    const atTop = scroller.scrollTop <= 0;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atBottom)) {
      if (ev.cancelable) ev.preventDefault();
    }
  }

  _handlePopupTouchStart(e) {
    if (!e.touches || e.touches.length !== 1) return;
    if (this._forecastModalClosing || this._isInteractiveDragTarget(e)) return;
    const popupContent = e.currentTarget;
    const scrollArea = popupContent.querySelector(".modal-scroll-area");
    const inScroll = Boolean(scrollArea && e.target && scrollArea.contains(e.target));
    if (inScroll && scrollArea.scrollTop > 0) return;

    clearTimeout(this._swipeResetTimer);
    this._popupTouchStartY = e.touches[0].clientY;
    this._popupTouchStartX = e.touches[0].clientX;
    this._popupTouchCurrentY = this._popupTouchStartY;
    this._popupTouchTarget = popupContent;
    this._popupTouchInScroll = inScroll;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;
  }

  _handlePopupTouchMove(e) {
    if (
      this._popupTouchStartY === undefined ||
      !this._popupTouchTarget ||
      this._popupTouchLockedHorizontal
    ) {
      return;
    }
    if (!e.touches || e.touches.length !== 1) return;
    const popupContent = this._popupTouchTarget;
    const curY = e.touches[0].clientY;
    const curX = e.touches[0].clientX;
    const dy = curY - this._popupTouchStartY;
    const dx = curX - (this._popupTouchStartX ?? curX);

    if (!this._popupTouchDragging) {
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        this._popupTouchLockedHorizontal = true;
        return;
      }
      if (this._popupTouchInScroll) {
        const scrollArea = popupContent.querySelector(".modal-scroll-area");
        if (scrollArea && scrollArea.scrollTop > 0) {
          this._popupTouchStartY = undefined;
          this._popupTouchTarget = null;
          return;
        }
      }
      if (dy > 6) {
        this._popupTouchDragging = true;
        clearTimeout(this._swipeResetTimer);
        popupContent.style.animation = "none";
        popupContent.style.transition = "none";
      } else {
        return;
      }
    }

    if (dy > 0) {
      if (e.cancelable) e.preventDefault();
      this._popupTouchCurrentY = curY;
      popupContent.style.transform = `translateY(${dy}px)`;
      const overlay =
        popupContent.closest?.(".popup-overlay") ||
        this.shadowRoot?.querySelector(".popup-overlay");
      if (overlay) {
        overlay.style.animation = "none";
        overlay.style.opacity = String(Math.max(0.2, 1 - dy / 360));
      }
    } else {
      this._popupTouchCurrentY = this._popupTouchStartY;
      popupContent.style.transform = "translateY(0px)";
    }
  }

  _snapBackPopupSheet(popupContent, overlay) {
    popupContent.style.transition = "transform 250ms cubic-bezier(0.2, 0, 0, 1)";
    popupContent.style.transform = "translateY(0px)";
    if (overlay) {
      overlay.style.transition = "opacity 250ms cubic-bezier(0.2, 0, 0, 1)";
      overlay.style.opacity = "1";
    }
    this._swipeResetTimer = setTimeout(() => {
      popupContent.style.transition = "";
      popupContent.style.transform = "";
      popupContent.style.animation = "";
      if (overlay) {
        overlay.style.transition = "";
        overlay.style.opacity = "";
        overlay.style.animation = "";
      }
    }, 250);
  }

  _handlePopupTouchEnd() {
    if (this._popupTouchStartY === undefined || !this._popupTouchTarget) return;
    const popupContent = this._popupTouchTarget;
    const overlay =
      popupContent.closest?.(".popup-overlay") ||
      this.shadowRoot?.querySelector(".popup-overlay");
    const wasDragging = this._popupTouchDragging;
    const deltaY =
      wasDragging && this._popupTouchCurrentY !== undefined
        ? this._popupTouchCurrentY - this._popupTouchStartY
        : 0;

    this._popupTouchStartY = undefined;
    this._popupTouchStartX = undefined;
    this._popupTouchCurrentY = undefined;
    this._popupTouchTarget = null;
    this._popupTouchInScroll = false;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;

    if (deltaY > 80) {
      this._fireHaptic("light");
      this._forecastModalClosing = true;
      popupContent.style.transition = "transform 180ms ease-in, opacity 180ms ease-in";
      popupContent.style.transform = "translateY(100%)";
      popupContent.style.opacity = "0";
      if (overlay) {
        overlay.style.transition = "opacity 180ms ease-in";
        overlay.style.opacity = "0";
      }
      clearTimeout(this._closeModalTimer);
      this._closeModalTimer = setTimeout(() => {
        this._finalizeCloseSolarForecastModal();
      }, 180);
    } else if (wasDragging) {
      this._snapBackPopupSheet(popupContent, overlay);
    }
  }

  _handlePopupTouchCancel() {
    if (this._popupTouchStartY === undefined || !this._popupTouchTarget) return;
    const popupContent = this._popupTouchTarget;
    const overlay =
      popupContent.closest?.(".popup-overlay") ||
      this.shadowRoot?.querySelector(".popup-overlay");
    const wasDragging = this._popupTouchDragging;

    this._popupTouchStartY = undefined;
    this._popupTouchStartX = undefined;
    this._popupTouchCurrentY = undefined;
    this._popupTouchTarget = null;
    this._popupTouchInScroll = false;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;

    if (wasDragging) {
      this._snapBackPopupSheet(popupContent, overlay);
    }
  }

  async _openSolarForecastModal(initialDay = "today") {
    const now = new Date();
    const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    const hasSameDayCache = Boolean(this._forecastData) && this._forecastDayKey === dayKey;
    const hasFreshCache = hasSameDayCache && Date.now() - this._forecastFetchedAt < 120000;

    clearTimeout(this._closeModalTimer);
    clearTimeout(this._swipeResetTimer);
    const existingOverlay = this.shadowRoot?.querySelector(".popup-overlay");
    const existingContent = this.shadowRoot?.querySelector(".popup-content");
    if (existingOverlay) {
      existingOverlay.classList.remove("closing");
      existingOverlay.style.transition = "";
      existingOverlay.style.opacity = "";
      existingOverlay.style.animation = "";
    }
    if (existingContent) {
      existingContent.classList.remove("closing");
      existingContent.style.transition = "";
      existingContent.style.transform = "";
      existingContent.style.opacity = "";
      existingContent.style.animation = "";
    }

    this._fireHaptic("light");
    this._forecastModalClosing = false;
    this._modalOpenedAt = Date.now();
    this._scrimPointerDown = false;
    this._forecastModalOpen = true;
    this._forecastDay = initialDay === "tomorrow" ? "tomorrow" : "today";
    this._forecastHoverIdx = null;
    this._forecastError = null;
    this._lockBackgroundScroll();

    if (hasFreshCache) {
      this._forecastLoading = false;
      return;
    }

    this._forecastLoading = !hasSameDayCache;
    const reqId = ++this._forecastReqId;
    try {
      const data = await this._fetchSolarForecastData();
      if (reqId !== this._forecastReqId) return;
      this._forecastData = data;
      this._forecastFetchedAt = Date.now();
      this._forecastDayKey = dayKey;
      this._forecastError = null;
    } catch (err) {
      if (reqId !== this._forecastReqId) return;
      if (!this._forecastData) {
        this._forecastError = err?.message || "Unable to load solar forecast history.";
      }
    } finally {
      if (reqId === this._forecastReqId) {
        this._forecastLoading = false;
      }
    }
  }

  _closeSolarForecastModal(immediate = false) {
    if (!this._forecastModalOpen) return;
    if (immediate) {
      clearTimeout(this._closeModalTimer);
      clearTimeout(this._swipeResetTimer);
      this._finalizeCloseSolarForecastModal();
      return;
    }
    if (this._forecastModalClosing) return;
    this._fireHaptic("light");
    clearTimeout(this._swipeResetTimer);
    this._forecastModalClosing = true;
    const overlay = this.shadowRoot?.querySelector(".popup-overlay");
    const content = this.shadowRoot?.querySelector(".popup-content");
    if (overlay) overlay.classList.add("closing");
    if (content) content.classList.add("closing");
    clearTimeout(this._closeModalTimer);
    this._closeModalTimer = setTimeout(() => {
      this._finalizeCloseSolarForecastModal();
    }, 180);
  }

  _finalizeCloseSolarForecastModal() {
    this._forecastModalOpen = false;
    this._forecastModalClosing = false;
    this._forecastHoverIdx = null;
    this._scrimPointerDown = false;
    this._detachOverlayScrollGuard();
    this._unlockBackgroundScroll();
  }

  _getSunBounds() {
    const sun = this._getState("sun.sun");
    let riseH = 7.0;
    let setH = 17.0;
    if (sun?.attributes?.next_rising) {
      const d = new Date(sun.attributes.next_rising);
      if (!Number.isNaN(d.getTime())) riseH = d.getHours() + d.getMinutes() / 60;
    }
    if (sun?.attributes?.next_setting) {
      const d = new Date(sun.attributes.next_setting);
      if (!Number.isNaN(d.getTime())) setH = d.getHours() + d.getMinutes() / 60;
    }
    if (setH <= riseH + 1) {
      riseH = 7.0;
      setH = 17.0;
    }
    return { riseH, setH };
  }

  async _fetchSolarForecastData() {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const endOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 0, 0, 0, 0);

    const forecastToday = new Array(24).fill(0);
    const forecastTomorrow = new Array(24).fill(0);
    let forecastErr = null;

    // Actual 15-min slots for today (96 slots covering 0..24h)
    const slots = 96;
    const slotSums = new Array(slots).fill(0);
    const slotCounts = new Array(slots).fill(0);
    const solarEntity = this.config.solar_power_entity;
    const isWatts =
      String(this._getState(solarEntity)?.attributes?.unit_of_measurement || "").toLowerCase().startsWith("w");

    const fetchForecast = async () => {
      try {
        const res = await this.hass.callWS({ type: "energy/solar_forecast" });
        for (const entry of Object.values(res || {})) {
          const whHours = entry?.wh_hours || {};
          for (const [iso, wh] of Object.entries(whHours)) {
            const dt = new Date(iso);
            const t = dt.getTime();
            if (Number.isNaN(t)) continue;
            const kw = Math.max(0, Number(wh) / 1000);
            if (t >= startOfToday.getTime() && t < startOfTomorrow.getTime()) {
              forecastToday[dt.getHours()] += kw;
            } else if (t >= startOfTomorrow.getTime() && t < endOfTomorrow.getTime()) {
              forecastTomorrow[dt.getHours()] += kw;
            }
          }
        }
      } catch (e) {
        forecastErr = e;
      }
    };

    const parseStatsTs = (raw) => {
      if (typeof raw === "number") {
        return raw > 1e12 ? raw : raw * 1000;
      }
      return new Date(raw).getTime();
    };

    const fetchActual = async () => {
      if (!solarEntity) return;
      let loadedFromStats = false;
      try {
        const stats = await this.hass.callWS({
          type: "recorder/statistics_during_period",
          start_time: startOfToday.toISOString(),
          end_time: now.toISOString(),
          statistic_ids: [solarEntity],
          period: "5minute",
          types: ["mean"],
        });
        const statsRows = stats?.[solarEntity] || [];
        for (const row of statsRows) {
          const val = Number(row.mean);
          if (!Number.isFinite(val)) continue;
          const tsMs = parseStatsTs(row.start);
          if (!Number.isFinite(tsMs) || tsMs < startOfToday.getTime() || tsMs > now.getTime()) continue;
          const idx = Math.min(slots - 1, Math.max(0, Math.floor((tsMs - startOfToday.getTime()) / (15 * 60 * 1000))));
          const kw = Math.max(0, isWatts ? val / 1000 : val);
          slotSums[idx] += kw;
          slotCounts[idx] += 1;
          loadedFromStats = true;
        }
      } catch (_ignore) {
        loadedFromStats = false;
      }

      if (!loadedFromStats) {
        try {
          const hist = await this.hass.callWS({
            type: "history/history_during_period",
            start_time: startOfToday.toISOString(),
            end_time: now.toISOString(),
            entity_ids: [solarEntity],
            minimal_response: true,
            no_attributes: true,
            significant_changes_only: true,
          });
          const rows = hist?.[solarEntity] || [];
          for (const row of rows) {
            const val = Number(row.s);
            if (!Number.isFinite(val)) continue;
            const tsMs = typeof row.lu === "number" ? row.lu * 1000 : new Date(row.last_updated || row.lu).getTime();
            if (!Number.isFinite(tsMs) || tsMs < startOfToday.getTime() || tsMs > now.getTime()) continue;
            const idx = Math.min(slots - 1, Math.max(0, Math.floor((tsMs - startOfToday.getTime()) / (15 * 60 * 1000))));
            const kw = Math.max(0, isWatts ? val / 1000 : val);
            slotSums[idx] += kw;
            slotCounts[idx] += 1;
          }
        } catch (_ignore) {
          // Leave actual empty if recorder unavailable
        }
      }
    };

    await Promise.all([fetchForecast(), fetchActual()]);

    const nowSlot = Math.min(slots - 1, Math.max(0, Math.floor((now.getTime() - startOfToday.getTime()) / (15 * 60 * 1000))));
    const actualToday = new Array(nowSlot + 1).fill(null);
    let lastVal = 0;
    for (let i = 0; i <= nowSlot; i++) {
      if (slotCounts[i] > 0) {
        lastVal = slotSums[i] / slotCounts[i];
        actualToday[i] = lastVal;
      } else {
        actualToday[i] = i === 0 ? 0 : lastVal;
      }
    }
    if (solarEntity && slotCounts[nowSlot] === 0) {
      const liveState = this._getState(solarEntity);
      if (liveState && _isValidNumber(liveState.state)) {
        actualToday[nowSlot] = Math.max(0, _toKw(liveState));
      }
    }

    if (forecastErr && actualToday.every((v) => v === 0)) {
      throw forecastErr;
    }

    const nowHour = now.getHours() + now.getMinutes() / 60;
    let expSoFarKwh = 0;
    for (let h = 0; h < 24; h++) {
      if (h + 1 <= nowHour) expSoFarKwh += forecastToday[h];
      else if (h < nowHour) expSoFarKwh += forecastToday[h] * (nowHour - h);
    }

    return {
      forecastToday,
      forecastTomorrow,
      actualToday,
      nowHour,
      expSoFarKwh,
      sunBounds: this._getSunBounds(),
    };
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
  _renderBusLine(x1, y1, x2, y2, kw, color, arrowPos, arrowDir, isDashedStatic = false, refKw = null) {
    const active = kw >= 0.01;
    const isPulse = active && this.config.animation_mode === "pulse" && !this._pageHidden;
    if (isDashedStatic) {
      return svg`
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
              stroke="${color}" stroke-width="1.5" stroke-dasharray="4 4" stroke-opacity="0.6" stroke-linecap="round" />
      `;
    }
    if (!active) {
      const idleMode = this.config.idle_line_mode || "hide";
      if (idleMode === "hide") return svg``;
      if (idleMode === "dashed") {
        return svg`
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
                stroke="var(--m3-outline-variant)" stroke-width="1.5" stroke-dasharray="4 4" stroke-opacity="0.5" stroke-linecap="round" />
        `;
      }
      return svg`
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
              stroke="var(--m3-outline-variant)" stroke-width="1.5" stroke-opacity="0.55" stroke-linecap="round" />
      `;
    }
    const sw = _strokeWidth(kw).toFixed(1);
    const dur = _pulseDuration(kw, this.config, refKw);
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
   * Negative stroke-dashoffset animates strictly along path direction.
   */
  _renderBranchPath(d, kw, color, arrowPos, arrowDir, refKw = null) {
    const active = kw >= 0.01;
    if (!active) {
      const idleMode = this.config.idle_line_mode || "hide";
      if (idleMode === "hide") return svg``;
      return svg`
        <path d="${d}" fill="none" stroke="var(--m3-outline-variant)" stroke-width="1.5"
              stroke-dasharray="${idleMode === "dashed" ? "4 4" : "none"}" stroke-opacity="0.5" stroke-linecap="round" />
      `;
    }
    const isPulse = this.config.animation_mode === "pulse" && !this._pageHidden;
    const sw = Math.min(4.2, Math.max(2, _strokeWidth(kw) * 0.85)).toFixed(1);
    const dur = _pulseDuration(kw, this.config, refKw);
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
    const dec = this.config.kilo_decimals ?? 2;
    const subLabel = item.secondary || `${item.sharePct}%`;
    return html`
      <button
        type="button"
        class="branch-node ${slotClass} ${item.isIdle ? "is-idle-dim" : ""}"
        style="--branch-accent: ${accentColor};"
        title="${item.name} (${_fmtWatts(item.watts, dec)}${item.secondary ? ` · ${item.secondary}` : ` · ${item.sharePct}%`})"
        @click=${() => _fireMoreInfo(this, item.entity)}
      >
        <ha-ripple></ha-ripple>
        <div class="branch-head">
          <ha-icon class="branch-icon" icon="${item.icon}"></ha-icon>
          <span class="branch-name">${item.name}</span>
        </div>
        <div class="branch-metrics">
          <span class="branch-watts tabular">${_fmtWatts(item.watts, dec)}</span>
          <span class="branch-share tabular">${subLabel}</span>
        </div>
        <div class="branch-bar">
          <div class="branch-bar-fill" style="width:${item.isIdle ? 0 : item.sharePct}%;"></div>
        </div>
      </button>
    `;
  }

  _renderHubFlow(m) {
    const c = this.config;
    const dec = c.kilo_decimals ?? 2;
    const dimIdle = c.dim_idle_nodes !== false;
    const solarActive = m.solarKw >= 0.01;
    const gridActive = !m.offGrid && m.gridAbsKw >= 0.01;
    const battActive = m.battAbsKw >= 0.01;
    const homeActive = m.homeKw >= 0.01;
    const refKw = Math.max(0.25, m.solarKw, m.gridAbsKw, m.battAbsKw, m.homeKw);

    const gridColor = m.offGrid
      ? "var(--m3-danger)"
      : m.gridExportKw >= 0.01
      ? "var(--psfc-export)"
      : gridActive
      ? "var(--psfc-grid)"
      : "var(--m3-on-surface-variant)";
    const gridLabel = m.offGrid
      ? "Offline"
      : m.gridExportKw >= 0.01
      ? "Exporting"
      : m.gridImportKw >= 0.01
      ? "Importing"
      : "Idle";
    const gridIcon = m.offGrid ? "mdi:transmission-tower-off" : "mdi:transmission-tower";

    const battColor =
      m.battChargingKw >= 0.01
        ? "var(--psfc-batt)"
        : m.battDischargingKw >= 0.01
        ? "var(--psfc-solar)"
        : "var(--m3-on-surface-variant)";
    const battLabel = m.offGrid
      ? `~${Math.min(99, m.backupHours).toFixed(1)}h est`
      : m.battChargingKw >= 0.01
      ? "Charging"
      : m.battDischargingKw >= 0.01
      ? "Discharging"
      : "Standby";
    const battIcon =
      m.battChargingKw >= 0.01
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
    const stageHeight = hasLowerRow ? 324 : 250;
    const hasFlankers = bCount >= 1;
    const homeLeftEdge = hasFlankers ? 120 : 108;
    const homeRightEdge = hasFlankers ? 240 : 252;
    const branchAccent = (item, idx) => item.color || GROUP_FALLBACK_COLORS[idx % GROUP_FALLBACK_COLORS.length];

    const showInlineForecast = c.show_forecast && (c.forecast_position || "inline") === "inline";
    const fcTodayOk = showInlineForecast && m.forecastTodayKwh !== null && m.forecastTodayKwh > 0;
    const fcGen = m.solarTodayKwh ?? 0;
    const fcPct = fcTodayOk ? Math.max(0, Math.min(100, Math.round((fcGen / m.forecastTodayKwh) * 100))) : 0;
    const fcRightOk = showInlineForecast && m.forecastTomorrowKwh !== null;

    // Strictly orient every SVG line from SOURCE -> SINK so negative dashoffset matches the arrow!
    const gridLine = m.offGrid
      ? this._renderBusLine(108, 122, 180, 122, 0, "var(--m3-danger)", { x: 144, y: 122 }, "left", true, refKw)
      : m.gridExportKw >= 0.01
      ? this._renderBusLine(180, 122, 108, 122, m.gridExportKw, "var(--psfc-export)", { x: 140, y: 122 }, "left", false, refKw)
      : this._renderBusLine(108, 122, 180, 122, m.gridImportKw, "var(--psfc-grid)", { x: 148, y: 122 }, "right", false, refKw);

    const battLine =
      m.battChargingKw >= 0.01
        ? this._renderBusLine(180, 122, 252, 122, m.battChargingKw, "var(--psfc-batt)", { x: 218, y: 122 }, "right", false, refKw)
        : this._renderBusLine(252, 122, 180, 122, m.battDischargingKw, "var(--psfc-solar)", { x: 214, y: 122 }, "left", false, refKw);

    const hubDotColor = m.offGrid
      ? "var(--m3-danger)"
      : solarActive
      ? "var(--psfc-solar)"
      : "var(--m3-on-surface-variant)";

    // Node actions (default Solar tap -> Forecast popup; others -> more-info)
    const solarTap = c.solar_tap_action || { action: "solar-forecast" };
    const solarHold = c.solar_hold_action || (c.solar_navigation_path ? { action: "navigate", navigation_path: c.solar_navigation_path } : { action: "more-info" });
    const gridTap = c.grid_tap_action || (c.grid_navigation_path ? { action: "navigate", navigation_path: c.grid_navigation_path } : { action: "more-info" });
    const gridHold = c.grid_hold_action || { action: "more-info" };
    const battTap = c.battery_tap_action || (c.battery_navigation_path ? { action: "navigate", navigation_path: c.battery_navigation_path } : { action: "more-info" });
    const battHold = c.battery_hold_action || { action: "more-info" };
    const homeTap = c.home_tap_action || (c.home_navigation_path ? { action: "navigate", navigation_path: c.home_navigation_path } : { action: "more-info" });
    const homeHold = c.home_hold_action || { action: "more-info" };

    return html`
      <div class="hub-stage" style="height: ${stageHeight}px;">
        <svg class="hub-svg" viewBox="0 0 360 ${stageHeight}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          ${this._renderBusLine(180, 68, 180, 122, m.solarKw, "var(--psfc-solar)", { x: 180, y: 96 }, "down", false, refKw)}
          ${gridLine}
          ${battLine}
          ${this._renderBusLine(180, 122, 180, 174, m.homeKw, "var(--psfc-home)", { x: 180, y: 149 }, "down", false, refKw)}

          <!-- Active Load Branches (flipped automatically if accept_negative feeds Home) -->
          ${bCount >= 1
            ? branches[0].isFeedingHome
              ? this._renderBusLine(92, 211, homeLeftEdge, 211, branches[0].kw, branchAccent(branches[0], 0), { x: 108, y: 211 }, "right", false, refKw)
              : this._renderBusLine(homeLeftEdge, 211, 92, 211, branches[0].kw, branchAccent(branches[0], 0), { x: 104, y: 211 }, "left", false, refKw)
            : ""}
          ${bCount >= 2
            ? branches[1].isFeedingHome
              ? this._renderBusLine(268, 211, homeRightEdge, 211, branches[1].kw, branchAccent(branches[1], 1), { x: 252, y: 211 }, "left", false, refKw)
              : this._renderBusLine(homeRightEdge, 211, 268, 211, branches[1].kw, branchAccent(branches[1], 1), { x: 256, y: 211 }, "right", false, refKw)
            : ""}
          ${bCount === 3
            ? branches[2].isFeedingHome
              ? this._renderBusLine(180, 268, 180, 248, branches[2].kw, branchAccent(branches[2], 2), { x: 180, y: 257 }, "up", false, refKw)
              : this._renderBusLine(180, 248, 180, 268, branches[2].kw, branchAccent(branches[2], 2), { x: 180, y: 259 }, "down", false, refKw)
            : ""}
          ${bCount >= 4
            ? svg`
                ${this._renderBranchPath(
                  branches[2].isFeedingHome ? "M 90 268 C 90 256, 160 260, 160 248" : "M 160 248 C 160 260, 90 256, 90 268",
                  branches[2].kw,
                  branchAccent(branches[2], 2),
                  { x: branches[2].isFeedingHome ? 160 : 90, y: branches[2].isFeedingHome ? 253 : 263 },
                  branches[2].isFeedingHome ? "up" : "down",
                  refKw
                )}
                ${this._renderBranchPath(
                  branches[3].isFeedingHome ? "M 270 268 C 270 256, 200 260, 200 248" : "M 200 248 C 200 260, 270 256, 270 268",
                  branches[3].kw,
                  branchAccent(branches[3], 3),
                  { x: branches[3].isFeedingHome ? 200 : 270, y: branches[3].isFeedingHome ? 253 : 263 },
                  branches[3].isFeedingHome ? "up" : "down",
                  refKw
                )}
              `
            : ""}

          <circle cx="180" cy="122" r="7" fill="var(--m3-surface-high)" stroke="var(--m3-outline-variant)" stroke-width="1.5" />
          <circle cx="180" cy="122" r="2.8" fill="${hubDotColor}" />
        </svg>

        ${fcTodayOk
          ? html`
              <button
                type="button"
                class="corner-node corner-forecast-today"
                title="Today's Solar Forecast: ${fcGen.toFixed(2)} / ${m.forecastTodayKwh.toFixed(2)} kWh (${fcPct}%)"
                @click=${() => this._openSolarForecastModal("today")}
              >
                <ha-ripple></ha-ripple>
                <div class="corner-head">
                  <span class="corner-label">Forecast</span>
                  <span class="corner-pct tabular">${fcPct}%</span>
                </div>
                <div class="corner-val tabular">${fcGen.toFixed(1)}/${m.forecastTodayKwh.toFixed(1)}<span class="corner-unit"> kWh</span></div>
                <div class="mini-bar">
                  <div class="mini-bar-fill" style="width:${fcPct}%; background:var(--psfc-solar);"></div>
                </div>
                <div class="corner-sub tabular">${m.forecastRemKwh !== null ? `Rem ${m.forecastRemKwh.toFixed(1)} kWh` : "Today est"}</div>
              </button>
            `
          : ""}

        ${fcRightOk
          ? html`
              <button
                type="button"
                class="corner-node corner-forecast-tomorrow"
                title="Tomorrow's Forecast: ${m.forecastTomorrowKwh.toFixed(1)} kWh"
                @click=${() => this._openSolarForecastModal("tomorrow")}
              >
                <ha-ripple></ha-ripple>
                <div class="corner-head">
                  <span class="corner-label">Tomorrow</span>
                  <ha-icon class="corner-icon" icon="mdi:weather-sunny"></ha-icon>
                </div>
                <div class="corner-val tabular">${m.forecastTomorrowKwh.toFixed(1)}<span class="corner-unit"> kWh</span></div>
                <div class="corner-sub">Est. yield</div>
              </button>
            `
          : ""}

        <!-- Solar Node (Top) -->
        <button
          type="button"
          class="flow-node node-solar ${solarActive ? "is-active" : dimIdle ? "is-idle-dim" : ""}"
          @pointerdown=${(e) => this._onNodePointerDown(e, solarHold, c.solar_power_entity)}
          @pointerup=${() => this._clearHoldTimer()}
          @pointercancel=${() => this._clearHoldTimer()}
          @pointerleave=${() => this._clearHoldTimer()}
          @click=${(e) => this._onNodeClick(e, solarTap, c.solar_power_entity, null)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label solar-text"><ha-icon icon="mdi:solar-power-variant"></ha-icon>Solar</span>
            ${m.solarPctCap !== null ? html`<span class="node-meta tabular">${m.solarPctCap}%</span>` : ""}
          </div>
          <div class="node-value-row tabular">
            <span class="node-value">${_fmtKw(m.solarKw, false, dec)}</span>
            ${m.forecastNowKw !== null && m.forecastNowKw >= 0.01
              ? html`<span class="node-exp" title="Expected now: ${_fmtKw(m.forecastNowKw, false, dec)}">~${m.forecastNowKw.toFixed(dec)}</span>`
              : ""}
          </div>
          ${m.solarTodayKwh !== null
            ? html`<div class="node-sub tabular">${m.solarTodayKwh.toFixed(1)} kWh today</div>`
            : html`<div class="node-sub">${solarActive ? "Producing" : "Idle"}</div>`}
        </button>

        <!-- Grid Node (Middle-Left) -->
        <button
          type="button"
          class="flow-node node-grid ${m.offGrid ? "is-danger" : m.gridExportKw >= 0.01 ? "is-export" : gridActive ? "is-active" : dimIdle ? "is-idle-dim" : ""}"
          @pointerdown=${(e) => this._onNodePointerDown(e, gridHold, c.grid_power_entity)}
          @pointerup=${() => this._clearHoldTimer()}
          @pointercancel=${() => this._clearHoldTimer()}
          @pointerleave=${() => this._clearHoldTimer()}
          @click=${(e) => this._onNodeClick(e, gridTap, c.grid_power_entity, null)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label" style="color: ${gridColor}"><ha-icon icon="${gridIcon}"></ha-icon>Grid</span>
          </div>
          <div class="node-value tabular">${m.offGrid ? "Offline" : _fmtKw(m.gridAbsKw, false, dec)}</div>
          <div class="node-sub">${gridLabel}</div>
        </button>

        <!-- Battery Node (Middle-Right) -->
        <button
          type="button"
          class="flow-node node-battery ${battActive ? (m.battChargingKw >= 0.01 ? "is-charging" : "is-discharging") : dimIdle && !m.offGrid ? "is-idle-dim" : ""}"
          @pointerdown=${(e) => this._onNodePointerDown(e, battHold, c.battery_power_entity || c.battery_soc_entity)}
          @pointerup=${() => this._clearHoldTimer()}
          @pointercancel=${() => this._clearHoldTimer()}
          @pointerleave=${() => this._clearHoldTimer()}
          @click=${(e) => this._onNodeClick(e, battTap, c.battery_power_entity || c.battery_soc_entity, null)}
        >
          <ha-ripple></ha-ripple>
          <div class="node-head">
            <span class="node-label" style="color: ${battColor}"><ha-icon icon="${battIcon}"></ha-icon>${c.battery_label || "PW3"}</span>
            <span class="node-soc tabular">${Math.round(m.soc)}%</span>
          </div>
          <div class="node-value tabular">${_fmtKw(m.battAbsKw, false, dec)}</div>
          <div class="mini-bar">
            <div class="mini-bar-fill" style="width:${m.soc}%; background:${m.soc <= 15 ? "var(--m3-danger)" : battColor}"></div>
          </div>
          <div class="node-sub tabular">${battLabel}</div>
        </button>

        <!-- Home Node (Bottom-Center) -->
        <button
          type="button"
          class="flow-node node-home ${homeActive ? "is-active" : ""} ${hasFlankers ? "has-branches" : ""}"
          @pointerdown=${(e) => this._onNodePointerDown(e, homeHold, c.home_power_entity)}
          @pointerup=${() => this._clearHoldTimer()}
          @pointercancel=${() => this._clearHoldTimer()}
          @pointerleave=${() => this._clearHoldTimer()}
          @click=${(e) => this._onNodeClick(e, homeTap, c.home_power_entity, null)}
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
          <div class="node-value tabular">${_fmtKw(m.homeKw, false, dec)}</div>
          ${c.show_home_source_mix !== false && m.sourceMix.hasData
            ? html`
                <div
                  class="source-mix-bar"
                  title="Home sources: Solar ${m.sourceMix.solarPct}% · Battery ${m.sourceMix.battPct}% · Grid ${m.sourceMix.gridPct}%"
                  aria-label="Home source mix: Solar ${m.sourceMix.solarPct}%, Battery ${m.sourceMix.battPct}%, Grid ${m.sourceMix.gridPct}%"
                >
                  ${m.sourceMix.solarPct > 0
                    ? html`<div class="source-mix-seg" style="width:${m.sourceMix.solarPct}%; background:var(--psfc-solar);"></div>`
                    : ""}
                  ${m.sourceMix.battPct > 0
                    ? html`<div class="source-mix-seg" style="width:${m.sourceMix.battPct}%; background:var(--psfc-batt);"></div>`
                    : ""}
                  ${m.sourceMix.gridPct > 0
                    ? html`<div class="source-mix-seg" style="width:${m.sourceMix.gridPct}%; background:var(--psfc-grid);"></div>`
                    : ""}
                </div>
              `
            : ""}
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

  _renderSolarForecastModal(m) {
    if (!this._forecastModalOpen) return "";
    const d = this._forecastData;
    const isToday = this._forecastDay === "today";
    const navPath =
      this.config.solar_navigation_path ||
      (this.config.nav_buttons || []).find((b) => (b.label || "").toLowerCase().includes("solar"))?.navigation_path ||
      null;

    const plotChart = () => {
      if (this._forecastLoading) {
        return html`<div class="modal-state">Loading solar forecast &amp; history…</div>`;
      }
      if (this._forecastError) {
        return html`<div class="modal-state is-error">${this._forecastError}</div>`;
      }
      if (!d) return "";

      const W = 560;
      const H = 210;
      const padL = 38;
      const padR = 14;
      const padT = 16;
      const padB = 28;
      const cw = W - padL - padR;
      const ch = H - padT - padB;

      const forecast = isToday ? d.forecastToday : d.forecastTomorrow;
      const actual = isToday ? d.actualToday : [];
      const maxVal = Math.max(
        1,
        ...forecast,
        ...actual.map((v) => v || 0)
      );
      const yMax = Math.ceil(maxVal * 1.15);

      const xForHour = (h) => padL + (h / 24) * cw;
      const yForKw = (kw) => padT + ch - (Math.max(0, kw) / yMax) * ch;

      // Dashed forecast line (hour midpoints + edges)
      const fPts = forecast.map((kw, h) => `${xForHour(h + 0.5).toFixed(1)},${yForKw(kw).toFixed(1)}`);
      const fPath = `M ${xForHour(0).toFixed(1)},${yForKw(0).toFixed(1)} L ${fPts.join(" L ")} L ${xForHour(24).toFixed(1)},${yForKw(0).toFixed(1)}`;

      // Solid filled actual area
      let aLinePath = "";
      let aAreaPath = "";
      let nowDot = null;
      if (isToday && actual.length > 0) {
        const aPts = actual.map((kw, i) => `${xForHour(i * 0.25).toFixed(1)},${yForKw(kw ?? 0).toFixed(1)}`);
        aLinePath = `M ${aPts.join(" L ")}`;
        const lastX = xForHour((actual.length - 1) * 0.25).toFixed(1);
        aAreaPath = `${aLinePath} L ${lastX},${yForKw(0).toFixed(1)} L ${xForHour(0).toFixed(1)},${yForKw(0).toFixed(1)} Z`;
        nowDot = {
          x: xForHour((actual.length - 1) * 0.25),
          y: yForKw(actual[actual.length - 1] ?? 0),
        };
      }

      const { riseH, setH } = d.sunBounds;
      const xRise = xForHour(riseH);
      const xSet = xForHour(setH);

      const hoverIdx = this._forecastHoverIdx;
      const hoverHour = hoverIdx !== null ? hoverIdx * 0.25 : null;
      const hoverForecastKw =
        hoverHour !== null ? forecast[Math.min(23, Math.floor(hoverHour))] ?? 0 : null;
      const hoverActualKw =
        isToday && hoverIdx !== null && hoverIdx < actual.length ? actual[hoverIdx] : null;

      const onPointerMove = (e) => {
        if (this._popupTouchDragging) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / rect.width) * W;
        const h = Math.max(0, Math.min(23.75, ((relX - padL) / cw) * 24));
        this._forecastHoverIdx = Math.round(h * 4);
      };

      const yTicks = [0, yMax / 2, yMax];
      const xTicks = [4, 8, 12, 16, 20];

      return html`
        <div class="chart-wrap">
          <svg
            class="forecast-svg"
            viewBox="0 0 ${W} ${H}"
            @pointerdown=${onPointerMove}
            @pointermove=${onPointerMove}
            @pointerleave=${() => {
              this._forecastHoverIdx = null;
            }}
          >
            <!-- Night shading bands -->
            <rect x="${padL}" y="${padT}" width="${Math.max(0, xRise - padL).toFixed(1)}" height="${ch}" fill="var(--m3-surface-high)" fill-opacity="0.55" />
            <rect x="${xSet.toFixed(1)}" y="${padT}" width="${Math.max(0, padL + cw - xSet).toFixed(1)}" height="${ch}" fill="var(--m3-surface-high)" fill-opacity="0.55" />

            <!-- Horizontal grid lines -->
            ${yTicks.map(
              (v) => svg`
                <line x1="${padL}" y1="${yForKw(v).toFixed(1)}" x2="${padL + cw}" y2="${yForKw(v).toFixed(1)}"
                      stroke="var(--m3-outline-variant)" stroke-width="1" stroke-opacity="0.45" />
                <text x="${padL - 6}" y="${(yForKw(v) + 4).toFixed(1)}" text-anchor="end" class="axis-text">${Math.round(v)}</text>
              `
            )}

            <!-- Forecast curve (dashed amber) -->
            <path d="${fPath}" fill="none" stroke="var(--psfc-solar)" stroke-width="2" stroke-dasharray="5 4" stroke-opacity="0.85" />

            <!-- Actual area + line -->
            ${aAreaPath ? svg`<path d="${aAreaPath}" fill="var(--psfc-solar)" fill-opacity="0.28" />` : ""}
            ${aLinePath ? svg`<path d="${aLinePath}" fill="none" stroke="var(--psfc-solar)" stroke-width="2.2" stroke-linejoin="round" />` : ""}
            ${nowDot ? svg`<circle cx="${nowDot.x.toFixed(1)}" cy="${nowDot.y.toFixed(1)}" r="4" fill="var(--psfc-solar)" stroke="var(--m3-surface-low)" stroke-width="1.5" />` : ""}

            <!-- Hover crosshair -->
            ${hoverHour !== null
              ? svg`
                  <line x1="${xForHour(hoverHour).toFixed(1)}" y1="${padT}" x2="${xForHour(hoverHour).toFixed(1)}" y2="${padT + ch}"
                        stroke="var(--m3-on-surface-variant)" stroke-width="1" stroke-dasharray="3 3" />
                `
              : ""}

            <!-- X axis ticks -->
            ${xTicks.map(
              (h) => svg`
                <text x="${xForHour(h).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="axis-text">${_fmtHourLabel(h)}</text>
              `
            )}
          </svg>
          <div class="chart-readout tabular">
            ${hoverHour !== null
              ? html`
                  <strong>${_fmtTimeFromHour(hoverHour)}</strong>
                  <span>Forecast: <strong>${hoverForecastKw.toFixed(2)} kW</strong></span>
                  ${hoverActualKw !== null
                    ? html`<span>Actual: <strong>${hoverActualKw.toFixed(2)} kW</strong></span>
                        <span>Δ ${(hoverActualKw - hoverForecastKw) >= 0 ? "+" : ""}${(hoverActualKw - hoverForecastKw).toFixed(2)} kW</span>`
                    : ""}
                `
              : html`
                  <span class="legend-item"><i class="legend-solid"></i>Actual</span>
                  <span class="legend-item"><i class="legend-dash"></i>Forecast (tap or hover to inspect)</span>
                `}
          </div>
        </div>
      `;
    };

    const gen = m.solarTodayKwh ?? 0;
    const fcToday = m.forecastTodayKwh ?? 0;
    const pacePct =
      d && d.expSoFarKwh > 0.1
        ? Math.round(((gen - d.expSoFarKwh) / d.expSoFarKwh) * 100)
        : null;

    return html`
      <div
        class="popup-overlay ${this._forecastModalClosing ? "closing" : ""}"
        @pointerdown=${(e) => {
          this._scrimPointerDown = e.target === e.currentTarget;
        }}
        @click=${(e) => {
          const canClose =
            e.target === e.currentTarget &&
            this._scrimPointerDown &&
            Date.now() - this._modalOpenedAt > 250;
          this._scrimPointerDown = false;
          if (canClose) {
            this._closeSolarForecastModal();
          }
        }}
      >
        <div
          class="popup-content ${this._forecastModalClosing ? "closing" : ""}"
          role="dialog"
          aria-modal="true"
          aria-label="Solar Forecast"
          @click=${(e) => e.stopPropagation()}
          @touchstart=${this._handlePopupTouchStart}
          @touchmove=${this._handlePopupTouchMove}
          @touchend=${this._handlePopupTouchEnd}
          @touchcancel=${this._handlePopupTouchCancel}
        >
          <div class="drag-handle" aria-hidden="true"></div>

          <div class="popup-header">
            <button
              type="button"
              class="close-button"
              aria-label="Close"
              title="Close"
              @click=${() => this._closeSolarForecastModal()}
            >
              <ha-ripple></ha-ripple>
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
            <div class="popup-header-left">
              <div class="popup-badge-icon">
                <ha-icon icon="mdi:solar-power-variant"></ha-icon>
              </div>
              <div class="popup-title-stack">
                <h3>Solar Forecast vs. Actual</h3>
                <div class="popup-header-sub tabular">${_fmtKw(m.solarKw, false, this.config.kilo_decimals ?? 2)} now</div>
              </div>
            </div>
          </div>

          <div class="popup-tabs" role="tablist" aria-label="Forecast Day">
            <button
              type="button"
              role="tab"
              aria-selected="${isToday ? "true" : "false"}"
              class="popup-tab ${isToday ? "active-tab" : ""}"
              @click=${() => {
                if (!isToday) {
                  this._fireHaptic("light");
                  this._forecastDay = "today";
                  this._forecastHoverIdx = null;
                }
              }}
            >
              <ha-ripple></ha-ripple>
              <ha-icon icon="mdi:weather-sunny"></ha-icon>
              <span>Today</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="${!isToday ? "true" : "false"}"
              class="popup-tab ${!isToday ? "active-tab" : ""}"
              @click=${() => {
                if (isToday) {
                  this._fireHaptic("light");
                  this._forecastDay = "tomorrow";
                  this._forecastHoverIdx = null;
                }
              }}
            >
              <ha-ripple></ha-ripple>
              <ha-icon icon="mdi:calendar-arrow-right"></ha-icon>
              <span>Tomorrow</span>
            </button>
          </div>

          <div class="modal-scroll-area thin-scroll">
            ${plotChart()}

            <div class="forecast-stats-grid tabular">
              <div class="f-stat">
                <span class="f-stat-label">Generated</span>
                <span class="f-stat-val">${gen.toFixed(2)} kWh</span>
              </div>
              <div class="f-stat">
                <span class="f-stat-label">Forecast</span>
                <span class="f-stat-val">${fcToday > 0 ? `${fcToday.toFixed(2)} kWh` : "—"}</span>
              </div>
              <div class="f-stat">
                <span class="f-stat-label">Remaining</span>
                <span class="f-stat-val">${m.forecastRemKwh !== null ? `${m.forecastRemKwh.toFixed(2)} kWh` : "—"}</span>
              </div>
              <div class="f-stat">
                <span class="f-stat-label">Pace</span>
                <span class="f-stat-val ${pacePct !== null ? (pacePct >= 0 ? "cost-credit" : "cost-warn") : ""}">
                  ${pacePct !== null ? `${pacePct >= 0 ? "+" : ""}${pacePct}%` : "—"}
                </span>
              </div>
            </div>

            ${navPath
              ? html`
                  <div class="popup-footer">
                    <button
                      type="button"
                      class="popup-nav-btn"
                      @click=${() => {
                        this._closeSolarForecastModal(true);
                        _navigate(navPath);
                      }}
                    >
                      <ha-ripple></ha-ripple>
                      <ha-icon icon="mdi:solar-power-variant"></ha-icon>
                      <span>Open Solar Stats</span>
                    </button>
                  </div>
                `
              : ""}
          </div>
        </div>
      </div>
    `;
  }

  _renderLoadGroups(homeKw) {
    if (!this.config.show_load_groups || !(this.config.load_groups || []).length) return "";
    const { groups, total } = this._computeLoadGroups(homeKw);
    const isCompact = (this.config.load_groups_layout || "grid") === "compact";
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
        ${isCompact
          ? html`
              <div class="group-inline-strip">
                ${groups.map((g) => {
                  const pct = Math.round((g.kw / total) * 100);
                  return html`
                    <button
                      type="button"
                      class="group-inline-item"
                      title="${g.name}: ${_fmtKw(g.kw, true)} (${pct}%)"
                      @click=${() => _fireMoreInfo(this, g.entity)}
                    >
                      <span class="group-dot" style="background:${g.color};"></span>
                      <span class="group-inline-name">${g.name}</span>
                      <span class="group-inline-val tabular">${_fmtKw(g.kw, true)}</span>
                      ${pct > 0 ? html`<span class="group-inline-pct tabular">${pct}%</span>` : ""}
                    </button>
                  `;
                })}
              </div>
            `
          : html`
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
            `}
      </div>
    `;
  }

  _renderForecast(m) {
    if (!this.config.show_forecast || (this.config.forecast_position || "inline") !== "bottom") return "";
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
                ${this.config.auxiliary?.entity && this._getState(this.config.auxiliary.entity)
                  ? html` · <button type="button" class="aux-pill" @click=${() => _fireMoreInfo(this, this.config.auxiliary.entity)}>
                      ${this.config.auxiliary.icon ? html`<ha-icon icon="${this.config.auxiliary.icon}"></ha-icon>` : ""}
                      <span>${this.config.auxiliary.name ? `${this.config.auxiliary.name}: ` : ""}${this._getState(this.config.auxiliary.entity).state}${this.config.auxiliary.unit_of_measurement || this._getState(this.config.auxiliary.entity).attributes?.unit_of_measurement || ""}</span>
                    </button>`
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
      ${this._renderSolarForecastModal(m)}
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
        --m3-surface-highest: var(--md-sys-color-surface-container-highest, color-mix(in srgb, var(--m3-on-surface) 12%, var(--m3-surface-low)));
        --m3-on-surface: var(--md-sys-color-on-surface, var(--primary-text-color));
        --m3-on-surface-variant: var(--md-sys-color-on-surface-variant, var(--secondary-text-color));
        --m3-outline: var(--md-sys-color-outline, var(--divider-color));
        --m3-outline-variant: var(--md-sys-color-outline-variant, var(--divider-color));

        /* Material 3 Accent & Semantic Roles */
        --m3-primary: var(--md-sys-color-primary, var(--primary-color, #03a9f4));
        --m3-secondary-container: var(--md-sys-color-secondary-container, color-mix(in srgb, var(--m3-primary) 14%, var(--m3-surface-high)));
        --m3-on-secondary-container: var(--md-sys-color-on-secondary-container, var(--m3-on-surface));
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
        --m3-spatial-default: var(--md-sys-motion-expressive-spatial-default, 500ms cubic-bezier(0.38, 1.21, 0.22, 1.00));
        --m3-effects-fast: var(--md-sys-motion-expressive-effects-fast, 150ms cubic-bezier(0.31, 0.94, 0.34, 1.00));
        --m3-effects-default: var(--md-sys-motion-expressive-effects-default, 200ms cubic-bezier(0.34, 0.80, 0.34, 1.00));

        /* State Layers & Focus */
        --m3-state-hover: color-mix(in srgb, var(--m3-on-surface) 8%, transparent);
        --m3-state-press: color-mix(in srgb, var(--m3-on-surface) 12%, transparent);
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
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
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
        touch-action: manipulation;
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
        width: 132px;
        height: 68px;
        padding: 6px 9px;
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

      /* Upper Corner Solar Forecast Tiles */
      .corner-node {
        position: absolute;
        top: 0;
        width: 106px;
        height: 68px;
        padding: 6px 8px;
        box-sizing: border-box;
        border-radius: var(--m3-radius-md);
        border: 1px solid color-mix(in srgb, var(--psfc-solar) 35%, var(--m3-outline-variant));
        background: var(--m3-surface);
        text-align: left;
        cursor: pointer;
        touch-action: manipulation;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        overflow: hidden;
        transition: transform var(--m3-spatial-fast), background var(--m3-effects-fast);
      }
      .corner-node:hover {
        transform: translateY(-1px);
        background: var(--m3-surface-high);
      }
      .corner-node:active {
        transform: scale(0.96);
      }
      .corner-forecast-today {
        left: 0;
      }
      .corner-forecast-tomorrow {
        right: 0;
      }
      .corner-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }
      .corner-label {
        font-size: 11px;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
      }
      .corner-pct {
        font-size: 11px;
        font-weight: 700;
        color: var(--psfc-solar);
      }
      .corner-icon {
        --mdc-icon-size: 13px;
        color: var(--psfc-solar);
      }
      .corner-val {
        font-size: 12.5px;
        font-weight: 700;
        line-height: 1.2;
        color: var(--m3-on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .corner-unit {
        font-size: 10.5px;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
      }
      .corner-sub {
        font-size: 11px;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .node-grid {
        left: 0;
        top: 86px;
        width: 108px;
        height: 72px;
        padding: 6px 9px;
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
        top: 86px;
        width: 108px;
        height: 72px;
        padding: 6px 9px;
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
        top: 174px;
        left: 50%;
        transform: translateX(-50%);
        width: 144px;
        height: 74px;
        padding: 6px 9px;
        background: var(--psfc-home-bg);
      }
      .node-home.has-branches {
        width: 120px;
        padding: 6px 8px;
      }
      .source-mix-bar {
        display: flex;
        width: 100%;
        height: 4px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-high);
        overflow: hidden;
        gap: 1px;
        margin-top: 3px;
      }
      .source-mix-seg {
        height: 100%;
        transition: width var(--m3-effects-fast);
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
      .is-idle-dim {
        opacity: 0.58;
        border-style: dashed;
      }
      .is-idle-dim:hover {
        opacity: 0.92;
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
        touch-action: manipulation;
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
        top: 177px;
        width: 92px;
        height: 68px;
      }
      .branch-right {
        right: 0;
        top: 177px;
        width: 92px;
        height: 68px;
      }
      .branch-bottom-center {
        top: 268px;
        left: 50%;
        transform: translateX(-50%);
        width: 152px;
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
        top: 268px;
        width: 148px;
        height: 54px;
      }
      .branch-bottom-right {
        right: 16px;
        top: 268px;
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
        margin-top: 1px;
        color: var(--m3-on-surface);
      }
      .node-value-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 4px;
        margin-top: 1px;
        min-width: 0;
      }
      .node-value-row .node-value {
        margin-top: 0;
        white-space: nowrap;
      }
      .node-exp {
        font-size: 11px;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        flex-shrink: 0;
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
        margin-top: 3px;
      }
      .mini-bar-fill {
        height: 100%;
        border-radius: var(--m3-radius-full);
        transition: width var(--m3-effects-fast);
      }

      /* Section Blocks */
      .section-block {
        padding-top: 8px;
        border-top: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        display: flex;
        flex-direction: column;
        gap: 6px;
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
        height: 7px;
        border-radius: var(--m3-radius-full);
        overflow: hidden;
        gap: 2px;
        background: var(--m3-surface-high);
      }
      .dist-seg {
        height: 100%;
        transition: width var(--m3-effects-fast);
      }
      .group-inline-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 4px 8px;
      }
      .group-inline-item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 0;
        background: transparent;
        padding: 2px 4px;
        border-radius: var(--m3-radius-sm);
        font-size: 12px;
        cursor: pointer;
        color: var(--m3-on-surface);
        white-space: nowrap;
        transition: background var(--m3-effects-fast);
      }
      .group-inline-item:hover {
        background: var(--m3-surface-high);
      }
      .group-inline-name {
        font-weight: 500;
        color: var(--m3-on-surface-variant);
      }
      .group-inline-val {
        font-weight: 700;
        color: var(--m3-on-surface);
      }
      .group-inline-pct {
        font-size: 11px;
        color: var(--m3-on-surface-variant);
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
        padding: 5px 8px;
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

      .aux-pill {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        border: 0;
        background: transparent;
        color: var(--m3-on-surface-variant);
        font: inherit;
        padding: 0;
        cursor: pointer;
      }
      .aux-pill ha-icon {
        --mdc-icon-size: 13px;
      }

      /* Solar Forecast Modal (Passable M3 Expressive Dialog & Mobile Bottom Sheet) */
      @keyframes ha-popup-backdrop-fade-in { from { opacity: 0; } to { opacity: 1; } }
      @keyframes ha-popup-backdrop-fade-out { from { opacity: 1; } to { opacity: 0; } }
      @keyframes ha-popup-dialog-in {
        from { opacity: 0; transform: translateY(20px) scale(0.96); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes ha-popup-dialog-out {
        from { opacity: 1; transform: translateY(0) scale(1); }
        to { opacity: 0; transform: translateY(12px) scale(0.97); }
      }
      @keyframes ha-popup-sheet-in {
        from { opacity: 0.5; transform: translateY(100%); }
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes ha-popup-sheet-out {
        from { opacity: 1; transform: translateY(0); }
        to { opacity: 0; transform: translateY(100%); }
      }

      .popup-overlay {
        position: fixed;
        inset: 0;
        background-color: var(--mdc-dialog-scrim-color, var(--dialog-backdrop-background, rgba(0, 0, 0, 0.32)));
        backdrop-filter: var(--ha-dialog-scrim-backdrop-filter, var(--dialog-backdrop-filter, none));
        -webkit-backdrop-filter: var(--ha-dialog-scrim-backdrop-filter, var(--dialog-backdrop-filter, none));
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        overscroll-behavior: contain;
        z-index: 9999;
        animation: ha-popup-backdrop-fade-in var(--m3-effects-default) forwards;
        will-change: opacity;
      }
      .popup-overlay.closing {
        animation: ha-popup-backdrop-fade-out var(--m3-effects-fast) forwards;
      }
      .popup-content {
        background-color: var(--ha-dialog-surface-background, var(--md-sys-color-surface-container-high, var(--m3-surface-low)));
        color: var(--m3-on-surface);
        border: none;
        border-radius: var(--ha-dialog-border-radius, var(--m3-radius-card));
        width: 100%;
        max-width: 600px;
        max-height: 90vh;
        padding: 16px 18px 20px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-shadow: var(--md-sys-elevation-level3, 0 16px 40px rgba(0, 0, 0, 0.35));
        box-sizing: border-box;
        overflow: hidden;
        overscroll-behavior: contain;
        touch-action: pan-y;
        animation: ha-popup-dialog-in var(--m3-spatial-default) forwards;
        will-change: transform, opacity;
      }
      .popup-content.closing {
        animation: ha-popup-dialog-out var(--m3-effects-fast) forwards;
      }
      .drag-handle {
        display: none;
      }
      .popup-header {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--m3-outline-variant);
        flex-shrink: 0;
      }
      .popup-header-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        flex: 1;
      }
      .popup-badge-icon {
        width: 36px;
        height: 36px;
        border-radius: var(--m3-radius-md);
        background: color-mix(in srgb, var(--psfc-solar) 18%, transparent);
        color: var(--psfc-solar);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .popup-badge-icon ha-icon {
        --mdc-icon-size: 20px;
      }
      .popup-title-stack {
        min-width: 0;
        flex: 1;
      }
      .popup-title-stack h3 {
        margin: 0;
        font-family: var(--ha-font-family-heading, var(--font-family, inherit));
        font-size: var(--md-sys-typescale-title-large-size, 1.15rem);
        font-weight: var(--md-sys-typescale-emphasized-title-large-weight, 600);
        line-height: var(--md-sys-typescale-title-large-line-height, 1.3);
        color: var(--ha-dialog-header-title-color, var(--m3-on-surface));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .popup-header-sub {
        font-size: 12px;
        color: var(--m3-on-surface-variant);
      }
      .close-button {
        position: relative;
        overflow: hidden;
        width: 40px;
        height: 40px;
        padding: 0;
        border-radius: var(--m3-radius-full);
        border: none;
        background: transparent;
        color: var(--m3-on-surface-variant);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        touch-action: manipulation;
        flex-shrink: 0;
        transition: border-radius var(--m3-spatial-fast), transform var(--m3-spatial-fast), background var(--m3-effects-fast), color var(--m3-effects-fast);
      }
      .close-button:hover {
        background-color: var(--m3-state-hover);
        color: var(--m3-on-surface);
      }
      .close-button:active {
        background-color: var(--m3-state-press);
        border-radius: var(--m3-radius-md);
        transform: scale(0.92);
      }
      .close-button ha-icon {
        --mdc-icon-size: 20px;
      }
      .popup-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        background: transparent;
        padding: 0;
        gap: 2px;
        width: 100%;
        box-sizing: border-box;
        flex-shrink: 0;
      }
      .popup-tab {
        position: relative;
        overflow: hidden;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 8px 4px;
        min-height: 40px;
        border-radius: 8px;
        background: var(--m3-surface-highest);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 45%, transparent);
        color: var(--m3-on-surface-variant);
        font-family: inherit;
        font-size: 0.75rem;
        line-height: 1.15;
        font-weight: 600;
        text-align: center;
        cursor: pointer;
        user-select: none;
        touch-action: manipulation;
        box-sizing: border-box;
        transition: border-radius var(--m3-spatial-fast), transform var(--m3-spatial-fast), background var(--m3-effects-fast), color var(--m3-effects-fast), border-color var(--m3-effects-fast);
      }
      .popup-tab:first-child {
        border-start-start-radius: var(--m3-radius-full);
        border-end-start-radius: var(--m3-radius-full);
      }
      .popup-tab:last-child {
        border-start-end-radius: var(--m3-radius-full);
        border-end-end-radius: var(--m3-radius-full);
      }
      .popup-tab ha-icon {
        --mdc-icon-size: 16px;
        flex-shrink: 0;
      }
      .popup-tab:hover {
        color: var(--m3-on-surface);
        background: var(--m3-state-hover);
      }
      .popup-tab:active {
        border-radius: 10px;
        transform: scale(0.96);
      }
      .popup-tab.active-tab {
        border-radius: var(--m3-radius-full);
        background: var(--m3-secondary-container);
        color: var(--m3-on-secondary-container);
        border-color: color-mix(in srgb, var(--m3-primary) 40%, transparent);
        font-weight: 700;
        box-shadow: var(--md-sys-elevation-level1, 0 2px 6px rgba(0, 0, 0, 0.14));
      }
      .popup-tab.active-tab ha-icon {
        color: var(--m3-on-secondary-container);
      }
      .modal-scroll-area {
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
        max-height: 64vh;
        min-height: 0;
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-right: 3px;
      }
      .thin-scroll::-webkit-scrollbar {
        width: 5px;
      }
      .thin-scroll::-webkit-scrollbar-thumb {
        background: color-mix(in srgb, var(--m3-on-surface-variant) 35%, transparent);
        border-radius: var(--m3-radius-full);
      }
      .modal-state {
        padding: 40px 16px;
        text-align: center;
        font-size: 13px;
        color: var(--m3-on-surface-variant);
      }
      .modal-state.is-error {
        color: var(--m3-danger);
      }
      .chart-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .forecast-svg {
        width: 100%;
        height: auto;
        display: block;
        touch-action: pan-y;
        border-radius: var(--m3-radius-md);
        background: var(--m3-surface);
      }
      .axis-text {
        font-size: 11px;
        fill: var(--m3-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }
      .chart-readout {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 12px;
        font-size: 12px;
        color: var(--m3-on-surface-variant);
        min-height: 18px;
      }
      .chart-readout strong {
        color: var(--m3-on-surface);
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .legend-solid {
        width: 12px;
        height: 3px;
        border-radius: 2px;
        background: var(--psfc-solar);
        display: inline-block;
      }
      .legend-dash {
        width: 14px;
        height: 0;
        border-top: 2px dashed var(--psfc-solar);
        display: inline-block;
      }
      .forecast-stats-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
      }
      .f-stat {
        background: var(--m3-surface);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        border-radius: var(--m3-radius-md);
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .f-stat-label {
        font-size: 11px;
        color: var(--m3-on-surface-variant);
      }
      .f-stat-val {
        font-size: 13px;
        font-weight: 700;
        color: var(--m3-on-surface);
      }
      .cost-warn {
        color: var(--m3-warn);
      }
      .popup-footer {
        display: flex;
        justify-content: flex-end;
      }
      .popup-nav-btn {
        position: relative;
        overflow: hidden;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 16px;
        border-radius: var(--m3-radius-full);
        border: 1px solid color-mix(in srgb, var(--psfc-solar) 45%, transparent);
        background: var(--psfc-solar-bg);
        color: var(--psfc-solar);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        touch-action: manipulation;
        transition: border-radius var(--m3-spatial-fast), transform var(--m3-spatial-fast), background var(--m3-effects-fast);
      }
      .popup-nav-btn:active {
        border-radius: var(--m3-radius-md);
        transform: scale(0.96);
      }
      .popup-nav-btn ha-icon {
        --mdc-icon-size: 16px;
      }

      @media (max-width: 768px) {
        .popup-overlay {
          align-items: flex-end;
          justify-content: center;
          padding: 0;
          overscroll-behavior: contain;
        }
        .popup-content {
          width: 100%;
          max-width: 100%;
          max-height: 90vh;
          max-height: 90dvh;
          border-radius: var(--ha-dialog-border-radius, 28px) var(--ha-dialog-border-radius, 28px) 0 0;
          padding-bottom: max(24px, env(safe-area-inset-bottom, 24px));
          animation: ha-popup-sheet-in var(--m3-spatial-default) forwards;
        }
        .popup-content.closing {
          animation: ha-popup-sheet-out var(--m3-effects-fast) forwards;
        }
        .drag-handle {
          display: block;
          width: 32px;
          height: 4px;
          background-color: var(--ha-bottom-sheet-handle-color, var(--m3-on-surface-variant));
          opacity: 0.4;
          border-radius: var(--m3-radius-full);
          margin: -4px auto 4px auto;
          flex-shrink: 0;
        }
        .modal-scroll-area {
          max-height: 70vh;
          max-height: 70dvh;
        }
      }

      @media (max-width: 600px) {
        .forecast-stats-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .flow-pulse {
          animation: none !important;
          stroke-dasharray: none !important;
        }
        .popup-overlay,
        .popup-content,
        .close-button,
        .popup-tab,
        .popup-nav-btn {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
        .flow-node,
        .corner-node,
        .branch-node,
        .nav-btn,
        .group-chip,
        .group-inline-item,
        .mini-bar-fill,
        .source-mix-seg,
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
            <label class="field">
              <span class="field-label">Flow Speed Scaling</span>
              <select
                class="m3-input"
                .value=${this.config.flow_rate_model || "relative"}
                @change=${(e) => this._update("flow_rate_model", e.target.value)}
              >
                <option value="relative">Relative (balance of live power)</option>
                <option value="linear">Linear (fixed max expected kW)</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">Idle Line Display</span>
              <select
                class="m3-input"
                .value=${this.config.idle_line_mode || "hide"}
                @change=${(e) => this._update("idle_line_mode", e.target.value)}
              >
                <option value="hide">Hide inactive lines</option>
                <option value="dashed">Dashed muted lines</option>
                <option value="muted">Solid muted lines</option>
              </select>
            </label>
            ${this._renderNumber("kW Decimal Places", "kilo_decimals", 2, 1)}
            ${this._renderNumber("Solar Tolerance (W)", "solar_tolerance_w", 20, 5)}
            ${this._renderNumber("Grid Tolerance (W)", "grid_tolerance_w", 25, 5)}
            ${this._renderNumber("Battery Tolerance (W)", "battery_tolerance_w", 25, 5)}
            ${this._renderNumber("Min update interval (ms)", "min_update_interval_ms", 1000, 100)}
            <label class="field">
              <span class="field-label">Solar Forecast Position</span>
              <select
                class="m3-input"
                .value=${this.config.forecast_position || "inline"}
                @change=${(e) => this._update("forecast_position", e.target.value)}
              >
                <option value="inline">Inline next to Solar (compact)</option>
                <option value="bottom">Bottom progress bar</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">SPAN Load Groups Layout</span>
              <select
                class="m3-input"
                .value=${this.config.load_groups_layout || "grid"}
                @change=${(e) => this._update("load_groups_layout", e.target.value)}
              >
                <option value="grid">2-column chip grid</option>
                <option value="compact">Compact 1-line strip</option>
              </select>
            </label>
            <div class="toggle-grid">
              ${this._renderToggle("Dim idle nodes", "dim_idle_nodes", true)}
              ${this._renderToggle("Home source-mix bar", "show_home_source_mix", true)}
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
