(() => {
  "use strict";

  const bundle = window.MAP_BUNDLE;
  if (!bundle || !window.L) {
    document.body.textContent = "地图数据或地图组件加载失败。";
    return;
  }

  const records = bundle.records;
  const meta = bundle.meta;
  const params = new URLSearchParams(window.location.search);
  const state = {
    cityCode: "",
    zoneId: "",
    status: "all",
    year: "all",
    query: "",
    labelsVisible: !window.matchMedia("(max-width: 860px)").matches,
    selectedGroupKey: "",
    activeTab: "overview",
    sidebarOpen: false,
    academic: params.get("academic") === "1",
    exportMode: params.get("export") === "1",
    basemap:
      params.get("mode") === "environment" ? "environment" : "standard",
  };

  const elements = {
    visibleCount: document.querySelector("#visible-count"),
    visibleExactCount: document.querySelector("#visible-exact-count"),
    visibleApproxCount: document.querySelector("#visible-approx-count"),
    visibleLocationCount: document.querySelector("#visible-location-count"),
    headerRecordCount: document.querySelector("#header-record-count"),
    headerLocationCount: document.querySelector("#header-location-count"),
    headerCityCount: document.querySelector("#header-city-count"),
    brandPeriod: document.querySelector("#brand-period"),
    sidebar: document.querySelector(".sidebar"),
    closeSidebar: document.querySelector("#close-sidebar"),
    toggleSidebar: document.querySelector("#toggle-sidebar"),
    academicMode: document.querySelector("#academic-mode"),
    openStandardMap: document.querySelector("#open-standard-map"),
    standardMapModal: document.querySelector("#standard-map-modal"),
    closeStandardMap: document.querySelector("#close-standard-map"),
    exitAcademic: document.querySelector("#exit-academic"),
    academicOverlay: document.querySelector(".academic-overlay"),
    figureRecordCount: document.querySelector("#figure-record-count"),
    figureLocationCount: document.querySelector("#figure-location-count"),
    captionRecordCount: document.querySelector(".caption-record-count"),
    captionApproxCount: document.querySelector(".caption-approx-count"),
    captionZoneAssignedCount: document.querySelector(
      ".zone-assigned-count",
    ),
    academicBasemapNote: document.querySelector("#academic-basemap-note"),
    search: document.querySelector("#record-search"),
    clearSearch: document.querySelector("#clear-search"),
    statusFilter: document.querySelector("#status-filter"),
    yearFilter: document.querySelector("#year-filter"),
    basemapFilter: document.querySelector("#basemap-filter"),
    cityRanking: document.querySelector("#city-ranking"),
    clearCityFilter: document.querySelector("#clear-city-filter"),
    zoneRanking: document.querySelector("#zone-ranking"),
    clearZoneFilter: document.querySelector("#clear-zone-filter"),
    zoneCount: document.querySelector("#zone-count"),
    locationIndex: document.querySelector("#location-index"),
    indexCount: document.querySelector("#index-count"),
    indexSummary: document.querySelector("#index-summary"),
    tabs: [...document.querySelectorAll(".sidebar-tabs button")],
    overviewPanel: document.querySelector("#overview-panel"),
    indexPanel: document.querySelector("#index-panel"),
    zonesPanel: document.querySelector("#zones-panel"),
    mapSummaryText: document.querySelector("#map-summary-text"),
    environmentLegend: document.querySelector("#environment-legend"),
    fitMap: document.querySelector("#fit-map"),
    toggleLabels: document.querySelector("#toggle-labels"),
    recordPanel: document.querySelector("#record-panel"),
    closeRecordPanel: document.querySelector("#close-record-panel"),
    detailKicker: document.querySelector("#detail-kicker"),
    detailTitle: document.querySelector("#detail-title"),
    detailSubtitle: document.querySelector("#detail-subtitle"),
    detailSummary: document.querySelector("#detail-summary"),
    detailNumbers: document.querySelector("#detail-numbers"),
    detailRecords: document.querySelector("#detail-records"),
    sourceNote: document.querySelector("#source-note"),
    overviewMap: document.querySelector("#overview-map"),
    overviewSelection: document.querySelector("#overview-selection"),
    overviewZoneSummary: document.querySelector("#overview-zone-summary"),
  };

  const normalize = (value) =>
    (value == null ? "" : String(value)).replaceAll(/\s+/g, "").toLowerCase();
  const text = (value) => (value == null ? "" : String(value).trim());
  const create = (tag, className = "", value = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  };
  const formatNumber = (value) => new Intl.NumberFormat("zh-CN").format(value);
  const joinNumbers = (items) =>
    [...new Set(items.map((record) => record.collectionNo))].join("、");
  const isExact = (record) =>
    record.coordinateStatus === "exact" ||
    record.coordinateStatus === "corrected";
  const formatCoordinate = (value, precision = 6) => {
    const raw = value == null ? "" : String(value).trim();
    return raw && Number.isFinite(Number(raw))
      ? Number(raw).toFixed(precision)
      : "";
  };
  const coordinateText = (lon, lat, approximate = false) => {
    const precision = approximate ? 4 : 6;
    const lonText = formatCoordinate(lon, precision);
    const latText = formatCoordinate(lat, precision);
    return lonText && latText
      ? `经度 ${lonText} · 纬度 ${latText}`
      : "经纬度未记录";
  };
  const recordCoordinateText = (record) => {
    if (!formatCoordinate(record.lon) || !formatCoordinate(record.lat)) {
      return "经纬度未记录";
    }
    const suffix =
      record.coordinateStatus === "approx"
        ? "（近似）"
        : record.coordinateStatus === "corrected"
          ? "（已修正）"
          : "";
    return `${coordinateText(
      record.lon,
      record.lat,
      record.coordinateStatus === "approx",
    )}${suffix}`;
  };

  const map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    preferCanvas: true,
    minZoom: 4,
    maxZoom: 15,
    maxBoundsViscosity: 0.65,
    worldCopyJump: true,
  });

  L.control.zoom({ position: "bottomleft" }).addTo(map);
  L.control
    .scale({
      position: "bottomleft",
      metric: true,
      imperial: false,
      maxWidth: 120,
    })
    .addTo(map);
  const baseLayer = L.tileLayer(
    "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    {
      subdomains: ["1", "2", "3", "4"],
      maxZoom: 18,
    },
  ).addTo(map);
  const sourceRasterBounds = [
    [37.40338426657636, 97.17024458379139],
    [53.33917118010903, 126.06904727391638],
  ];
  L.imageOverlay("mpsdsl_2020_classes.png", sourceRasterBounds, {
    opacity: 0.9,
    interactive: false,
    className: "authoritative-desert-raster",
  }).addTo(map);

  const districtLayer = L.geoJSON(bundle.districts, {
    interactive: false,
    style: {
      color: "#b7c1b9",
      weight: 0.55,
      opacity: 0.25,
      fillOpacity: 0,
    },
  }).addTo(map);

  const zoneLayer = L.geoJSON(bundle.zones, {
    style: (feature) => {
      const sand = feature.properties.category === "沙地";
      return {
        color: sand ? "#6d5a11" : "#8c3f28",
        weight: 1.4,
        opacity: 0,
        dashArray: null,
        fillColor: sand ? "#e6c33f" : "#da7653",
        fillOpacity: 0,
      };
    },
  }).addTo(map);

  const cityLayer = L.geoJSON(bundle.prefectures, {
    style: () => ({
      color: "#78897f",
      weight: 1,
      opacity: 0.82,
      fillColor: "#f0f1eb",
      fillOpacity: 0.28,
    }),
  }).addTo(map);

  const labelLayer = L.layerGroup().addTo(map);
  const zoneLabelLayer = L.layerGroup().addTo(map);
  const markerLayer = L.layerGroup().addTo(map);
  const connectorLayer = L.layerGroup().addTo(map);
  const provinceBounds = cityLayer.getBounds();
  const cityLayerByCode = new Map();
  const cityLabelByCode = new Map();
  const zoneLayerById = new Map();
  const markerByGroupKey = new Map();
  const environmentLayer = L.imageOverlay(
    "environment-ndvi.png",
    provinceBounds.pad(0.35),
    {
      pane: "tilePane",
      opacity: 0.56,
      interactive: false,
      attribution:
        'NASA <a href="https://gibs.earthdata.nasa.gov/">GIBS</a> · MODIS NDVI',
    },
  );
  environmentLayer.on("load", () => {
    environmentLayer.getElement()?.classList.add("environment-tiles");
    document.body.dataset.environmentLoaded = "true";
  });

  cityLayer.eachLayer((layer) => {
    const code = String(layer.feature.properties.adcode);
    cityLayerByCode.set(code, layer);
    layer.on("click", () => {
      if (cityCount(code, records) === 0) return;
      setCityFilter(state.cityCode === code ? "" : code);
    });
    layer.on("mouseover", () => {
      layer.setStyle({ weight: 2.2, color: "#405c4d" });
    });
    layer.on("mouseout", () => {
      updateCityStyles();
    });
  });

  zoneLayer.eachLayer((layer) => {
    const zoneId = layer.feature.properties.id;
    zoneLayerById.set(zoneId, layer);
    layer.on("click", () => {
      setZoneFilter(state.zoneId === zoneId ? "" : zoneId);
    });
    layer.on("mouseover", () => {
      layer.setStyle({ weight: 1.8, opacity: state.zoneId === zoneId ? 1 : 0.5 });
    });
    layer.on("mouseout", () => {
      updateZoneStyles();
    });
  });

  map.fitBounds(provinceBounds, { padding: [25, 25] });
  map.setMaxBounds(provinceBounds.pad(0.16));

  const overviewMap = L.map("overview-map", {
    zoomControl: false,
    attributionControl: false,
    preferCanvas: true,
    minZoom: 3,
    maxZoom: 12,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    scrollWheelZoom: true,
    doubleClickZoom: true,
    boxZoom: false,
    keyboard: false,
  });
  L.tileLayer(
    "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    {
      subdomains: ["1", "2", "3", "4"],
      maxZoom: 18,
      opacity: 0.55,
    },
  ).addTo(overviewMap);
  L.imageOverlay("mpsdsl_2020_classes.png", sourceRasterBounds, {
    opacity: 0.9,
    interactive: false,
    className: "authoritative-desert-raster",
  }).addTo(overviewMap);
  const overviewProvinceLayer = L.geoJSON(bundle.prefectures, {
    style: {
      color: "#84938a",
      weight: 0.7,
      opacity: 0.8,
      fillColor: "#f1f2ed",
      fillOpacity: 0.34,
    },
  }).addTo(overviewMap);
  const overviewZoneById = new Map();
  const overviewZoneLayer = L.geoJSON(bundle.zones, {
    style: (feature) => {
      const sand = feature.properties.category === "沙地";
      return {
        color: sand ? "#6d5a11" : "#8c3f28",
        weight: 1,
        opacity: 0,
        dashArray: null,
        fillColor: sand ? "#e6c33f" : "#da7653",
        fillOpacity: 0,
      };
    },
  }).addTo(overviewMap);
  overviewZoneLayer.eachLayer((layer) => {
    overviewZoneById.set(layer.feature.properties.id, layer);
    layer.on("click", () => {
      setZoneFilter(
        state.zoneId === layer.feature.properties.id
          ? ""
          : layer.feature.properties.id,
      );
    });
  });
  const overviewPointLayer = L.layerGroup().addTo(overviewMap);
  const overviewSelectionLayer = L.layerGroup().addTo(overviewMap);
  overviewMap.fitBounds(provinceBounds, { padding: [8, 8] });
  overviewMap.setMaxBounds(provinceBounds.pad(0.12));

  const graticuleLayer = L.layerGroup().addTo(map);
  const graticuleBounds = provinceBounds.pad(0.035);
  for (const longitude of [100, 105, 110, 115, 120, 125]) {
    L.polyline(
      [
        [graticuleBounds.getSouth(), longitude],
        [graticuleBounds.getNorth(), longitude],
      ],
      {
        color: "#7d8a83",
        weight: 0.45,
        opacity: 0.28,
        dashArray: "2 5",
        interactive: false,
      },
    ).addTo(graticuleLayer);
    L.marker([graticuleBounds.getSouth() + 0.18, longitude], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "graticule-label",
        html: `${longitude}°E`,
        iconSize: [34, 12],
        iconAnchor: [17, 6],
      }),
    }).addTo(graticuleLayer);
  }
  for (const latitude of [40, 45, 50]) {
    L.polyline(
      [
        [latitude, graticuleBounds.getWest()],
        [latitude, graticuleBounds.getEast()],
      ],
      {
        color: "#7d8a83",
        weight: 0.45,
        opacity: 0.28,
        dashArray: "2 5",
        interactive: false,
      },
    ).addTo(graticuleLayer);
    L.marker([latitude, graticuleBounds.getWest() + 0.22], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "graticule-label",
        html: `${latitude}°N`,
        iconSize: [34, 12],
        iconAnchor: [17, 6],
      }),
    }).addTo(graticuleLayer);
  }

  let insetMap = null;
  const renderInsetMap = () => {
    if (!bundle.china || !document.querySelector("#inset-map")) return;
    if (!insetMap) {
      insetMap = L.map("inset-map", {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        touchZoom: false,
        inertia: false,
      });
      const chinaLayer = L.geoJSON(bundle.china, {
        interactive: false,
        style: {
          color: "#aeb8b1",
          weight: 0.55,
          fillColor: "#f6f5f0",
          fillOpacity: 0.92,
        },
      }).addTo(insetMap);
      L.geoJSON(bundle.prefectures, {
        interactive: false,
        style: {
          color: "#315d50",
          weight: 0.9,
          fillColor: "#b9cec2",
          fillOpacity: 0.82,
        },
      }).addTo(insetMap);
      insetMap.fitBounds(chinaLayer.getBounds(), {
        padding: [3, 3],
      });
    }
    window.setTimeout(() => insetMap.invalidateSize(), 80);
  };

  function cityCount(code, sourceRecords) {
    return sourceRecords.filter((record) => record.cityCode === code).length;
  }

  function countColor(count) {
    if (!count) return "#f2f2ed";
    if (count <= 15) return "#d8e5dc";
    if (count <= 35) return "#a9c8b5";
    if (count <= 60) return "#69a184";
    return "#327357";
  }

  function updateCityStyles() {
    const visible = getFilteredRecords();
    const environmentMode = state.basemap === "environment";
    for (const [code, layer] of cityLayerByCode) {
      const count = cityCount(code, visible);
      const selected = state.cityCode === code;
      layer.setStyle({
        color: selected ? "#8f3522" : "#78897f",
        weight: selected ? 2.4 : 1,
        opacity: selected ? 1 : 0.82,
        fillColor: environmentMode ? "#ffffff" : "#eef0eb",
        fillOpacity: environmentMode
          ? selected
            ? 0.06
            : count
              ? 0.015
              : 0
          : count === 0
            ? 0.08
            : selected
              ? 0.28
              : 0.16,
      });
    }
  }

  function updateZoneStyles() {
    for (const [zoneId, layer] of zoneLayerById) {
      const sand = layer.feature.properties.category === "沙地";
      const selected = state.zoneId === zoneId;
      layer.setStyle({
        color: sand ? "#64520e" : "#813722",
        weight: selected
          ? 2.5
          : layer.feature.properties.approxBoundary
            ? 1.9
            : 1.5,
        opacity: selected ? 1 : 0,
        dashArray: null,
        fillColor: sand ? "#e6c33f" : "#da7653",
        fillOpacity: selected ? 0.06 : 0,
      });
    }
  }

  function setBasemap(mode) {
    state.basemap = mode;
    const environmentMode = mode === "environment";
    if (environmentMode) {
      delete document.body.dataset.environmentLoaded;
      baseLayer.setOpacity(0.78);
      if (!map.hasLayer(environmentLayer)) environmentLayer.addTo(map);
    } else {
      if (map.hasLayer(environmentLayer)) map.removeLayer(environmentLayer);
      baseLayer.setOpacity(1);
      delete document.body.dataset.environmentLoaded;
    }
    elements.environmentLegend.hidden = !environmentMode;
    for (const button of elements.basemapFilter.querySelectorAll(
      "button[data-basemap]",
    )) {
      const active = button.dataset.basemap === state.basemap;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    updateCityStyles();
    if (elements.academicBasemapNote) {
      elements.academicBasemapNote.textContent = environmentMode
        ? "MODIS NDVI（2025 年 8 月，辅助图层）"
        : "高德地图";
    }
  }

  function setSidebarOpen(open) {
    state.sidebarOpen = Boolean(open) && !state.academic;
    elements.sidebar.classList.toggle("open", state.sidebarOpen);
    elements.toggleSidebar.classList.toggle("active", state.sidebarOpen);
    elements.toggleSidebar.setAttribute(
      "aria-expanded",
      String(state.sidebarOpen),
    );
  }

  function setAcademicMode(enabled) {
    state.academic = Boolean(enabled);
    document.body.classList.toggle("academic-mode", state.academic);
    document.body.classList.toggle("export-mode", state.exportMode);
    elements.academicOverlay.setAttribute(
      "aria-hidden",
      String(!state.academic),
    );
    if (state.academic) {
      setSidebarOpen(false);
      elements.recordPanel.hidden = true;
      state.selectedGroupKey = "";
      map.closePopup();
      renderInsetMap();
    }
    window.setTimeout(() => {
      map.invalidateSize();
      overviewMap.invalidateSize();
      overviewMap.fitBounds(provinceBounds, { padding: [8, 8] });
      if (state.academic) renderInsetMap();
    }, 80);
  }

  function renderCityLabels() {
    labelLayer.clearLayers();
    cityLabelByCode.clear();
    const visible = getFilteredRecords();
    for (const feature of bundle.prefectures.features) {
      const code = String(feature.properties.adcode);
      const count = cityCount(code, visible);
      if (count === 0) continue;
      const center =
        feature.properties.center ?? feature.properties.centroid ?? null;
      if (!center) continue;
      const label = create("span", "city-label");
      label.append(create("span", "", feature.properties.name.replace(/市$|盟$/, "")));
      label.append(create("b", "", String(count)));
      const icon = L.divIcon({
        className: "",
        html: label.outerHTML,
        iconSize: [80, 22],
        iconAnchor: [40, 11],
      });
      const marker = L.marker([center[1], center[0]], {
        icon,
        interactive: true,
        keyboard: false,
        zIndexOffset: 500,
      });
      marker.on("click", () => {
        setCityFilter(state.cityCode === code ? "" : code);
      });
      marker.addTo(labelLayer);
      cityLabelByCode.set(code, marker);
    }
  }

  function renderZoneLabels() {
    zoneLabelLayer.clearLayers();
    for (const feature of bundle.zones.features) {
      const point = feature.properties.labelPoint;
      if (!point) continue;
      const label = create(
        "span",
        `zone-label ${feature.properties.category === "沙地" ? "sand" : "desert"}`,
        feature.properties.name,
      );
      const marker = L.marker([point[1], point[0]], {
        interactive: true,
        keyboard: false,
        icon: L.divIcon({
          className: "",
          html: label.outerHTML,
          iconSize: [160, 30],
          iconAnchor: [80, 15],
        }),
      });
      marker.on("click", () => {
        setZoneFilter(
          state.zoneId === feature.properties.id
            ? ""
            : feature.properties.id,
        );
      });
      marker.addTo(zoneLabelLayer);
    }
  }

  function recordMatches(record, options = {}) {
    if (record.cityCode === "150300" && record.coordinateStatus == null) {
      return false;
    }
    if (
      state.status !== "all" &&
      ((state.status === "exact" && !isExact(record)) ||
        (state.status === "approx" && isExact(record)))
    ) {
      return false;
    }
    if (state.year !== "all" && record.year !== state.year) return false;
    if (!options.ignoreCity && state.cityCode && record.cityCode !== state.cityCode) {
      return false;
    }
    if (!options.ignoreZone && state.zoneId) {
      if (state.zoneId === "__outside__") {
        if (record.zoneId) return false;
      } else if (record.zoneId !== state.zoneId) {
        return false;
      }
    }
    if (state.query) {
      const haystack = normalize(
        [
          record.collectionNo,
          record.barcode,
          record.location,
          record.labelLocation,
          record.county,
          record.countyRaw,
          record.city,
          record.method,
          record.zoneName,
          record.lon,
          record.lat,
        ].join(" "),
      );
      if (!haystack.includes(normalize(state.query))) return false;
    }
    return true;
  }

  function getFilteredRecords(options = {}) {
    return records.filter((record) => recordMatches(record, options));
  }

  function buildLocationGroups(sourceRecords) {
    const groups = new Map();
    for (const record of sourceRecords) {
      const location =
        text(record.location) ||
        text(record.labelLocation) ||
        `${record.county || record.city || "未注明区县"}未注明地点`;
      const key =
        `place|${record.cityCode}|${record.countyCode}|${normalize(location)}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          city: record.city,
          cityCode: record.cityCode,
          county: record.county,
          countyRaw: record.countyRaw,
          location,
          zoneId: record.zoneId,
          zoneName: record.zoneName,
          zoneCategory: record.zoneCategory,
          zoneMatch: record.zoneMatch,
          records: [],
        });
      }
      groups.get(key).records.push(record);
    }

    const groupList = [...groups.values()];
    for (const group of groupList) {
      const exactRecords = group.records.filter(isExact);
      const zonedRecords = group.records.filter((record) => record.zoneId);
      if (zonedRecords.length) {
        const zoneCounts = new Map();
        for (const record of zonedRecords) {
          zoneCounts.set(
            record.zoneId,
            (zoneCounts.get(record.zoneId) ?? 0) + 1,
          );
        }
        const [zoneId] = [...zoneCounts.entries()].sort(
          (a, b) => b[1] - a[1],
        )[0];
        const zoneRecord = zonedRecords.find(
          (record) => record.zoneId === zoneId,
        );
        group.zoneId = zoneId;
        group.zoneName = zoneRecord.zoneName;
        group.zoneCategory = zoneRecord.zoneCategory;
        group.zoneMatch = [
          ...new Set(
            zonedRecords
              .filter((record) => record.zoneId === zoneId)
              .map((record) => record.zoneMatch)
              .filter(Boolean),
          ),
          ...(zonedRecords.length < group.records.length
            ? ["部分记录"]
            : []),
        ].join("、");
      }
      group.exactCount = exactRecords.length;
      group.approxCount = group.records.length - exactRecords.length;
      group.exact = exactRecords.length > 0;
      group.mixed = exactRecords.length > 0 && group.approxCount > 0;
      const coordinateSource = exactRecords.length
        ? exactRecords
        : group.records;
      group.lon =
        coordinateSource.reduce((sum, record) => sum + record.lon, 0) /
        coordinateSource.length;
      group.lat =
        coordinateSource.reduce((sum, record) => sum + record.lat, 0) /
        coordinateSource.length;
    }
    const approximateByBase = new Map();
    for (const group of groupList) {
      if (group.exact) {
        group.displayLon = group.lon;
        group.displayLat = group.lat;
        continue;
      }
      const baseKey = `${group.lon.toFixed(5)}|${group.lat.toFixed(5)}`;
      if (!approximateByBase.has(baseKey)) approximateByBase.set(baseKey, []);
      approximateByBase.get(baseKey).push(group);
    }

    for (const siblings of approximateByBase.values()) {
      siblings.sort((a, b) => a.location.localeCompare(b.location, "zh-CN"));
      siblings.forEach((group, index) => {
        if (siblings.length === 1) {
          group.displayLon = group.lon;
          group.displayLat = group.lat;
          return;
        }
        const angle = (Math.PI * 2 * index) / siblings.length - Math.PI / 2;
        const radius =
          siblings.length <= 4 ? 0.14 : siblings.length <= 8 ? 0.25 : 0.38;
        group.displayLon = group.lon + Math.cos(angle) * radius;
        group.displayLat = group.lat + Math.sin(angle) * radius * 0.76;
        group.offsetFromBase = true;
      });
    }

    for (const group of groupList) {
      group.records.sort((a, b) =>
        a.collectionNo.localeCompare(b.collectionNo, "zh-CN"),
      );
      group.years = [...new Set(group.records.map((record) => record.year))]
        .filter(Boolean)
        .sort();
    }
    return groupList.sort((a, b) => {
      const cityCompare = a.city.localeCompare(b.city, "zh-CN");
      if (cityCompare) return cityCompare;
      return a.location.localeCompare(b.location, "zh-CN");
    });
  }

  function updateOverviewZoneStyles(selectedZoneId = state.zoneId) {
    for (const [zoneId, layer] of overviewZoneById) {
      const sand = layer.feature.properties.category === "沙地";
      const selected = selectedZoneId === zoneId;
      layer.setStyle({
        color: sand ? "#6d5a11" : "#8c3f28",
        weight: selected ? 2.4 : 0.8,
        opacity: selected ? 1 : 0,
        dashArray: null,
        fillColor: sand ? "#e6c33f" : "#da7653",
        fillOpacity: selected ? 0.06 : 0,
      });
    }
  }

  function renderOverviewMap() {
    overviewPointLayer.clearLayers();
    const groups = buildLocationGroups(records);
    for (const group of groups) {
      L.circleMarker([group.lat, group.lon], {
        radius: group.zoneId ? 2.25 : 1.65,
        color: "#fff",
        weight: 0.45,
        opacity: 0.9,
        fillColor: group.zoneId ? "#244f46" : "#5f746a",
        fillOpacity: 0.9,
        interactive: false,
      }).addTo(overviewPointLayer);
    }

    for (const feature of bundle.zones.features) {
      const point = feature.properties.labelPoint;
      const count = bundle.zoneStats.find(
        (zone) => zone.id === feature.properties.id,
      )?.count;
      if (!point) continue;
      const label = create("span", "overview-zone-label");
      label.append(create("span", "", feature.properties.name.replace(/沙漠|沙地/g, "")));
      label.append(create("b", "", String(count ?? 0)));
      L.marker([point[1], point[0]], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "",
          html: label.outerHTML,
          iconSize: [68, 15],
          iconAnchor: [34, 7],
        }),
      }).addTo(overviewPointLayer);
    }
    updateOverviewZoneStyles();
    renderOverviewSummary();
  }

  function renderOverviewSummary() {
    elements.overviewZoneSummary.replaceChildren();
    for (const zone of bundle.zoneStats) {
      const button = create(
        "button",
        `overview-summary-row ${
          zone.category === "荒漠" ? "desert" : "sand"
        }${state.zoneId === zone.id ? " active" : ""}`,
      );
      button.type = "button";
      button.append(create("i"));
      button.append(
        create(
          "span",
          "",
          `${zone.name}${zone.approxBoundary ? "（2020）" : ""}`,
        ),
      );
      button.append(create("b", "", String(zone.count)));
      button.addEventListener("click", () => {
        setZoneFilter(state.zoneId === zone.id ? "" : zone.id);
      });
      elements.overviewZoneSummary.append(button);
    }
    const outside = create(
      "button",
      `overview-summary-row${
        state.zoneId === "__outside__" ? " active" : ""
      }`,
    );
    outside.type = "button";
    outside.append(create("i"));
    outside.append(create("span", "", "八大区域范围外"));
    outside.append(
      create("b", "", String(meta.zoneUnassignedCount)),
    );
    outside.addEventListener("click", () => {
      setZoneFilter(
        state.zoneId === "__outside__" ? "" : "__outside__",
      );
    });
    elements.overviewZoneSummary.append(outside);
  }

  function selectOverviewLocation(group) {
    overviewSelectionLayer.clearLayers();
    const point = [group.lat, group.lon];
    updateOverviewZoneStyles(group.zoneId);
    L.circleMarker(point, {
      radius: 7,
      color: "#8f3522",
      weight: 2,
      opacity: 1,
      fillColor: "#c65336",
      fillOpacity: 0.28,
      interactive: false,
    }).addTo(overviewSelectionLayer);
    L.circleMarker(point, {
      radius: 2.7,
      color: "#fff",
      weight: 0.7,
      fillColor: "#c65336",
      fillOpacity: 1,
      interactive: false,
    }).addTo(overviewSelectionLayer);

    const zone = bundle.zones.features.find(
      (feature) => feature.properties.id === group.zoneId,
    );
    if (zone?.properties?.labelPoint) {
      const zonePoint = [
        zone.properties.labelPoint[1],
        zone.properties.labelPoint[0],
      ];
      L.polyline([point, zonePoint], {
        color: "#8f3522",
        weight: 1.2,
        opacity: 0.72,
        dashArray: "3 4",
        interactive: false,
      }).addTo(overviewSelectionLayer);
      L.circleMarker(zonePoint, {
        radius: 4,
        color: "#8f3522",
        weight: 1.2,
        opacity: 1,
        fillColor: "#fff",
        fillOpacity: 0.85,
        interactive: false,
      }).addTo(overviewSelectionLayer);
    }

    elements.overviewSelection.replaceChildren();
    elements.overviewSelection.append(
      create("strong", "", group.location),
      document.createTextNode(
        group.zoneName
          ? `关联区域：${group.zoneName}${
              group.zoneMatch ? ` · ${group.zoneMatch}` : ""
            }。`
          : "关联区域：位于四大沙地、四大荒漠范围外。",
      ),
    );
  }

  function selectOverviewZone(zoneId) {
    overviewSelectionLayer.clearLayers();
    updateOverviewZoneStyles(zoneId);
    if (!zoneId || zoneId === "__outside__") {
      elements.overviewSelection.textContent =
        "当前视图显示八大区域范围外的采集地点。";
      return;
    }
    const zone = bundle.zones.features.find(
      (feature) => feature.properties.id === zoneId,
    );
    if (!zone) return;
    const stats = bundle.zoneStats.find((item) => item.id === zoneId);
    elements.overviewSelection.replaceChildren(
      create("strong", "", zone.properties.name),
      document.createTextNode(
        `${zone.properties.category}范围 · ${stats?.count ?? 0} 条记录 · ${
          stats?.locationCount ?? 0
        } 个地点${zone.properties.approxBoundary ? " · 2020分类栅格" : ""}${
          stats?.note ? ` · ${stats.note}` : ""
        }`,
      ),
    );
  }

  function sitePinIcon(group) {
    const count = group.records.length;
    const size = Math.min(17, 11 + Math.round(Math.sqrt(count) * 0.85));
    const variant = group.exact ? "exact" : "approx";
    const badge =
      count > 1
        ? `<span class="site-pin-count">${count}</span>`
        : "";
    return L.divIcon({
      className: "",
      html:
        `<span class="site-pin ${variant}" style="--pin-size:${size}px">` +
        `<span class="site-pin-head"><b>!</b>${badge}</span>` +
        `<span class="site-pin-tip"></span>` +
        `</span>`,
      iconSize: [size + 4, size + 8],
      iconAnchor: [(size + 4) / 2, size + 7],
      popupAnchor: [0, -size - 5],
      tooltipAnchor: [0, -size - 2],
    });
  }

  function popupContent(group) {
    const root = create("div");
    root.append(
      create(
        "div",
        "popup-kicker",
        group.mixed
          ? "混合坐标地点"
          : group.exact
            ? "原始坐标地点"
            : "旗县近似地点",
      ),
    );
    root.append(create("div", "popup-title", group.location));
    root.append(
      create(
        "div",
        "popup-place",
        `${group.city} · ${group.county} · ${group.records.length} 条`,
      ),
    );
    root.append(
      create(
        "div",
        "popup-zone",
        group.zoneName
          ? `区域：${group.zoneName}${
              group.zoneMatch ? `（${group.zoneMatch}）` : ""
            }`
          : "区域：八大沙地/荒漠范围外",
      ),
    );
    root.append(
      create(
        "div",
        "popup-coordinate",
        coordinateText(group.lon, group.lat, !group.exact),
      ),
    );
    root.append(
      create(
        "div",
        "popup-numbers",
        `采集号：${joinNumbers(group.records)}`,
      ),
    );
    return root;
  }

  function renderMarkers() {
    markerLayer.clearLayers();
    connectorLayer.clearLayers();
    markerByGroupKey.clear();
    const visible = getFilteredRecords();
    const groups = buildLocationGroups(visible);

    for (const group of groups) {
      if (group.offsetFromBase) {
        L.polyline(
          [
            [group.lat, group.lon],
            [group.displayLat, group.displayLon],
          ],
          {
            color: "#a9823f",
            weight: 0.75,
            opacity: 0.52,
            dashArray: "2 4",
            interactive: false,
          },
        ).addTo(connectorLayer);
      }

      const marker = L.marker(
        [group.displayLat, group.displayLon],
        {
          pane: "markerPane",
          icon: sitePinIcon(group),
          keyboard: true,
          riseOnHover: true,
          title: `${group.location} · ${group.records.length} 条`,
          bubblingMouseEvents: false,
        },
      );
      marker.bindTooltip(
        `${group.location} · ${group.records.length} 条`,
        {
          className: "site-tooltip",
          direction: "top",
          offset: [0, -5],
          opacity: 1,
        },
      );
      marker.bindPopup(popupContent(group), {
        maxWidth: 280,
        autoPanPadding: [26, 26],
      });
      marker.on("click", () => {
        state.selectedGroupKey = group.key;
        renderDetail(group);
        selectOverviewLocation(group);
      });
      marker.addTo(markerLayer);
      markerByGroupKey.set(group.key, { marker, group });
    }
    return groups;
  }

  function renderYearFilter() {
    elements.yearFilter.replaceChildren();
    const allButton = create("button", "year-chip active");
    allButton.type = "button";
    allButton.dataset.year = "all";
    allButton.append(document.createTextNode("全部"));
    allButton.append(create("span", "", String(records.length)));
    elements.yearFilter.append(allButton);

    for (const year of meta.years) {
      const count = records.filter((record) => record.year === year).length;
      const button = create("button", "year-chip");
      button.type = "button";
      button.dataset.year = year;
      button.append(document.createTextNode(year));
      button.append(create("span", "", String(count)));
      elements.yearFilter.append(button);
    }
  }

  function renderCityRanking() {
    const source = getFilteredRecords({ ignoreCity: true });
    const max = Math.max(
      1,
      ...bundle.cityStats.map((city) => cityCount(city.code, source)),
    );
    elements.cityRanking.replaceChildren();

    bundle.cityStats.forEach((city, index) => {
      const count = cityCount(city.code, source);
      if (count === 0) return;
      const button = create(
        "button",
        `city-row${state.cityCode === city.code ? " active" : ""}`,
      );
      button.type = "button";
      button.dataset.cityCode = city.code;
      button.append(create("span", "city-rank", String(index + 1)));

      const metaNode = create("span", "city-meta");
      const line = create("span", "city-name-line");
      line.append(create("span", "", city.name));
      line.append(create("strong", "", String(count)));
      const bar = create("span", "city-bar");
      const fill = create("i");
      fill.style.width = `${Math.max(4, (count / max) * 100)}%`;
      bar.append(fill);
      metaNode.append(line, bar);
      button.append(metaNode);
      button.append(
        create(
          "span",
          "city-count",
          `${Math.round((count / Math.max(1, source.length)) * 100)}%`,
        ),
      );
      button.addEventListener("click", () => {
        setCityFilter(state.cityCode === city.code ? "" : city.code);
      });
      elements.cityRanking.append(button);
    });

    elements.clearCityFilter.hidden = !state.cityCode;
  }

  function renderZoneRanking() {
    const source = getFilteredRecords({ ignoreZone: true });
    const max = Math.max(
      1,
      ...bundle.zoneStats.map(
        (zone) =>
          source.filter((record) => record.zoneId === zone.id).length,
      ),
    );
    elements.zoneRanking.replaceChildren();

    for (const zone of bundle.zoneStats) {
      const recordsInZone = source.filter(
        (record) => record.zoneId === zone.id,
      );
      const locationCount = new Set(
        recordsInZone.map(
          (record) =>
            `${record.cityCode}|${record.countyCode}|${
              record.location || record.labelLocation
            }`,
        ),
      ).size;
      const button = create(
        "button",
        `zone-row${state.zoneId === zone.id ? " active" : ""}`,
      );
      button.type = "button";
      button.dataset.zoneId = zone.id;

      const top = create("span", "zone-topline");
      top.append(
        create(
          "span",
          `zone-badge ${zone.category === "沙地" ? "sand" : "desert"}`,
          zone.category,
        ),
      );
      top.append(create("span", "zone-name", zone.name));
      if (zone.approxBoundary) {
        top.append(create("span", "zone-approx", "2020"));
      }
      top.append(
        create("span", "zone-count", String(recordsInZone.length)),
      );
      button.append(top);

      const bar = create("span", "zone-bar");
      const fill = create("i");
      fill.className = zone.category === "沙地" ? "sand" : "desert";
      fill.style.width = `${Math.max(
        recordsInZone.length ? 3 : 0,
        (recordsInZone.length / max) * 100,
      )}%`;
      bar.append(fill);
      button.append(bar);
      button.append(
        create(
          "span",
          "zone-meta",
          `${locationCount} 个地点 · 精确坐标 ${
            recordsInZone.filter(isExact).length
          } 条`,
        ),
      );
      button.addEventListener("click", () => {
        setZoneFilter(state.zoneId === zone.id ? "" : zone.id);
      });
      elements.zoneRanking.append(button);
    }

    const outsideCount = source.filter((record) => !record.zoneId).length;
    const outsideButton = create(
      "button",
      `zone-row outside${state.zoneId === "__outside__" ? " active" : ""}`,
    );
    outsideButton.type = "button";
    const outsideTop = create("span", "zone-topline");
    outsideTop.append(create("span", "zone-name", "八大区域范围外"));
    outsideTop.append(create("span", "zone-count", String(outsideCount)));
    outsideButton.append(outsideTop);
    outsideButton.append(
      create("span", "zone-meta", "未落入四大沙地或四大荒漠范围"),
    );
    outsideButton.addEventListener("click", () => {
      setZoneFilter(
        state.zoneId === "__outside__" ? "" : "__outside__",
      );
    });
    elements.zoneRanking.append(outsideButton);
    elements.clearZoneFilter.hidden = !state.zoneId;
  }

  function renderLocationIndex(groups) {
    elements.locationIndex.replaceChildren();
    elements.indexCount.textContent = String(groups.length);
    elements.indexSummary.textContent =
      `${groups.length} 个地点 · ${groups.reduce((sum, group) => sum + group.records.length, 0)} 个采集号`;

    if (groups.length === 0) {
      elements.locationIndex.append(
        create("div", "index-empty", "没有符合当前筛选条件的地点"),
      );
      return;
    }

    for (const group of groups) {
      const button = create("button", "location-row");
      button.type = "button";
      button.dataset.groupKey = group.key;
      const top = create("span", "location-topline");
      top.append(create("span", "location-name", group.location));
      top.append(create("span", "location-count", `${group.records.length} 条`));
      button.append(top);
      button.append(
        create(
          "span",
          "location-place",
          `${group.city} · ${group.county} · ${
            group.mixed
              ? "部分坐标近似"
              : group.exact
                ? "原始坐标"
                : "旗县近似"
          }`,
        ),
      );
      button.append(
        create(
          "span",
          "location-coordinate",
          coordinateText(group.lon, group.lat, !group.exact),
        ),
      );
      button.append(
        create(
          "span",
          "location-zone",
          group.zoneName
            ? `区域：${group.zoneName}`
            : "区域：范围外",
        ),
      );
      button.append(
        create("span", "location-numbers", joinNumbers(group.records)),
      );
      button.addEventListener("click", () => {
        focusGroup(group);
      });
      elements.locationIndex.append(button);
    }
  }

  function renderMetrics(groups) {
    const visible = getFilteredRecords();
    const exact = visible.filter(isExact).length;
    const approx = visible.length - exact;
    elements.visibleCount.textContent = formatNumber(visible.length);
    elements.visibleExactCount.textContent = formatNumber(exact);
    elements.visibleApproxCount.textContent = formatNumber(approx);
    elements.visibleLocationCount.textContent = formatNumber(groups.length);
    elements.mapSummaryText.textContent =
      `${formatNumber(visible.length)} 条记录 · ${formatNumber(groups.length)} 个地点`;
    elements.figureRecordCount.textContent = formatNumber(visible.length);
    elements.figureLocationCount.textContent = formatNumber(groups.length);
    elements.captionRecordCount.textContent = formatNumber(visible.length);
    elements.captionApproxCount.textContent = formatNumber(approx);
    elements.captionZoneAssignedCount.textContent = formatNumber(
      visible.filter((record) => record.zoneId).length,
    );
  }

  function detailSummaryChip(label, className = "") {
    return create("span", className, label);
  }

  function renderDetail(group) {
    elements.recordPanel.hidden = false;
    elements.detailKicker.textContent = group.mixed
      ? "混合坐标地点"
      : group.exact
        ? "原始坐标地点"
        : "旗县近似地点";
    elements.detailTitle.textContent = group.location;
    const rawCounty =
      group.countyRaw && group.countyRaw !== group.county
        ? `（原表：${group.countyRaw}）`
        : "";
    elements.detailSubtitle.textContent =
      `${group.city} · ${group.county}${rawCounty}`;

    elements.detailSummary.replaceChildren(
      detailSummaryChip(`${group.records.length} 条记录`),
      ...(group.exactCount
        ? [detailSummaryChip(`${group.exactCount} 条原始坐标`, "exact")]
        : []),
      ...(group.approxCount
        ? [detailSummaryChip(`${group.approxCount} 条旗县近似`, "approx")]
        : []),
      ...group.years.map((year) => detailSummaryChip(year)),
    );
    if (group.zoneName) {
      elements.detailSummary.append(
        detailSummaryChip(
          `${group.zoneName}${
            group.zoneMatch ? ` · ${group.zoneMatch}` : ""
          }`,
          "zone",
        ),
      );
    }

    elements.detailNumbers.replaceChildren(
      create("span", "detail-numbers-label", "地点经纬度"),
      create(
        "span",
        "detail-coordinate-value",
        coordinateText(group.lon, group.lat, !group.exact),
      ),
      create(
        "span",
        "detail-numbers-label detail-numbers-spacer",
        "本地点全部采集号",
      ),
      create("span", "detail-number-list", joinNumbers(group.records)),
    );

    const nodes = [];
    for (const record of group.records) {
      const item = create("article", "record-item");
      const top = create("div", "record-item-top");
      top.append(create("strong", "", record.collectionNo));
      top.append(create("span", "", record.date));
      item.append(top);

      const metaLine = create("div", "record-meta");
      metaLine.append(
        create("span", "record-coordinate", recordCoordinateText(record)),
      );
      if (record.method) metaLine.append(create("span", "", record.method));
      if (record.altitude) metaLine.append(create("span", "", record.altitude));
      if (record.collector) metaLine.append(create("span", "", record.collector));
      if (metaLine.childElementCount) item.append(metaLine);
      if (record.habitat) {
        item.append(create("p", "record-habitat", record.habitat));
      }
      nodes.push(item);
    }
    elements.detailRecords.replaceChildren(...nodes);

    const note = group.records.find((record) => record.coordinateNote)
      ?.coordinateNote;
    if (note) {
      elements.detailRecords.append(create("p", "detail-note", note));
    }
    elements.recordPanel.scrollTop = 0;
    document.querySelector(".record-panel-content").scrollTop = 0;
  }

  function focusGroup(group) {
    const target = markerByGroupKey.get(group.key);
    if (!target) return;
    state.selectedGroupKey = group.key;
    renderDetail(group);
    selectOverviewLocation(group);
    const targetZoom =
      group.countyCode === group.cityCode ? 7 : Math.max(map.getZoom(), 9);
    map.flyTo([group.displayLat, group.displayLon], targetZoom, {
      duration: 0.7,
    });
    window.setTimeout(() => {
      target.marker.openPopup();
      target.marker.getElement()?.focus?.();
    }, 760);
  }

  function setCityFilter(code) {
    state.cityCode = code;
    const selected = bundle.cityStats.find((city) => city.code === code);
    if (selected) {
      const layer = cityLayerByCode.get(code);
      if (layer) map.flyToBounds(layer.getBounds(), { padding: [28, 28], duration: 0.6 });
    } else {
      map.flyToBounds(provinceBounds, { padding: [25, 25], duration: 0.6 });
    }
    refresh();
  }

  function setZoneFilter(zoneId) {
    state.zoneId = zoneId;
    selectOverviewZone(zoneId);
    const layer =
      zoneId && zoneId !== "__outside__"
        ? zoneLayerById.get(zoneId)
        : null;
    if (layer) {
      map.flyToBounds(layer.getBounds(), {
        padding: [32, 32],
        duration: 0.6,
      });
    } else {
      map.flyToBounds(provinceBounds, {
        padding: [25, 25],
        duration: 0.6,
      });
    }
    refresh();
  }

  function setTab(tab) {
    state.activeTab = tab;
    for (const button of elements.tabs) {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    }
    elements.overviewPanel.hidden = tab !== "overview";
    elements.indexPanel.hidden = tab !== "index";
    elements.zonesPanel.hidden = tab !== "zones";
  }

  function refresh() {
    const groups = renderMarkers();
    updateCityStyles();
    updateZoneStyles();
    renderCityLabels();
    renderZoneLabels();
    renderCityRanking();
    renderZoneRanking();
    renderOverviewSummary();
    renderLocationIndex(groups);
    renderMetrics(groups);
    elements.clearSearch.hidden = !state.query;

    for (const button of elements.statusFilter.querySelectorAll("button")) {
      button.classList.toggle("active", button.dataset.status === state.status);
    }
    for (const button of elements.yearFilter.querySelectorAll("button")) {
      button.classList.toggle("active", button.dataset.year === state.year);
    }

    if (state.selectedGroupKey) {
      const current = markerByGroupKey.get(state.selectedGroupKey);
      if (current) {
        renderDetail(current.group);
      } else {
        state.selectedGroupKey = "";
        elements.recordPanel.hidden = true;
        overviewSelectionLayer.clearLayers();
        updateOverviewZoneStyles();
        elements.overviewSelection.textContent =
          "点击左侧点位，查看其所属区域与空间位置";
      }
    }
  }

  elements.search.addEventListener("input", (event) => {
    state.query = event.target.value.trim();
    refresh();
  });
  elements.clearSearch.addEventListener("click", () => {
    elements.search.value = "";
    state.query = "";
    elements.search.focus();
    refresh();
  });

  elements.statusFilter.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    state.status = button.dataset.status;
    refresh();
  });

  elements.yearFilter.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-year]");
    if (!button) return;
    state.year = button.dataset.year;
    refresh();
  });

  elements.basemapFilter.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-basemap]");
    if (!button) return;
    setBasemap(button.dataset.basemap);
  });

  elements.clearCityFilter.addEventListener("click", () => {
    setCityFilter("");
  });
  elements.clearZoneFilter.addEventListener("click", () => {
    setZoneFilter("");
  });

  elements.toggleSidebar.addEventListener("click", () => {
    setSidebarOpen(!state.sidebarOpen);
  });
  elements.closeSidebar.addEventListener("click", () => {
    setSidebarOpen(false);
  });
  elements.academicMode.addEventListener("click", () => {
    setAcademicMode(true);
  });
  elements.openStandardMap.addEventListener("click", () => {
    elements.standardMapModal.hidden = false;
    elements.closeStandardMap.focus();
  });
  elements.closeStandardMap.addEventListener("click", () => {
    elements.standardMapModal.hidden = true;
    elements.openStandardMap.focus();
  });
  elements.standardMapModal.addEventListener("click", (event) => {
    if (event.target === elements.standardMapModal) {
      elements.standardMapModal.hidden = true;
      elements.openStandardMap.focus();
    }
  });
  elements.exitAcademic.addEventListener("click", () => {
    setAcademicMode(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.standardMapModal.hidden) {
      elements.standardMapModal.hidden = true;
      elements.openStandardMap.focus();
      return;
    }
    if (event.key === "Escape" && state.academic && !state.exportMode) {
      setAcademicMode(false);
    }
  });

  for (const tab of elements.tabs) {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
  }

  elements.fitMap.addEventListener("click", () => {
    map.flyToBounds(provinceBounds, { padding: [25, 25], duration: 0.6 });
  });

  elements.toggleLabels.addEventListener("click", () => {
    state.labelsVisible = !state.labelsVisible;
    elements.toggleLabels.classList.toggle("active", state.labelsVisible);
    elements.toggleLabels.setAttribute(
      "aria-pressed",
      String(state.labelsVisible),
    );
    if (state.labelsVisible) {
      labelLayer.addTo(map);
    } else {
      map.removeLayer(labelLayer);
    }
  });

  elements.closeRecordPanel.addEventListener("click", () => {
    elements.recordPanel.hidden = true;
    state.selectedGroupKey = "";
    map.closePopup();
  });

  elements.headerRecordCount.textContent = formatNumber(meta.recordCount);
  elements.headerLocationCount.textContent = formatNumber(meta.locationCount);
  elements.headerCityCount.textContent = formatNumber(meta.cityCount);
  elements.zoneCount.textContent = String(bundle.zoneStats.length);
  elements.brandPeriod.textContent =
    meta.years.length > 1
      ? `${meta.years[0]}–${meta.years.at(-1)}`
      : String(meta.years[0] ?? "");
  elements.sourceNote.textContent =
    `数据来源：${meta.sources?.length ?? 1} 份年度数据库 · ${formatNumber(meta.recordCount)} 条内蒙古记录（按采集号去重）`;

  renderYearFilter();
  renderOverviewMap();
  setBasemap(state.basemap);
  setSidebarOpen(false);
  setAcademicMode(state.academic);
  if (!state.labelsVisible) {
    map.removeLayer(labelLayer);
    elements.toggleLabels.classList.remove("active");
    elements.toggleLabels.setAttribute("aria-pressed", "false");
  }
  refresh();
  window.lucide?.createIcons({
    attrs: { "stroke-width": 1.9, "aria-hidden": "true" },
  });
  window.setTimeout(() => map.invalidateSize(), 50);
  window.setTimeout(() => {
    overviewMap.invalidateSize();
    overviewMap.fitBounds(provinceBounds, { padding: [8, 8] });
  }, 50);
})();
