"use strict";

const STORAGE_KEY = "specimen-locator-state-v2";
const EDIT_TOKEN_KEY = "diptera-collection-edit-token";
const A4_STORAGE_KEY = "diptera-a4-layout-v1";

const GROUP_META = {
  CAL: {
    short: "CAL",
    name: "有瓣",
    fullName: "有瓣蝇类",
    latin: "Calyptratae",
    family: "",
    familyLatin: "",
  },
  PHO: {
    short: "PHO",
    name: "蚤蝇",
    fullName: "蚤蝇科",
    latin: "Phoridae",
    family: "蚤蝇科",
    familyLatin: "Phoridae",
  },
  ULI: {
    short: "SEP",
    name: "鼓翅蝇",
    fullName: "鼓翅蝇类",
    latin: "Sepsidae",
    family: "鼓翅蝇科",
    familyLatin: "Sepsidae",
  },
};

const FAMILY_GROUPS = [
  {
    label: "蝇总科",
    families: [
      ["蝇科", "Muscidae"],
      ["花蝇科", "Anthomyiidae"],
      ["厕蝇科", "Fanniidae"],
      ["粪蝇科", "Scathophagidae"],
    ],
  },
  {
    label: "狂蝇总科",
    families: [
      ["丽蝇科", "Calliphoridae"],
      ["麻蝇科", "Sarcophagidae"],
      ["寄蝇科", "Tachinidae"],
      ["短角寄蝇科", "Rhinophoridae"],
      ["狂蝇科", "Oestridae"],
    ],
  },
  {
    label: "虱蝇总科",
    families: [
      ["虱蝇科", "Hippoboscidae"],
      ["蛛蝇科", "Nycteribiidae"],
      ["蝠蝇科", "Streblidae"],
    ],
  },
];

const FAMILY_INDEX = new Map(
  [
    ...FAMILY_GROUPS.flatMap((group) =>
      group.families.map(([name, latin]) => [name, latin]),
    ),
    ["蚤蝇科", "Phoridae"],
    ["鼓翅蝇科", "Sepsidae"],
    ["斑蝇科", "Ulidiidae"],
  ],
);

const FAMILY_CODE_BY_LATIN = {
  Muscidae: "MUSC",
  Anthomyiidae: "ANTH",
  Fanniidae: "FANN",
  Scathophagidae: "SCAT",
  Calliphoridae: "CALL",
  Sarcophagidae: "SARC",
  Tachinidae: "TACH",
  Rhinophoridae: "RHIN",
  Oestridae: "OEST",
  Hypodermatidae: "HYPO",
  Gasterophilidae: "GAST",
  Hippoboscidae: "HIPP",
  Nycteribiidae: "NYCT",
  Streblidae: "STRE",
  Phoridae: "PHO",
  Sepsidae: "SEP",
  Ulidiidae: "ULI",
  Pallopteridae: "PAL",
};

const FAMILY_CODE_BY_CN = {
  蝇科: "MUSC",
  花蝇科: "ANTH",
  厕蝇科: "FANN",
  粪蝇科: "SCAT",
  丽蝇科: "CALL",
  麻蝇科: "SARC",
  寄蝇科: "TACH",
  短角寄蝇科: "RHIN",
  狂蝇科: "OEST",
  皮蝇科: "HYPO",
  胃蝇科: "GAST",
  虱蝇科: "HIPP",
  蛛蝇科: "NYCT",
  蝠蝇科: "STRE",
  蚤蝇科: "PHO",
  鼓翅蝇科: "SEP",
  斑蝇科: "ULI",
};

const VIEW_META = {
  dashboard: {
    title: "总览",
    subtitle: "原瓶、分瓶与存放位置",
  },
  originals: {
    title: "原瓶库",
    subtitle: "原始采集瓶底账",
  },
  bottles: {
    title: "分瓶库",
    subtitle: "挑拣后的固定瓶号与鉴定",
  },
  storage: {
    title: "存放位置",
    subtitle: "按柜、层和盒查看",
  },
  labels: {
    title: "两签打印",
    subtitle: "2.5 × 0.8 cm 采集签与定位签",
  },
};

const STATUS_CLASS = {
  待鉴定: "pending",
  暂定: "provisional",
  待复核: "review",
  已确认: "verified",
};

const appState = {
  originalBottles: [],
  records: [],
  activity: [],
  auditLog: [],
  meta: {},
};

let currentView = "dashboard";
let activeModule = "specimen";
let filters = {
  q: "",
  group: "",
  family: "",
  status: "",
  cabinet: "",
};
let bottlePeriod = "today";
let originalFilters = {
  q: "",
  year: "",
  status: "",
  preservation: "",
  province: "",
};
let auditFilters = {
  q: "",
};
let activeRecordId = null;
let activeOriginalId = null;
let selectedForPrint = new Set();
let labelPreviewId = null;
let labelQueueFilter = "";
let labelSourceFilter = "";
let collapsedCabinets = new Set();
let apiConnected = false;
let editToken = "";
let backendMode = "local";
let supabaseClient = null;
let supabaseUser = null;
let supabaseStateId = "main";
let pendingAuthAction = "";
let a4Items = [];
let activeA4ItemId = null;
let a4Columns = 7;
let a4Zoom = 1.2;
let a4HorizontalDragState = null;
let a4LastWheelZoomAt = 0;
let a4UndoStack = [];
let a4EditingItemId = null;
const A4_UNDO_LIMIT = 50;
let saveChain = Promise.resolve();
let toastTimer = null;
let auditBaseline = { original: new Map(), record: new Map() };
let pendingAuditMessage = "";
let taxonomyCatalog = null;
let taxonomyLoadPromise = null;
const taxonomyIndex = {
  familiesByGroup: new Map(),
  familyByLatin: new Map(),
  familyByChinese: new Map(),
  generaByFamily: new Map(),
  generaByGroup: new Map(),
  speciesByGenus: new Map(),
  speciesByLatin: new Map(),
  speciesByChinese: new Map(),
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function withTimeout(promise, timeoutMs, message) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer));
}

document.addEventListener("DOMContentLoaded", init);

async function init() {
  editToken = localStorage.getItem(EDIT_TOKEN_KEY) || "";
  loadA4Layout();
  bindModuleSwitcher();
  await initializeBackend();
  bindEvents();
  buildStaticFamilyControls();
  const hashView = location.hash.replace("#", "");
  if (backendMode === "supabase") {
    loadCachedState();
    setView(VIEW_META[hashView] ? hashView : "dashboard", false);
    renderAll();
    renderIcons();
    document.documentElement.dataset.appReady = "true";
    setConnection("connected", "正在同步云端数据");
    scheduleTaxonomyCatalogLoad();
    loadSupabaseState().finally(() => {
      renderAll();
      renderIcons();
    });
    return;
  }
  await loadState();
  setView(VIEW_META[hashView] ? hashView : "dashboard", false);
  renderAll();
  renderIcons();
  document.documentElement.dataset.appReady = "true";
  scheduleTaxonomyCatalogLoad();
}

function bindModuleSwitcher() {
  $$(".module-tab[data-module]").forEach((button) => {
    button.addEventListener("click", () => {
      setModule(button.dataset.module);
    });
  });
  const frame = $("#innerMongoliaMapFrame");
  if (frame) {
    frame.addEventListener("load", () => {
      const loading = $("#mapModuleLoading");
      if (loading) loading.hidden = true;
    });
  }
  const requested = new URLSearchParams(location.search).get("module");
  setModule(requested === "map" ? "map" : "specimen", false);
}

function setModule(module, updateUrl = true) {
  const next = module === "map" ? "map" : "specimen";
  activeModule = next;
  const specimen = $("#specimenModule");
  const map = $("#mapModule");
  if (specimen) specimen.hidden = next === "map";
  if (map) map.hidden = next !== "map";
  $$(".module-tab[data-module]").forEach((button) => {
    const active = button.dataset.module === next;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const context = $("#moduleContext");
  if (context) {
    context.textContent =
      next === "map"
        ? "内蒙古昆虫采集记录空间分布"
        : "标本管理、两签打印与存放位置";
  }
  if (next === "map") {
    const frame = $("#innerMongoliaMapFrame");
    const loading = $("#mapModuleLoading");
    if (frame && !frame.getAttribute("src")) {
      if (loading) loading.hidden = false;
      frame.src = frame.dataset.src || "./inner-mongolia-map/index.html";
    }
  } else {
    closeMobileSidebar();
  }
  if (updateUrl) {
    const url = new URL(location.href);
    if (next === "map") {
      url.searchParams.set("module", "map");
      url.hash = "";
    } else {
      url.searchParams.delete("module");
    }
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }
  renderIcons();
}

async function initializeBackend() {
  const config = window.DIPTERA_CONFIG || {};
  if (
    config.supabaseUrl &&
    config.supabaseAnonKey &&
    window.DipteraCloud?.createClient
  ) {
    backendMode = "supabase";
    supabaseStateId = config.stateId || "main";
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
    const queryParams = new URLSearchParams(location.search);
    pendingAuthAction =
      hashParams.get("type") || queryParams.get("type") || "";
    const authAccessToken = hashParams.get("access_token") || "";
    const authRefreshToken = hashParams.get("refresh_token") || "";
    const authError =
      hashParams.get("error_description") ||
      queryParams.get("error_description") ||
      hashParams.get("error_code") ||
      queryParams.get("error_code");
    supabaseClient = window.DipteraCloud.createClient(
      config.supabaseUrl,
      config.supabaseAnonKey,
      {
        auth: {
          detectSessionInUrl: false,
          persistSession: true,
          autoRefreshToken: true,
        },
      },
    );
    $("#supabaseAuthSection").hidden = false;
    $("#editTokenSettingsSection").hidden = true;
    supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") {
        pendingAuthAction = "recovery";
      }
      supabaseUser = nextSession?.user || null;
      updateSupabaseAuthUI();
      if (backendMode === "supabase" && supabaseUser) {
        setConnection("connected", "云端可编辑");
        handlePendingAuthAction();
      }
    });
    const sessionPromise =
      authAccessToken && authRefreshToken
        ? supabaseClient.auth.setSession({
            access_token: authAccessToken,
            refresh_token: authRefreshToken,
          })
        : supabaseClient.auth.getSession();
    withTimeout(sessionPromise, 15000, "登录状态读取超时，请刷新页面")
      .then(({ data: { session }, error }) => {
        if (error) throw error;
        supabaseUser = session?.user || null;
        updateSupabaseAuthUI();
        handlePendingAuthAction();
        if (authAccessToken) {
          history.replaceState(null, "", `${location.pathname}${location.search}`);
        }
        if (authError) {
          setTimeout(() => {
            showToast("邀请链接无效或已经使用，请发送新的邀请");
          }, 0);
        } else if (pendingAuthAction && !supabaseUser) {
          setTimeout(() => {
            showToast("邀请登录未完成，请重新打开邀请邮件中的链接");
          }, 0);
        }
      })
      .catch((error) => {
        console.error("读取云端登录状态失败", error);
        setTimeout(() => {
          showToast("云端登录状态读取失败，请重新加载页面");
        }, 0);
      });
  } else {
    backendMode = "local";
    $("#supabaseAuthSection").hidden = true;
    $("#editTokenSettingsSection").hidden = false;
  }
}

function bindEvents() {
  $$(".nav-item[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.view === "bottles") {
        bottlePeriod = "today";
      }
      setView(button.dataset.view);
      closeMobileSidebar();
    });
  });

  $$("[data-open-view]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.openView === "bottles") {
        bottlePeriod = "today";
      }
      setView(button.dataset.openView);
    });
  });

  $$(".bottle-period-tab[data-bottle-period]").forEach((button) => {
    button.addEventListener("click", () => {
      bottlePeriod = button.dataset.bottlePeriod;
      renderBottleTable();
    });
  });

  $("#mobileMenuButton").addEventListener("click", () => {
    document.body.classList.toggle("sidebar-open");
  });

  $("#addRecordButton").addEventListener("click", () => openRecordDialog());
  $("#closeDrawerButton").addEventListener("click", closeDrawer);
  $("#drawerScrim").addEventListener("click", () => {
    closeDrawer();
    closeMobileSidebar();
  });

  $("#globalSearch").addEventListener("input", (event) => {
    const query = event.target.value.trim();
    if (currentView === "bottles") {
      filters.q = query;
      renderBottleTable();
    } else {
      originalFilters.q = query;
      if (currentView !== "originals") {
        setView("originals");
      } else {
        renderOriginalTable();
      }
    }
  });

  $("#filterGroup").addEventListener("change", (event) => {
    filters.group = event.target.value;
    renderBottleTable();
  });
  $("#filterFamily").addEventListener("change", (event) => {
    filters.family = event.target.value;
    renderBottleTable();
  });
  $("#filterStatus").addEventListener("change", (event) => {
    filters.status = event.target.value;
    renderBottleTable();
  });
  $("#filterCabinet").addEventListener("change", (event) => {
    filters.cabinet = event.target.value;
    renderBottleTable();
  });

  $("#clearFiltersButton").addEventListener("click", clearFilters);
  $("#filterOriginalYear").addEventListener("change", (event) => {
    originalFilters.year = event.target.value;
    renderOriginalTable();
  });
  $("#filterOriginalStatus").addEventListener("change", (event) => {
    originalFilters.status = event.target.value;
    renderOriginalTable();
  });
  $("#filterOriginalPreservation").addEventListener("change", (event) => {
    originalFilters.preservation = event.target.value;
    renderOriginalTable();
  });
  $("#filterOriginalProvince").addEventListener("change", (event) => {
    originalFilters.province = event.target.value;
    renderOriginalTable();
  });
  $("#clearOriginalFiltersButton").addEventListener(
    "click",
    clearOriginalFilters,
  );
  $("#bottleTableBody").addEventListener("click", handleBottleTableClick);
  $("#bottleTableBody").addEventListener("change", handleBottleSelection);
  $("#selectAllBottles").addEventListener("change", handleSelectAll);
  $("#recentOriginalsBody").addEventListener(
    "click",
    handleOriginalLinkClick,
  );
  $("#pendingList").addEventListener("click", handleRecordLinkClick);
  $("#originalTableBody").addEventListener(
    "click",
    handleOriginalTableClick,
  );
  $("#regionDistribution").addEventListener(
    "click",
    handleRegionDistributionClick,
  );
  $("#storageGrid").addEventListener("click", handleStorageGridClick);
  $("#labelQueue").addEventListener("click", handleLabelQueueClick);
  $("#labelQueue").addEventListener("change", handleLabelQueueChange);
  $("#labelQueueSearch").addEventListener("input", (event) => {
    labelQueueFilter = event.target.value.trim();
    renderLabelQueue();
  });
  $("#labelSourceFilter").addEventListener("change", (event) => {
    labelSourceFilter = event.target.value;
    renderLabelQueue();
  });
  $("#addFilteredToQueueButton").addEventListener(
    "click",
    addFilteredToPrintQueue,
  );
  $("#clearLabelQueueButton").addEventListener("click", () => {
    selectedForPrint.clear();
    renderLabelView();
    renderBottleTable();
  });
  $("#labelCopies").addEventListener("input", updateLabelPrintSummary);

  $("#printSelectedButton").addEventListener("click", openSelectedInLabelView);
  $("#printCurrentButton").addEventListener("click", () => {
    const entity = getLabelEntity(labelPreviewId);
    if (!entity) {
      showToast("请先选择一条瓶记录");
      return;
    }
    printEntities([entity], getLabelCopies());
  });
  $("#printQueueButton").addEventListener("click", () => {
    const entities = getSelectedPrintEntities();
    if (!entities.length) {
      showToast("打印队列为空");
      return;
    }
    printEntities(entities, getLabelCopies());
  });
  $("#addCurrentToA4Button").addEventListener("click", addCurrentToA4);
  $("#addSelectedToA4Button").addEventListener(
    "click",
    addPreviewEntitiesToA4,
  );
  $("#fillA4FromQueueButton").addEventListener("click", fillA4FromQueue);
  $("#clearA4Button").addEventListener("click", clearA4Layout);
  $("#exportA4PdfButton").addEventListener("click", exportA4Pdf);
  $("#exportA4WordButton").addEventListener("click", exportA4Word);
  $("#a4Columns").addEventListener("change", (event) => {
    const nextColumns = Number(event.target.value) || 7;
    if (nextColumns === a4Columns) return;
    pushA4Undo();
    a4Columns = nextColumns;
    saveA4Layout();
    renderA4Editor();
  });
  $("#a4Zoom").addEventListener("input", (event) => {
    setA4Zoom(Number(event.target.value) / 100);
  });
  $("#undoA4Button").addEventListener("click", undoA4Change);
  $("#a4Pages").addEventListener("focusin", handleA4Focus);
  $("#a4Pages").addEventListener("focusout", handleA4FocusOut);
  $("#a4Pages").addEventListener("input", handleA4Input);
  $("#a4ItemControls").addEventListener("click", handleA4ItemAction);
  $("#a4PreviewScroll").addEventListener("wheel", handleA4PreviewWheel, {
    passive: false,
  });
  $("#a4PreviewScroll").addEventListener("scroll", updateA4HorizontalScroll);
  $("#a4HorizontalThumb").addEventListener(
    "pointerdown",
    handleA4HorizontalThumbDown,
  );
  $("#a4HorizontalTrack").addEventListener(
    "pointerdown",
    handleA4HorizontalTrackDown,
  );
  $("#a4HorizontalLeft").addEventListener("click", () => {
    scrollA4Horizontal(-1);
  });
  $("#a4HorizontalRight").addEventListener("click", () => {
    scrollA4Horizontal(1);
  });
  window.addEventListener("pointermove", handleA4HorizontalPointerMove);
  window.addEventListener("pointerup", handleA4HorizontalPointerUp);
  window.addEventListener("pointercancel", handleA4HorizontalPointerUp);
  window.addEventListener("resize", updateA4HorizontalScroll);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(updateA4HorizontalScroll).observe(
      $("#a4PreviewScroll"),
    );
  }

  $("#quickExportButton").addEventListener("click", exportJson);
  $("#exportJsonButton").addEventListener("click", exportJson);
  $("#exportCsvButton").addEventListener("click", exportCsv);
  $("#exportOriginalCsvButton").addEventListener("click", exportOriginalCsv);
  $("#exportAuditCsvButton").addEventListener("click", exportAuditCsv);
  $("#auditSearchInput").addEventListener("input", (event) => {
    auditFilters.q = event.target.value.trim();
    renderAuditLog();
  });
  $("#exportCsvSettingsButton").addEventListener("click", exportCsv);
  $("#exportOriginalCsvSettingsButton").addEventListener(
    "click",
    exportOriginalCsv,
  );
  $("#importJsonButton").addEventListener("click", () =>
    $("#jsonFileInput").click(),
  );
  $("#jsonFileInput").addEventListener("change", importJson);

  $("#openSettingsButton").addEventListener("click", openSettings);
  $("#saveEditTokenButton").addEventListener("click", saveEditToken);
  $("#clearEditTokenButton").addEventListener("click", clearEditToken);
  $("#supabaseSignInButton").addEventListener("click", supabaseSignIn);
  $("#supabaseForgotPasswordButton").addEventListener(
    "click",
    supabaseResetPassword,
  );
  $("#supabaseSetPasswordButton").addEventListener(
    "click",
    supabaseSetPassword,
  );
  $("#supabaseSignOutButton").addEventListener("click", supabaseSignOut);
  $("#clearSamplesButton").addEventListener("click", clearSamples);
  $("#clearAllButton").addEventListener("click", clearAllRecords);
  $("#expandAllCabinetsButton").addEventListener(
    "click",
    toggleAllCabinets,
  );

  $("#recordForm").addEventListener("submit", handleRecordSubmit);
  $("#originalForm").addEventListener("submit", handleOriginalSubmit);
  $("#group").addEventListener("change", handleTaxonomyGroupChange);
  $("#family").addEventListener("change", handleTaxonomyFamilyChange);
  $("#genus").addEventListener("input", handleGenusSelection);
  $("#genus").addEventListener("change", handleGenusSelection);
  $("#genusChinese").addEventListener("input", handleGenusChineseSelection);
  $("#genusChinese").addEventListener("change", handleGenusChineseSelection);
  $("#species").addEventListener("change", handleSpeciesSelection);
  [
    "#genus",
    "#subgenus",
    "#speciesGroup",
    "#species",
    "#family",
    "#subfamily",
    "#rank",
  ].forEach((selector) => {
    $(selector).addEventListener("input", updateTaxonomyPreview);
    $(selector).addEventListener("change", updateTaxonomyPreview);
  });
  ["#family", "#genus", "#genusChinese"].forEach((selector) => {
    $(selector).addEventListener("input", () => {
      $("#taxonVerified").checked = false;
    });
    $(selector).addEventListener("change", () => {
      $("#taxonVerified").checked = false;
    });
  });
  $("#generateBottleNoButton").addEventListener("click", generateBottleNo);
  $("#originalBottle").addEventListener("change", syncOriginalBottleFields);

  $$("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById(button.dataset.closeDialog);
      dialog?.close();
    });
  });

  $$("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        dialog.close();
      }
    });
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;
    if (event.key === "/" && !isTyping) {
      event.preventDefault();
      $("#globalSearch").focus();
    }
    if (event.key === "Escape") {
      closeDrawer();
      closeMobileSidebar();
    }
  });

  window.addEventListener("hashchange", () => {
    const view = location.hash.replace("#", "");
    if (VIEW_META[view]) {
      setView(view, false);
    }
  });

  window.addEventListener("afterprint", () => {
    $("#printRoot").setAttribute("aria-hidden", "true");
  });
}

function buildStaticFamilyControls() {
  populateFamilySelect("CAL", "");
}

const STATIC_GROUP_FAMILIES = {
  CAL: FAMILY_GROUPS.flatMap((group) => group.families),
  PHO: [["蚤蝇科", "Phoridae"]],
  ULI: [["鼓翅蝇科", "Sepsidae"]],
};

function updateTaxonomyCatalogStatus() {
  const status = $("#taxonomyCatalogStatus");
  if (!status) return;
  if (taxonomyCatalog) {
    const { species, genera, families } = taxonomyCatalog.counts;
    status.textContent = `最新物种名录：${species.toLocaleString("zh-CN")} 种 · ${genera} 属 · ${families} 科`;
    return;
  }
  status.textContent = taxonomyLoadPromise
    ? "正在载入最新物种名录…"
    : "最新物种名录尚未载入";
}

function indexTaxonomyCatalog(catalog) {
  taxonomyIndex.familiesByGroup = new Map();
  taxonomyIndex.familyByLatin = new Map();
  taxonomyIndex.familyByChinese = new Map();
  taxonomyIndex.generaByFamily = new Map();
  taxonomyIndex.generaByGroup = new Map();
  taxonomyIndex.speciesByGenus = new Map();
  taxonomyIndex.speciesByLatin = new Map();
  taxonomyIndex.speciesByChinese = new Map();

  Object.entries(catalog.groups || {}).forEach(([group, groupData]) => {
    const families = (groupData.families || []).map((family) => {
      const familyEntry = {
        ...family,
        group,
        groupName: groupData.name,
      };
      taxonomyIndex.familyByLatin.set(family.latin, familyEntry);
      taxonomyIndex.familyByChinese.set(family.chinese, familyEntry);
      const familyKey = `${group}:${family.latin}`;
      const genera = (family.genera || []).map((genus) => {
        const genusEntry = {
          latin: genus.latin,
          chinese: genus.chinese,
          familyLatin: family.latin,
          familyChinese: family.chinese,
          familyCode: family.code,
          group,
        };
        const genusKey = `${familyKey}:${genus.latin}`;
        const species = (genus.species || []).map((item) => {
          const entry = {
            latin: item.latin,
            epithet: item.epithet,
            chinese: item.chinese || "",
            genusLatin: genus.latin,
            genusChinese: genus.chinese,
            familyLatin: family.latin,
            familyChinese: family.chinese,
            familyCode: family.code,
            group,
            groupName: groupData.name,
          };
          const latinKey = entry.latin.toLowerCase();
          taxonomyIndex.speciesByLatin.set(latinKey, [
            ...(taxonomyIndex.speciesByLatin.get(latinKey) || []),
            entry,
          ]);
          if (entry.chinese) {
            taxonomyIndex.speciesByChinese.set(entry.chinese, [
              ...(taxonomyIndex.speciesByChinese.get(entry.chinese) || []),
              entry,
            ]);
          }
          return entry;
        });
        taxonomyIndex.speciesByGenus.set(genusKey, species);
        return { ...genusEntry, species };
      });
      taxonomyIndex.generaByFamily.set(familyKey, genera);
      taxonomyIndex.generaByGroup.set(group, [
        ...(taxonomyIndex.generaByGroup.get(group) || []),
        ...genera,
      ]);
      return { ...familyEntry, genera };
    });
    taxonomyIndex.familiesByGroup.set(group, families);
  });
  taxonomyCatalog = catalog;
}

async function ensureTaxonomyCatalog() {
  if (taxonomyCatalog) return taxonomyCatalog;
  if (taxonomyLoadPromise) return taxonomyLoadPromise;
  updateTaxonomyCatalogStatus();
  taxonomyLoadPromise = fetch("./taxonomy-catalog.json", { cache: "force-cache" })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.json();
    })
    .then((catalog) => {
      indexTaxonomyCatalog(catalog);
      updateTaxonomyCatalogStatus();
      syncTaxonomyCatalogToForm();
      if (currentView === "labels") {
        renderLabelView();
      }
      return catalog;
    })
    .catch((error) => {
      taxonomyLoadPromise = null;
      const status = $("#taxonomyCatalogStatus");
      if (status) {
        status.textContent = "物种名录加载失败，仍可手动填写分类";
      }
      console.warn("读取物种名录失败", error);
      throw error;
    });
  return taxonomyLoadPromise;
}

function scheduleTaxonomyCatalogLoad() {
  setTimeout(() => {
    ensureTaxonomyCatalog().catch(() => {});
  }, 50);
}

function getGroupFamilyEntries(group) {
  if (taxonomyCatalog) {
    return taxonomyIndex.familiesByGroup.get(group) || [];
  }
  return (STATIC_GROUP_FAMILIES[group] || []).map(([chinese, latin]) => ({
    chinese,
    latin,
    group,
  }));
}

function findFamilyEntry(group, familyChinese) {
  if (taxonomyCatalog) {
    return (
      taxonomyIndex.familyByChinese.get(familyChinese) ||
      taxonomyIndex.familyByLatin.get(familyChinese) ||
      null
    );
  }
  const found = (STATIC_GROUP_FAMILIES[group] || []).find(
    ([name, latin]) => name === familyChinese || latin === familyChinese,
  );
  return found ? { chinese: found[0], latin: found[1], group } : null;
}

function findGenusEntry(group, familyChinese, value) {
  const family = findFamilyEntry(group, familyChinese);
  if (!family) return null;
  const genera = taxonomyCatalog
    ? taxonomyIndex.generaByFamily.get(`${group}:${family.latin}`) || []
    : [];
  const query = String(value || "").trim();
  if (!query) return null;
  const lower = query.toLowerCase();
  const matches = genera.filter(
    (genus) =>
      genus.latin.toLowerCase() === lower ||
      genus.chinese === query,
  );
  return matches.length === 1 ? matches[0] : null;
}

function findGenusEntryAcrossGroup(group, preferredFamily, value) {
  if (!taxonomyCatalog) return null;
  const direct = findGenusEntry(group, preferredFamily, value);
  if (direct) return direct;
  const query = String(value || "").trim();
  if (!query) return null;
  const lower = query.toLowerCase();
  const matches = (taxonomyIndex.generaByGroup.get(group) || []).filter(
    (genus) =>
      genus.latin.toLowerCase() === lower ||
      genus.chinese === query,
  );
  return matches.length === 1 ? matches[0] : null;
}

function findSpeciesEntry(group, familyChinese, genusLatin, value) {
  if (!taxonomyCatalog) return null;
  const family = familyChinese
    ? findFamilyEntry(group, familyChinese)
    : null;
  const raw = String(value || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const currentKey =
    family && genusLatin
      ? `${group}:${family.latin}:${genusLatin}`
      : "";

  const contextFilter = (entry) =>
    entry.group === group &&
    (!family || entry.familyLatin === family.latin) &&
    (!genusLatin || entry.genusLatin === genusLatin);

  const latinMatches = taxonomyIndex.speciesByLatin.get(lower) || [];
  if (latinMatches.length) {
    const contextual = latinMatches.filter(contextFilter);
    return contextual[0] || (latinMatches.length === 1 ? latinMatches[0] : null);
  }

  const chineseMatches = taxonomyIndex.speciesByChinese.get(raw) || [];
  if (chineseMatches.length) {
    const contextual = chineseMatches.filter(contextFilter);
    return contextual[0] || (chineseMatches.length === 1 ? chineseMatches[0] : null);
  }

  if (!currentKey) return null;
  const species = taxonomyIndex.speciesByGenus.get(currentKey) || [];
  return (
    species.find((entry) => entry.epithet.toLowerCase() === lower) || null
  );
}

function populateFamilySelect(group, selectedValue) {
  const select = $("#family");
  if (!select) return;
  const selected = selectedValue ?? select.value;
  const families = getGroupFamilyEntries(group);
  const options = ['<option value="">科待定</option>'];
  families.forEach((family) => {
    options.push(
      `<option value="${escapeHtml(family.chinese)}">${escapeHtml(family.chinese)} (${escapeHtml(family.latin)})</option>`,
    );
  });

  if (
    selected &&
    !families.some(
      (family) =>
        family.chinese === selected || family.latin === selected,
    )
  ) {
    const fallbackLatin = FAMILY_INDEX.get(selected) || "";
    options.push(
      `<option value="${escapeHtml(selected)}">${escapeHtml(selected)}${fallbackLatin ? ` (${escapeHtml(fallbackLatin)})` : ""}</option>`,
    );
  }

  select.innerHTML = options.join("");
  const matched = families.find(
    (family) => family.chinese === selected || family.latin === selected,
  );
  select.value = matched?.chinese || selected || "";
  if (select.value !== (matched?.chinese || selected || "")) {
    select.value = "";
  }
  const family = findFamilyEntry(group, select.value);
  if (family) $("#familyLatin").value = family.latin;
  populateGenusOptions(select.value, $("#genus").value.trim());
  populateSpeciesOptions();
}

function populateGenusOptions(familyChinese, selectedLatin = "") {
  const latinList = $("#taxonomyGenusOptions");
  const chineseList = $("#taxonomyGenusChineseOptions");
  if (!latinList || !chineseList) return;
  const group = $("#group").value;
  const family = findFamilyEntry(group, familyChinese);
  const hasFamily = Boolean(familyChinese && family);
  const genera =
    taxonomyCatalog
      ? hasFamily
        ? taxonomyIndex.generaByFamily.get(`${group}:${family.latin}`) || []
        : taxonomyIndex.generaByGroup.get(group) || []
      : [];
  const latinLabel = (genus) =>
    hasFamily
      ? `${genus.chinese} · ${genus.latin}`
      : `${genus.latin} · ${genus.familyChinese} · ${genus.chinese}`;
  const chineseLabel = (genus) =>
    hasFamily
      ? `${genus.latin} · ${genus.chinese}`
      : `${genus.latin} · ${genus.familyChinese} · ${genus.chinese}`;
  latinList.innerHTML = genera
    .map(
      (genus) =>
        `<option value="${escapeHtml(genus.latin)}">${escapeHtml(latinLabel(genus))}</option>`,
    )
    .join("");
  chineseList.innerHTML = genera
    .map(
      (genus) =>
        `<option value="${escapeHtml(genus.chinese)}">${escapeHtml(chineseLabel(genus))}</option>`,
    )
    .join("");
  if (selectedLatin) {
    const selected = genera.find(
      (genus) =>
        genus.latin.toLowerCase() === selectedLatin.toLowerCase() ||
        genus.chinese === selectedLatin,
    );
    if (selected && !$("#genus").value) {
      $("#genus").value = selected.latin;
    }
  }
}

function familySpeciesEntries(group, familyEntry, genusLatin = "") {
  if (!taxonomyCatalog || !familyEntry) return [];
  const familyKey = `${group}:${familyEntry.latin}`;
  if (genusLatin) {
    return taxonomyIndex.speciesByGenus.get(`${familyKey}:${genusLatin}`) || [];
  }
  const genera = taxonomyIndex.generaByFamily.get(familyKey) || [];
  return genera.flatMap((genus) => genus.species || []);
}

function populateSpeciesOptions() {
  const datalist = $("#taxonomySpeciesOptions");
  if (!datalist) return;
  const group = $("#group").value;
  const familyChinese = $("#family").value;
  const genusLatin = $("#genus").value.trim();
  const family = findFamilyEntry(group, familyChinese);
  let entries = [];
  if (family && taxonomyCatalog) {
    const familyKey = `${group}:${family.latin}`;
    const genera = taxonomyIndex.generaByFamily.get(familyKey) || [];
    const genus = genera.find(
      (item) =>
        item.latin.toLowerCase() === genusLatin.toLowerCase() ||
        item.chinese === genusLatin,
    );
    entries = genus
      ? taxonomyIndex.speciesByGenus.get(`${familyKey}:${genus.latin}`) || []
      : familySpeciesEntries(group, family);
  }
  datalist.innerHTML = entries
    .map((entry) => {
      const chineseLabel = entry.chinese || "中文名未收录";
      const options = [
        `<option value="${escapeHtml(entry.latin)}">${escapeHtml(chineseLabel)} · ${escapeHtml(entry.latin)}</option>`,
      ];
      if (
        entry.chinese &&
        (taxonomyIndex.speciesByChinese.get(entry.chinese) || []).length === 1
      ) {
        options.push(
          `<option value="${escapeHtml(entry.chinese)}">${escapeHtml(entry.latin)} · ${escapeHtml(entry.chinese)}</option>`,
        );
      }
      return options.join("");
    })
    .join("");
}

function handleTaxonomyGroupChange() {
  const group = $("#group").value;
  populateFamilySelect(group, "");
  $("#familyLatin").value = "";
  $("#genus").value = "";
  $("#genusChinese").value = "";
  $("#species").value = "";
  populateGenusOptions("", "");
  populateSpeciesOptions();
  updateTaxonomyPreview();
}

function handleTaxonomyFamilyChange() {
  const group = $("#group").value;
  const family = findFamilyEntry(group, $("#family").value);
  $("#familyLatin").value = family?.latin || "";
  const genusValue = $("#genus").value.trim();
  const genus = findGenusEntry(group, $("#family").value, genusValue);
  if (genusValue && taxonomyCatalog && !genus) {
    $("#genus").value = "";
    $("#genusChinese").value = "";
    $("#species").value = "";
  } else if (genus) {
    $("#genus").value = genus.latin;
    $("#genusChinese").value = genus.chinese;
  }
  populateGenusOptions($("#family").value, $("#genus").value.trim());
  populateSpeciesOptions();
  updateTaxonomyPreview();
}

function applyTaxonomyEntry(entry) {
  if (!entry) return false;
  $("#group").value = entry.group;
  populateFamilySelect(entry.group, entry.familyChinese);
  $("#familyLatin").value = entry.familyLatin;
  $("#genus").value = entry.genusLatin;
  $("#genusChinese").value = entry.genusChinese;
  $("#species").value = entry.epithet;
  populateGenusOptions(entry.familyChinese, entry.genusLatin);
  populateSpeciesOptions();
  updateTaxonomyPreview();
  return true;
}

function applyResolvedGenus(group, genus) {
  if (group !== $("#group").value) {
    $("#group").value = genus.group;
  }
  if ($("#family").value !== genus.familyChinese) {
    populateFamilySelect(genus.group, genus.familyChinese);
  }
  $("#familyLatin").value = genus.familyLatin;
  $("#genus").value = genus.latin;
  $("#genusChinese").value = genus.chinese;
  populateGenusOptions(genus.familyChinese, genus.latin);
  populateSpeciesOptions();
  updateTaxonomyPreview();
}

function handleGenusSelection() {
  const group = $("#group").value;
  const genus = findGenusEntryAcrossGroup(
    group,
    $("#family").value,
    $("#genus").value,
  );
  if (!genus) {
    populateSpeciesOptions();
    updateTaxonomyPreview();
    return;
  }
  applyResolvedGenus(group, genus);
}

function handleGenusChineseSelection() {
  const group = $("#group").value;
  const genus = findGenusEntryAcrossGroup(
    group,
    $("#family").value,
    $("#genusChinese").value,
  );
  if (!genus) {
    updateTaxonomyPreview();
    return;
  }
  applyResolvedGenus(group, genus);
}

function handleSpeciesSelection() {
  const group = $("#group").value;
  const family = $("#family").value;
  const genus = $("#genus").value.trim();
  const entry = findSpeciesEntry(
    group,
    family,
    genus,
    $("#species").value,
  );
  if (!entry) {
    populateSpeciesOptions();
    updateTaxonomyPreview();
    return;
  }
  applyTaxonomyEntry(entry);
}

function syncTaxonomyCatalogToForm() {
  updateTaxonomyCatalogStatus();
  if (!taxonomyCatalog || !$("#recordDialog")?.open) return;
  const group = $("#group").value || "CAL";
  const family = $("#family").value;
  const genusLatin = $("#genus").value.trim();
  const genusChinese = $("#genusChinese").value.trim();
  populateFamilySelect(group, family);
  if (family) {
    const familyEntry = findFamilyEntry(group, family);
    if (familyEntry) $("#familyLatin").value = familyEntry.latin;
  }
  populateGenusOptions($("#family").value, genusLatin);
  if (genusLatin) {
    handleGenusSelection();
  } else if (genusChinese) {
    handleGenusChineseSelection();
  } else {
    populateSpeciesOptions();
    updateTaxonomyPreview();
  }
}

async function loadState() {
  if (backendMode === "supabase") {
    await loadSupabaseState();
    return;
  }
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = await response.json();
    replaceState(payload);
    apiConnected = true;
    setConnection("connected", "数据服务已连接");
    writeLocalBackup();
    return;
  } catch (error) {
    apiConnected = false;
    setConnection("offline", "仅浏览器本地");
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      replaceState(JSON.parse(raw));
      return;
    }
  } catch (error) {
    console.warn("读取本地备份失败", error);
  }

  replaceState({
    records: [],
    activity: [],
    meta: { version: 2, updatedAt: new Date().toISOString() },
  });
}

function loadCachedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      replaceState({
        originalBottles: [],
        records: [],
        activity: [],
        auditLog: [],
        meta: { version: 4, updatedAt: new Date().toISOString() },
      });
      return false;
    }
    replaceState(JSON.parse(raw));
    return true;
  } catch (error) {
    console.warn("读取本地缓存失败", error);
    replaceState({
      originalBottles: [],
      records: [],
      activity: [],
      auditLog: [],
      meta: { version: 4, updatedAt: new Date().toISOString() },
    });
    return false;
  }
}

async function loadSupabaseState() {
  try {
    const query = supabaseClient
      .from("app_state")
      .select("data")
      .eq("id", supabaseStateId)
      .maybeSingle();
    const { data, error } = await withTimeout(
      query,
      20000,
      "云端数据读取超时",
    );
    if (error) throw error;
    replaceState(
      data?.data || {
        records: [],
        originalBottles: [],
        activity: [],
        auditLog: [],
        meta: {
          version: 4,
          name: "沈阳大学生命科学与工程学院双翅目标本库",
          updatedAt: new Date().toISOString(),
        },
      },
    );
    apiConnected = true;
    setConnection(
      "connected",
      supabaseUser ? "云端可编辑" : "云端只读",
    );
    writeLocalBackup();
  } catch (error) {
    console.error("读取 Supabase 数据失败", error);
    apiConnected = false;
    setConnection("offline", "云端读取失败");
    showToast(`云端读取失败：${error.message}`);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) replaceState(JSON.parse(raw));
  }
}

function replaceState(nextState) {
  appState.originalBottles = Array.isArray(nextState?.originalBottles)
    ? nextState.originalBottles
    : [];
  appState.records = Array.isArray(nextState?.records)
    ? nextState.records
    : [];
  appState.activity = Array.isArray(nextState?.activity)
    ? nextState.activity
    : [];
  appState.auditLog = Array.isArray(nextState?.auditLog)
    ? nextState.auditLog
    : [];
  appState.meta = nextState?.meta && typeof nextState.meta === "object"
    ? nextState.meta
    : {};
  captureAuditBaseline();
  pruneSelections();
}

function persistState(message = "") {
  if (backendMode !== "supabase" || supabaseUser) {
    const actionMessage = message || pendingAuditMessage;
    pendingAuditMessage = "";
    const auditEntries = buildAuditEntries(actionMessage);
    if (auditEntries.length) {
      appState.auditLog = [
        ...auditEntries,
        ...(appState.auditLog || []),
      ].slice(0, 1200);
      renderAuditLog();
    }
    captureAuditBaseline();
  }
  appState.meta.updatedAt = new Date().toISOString();
  writeLocalBackup();
  setConnection(apiConnected ? "connected" : "offline", "保存中");

  saveChain = saveChain
    .then(async () => {
      if (backendMode === "supabase") {
        if (!supabaseUser) {
          setConnection("offline", "需要登录云端账号");
          showToast("请先在数据与设置中登录云端编辑账号");
          throw new Error("Supabase authentication required");
        }
        const { error } = await supabaseClient.from("app_state").upsert(
          {
            id: supabaseStateId,
            data: appState,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (error) throw error;
        setConnection("connected", message || "云端已保存");
        return;
      }
      if (!apiConnected) {
        setConnection("offline", "已保存到本地");
        return;
      }
      const response = await fetch("/api/state", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(editToken ? { "x-edit-token": editToken } : {}),
        },
        body: JSON.stringify(appState),
      });
      if (response.status === 401) {
        setConnection("offline", "需要编辑口令");
        showToast("编辑口令不正确，请在数据与设置中填写");
        throw new Error("Unauthorized");
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      setConnection("connected", message || "已保存");
    })
    .catch((error) => {
      console.warn("保存服务数据失败", error);
      if (backendMode === "supabase") {
        setConnection("offline", "云端未保存");
        showToast("云端保存失败，本次改动已在浏览器中备份");
      } else {
        apiConnected = false;
        setConnection("offline", "已保存到本地");
        showToast("服务暂不可用，本次改动已保存在浏览器");
      }
    });

  return saveChain;
}

function writeLocalBackup() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (error) {
    console.warn("写入本地备份失败", error);
  }
}

function setConnection(type, label) {
  const dot = $("#connectionDot");
  dot.classList.remove("connected", "offline");
  if (type === "connected") dot.classList.add("connected");
  if (type === "offline") dot.classList.add("offline");
  $("#saveStatus").textContent = label;
  updateStorageHealth();
}

function updateStorageHealth() {
  const text = $("#storageHealthText");
  if (!text) return;
  if (backendMode === "supabase") {
    text.textContent = supabaseUser
      ? "已连接 Supabase 云端数据库，当前账号可以修改数据。"
      : "正在查看 Supabase 云端数据库；登录编辑账号后才能修改。";
    return;
  }
  text.textContent = apiConnected
    ? "正在使用项目内 JSON 数据文件，同一局域网设备也可访问。"
    : "当前仅使用浏览器本地备份；导出 JSON 可迁移到其他电脑。";
}

function setView(view, updateHash = true) {
  if (!VIEW_META[view]) return;
  if (view === "bottles" && currentView !== "bottles") {
    bottlePeriod = "today";
  }
  currentView = view;
  $$(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${view}`);
  });
  $$(".nav-item[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  $("#viewTitle").textContent = VIEW_META[view].title;
  $("#viewSubtitle").textContent = VIEW_META[view].subtitle;
  $("#globalSearch").value =
    view === "originals" ? originalFilters.q : filters.q;
  $("#globalSearch").placeholder =
    view === "originals"
      ? "搜原瓶号、采集地、生境"
      : "搜瓶号、分类、位置";
  if (updateHash) {
    history.replaceState(null, "", `#${view}`);
  }
  if (view === "labels") {
    renderLabelView();
  }
  if (view === "bottles") {
    renderBottleTable();
  }
  renderIcons();
}

function renderAll() {
  pruneSelections();
  renderStats();
  renderRecentOriginals();
  renderRegionDistribution();
  renderPendingRecords();
  renderFilterOptions();
  renderOriginalFilterOptions();
  renderOriginalTable();
  renderBottleTable();
  renderStorageView();
  renderLabelView();
  renderAuditLog();
  updateLabelPrintSummary();
  renderOriginalDatalist();
  updateStorageHealth();
  renderIcons();
}

function renderStats() {
  const originals = appState.originalBottles;
  const records = appState.records;
  const missingOriginals = originals.filter(
    (record) => record.status === "待补录",
  ).length;
  const pendingCount =
    missingOriginals +
    records.filter(
      (record) => record.detStatus !== "已确认",
    ).length;
  const locationSet = new Set(
    [...originals, ...records].map(getAnyLocationLabel).filter(Boolean),
  );
  const cabinets = new Set(
    [...originals, ...records].map((record) => record.cabinet).filter(Boolean),
  );

  $("#metricTotal").textContent = originals.length;
  const yearCounts = countBy(originals, (record) => record.year || inferYear(record.bottleNo));
  $("#metricTotalDetail").textContent = ["2024", "2025", "2026"]
    .map((year) => `${year} ${yearCounts.get(year) || 0}`)
    .join(" · ");
  $("#metricSpecies").textContent = records.length;
  $("#metricSpeciesDetail").textContent =
    `${records.filter((record) => getEffectiveRank(record) === "种").length} 条定到种`;
  $("#metricPending").textContent = pendingCount;
  $("#metricLocations").textContent = locationSet.size;
  $("#metricCabinets").textContent = `${cabinets.size} 个柜`;
}

function renderRecentOriginals() {
  const body = $("#recentOriginalsBody");
  const records = [...appState.originalBottles]
    .sort((a, b) =>
      String(b.bottleNo).localeCompare(String(a.bottleNo), "zh-CN", {
        numeric: true,
      }),
    )
    .slice(0, 5);

  if (!records.length) {
    body.innerHTML = `
      <tr>
        <td colspan="4">
          ${emptyStateHtml("archive-restore", "还没有原瓶数据", "导入采集记录后会出现在这里")}
        </td>
      </tr>
    `;
    return;
  }

  body.innerHTML = records
    .map(
      (record) => `
        <tr>
          <td>
            <button class="recent-link" type="button" data-open-original="${escapeHtml(record.id)}">
              ${escapeHtml(record.bottleNo)}
            </button>
          </td>
          <td>${escapeHtml(record.collectionDate || "—")}</td>
          <td>
            <span class="taxon-name">${escapeHtml(record.locality || record.labelLocality || "地点未填写")}</span>
            <span class="taxon-subline">${escapeHtml([record.province, record.county].filter(Boolean).join(" · ") || "—")}</span>
          </td>
          <td>
            <span class="status-chip ${originalStatusClass(record.status)}">${escapeHtml(record.status || "原瓶")}</span>
          </td>
        </tr>
      `,
    )
    .join("");
}

function renderRegionDistribution() {
  const container = $("#regionDistribution");
  const counts = countBy(
    appState.originalBottles,
    (record) => record.province || "未填写",
  );
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!rows.length) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="map"></i>
        <span>还没有地区数据</span>
      </div>
    `;
    return;
  }
  const max = Math.max(...rows.map(([, count]) => count));
  container.innerHTML = rows
    .slice(0, 7)
    .map(
      ([province, count]) => `
        <button class="distribution-item distribution-button" type="button" data-region="${escapeHtml(province === "未填写" ? "__missing__" : province)}">
          <div class="distribution-meta">
            <strong>${escapeHtml(province)}</strong>
            <span>${count} 瓶</span>
          </div>
          <div class="distribution-bar">
            <span style="width:${Math.max(8, (count / max) * 100)}%"></span>
          </div>
        </button>
      `,
    )
    .join("");
}

function renderPendingRecords() {
  const missingOriginals = appState.originalBottles
    .filter((record) => record.status === "待补录")
    .sort((a, b) =>
      String(a.bottleNo).localeCompare(String(b.bottleNo), "zh-CN", {
        numeric: true,
      }),
    )
    .map((record) => ({
      kind: "original",
      id: record.id,
      code: record.bottleNo,
      detail: "原瓶 · 采集信息待补录",
      at: record.updatedAt,
    }));
  const pendingChildren = appState.records
    .filter(
    (record) => record.detStatus !== "已确认",
    )
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
    .map((record) => ({
      kind: "record",
      id: record.id,
      code: record.bottleNo,
      detail: `${getTaxonTitleText(record)} · ${record.detStatus}`,
      at: record.updatedAt,
    }));
  const items = [...missingOriginals, ...pendingChildren];
  $("#pendingCountBadge").textContent = items.length;
  const list = $("#pendingList");

  if (!items.length) {
    list.innerHTML = emptyStateHtml(
      "circle-check-big",
      "没有待处理记录",
      "当前记录都已确认",
    );
    return;
  }

  list.innerHTML = items
    .slice(0, 6)
    .map(
      (item) => `
        <div class="pending-item">
          <button type="button" ${item.kind === "original" ? `data-open-original="${escapeHtml(item.id)}"` : `data-open-record="${escapeHtml(item.id)}"`}>
            <span class="pending-code">${escapeHtml(item.code)}</span>
            <span class="pending-taxon">${escapeHtml(item.detail)}</span>
          </button>
        </div>
      `,
    )
    .join("");
}

function renderFilterOptions() {
  renderSelectOptions(
    $("#filterFamily"),
    uniqueSorted(appState.records.map((record) => record.family)),
    "全部",
    filters.family,
  );
  renderSelectOptions(
    $("#filterCabinet"),
    uniqueSorted(appState.records.map((record) => record.cabinet)),
    "全部",
    filters.cabinet,
  );
  $("#filterGroup").value = filters.group;
  $("#filterStatus").value = filters.status;
  if (currentView !== "originals") {
    $("#globalSearch").value = filters.q;
  }
}

function renderSelectOptions(select, values, placeholder, selected) {
  select.innerHTML = [
    `<option value="">${escapeHtml(placeholder)}</option>`,
    ...values.map(
      (value) =>
        `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`,
    ),
  ].join("");
  select.value = selected || "";
}

function renderOriginalFilterOptions() {
  renderSelectOptions(
    $("#filterOriginalYear"),
    uniqueSorted(
      appState.originalBottles.map(
        (record) => record.year || inferYear(record.bottleNo),
      ),
    ),
    "全部",
    originalFilters.year,
  );
  renderSelectOptions(
    $("#filterOriginalPreservation"),
    uniqueSorted(
      appState.originalBottles.map((record) => record.preservationStatus),
    ),
    "全部",
    originalFilters.preservation,
  );
  renderSelectOptions(
    $("#filterOriginalProvince"),
    uniqueSorted(appState.originalBottles.map((record) => record.province)),
    "全部",
    originalFilters.province,
  );
  $("#filterOriginalStatus").value = originalFilters.status;
  if (currentView === "originals") {
    $("#globalSearch").value = originalFilters.q;
  }
}

function renderOriginalDatalist() {
  $("#originalBottleOptions").innerHTML = appState.originalBottles
    .map(
      (record) =>
        `<option value="${escapeHtml(record.bottleNo)}">${escapeHtml(
          [record.collectionDate, record.locality].filter(Boolean).join(" · "),
        )}</option>`,
    )
    .join("");
}

function getFilteredOriginals() {
  const query = originalFilters.q.toLowerCase();
  return appState.originalBottles
    .filter((record) => {
      if (
        originalFilters.year &&
        (record.year || inferYear(record.bottleNo)) !== originalFilters.year
      ) {
        return false;
      }
      if (originalFilters.status && record.status !== originalFilters.status) {
        return false;
      }
      if (
        originalFilters.preservation &&
        record.preservationStatus !== originalFilters.preservation
      ) {
        return false;
      }
      if (originalFilters.province === "__missing__") {
        if (record.province) return false;
      } else if (
        originalFilters.province &&
        record.province !== originalFilters.province
      ) {
        return false;
      }
      if (query && !originalSearchText(record).includes(query)) {
        return false;
      }
      return true;
    })
    .sort((a, b) =>
      String(a.bottleNo).localeCompare(String(b.bottleNo), "zh-CN", {
        numeric: true,
      }),
    );
}

function renderOriginalTable() {
  const body = $("#originalTableBody");
  if (!body) return;
  const records = getFilteredOriginals();
  const missing = records.filter((record) => record.status === "待补录").length;
  $("#originalResultCount").textContent = records.length;
  $("#originalMissingNote").hidden = missing === 0;
  $("#originalMissingNote").textContent = `${missing} 条待补录`;

  if (!records.length) {
    body.innerHTML = `
      <tr>
        <td colspan="8">
          ${emptyStateHtml("archive-restore", "没有匹配原瓶", "调整筛选条件")}
        </td>
      </tr>
    `;
    renderIcons();
    return;
  }

  body.innerHTML = records
    .map(
      (record) => `
        <tr class="original-row ${record.status === "待补录" ? "missing" : ""}" data-original-id="${escapeHtml(record.id)}">
          <td>
            <span class="bottle-code">${escapeHtml(record.bottleNo)}</span>
            <span class="bottle-original">来源 ${escapeHtml(record.sourceSheet || "Sheet1")} · 第 ${escapeHtml(record.sourceRow || "—")} 行</span>
          </td>
          <td>${escapeHtml(record.collectionDate || "—")}</td>
          <td>${escapeHtml(record.collector || "—")}</td>
          <td>
            <span class="original-place">${escapeHtml(record.province || "—")}</span>
            <span class="original-habitat">${escapeHtml(record.county || "—")}</span>
          </td>
          <td>
            <span class="original-place">${escapeHtml(record.locality || record.labelLocality || "—")}</span>
            <span class="original-habitat">${escapeHtml(record.habitat || "生境未填写")}</span>
          </td>
          <td>
            <span class="status-chip ${record.preservationStatus ? "verified" : "pending"}">
              ${escapeHtml(record.preservationStatus || "未填写")}
            </span>
          </td>
          <td>
            <span class="status-chip ${originalStatusClass(record.status)}">
              ${escapeHtml(record.status || "原瓶")}
            </span>
          </td>
          <td class="action-column">
            <div class="row-actions">
              <button class="icon-button" type="button" data-original-action="edit" data-id="${escapeHtml(record.id)}" title="编辑原瓶" aria-label="编辑原瓶">
                <i data-lucide="pencil"></i>
              </button>
              <button class="icon-button" type="button" data-original-action="print" data-id="${escapeHtml(record.id)}" title="打印两签" aria-label="打印两签">
                <i data-lucide="printer"></i>
              </button>
              <button class="icon-button" type="button" data-original-action="split" data-id="${escapeHtml(record.id)}" title="从这瓶分瓶" aria-label="从这瓶分瓶">
                <i data-lucide="split"></i>
              </button>
            </div>
          </td>
        </tr>
      `,
    )
    .join("");
  renderIcons();
}

function handleOriginalTableClick(event) {
  const action = event.target.closest("[data-original-action]");
  if (action) {
    const record = getOriginal(action.dataset.id);
    if (!record) return;
    if (action.dataset.originalAction === "edit") {
      openOriginalDialog(record);
    }
    if (action.dataset.originalAction === "print") {
      printRecords([record]);
    }
    if (action.dataset.originalAction === "split") {
      startChildFromOriginal(record);
    }
    return;
  }
  const row = event.target.closest("tr[data-original-id]");
  if (row) {
    openOriginalDetail(row.dataset.originalId);
  }
}

function handleOriginalLinkClick(event) {
  const button = event.target.closest("[data-open-original]");
  if (!button) return;
  openOriginalDetail(button.dataset.openOriginal);
}

function handleRegionDistributionClick(event) {
  const button = event.target.closest("[data-region]");
  if (!button) return;
  originalFilters.province = button.dataset.region || "";
  originalFilters.q = "";
  setView("originals");
  renderOriginalFilterOptions();
  renderOriginalTable();
}

function clearOriginalFilters() {
  originalFilters = {
    q: "",
    year: "",
    status: "",
    preservation: "",
    province: "",
  };
  renderOriginalFilterOptions();
  renderOriginalTable();
}

function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getBottleRecordDateKey(record) {
  return localDateKey(record.createdAt || record.updatedAt || "");
}

function isTodayBottleRecord(record) {
  return getBottleRecordDateKey(record) === localDateKey(new Date());
}

function recordMatchesBottleFilters(record, query) {
  if (filters.group && record.group !== filters.group) return false;
  if (filters.family && record.family !== filters.family) return false;
  if (filters.status && record.detStatus !== filters.status) return false;
  if (filters.cabinet && record.cabinet !== filters.cabinet) return false;
  if (query && !recordSearchText(record).includes(query)) return false;
  return true;
}

function getFilteredRecords(options = {}) {
  const query = filters.q.toLowerCase();
  const baseRecords = appState.records.filter((record) =>
    recordMatchesBottleFilters(record, query),
  );
  const records = options.ignorePeriod
    ? baseRecords
    : baseRecords.filter((record) =>
        bottlePeriod === "history"
          ? !isTodayBottleRecord(record)
          : isTodayBottleRecord(record),
      );
  return records
    .sort((a, b) => {
      const byBottle = String(a.bottleNo).localeCompare(String(b.bottleNo), "zh-CN", {
        numeric: true,
      });
      return byBottle || toMillis(b.updatedAt) - toMillis(a.updatedAt);
    });
}

function renderBottleTable() {
  const body = $("#bottleTableBody");
  const records = getFilteredRecords();
  const baseRecords = getFilteredRecords({ ignorePeriod: true });
  const todayCount = baseRecords.filter(isTodayBottleRecord).length;
  const historyCount = baseRecords.length - todayCount;
  $("#bottleResultCount").textContent = records.length;
  $("#todayBottleCount").textContent = todayCount;
  $("#historyBottleCount").textContent = historyCount;
  $$(".bottle-period-tab[data-bottle-period]").forEach((button) => {
    const active = button.dataset.bottlePeriod === bottlePeriod;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  $("#bottlePeriodHint").textContent =
    bottlePeriod === "today"
      ? "仅显示今天新增的分瓶记录"
      : "显示今天以前保存的分瓶记录";
  const hasSamples = appState.records.some((record) => record.isSample);
  $("#sampleNote").hidden = !hasSamples;
  $("#selectedCount").textContent = [...selectedForPrint].filter((key) =>
    key.startsWith("record:"),
  ).length;

  if (!records.length) {
    const hasFilter = Boolean(
      filters.q ||
        filters.group ||
        filters.family ||
        filters.status ||
        filters.cabinet,
    );
    const emptyTitle = hasFilter
      ? "没有匹配记录"
      : bottlePeriod === "today"
        ? "今天还没有分瓶记录"
        : "还没有历史记录";
    const emptyDetail = hasFilter
      ? "调整筛选条件或新增瓶子"
      : bottlePeriod === "today"
        ? "前一天及更早的记录保存在“历史记录”中"
        : "今天以前保存的分瓶会出现在这里";
    body.innerHTML = `
      <tr>
        <td colspan="8">
          ${emptyStateHtml(
            hasFilter ? "search-x" : "archive",
            emptyTitle,
            emptyDetail,
          )}
        </td>
      </tr>
    `;
    $("#selectAllBottles").checked = false;
    renderIcons();
    return;
  }

  body.innerHTML = records
    .map((record) => {
      const selected = selectedForPrint.has(labelEntityKey("record", record.id));
      return `
        <tr class="${selected ? "selected" : ""}" data-record-id="${escapeHtml(record.id)}">
          <td class="check-column">
            <input
              type="checkbox"
              data-select-record="${escapeHtml(record.id)}"
              ${selected ? "checked" : ""}
              aria-label="选择 ${escapeHtml(record.bottleNo)}"
            />
          </td>
          <td>
            <span class="bottle-code">${escapeHtml(record.bottleNo)}</span>
            <span class="bottle-original">原瓶 ${escapeHtml(record.originalBottle || "—")}</span>
          </td>
          <td>
            <span class="group-chip ${record.group.toLowerCase()}">${escapeHtml(record.group)}</span>
            <span class="family-line">${escapeHtml(record.family || groupDisplayName(record.group))}</span>
          </td>
          <td>
            <span class="taxon-name">${getTaxonTitleHtml(record)}</span>
            <span class="taxon-subline">${escapeHtml(getEffectiveRank(record))}</span>
          </td>
          <td>
            <span class="location-text">
              <i data-lucide="map-pin"></i>
              ${escapeHtml(getLocationLabel(record))}
            </span>
          </td>
          <td>
            <span class="status-chip ${statusClass(record.detStatus)}">
              ${escapeHtml(record.detStatus || "待鉴定")}
            </span>
          </td>
          <td>${escapeHtml(formatShortDate(record.updatedAt))}</td>
          <td class="action-column">
            <div class="row-actions">
              <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(record.id)}" title="编辑" aria-label="编辑">
                <i data-lucide="pencil"></i>
              </button>
              <button class="icon-button" type="button" data-action="split" data-id="${escapeHtml(record.id)}" title="继续分瓶" aria-label="继续分瓶">
                <i data-lucide="split"></i>
              </button>
              <button class="icon-button" type="button" data-action="print" data-id="${escapeHtml(record.id)}" title="打印两签" aria-label="打印两签">
                <i data-lucide="printer"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  const allSelected = records.every((record) =>
    selectedForPrint.has(labelEntityKey("record", record.id)),
  );
  $("#selectAllBottles").checked = allSelected;
  renderIcons();
}

function handleBottleTableClick(event) {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const record = getRecord(actionButton.dataset.id);
    if (!record) return;
    if (actionButton.dataset.action === "edit") {
      openRecordDialog(record);
    }
    if (actionButton.dataset.action === "split") {
      startChildFromRecord(record);
    }
    if (actionButton.dataset.action === "print") {
      selectedForPrint.add(labelEntityKey("record", record.id));
      labelPreviewId = labelEntityKey("record", record.id);
      setView("labels");
      renderLabelView();
      renderBottleTable();
    }
    return;
  }

  if (event.target.closest("input")) return;
  const row = event.target.closest("tr[data-record-id]");
  if (row) {
    openDetail(row.dataset.recordId);
  }
}

function handleBottleSelection(event) {
  const checkbox = event.target.closest("[data-select-record]");
  if (!checkbox) return;
  const id = checkbox.dataset.selectRecord;
  if (checkbox.checked) {
    selectedForPrint.add(labelEntityKey("record", id));
    labelPreviewId = labelEntityKey("record", id);
  } else {
    selectedForPrint.delete(labelEntityKey("record", id));
  }
  renderBottleTable();
  renderLabelView();
}

function handleSelectAll(event) {
  const records = getFilteredRecords();
  if (event.target.checked) {
    records.forEach((record) =>
      selectedForPrint.add(labelEntityKey("record", record.id)),
    );
    if (records[0]) {
      labelPreviewId = labelEntityKey("record", records[0].id);
    }
  } else {
    records.forEach((record) =>
      selectedForPrint.delete(labelEntityKey("record", record.id)),
    );
  }
  renderBottleTable();
  renderLabelView();
}

function clearFilters() {
  filters = { q: "", group: "", family: "", status: "", cabinet: "" };
  renderFilterOptions();
  renderBottleTable();
}

function renderStorageView() {
  const grid = $("#storageGrid");
  const records = appState.records;
  const cabinets = groupRecords(records, (record) => record.cabinet || "未定位");
  const sorted = [...cabinets.entries()].sort((a, b) => {
    if (a[0] === "未定位") return 1;
    if (b[0] === "未定位") return -1;
    return a[0].localeCompare(b[0], "zh-CN", { numeric: true });
  });

  $("#storageSummary").innerHTML = `
    <span><strong>${cabinets.size}</strong> 个柜区</span>
    <span><strong>${uniqueSorted(records.map(getLocationLabel)).length}</strong> 个格位</span>
    <span><strong>${records.length}</strong> 个瓶记录</span>
  `;
  $("#expandAllCabinetsButton").classList.toggle(
    "active",
    collapsedCabinets.size > 0,
  );
  $("#expandAllCabinetsButton span").textContent =
    collapsedCabinets.size > 0 ? "展开全部" : "收起全部";

  if (!sorted.length) {
    grid.innerHTML = emptyStateHtml(
      "archive",
      "还没有存放位置",
      "新增瓶记录后即可按柜子查看",
    );
    return;
  }

  grid.innerHTML = sorted
    .map(([cabinet, cabinetRecords]) => {
      const collapsed = collapsedCabinets.has(cabinet);
      const locations = groupRecords(
        cabinetRecords,
        (record) =>
          `${record.shelf || "层未填"} / ${record.box || "盒未填"}`,
      );
      const rows = [...locations.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], "zh-CN", { numeric: true }))
        .map(
          ([location, locationRecords]) => `
            <div class="storage-row">
              <button
                type="button"
                data-storage-cabinet="${escapeHtml(cabinet)}"
                data-storage-location="${escapeHtml(location)}"
              >
                <strong>${escapeHtml(location)}</strong>
                <span>${escapeHtml(
                  uniqueSorted(locationRecords.map((record) => record.family))
                    .filter(Boolean)
                    .join("、") || "分类待定",
                )}</span>
              </button>
              <span class="storage-count">${locationRecords.length} 瓶</span>
            </div>
          `,
        )
        .join("");

      return `
        <article class="storage-card">
          <div class="storage-card-header">
            <div class="storage-card-title">
              <span><i data-lucide="archive"></i></span>
              <div>
                <h3>${escapeHtml(cabinet)}</h3>
                <p>${locations.size} 个层/盒位置</p>
              </div>
            </div>
            <button
              class="icon-button"
              type="button"
              data-toggle-cabinet="${escapeHtml(cabinet)}"
              aria-label="${collapsed ? "展开" : "收起"}${escapeHtml(cabinet)}"
              title="${collapsed ? "展开" : "收起"}"
            >
              <i data-lucide="${collapsed ? "chevron-down" : "chevron-up"}"></i>
            </button>
          </div>
          <div class="storage-card-body" ${collapsed ? "hidden" : ""}>
            ${rows}
          </div>
        </article>
      `;
    })
    .join("");

  renderIcons();
}

function handleStorageGridClick(event) {
  const toggle = event.target.closest("[data-toggle-cabinet]");
  if (toggle) {
    const cabinet = toggle.dataset.toggleCabinet;
    if (collapsedCabinets.has(cabinet)) {
      collapsedCabinets.delete(cabinet);
    } else {
      collapsedCabinets.add(cabinet);
    }
    renderStorageView();
    return;
  }
  const locationButton = event.target.closest("[data-storage-cabinet]");
  if (!locationButton) return;
  filters.cabinet = locationButton.dataset.storageCabinet;
  filters.q = locationButton.dataset.storageLocation;
  setView("bottles");
  renderFilterOptions();
  renderBottleTable();
}

function toggleAllCabinets() {
  const cabinets = uniqueSorted(appState.records.map((record) => record.cabinet));
  if (collapsedCabinets.size) {
    collapsedCabinets = new Set();
  } else {
    collapsedCabinets = new Set(cabinets);
  }
  renderStorageView();
}

function renderLabelView() {
  renderLabelQueue();
  renderLabelPreview();
  renderA4Editor();
}

function renderLabelQueue() {
  const queue = $("#labelQueue");
  if (!queue) return;
  const entities = getFilteredLabelEntities();

  $("#labelSourceFilter").value = labelSourceFilter;
  $("#labelQueueCount").textContent = selectedForPrint.size;
  updateLabelPrintSummary();
  if (!entities.length) {
    queue.innerHTML = emptyStateHtml("tags", "没有匹配记录", "调整来源或搜索条件");
    return;
  }

  queue.innerHTML = entities
    .map(
      (entity) => `
        <div class="queue-item ${entity.key === labelPreviewId ? "active" : ""}">
          <input
            type="checkbox"
            data-queue-select="${escapeHtml(entity.key)}"
            ${selectedForPrint.has(entity.key) ? "checked" : ""}
            aria-label="加入打印队列 ${escapeHtml(entity.record.bottleNo)}"
          />
          <button type="button" data-queue-preview="${escapeHtml(entity.key)}">
            <span class="queue-code">
              <span class="queue-type ${entity.kind}">${entity.kind === "original" ? "原瓶" : "分瓶"}</span>
              ${escapeHtml(entity.record.bottleNo)}
            </span>
            <span class="queue-taxon">
              ${escapeHtml(
                entity.kind === "original"
                  ? `${entity.record.status || "原瓶"} · ${entity.record.collectionDate || "日期未填"}`
                  : `${getTaxonTitleText(entity.record)} · ${entity.record.detStatus || "待鉴定"}`,
              )}
            </span>
          </button>
        </div>
      `,
    )
    .join("");
}

function handleLabelQueueChange(event) {
  const checkbox = event.target.closest("[data-queue-select]");
  if (!checkbox) return;
  if (checkbox.checked) {
    selectedForPrint.add(checkbox.dataset.queueSelect);
    labelPreviewId = checkbox.dataset.queueSelect;
  } else {
    selectedForPrint.delete(checkbox.dataset.queueSelect);
  }
  renderLabelView();
  renderBottleTable();
}

function handleLabelQueueClick(event) {
  const button = event.target.closest("[data-queue-preview]");
  if (!button) return;
  labelPreviewId = button.dataset.queuePreview;
  renderLabelView();
}

function renderLabelPreview() {
  const selectedEntities = getSelectedPrintEntities();
  if (!labelPreviewId || !getLabelEntity(labelPreviewId)) {
    labelPreviewId =
      selectedEntities[0]?.key ||
      getAllLabelEntities()[0]?.key ||
      null;
  }
  const entity = getLabelEntity(labelPreviewId);
  const stage = $("#labelPreviewStage");
  const notice = $("#labelPreviewNotice");
  const queueButtonLabel = $("#printQueueButton span");
  const addCurrentButtonLabel = $("#addCurrentToA4Button span");
  if (!stage) return;
  if (queueButtonLabel) {
    queueButtonLabel.textContent =
      selectedEntities.length > 1
        ? `打印队列（${selectedEntities.length} 组）`
        : "打印队列";
  }
  if (addCurrentButtonLabel) {
    addCurrentButtonLabel.textContent =
      selectedEntities.length > 1
        ? `加入已选（${selectedEntities.length}组）`
        : "加入当前标签";
  }
  if (!entity) {
    notice.hidden = true;
    $("#labelPreviewCaption").textContent = "选择一条瓶记录";
    stage.innerHTML = `
      <div class="label-empty">
        <div>
          <p>没有可预览的标签</p>
        </div>
      </div>
    `;
    return;
  }

  if (selectedEntities.length > 1) {
    const totalLabels = selectedEntities.reduce(
      (total, item) => total + (item.kind === "original" ? 1 : 2),
      0,
    );
    const invalid = selectedEntities
      .map((item) => ({
        item,
        issue: getLabelValidationIssue(item.record),
      }))
      .filter((item) => item.issue);
    notice.hidden = !invalid.length;
    if (invalid.length) {
      const extra = invalid.length > 1 ? `；另有 ${invalid.length - 1} 个瓶待核对` : "";
      notice.textContent =
        `${invalid[0].item.record.bottleNo}：${invalid[0].issue}${extra}`;
    }
    $("#labelPreviewCaption").textContent =
      `已选 ${selectedEntities.length} 个瓶 · 预计 ${totalLabels} 张标签 · 25 × 8 mm`;
    stage.innerHTML = `
      <div class="label-preview-list">
        ${selectedEntities
          .map(
            (item) => `
              <section class="label-preview-item">
                <div class="label-preview-item-caption">
                  ${escapeHtml(item.record.bottleNo)}
                  <span>${item.kind === "original" ? "原瓶 · 采集签" : "分瓶 · 两签"}</span>
                </div>
                ${buildPrintSet(item.record)}
              </section>
            `,
          )
          .join("")}
      </div>
    `;
    fitLabelText(stage);
    renderIcons();
    return;
  }

  if (entity.kind === "original") {
    notice.hidden = false;
    notice.textContent =
      "当前是原瓶。原瓶只打印采集签；从原瓶分出类群并填写科后，才会生成“采集号-粗分类-科”的定位签。";
    $("#labelPreviewCaption").textContent =
      `${entity.record.bottleNo} · 原瓶 · 采集签 1 张 · 25 × 8 mm`;
  } else {
    const issue = getLabelValidationIssue(entity.record);
    notice.hidden = !issue;
    notice.textContent = issue;
    $("#labelPreviewCaption").textContent = issue
      ? `${entity.record.bottleNo} · 定位签待核对`
      : `${entity.record.bottleNo} · 分瓶 · 25 × 8 mm × 2`;
  }
  stage.innerHTML = buildPrintSet(entity.record);
  fitLabelText(stage);
  renderIcons();
}

function labelEntityKey(kind, id) {
  return `${kind}:${id}`;
}

function getLabelEntity(key) {
  const [kind, ...idParts] = String(key || "").split(":");
  const id = idParts.join(":");
  if (kind === "original") {
    const record = getOriginal(id);
    return record
      ? { key: labelEntityKey("original", id), kind: "original", record }
      : null;
  }
  if (kind === "record") {
    const record = getRecord(id);
    return record
      ? { key: labelEntityKey("record", id), kind: "record", record }
      : null;
  }
  return null;
}

function getAllLabelEntities() {
  return [
    ...appState.originalBottles.map((record) => ({
      key: labelEntityKey("original", record.id),
      kind: "original",
      record,
    })),
    ...appState.records.map((record) => ({
      key: labelEntityKey("record", record.id),
      kind: "record",
      record,
    })),
  ].sort((a, b) =>
    String(a.record.bottleNo).localeCompare(String(b.record.bottleNo), "zh-CN", {
      numeric: true,
    }),
  );
}

function getFilteredLabelEntities() {
  const query = labelQueueFilter.toLowerCase();
  return getAllLabelEntities().filter((entity) => {
    if (labelSourceFilter && entity.kind !== labelSourceFilter) {
      return false;
    }
    if (!query) return true;
    return (
      entity.kind === "original"
        ? originalSearchText(entity.record)
        : recordSearchText(entity.record)
    ).includes(query);
  });
}

function getSelectedPrintEntities() {
  return getAllLabelEntities().filter((entity) =>
    selectedForPrint.has(entity.key),
  );
}

function addFilteredToPrintQueue() {
  const entities = getFilteredLabelEntities();
  if (!entities.length) {
    showToast("当前列表没有可加入的记录");
    return;
  }
  entities.forEach((entity) => selectedForPrint.add(entity.key));
  labelPreviewId = labelPreviewId || entities[0].key;
  renderLabelView();
  renderBottleTable();
  showToast(`已加入 ${entities.length} 条记录`);
}

function getLabelCopies() {
  const value = Number($("#labelCopies")?.value || 1);
  return Math.max(1, Math.min(99, Number.isFinite(value) ? value : 1));
}

function updateLabelPrintSummary() {
  const copies = getLabelCopies();
  const selected = getSelectedPrintEntities();
  const groups = selected.length * copies;
  const labels = selected.reduce(
    (total, entity) => total + (entity.kind === "original" ? 1 : 2),
    0,
  ) * copies;
  $("#labelPrintSummary").textContent = `${groups} 组 / ${labels} 张`;
}

function loadA4Layout() {
  try {
    const raw = localStorage.getItem(A4_STORAGE_KEY);
    if (!raw) return;
    const payload = JSON.parse(raw);
    if (Array.isArray(payload.items)) {
      a4Items = payload.items.filter(
        (item) =>
          item &&
          item.id &&
          item.contentHtml &&
          (item.type === "collection" || item.type === "location"),
      );
    }
    if (Number(payload.columns) >= 4 && Number(payload.columns) <= 7) {
      a4Columns = Number(payload.columns);
    }
    if (Number(payload.zoom) >= 0.5 && Number(payload.zoom) <= 2.5) {
      a4Zoom = Number(payload.zoom);
    }
  } catch (error) {
    console.warn("读取 A4 排版失败", error);
  }
}

function saveA4Layout() {
  try {
    localStorage.setItem(
      A4_STORAGE_KEY,
      JSON.stringify({
        items: a4Items,
        columns: a4Columns,
        zoom: a4Zoom,
      }),
    );
  } catch (error) {
    console.warn("保存 A4 排版失败", error);
  }
}

function labelInnerHtml(labelHtml) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = labelHtml;
  return wrapper.firstElementChild?.innerHTML || "";
}

function makeA4Item(record, type, sourceKind) {
  const labelHtml =
    type === "collection"
      ? buildCollectionLabel(record)
      : buildLocationLabel(record);
  return {
    id: makeId(),
    recordId: record.id,
    sourceKind,
    type,
    contentHtml: labelInnerHtml(labelHtml),
    fontScale: 1,
    customEdited: false,
  };
}

function addEntityToA4(entity, copies) {
  for (let copy = 0; copy < copies; copy += 1) {
    a4Items.push(
      makeA4Item(entity.record, "collection", entity.kind),
    );
    if (entity.kind !== "original") {
      a4Items.push(makeA4Item(entity.record, "location", entity.kind));
    }
  }
}

function addCurrentToA4() {
  addPreviewEntitiesToA4();
}

function addPreviewEntitiesToA4() {
  const selected = getSelectedPrintEntities();
  const current = getLabelEntity(labelPreviewId);
  const entities = selected.length ? selected : current ? [current] : [];
  if (!entities.length) {
    showToast("请先在两签预览中选择标签");
    return;
  }
  const copies = getLabelCopies();
  pushA4Undo();
  entities.forEach((entity) => addEntityToA4(entity, copies));
  activeA4ItemId = a4Items.at(-1)?.id || null;
  saveA4Layout();
  renderA4Editor();
  showToast(`已将 ${entities.length} 组标签加入 A4 排版`);
}

function fillA4FromQueue() {
  const entities = getSelectedPrintEntities();
  if (!entities.length) {
    showToast("打印队列为空");
    return;
  }
  const copies = getLabelCopies();
  pushA4Undo();
  a4Items = [];
  entities.forEach((entity) => addEntityToA4(entity, copies));
  activeA4ItemId = a4Items[0]?.id || null;
  saveA4Layout();
  renderA4Editor();
  showToast(`已按队列生成 ${entities.length} 组标签`);
}

function clearA4Layout() {
  if (!a4Items.length) return;
  pushA4Undo();
  a4Items = [];
  activeA4ItemId = null;
  saveA4Layout();
  renderA4Editor();
}

function cloneA4Value(value) {
  return JSON.parse(JSON.stringify(value));
}

function snapshotA4State() {
  return {
    items: cloneA4Value(a4Items),
    columns: a4Columns,
    activeA4ItemId,
  };
}

function updateA4UndoButton() {
  const button = $("#undoA4Button");
  if (button) button.disabled = a4UndoStack.length === 0;
}

function pushA4Undo() {
  a4UndoStack.push(snapshotA4State());
  if (a4UndoStack.length > A4_UNDO_LIMIT) {
    a4UndoStack.shift();
  }
  updateA4UndoButton();
}

function undoA4Change() {
  const snapshot = a4UndoStack.pop();
  if (!snapshot) {
    showToast("没有可撤回的 A4 操作");
    return;
  }
  a4Items = snapshot.items;
  a4Columns = snapshot.columns;
  activeA4ItemId = snapshot.activeA4ItemId || null;
  a4EditingItemId = null;
  saveA4Layout();
  renderA4Editor();
  updateA4UndoButton();
  showToast("已撤回上一步");
}

const A4_PAGE_WIDTH_PT = 595.28;
const A4_PAGE_HEIGHT_PT = 841.89;
const PDF_MM_TO_PT = 72 / 25.4;
const PDF_LABEL_WIDTH = 25 * PDF_MM_TO_PT;
const PDF_LABEL_HEIGHT = 8 * PDF_MM_TO_PT;
const PDF_LABEL_BORDER = 0.15 * PDF_MM_TO_PT;
const PDF_LABEL_PADDING = 0.45 * PDF_MM_TO_PT;
const TIMES_NEW_ROMAN_WIDTHS = [
  250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333,
  250, 278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278,
  564, 564, 564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333,
  389, 722, 611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944,
  722, 722, 611, 333, 278, 333, 469, 500, 333, 444, 500, 444, 500, 444,
  333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389,
  278, 500, 500, 722, 500, 500, 444, 480, 200, 480, 541,
];
const TIMES_NEW_ROMAN_ITALIC_WIDTHS = [
  250, 333, 420, 500, 500, 833, 778, 214, 333, 333, 500, 675, 250, 333,
  250, 278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333,
  675, 675, 675, 500, 920, 611, 611, 667, 722, 611, 611, 722, 722, 333,
  444, 667, 556, 833, 667, 722, 611, 722, 611, 500, 556, 722, 611, 833,
  611, 556, 556, 389, 278, 389, 422, 500, 333, 500, 500, 444, 500, 444,
  278, 500, 500, 278, 278, 444, 278, 722, 500, 500, 500, 500, 389, 389,
  278, 500, 444, 667, 444, 444, 389, 400, 275, 400, 541,
];

function normalizeA4Text(value) {
  return String(value || "")
    .replaceAll("\u00a0", " ")
    .replace(/[\t\r\n]+/g, " ");
}

function getA4LabelLines(item) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = item.contentHtml || "";
  const scale = Math.min(
    1.6,
    Math.max(0.55, Number(item.fontScale) || 1),
  );
  if (item.type === "location") {
    const code = wrapper.querySelector(".location-code");
    const locationLines = Array.from(
      wrapper.querySelectorAll(".location-line"),
    );
    const lines = [];
    if (code) {
      const codeLine = getA4LineData(code);
      lines.push({
        text: codeLine.text,
        runs: codeLine.runs,
        fontPt: 5,
        lineHeight: 1.05,
        scale,
      });
    }
    locationLines.forEach((line) => {
      const lineData = getA4LineData(line);
      lines.push({
        text: lineData.text,
        runs: lineData.runs,
        fontPt: 4,
        lineHeight: 1.2,
        scale,
      });
    });
    return lines;
  }

  const collectionLines = Array.from(
    wrapper.querySelectorAll(".collection-line"),
  );
  if (collectionLines.length) {
    return collectionLines.map((line) => {
      const lineData = getA4LineData(line);
      return {
        text: lineData.text,
        runs: lineData.runs,
        fontPt: line.classList.contains("collection-line-strong") ? 5 : 4,
        lineHeight: 1.06,
        scale,
      };
    });
  }

  const fallbackText = normalizeA4Text(wrapper.textContent);
  return fallbackText
    ? [
        {
          text: fallbackText,
          runs: [{ text: fallbackText, italic: false }],
          fontPt: 4,
          lineHeight: 1.06,
          scale,
        },
      ]
    : [];
}

function appendA4TextRun(runs, text, italic) {
  const normalized = normalizeA4Text(text);
  if (!normalized) return;
  const previous = runs.at(-1);
  if (previous && previous.italic === Boolean(italic)) {
    previous.text += normalized;
  } else {
    runs.push({ text: normalized, italic: Boolean(italic) });
  }
}

function collectA4ElementRuns(node, italic, runs) {
  if (node.nodeType === Node.TEXT_NODE) {
    appendA4TextRun(runs, node.nodeValue || "", italic);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  if (node.tagName === "BR") {
    appendA4TextRun(runs, " ", italic);
    return;
  }
  const isItalic =
    italic ||
    node.tagName === "EM" ||
    node.tagName === "I" ||
    node.classList.contains("taxon-latin");
  Array.from(node.childNodes).forEach((child) =>
    collectA4ElementRuns(child, isItalic, runs),
  );
}

function getA4LineData(element) {
  const runs = [];
  Array.from(element.childNodes).forEach((child) =>
    collectA4ElementRuns(child, false, runs),
  );
  return {
    runs,
    text: runs.map((run) => run.text).join(""),
  };
}

function isPdfWideCharacter(character) {
  return character.codePointAt(0) > 0x7e;
}

function splitPdfTextRuns(text) {
  const runs = [];
  let currentText = "";
  let currentWide = null;
  for (const character of text) {
    const wide = isPdfWideCharacter(character);
    if (currentWide === null || wide === currentWide) {
      currentText += character;
      currentWide = wide;
    } else {
      runs.push({ text: currentText, wide: currentWide });
      currentText = character;
      currentWide = wide;
    }
  }
  if (currentText) {
    runs.push({ text: currentText, wide: currentWide });
  }
  return runs;
}

function splitPdfStyledRuns(line) {
  const styledRuns = Array.isArray(line?.runs) && line.runs.length
    ? line.runs
    : [{ text: line?.text || "", italic: false }];
  const output = [];
  const pushRun = (text, wide, italic) => {
    if (!text) return;
    const previous = output.at(-1);
    if (
      previous &&
      previous.wide === wide &&
      previous.italic === italic
    ) {
      previous.text += text;
    } else {
      output.push({ text, wide, italic });
    }
  };
  styledRuns.forEach((styledRun) => {
    for (const character of styledRun.text) {
      const wide = isPdfWideCharacter(character);
      pushRun(character, wide, Boolean(styledRun.italic) && !wide);
    }
  });
  return output;
}

function measurePdfRun(text, wide, fontPt, italic = false) {
  if (wide) {
    return [...text].length * fontPt;
  }
  const widths = italic
    ? TIMES_NEW_ROMAN_ITALIC_WIDTHS
    : TIMES_NEW_ROMAN_WIDTHS;
  let total = 0;
  for (const character of text) {
    const code = character.codePointAt(0);
    const width =
      code >= 32 && code <= 126
        ? widths[code - 32]
        : 500;
    total += (width / 1000) * fontPt;
  }
  return total;
}

function measurePdfText(text, fontPt) {
  return splitPdfTextRuns(text).reduce(
    (total, run) =>
      total + measurePdfRun(run.text, run.wide, fontPt, false),
    0,
  );
}

function measurePdfLine(line, fontPt) {
  return splitPdfStyledRuns(line).reduce(
    (total, run) =>
      total +
      measurePdfRun(run.text, run.wide, fontPt, run.italic),
    0,
  );
}

function escapePdfAsciiText(text) {
  return text.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function encodePdfSimSunHex(text) {
  let hex = "";
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code <= 0xffff) {
      hex += code.toString(16).padStart(4, "0");
    } else {
      const value = code - 0x10000;
      hex += (0xd800 + (value >> 10))
        .toString(16)
        .padStart(4, "0");
      hex += (0xdc00 + (value & 0x3ff))
        .toString(16)
        .padStart(4, "0");
    }
  }
  return hex.toUpperCase();
}

function drawPdfTextLine(
  commands,
  line,
  x,
  topY,
  fontPt,
  lineBoxHeight,
  contentWidth,
) {
  const text = line.text || "";
  if (!text) return;
  const runs = splitPdfStyledRuns(line);
  const measuredWidth = measurePdfLine(line, fontPt);
  const horizontalScale =
    measuredWidth > contentWidth && contentWidth > 0
      ? contentWidth / measuredWidth
      : 1;
  const hasWideText = /[^\x20-\x7e]/.test(text);
  const ascent = hasWideText ? 0.88 : 0.891;
  const descent = hasWideText ? 0.12 : 0.216;
  const baseline =
    topY -
    ((lineBoxHeight - (ascent + descent) * fontPt) / 2 +
      ascent * fontPt);

  if (horizontalScale < 1) {
    commands.push("q");
    commands.push(
      `${horizontalScale.toFixed(5)} 0 0 1 ${(x * (1 - horizontalScale)).toFixed(3)} 0 cm`,
    );
  }
  let cursor = x;
  for (const run of runs) {
    commands.push("BT");
    commands.push(
      `${run.wide ? "/F2" : run.italic ? "/F3" : "/F1"} ${fontPt.toFixed(3)} Tf`,
    );
    commands.push(
      `1 0 0 1 ${cursor.toFixed(3)} ${baseline.toFixed(3)} Tm`,
    );
    if (run.wide) {
      commands.push(`<${encodePdfSimSunHex(run.text)}> Tj`);
    } else {
      commands.push(`(${escapePdfAsciiText(run.text)}) Tj`);
    }
    commands.push("ET");
    cursor += measurePdfRun(
      run.text,
      run.wide,
      fontPt,
      run.italic,
    );
  }
  if (horizontalScale < 1) {
    commands.push("Q");
  }
}

function drawPdfLabel(commands, item, x, topY) {
  const width = PDF_LABEL_WIDTH;
  const height = PDF_LABEL_HEIGHT;
  const border = PDF_LABEL_BORDER;
  const padding = PDF_LABEL_PADDING;
  const labelBottom = topY - height;
  const content = {
    x: x + border + padding,
    y: labelBottom + border + padding,
    width: width - (border + padding) * 2,
    height: height - (border + padding) * 2,
  };
  const lines = getA4LabelLines(item);

  commands.push("q");
  commands.push("0 0 0 RG");
  commands.push(`${border.toFixed(4)} w`);
  commands.push(
    `${(x + border / 2).toFixed(3)} ${(labelBottom + border / 2).toFixed(3)} ${(width - border).toFixed(3)} ${(height - border).toFixed(3)} re S`,
  );
  commands.push(
    `${content.x.toFixed(3)} ${content.y.toFixed(3)} ${content.width.toFixed(3)} ${content.height.toFixed(3)} re W n`,
  );
  if (!lines.length) {
    commands.push("Q");
    return;
  }

  const naturalHeight = lines.reduce(
    (total, line) => total + line.fontPt * line.scale * line.lineHeight,
    0,
  );
  const fitRatio =
    naturalHeight > 0 ? Math.min(1, content.height / naturalHeight) : 1;
  const lineBoxes = lines.map(
    (line) => line.fontPt * line.scale * line.lineHeight * fitRatio,
  );
  const usedHeight = lineBoxes.reduce((total, value) => total + value, 0);
  const gap =
    lines.length > 1
      ? Math.max(0, (content.height - usedHeight) / (lines.length - 1))
      : 0;
  let currentTop = content.y + content.height;
  lines.forEach((line, index) => {
    const fontPt = line.fontPt * line.scale;
    drawPdfTextLine(
      commands,
      line,
      content.x,
      currentTop,
      fontPt,
      lineBoxes[index],
      content.width,
    );
    currentTop -= lineBoxes[index] + gap;
  });
  commands.push("Q");
}

function createVectorPdfBlob(pageContents) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [];
  let byteLength = 0;
  const pushBytes = (bytes) => {
    parts.push(bytes);
    byteLength += bytes.length;
  };
  const pushText = (text) => pushBytes(encoder.encode(text));
  const beginObject = (id) => {
    offsets[id] = byteLength;
    pushText(`${id} 0 obj\n`);
  };
  const endObject = () => pushText("endobj\n");

  pushText("%PDF-1.7\n");
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const pageObjectIds = pageContents.map(
    (_, index) => `${10 + index * 2} 0 R`,
  );
  beginObject(1);
  pushText(
    "<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>\n",
  );
  endObject();
  beginObject(2);
  pushText(
    `<< /Type /Pages /Kids [${pageObjectIds.join(" ")}] /Count ${pageContents.length} >>\n`,
  );
  endObject();
  beginObject(3);
  pushText(
    `<< /Type /Font /Subtype /TrueType /BaseFont /TimesNewRomanPSMT /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [${TIMES_NEW_ROMAN_WIDTHS.join(" ")}] /FontDescriptor 7 0 R >>\n`,
  );
  endObject();
  beginObject(4);
  pushText(
    "<< /Type /Font /Subtype /Type0 /BaseFont /SimSun /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>\n",
  );
  endObject();
  beginObject(5);
  pushText(
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /SimSun /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 6 0 R /DW 1000 /CIDToGIDMap /Identity >>\n",
  );
  endObject();
  beginObject(6);
  pushText(
    "<< /Type /FontDescriptor /FontName /SimSun /Flags 4 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>\n",
  );
  endObject();
  beginObject(7);
  pushText(
    "<< /Type /FontDescriptor /FontName /TimesNewRomanPSMT /Flags 34 /FontBBox [-568 -307 2046 1007] /ItalicAngle 0 /Ascent 891 /Descent -216 /CapHeight 662 /StemV 80 >>\n",
  );
  endObject();
  beginObject(8);
  pushText(
    `<< /Type /Font /Subtype /TrueType /BaseFont /TimesNewRomanPS-ItalicMT /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [${TIMES_NEW_ROMAN_ITALIC_WIDTHS.join(" ")}] /FontDescriptor 9 0 R >>\n`,
  );
  endObject();
  beginObject(9);
  pushText(
    "<< /Type /FontDescriptor /FontName /TimesNewRomanPS-ItalicMT /Flags 98 /FontBBox [-498 -268 1330 989] /ItalicAngle -15.5 /Ascent 891 /Descent -216 /CapHeight 662 /StemV 80 >>\n",
  );
  endObject();

  pageContents.forEach((content, index) => {
    const pageId = 10 + index * 2;
    const contentId = pageId + 1;
    beginObject(pageId);
    pushText(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PAGE_WIDTH_PT} ${A4_PAGE_HEIGHT_PT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 8 0 R >> >> /Contents ${contentId} 0 R >>\n`,
    );
    endObject();
    const contentBytes = encoder.encode(content);
    beginObject(contentId);
    pushText(`<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushText("endstream\n");
    endObject();
  });

  const objectCount = 9 + pageContents.length * 2;
  const xrefOffset = byteLength;
  pushText(`xref\n0 ${objectCount + 1}\n`);
  pushText("0000000000 65535 f \n");
  for (let id = 1; id <= objectCount; id += 1) {
    pushText(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  return new Blob(parts, { type: "application/pdf" });
}

async function buildA4PdfBlob() {
  const columns = Math.min(7, Math.max(4, Number(a4Columns) || 7));
  const capacity = columns * 31;
  const chunks = [];
  for (let index = 0; index < a4Items.length; index += capacity) {
    chunks.push(a4Items.slice(index, index + capacity));
  }
  const pageContents = chunks.map((chunk) => {
    const commands = ["0 0 0 rg"];
    chunk.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = (9 + column * 26) * PDF_MM_TO_PT;
      const topY = A4_PAGE_HEIGHT_PT - (9 + row * 9) * PDF_MM_TO_PT;
      drawPdfLabel(commands, item, x, topY);
    });
    return commands.join("\n");
  });
  return createVectorPdfBlob(pageContents);
}

const WORD_LABEL_WIDTH_TWIPS = 1417;
const WORD_LABEL_HEIGHT_TWIPS = 454;
const WORD_LABEL_GAP_TWIPS = 57;
const WORD_LABEL_BORDER_TWIPS = 20;
const WORD_LABEL_MARGIN_X_TWIPS = 26;
const WORD_LABEL_CONTENT_WIDTH_PT =
  (WORD_LABEL_WIDTH_TWIPS -
    WORD_LABEL_BORDER_TWIPS -
    WORD_LABEL_MARGIN_X_TWIPS * 2) /
  20;
const WORD_LABEL_CONTENT_HEIGHT_TWIPS =
  WORD_LABEL_HEIGHT_TWIPS - WORD_LABEL_BORDER_TWIPS;

function escapeWordXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function wordRunProperties(fontHalfPoints, italic = false) {
  return `
    <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/>
    ${italic ? "<w:i/><w:iCs/>" : ""}
    <w:sz w:val="${fontHalfPoints}"/>
    <w:szCs w:val="${fontHalfPoints}"/>
    <w:lang w:val="en-US" w:eastAsia="zh-CN"/>
  `;
}

function getWordLineBoxTwips(line) {
  const sizePt = line.fontPt * line.scale;
  const factor =
    line.fontPt >= 5
      ? 1.1
      : Math.max(line.lineHeight, 1.15);
  return Math.max(20, Math.round(sizePt * factor * 20));
}

function buildWordParagraph(line, afterTwips, lineBoxTwips) {
  const requestedPt = line.fontPt * line.scale;
  const measuredWidth = measurePdfLine(line, requestedPt);
  const fitRatio =
    measuredWidth > WORD_LABEL_CONTENT_WIDTH_PT
      ? WORD_LABEL_CONTENT_WIDTH_PT / measuredWidth
      : 1;
  const fontHalfPoints = Math.max(
    2,
    Math.round(requestedPt * fitRatio * 2),
  );
  const runProps = wordRunProperties(fontHalfPoints);
  const runs = splitPdfStyledRuns(line);
  const runXml = runs.length
    ? runs
        .map((run) => {
          const props = wordRunProperties(fontHalfPoints, run.italic);
          return `
            <w:r>
              <w:rPr>${props}</w:rPr>
              <w:t xml:space="preserve">${escapeWordXml(run.text)}</w:t>
            </w:r>
          `;
        })
        .join("")
    : `<w:r><w:rPr>${runProps}</w:rPr><w:t xml:space="preserve"></w:t></w:r>`;
  return `
    <w:p>
      <w:pPr>
        <w:spacing w:before="0" w:after="${afterTwips}" w:line="${lineBoxTwips}" w:lineRule="exact"/>
        <w:widowControl w:val="0"/>
        <w:jc w:val="left"/>
        <w:rPr>${runProps}</w:rPr>
      </w:pPr>
      ${runXml}
    </w:p>
  `;
}

function buildWordLabelCell(item) {
  const lines = getA4LabelLines(item);
  const naturalBoxes = lines.map(getWordLineBoxTwips);
  const naturalHeight = naturalBoxes.reduce(
    (total, value) => total + value,
    0,
  );
  const fitRatio =
    naturalHeight > WORD_LABEL_CONTENT_HEIGHT_TWIPS
      ? WORD_LABEL_CONTENT_HEIGHT_TWIPS / naturalHeight
      : 1;
  const lineBoxes = naturalBoxes.map((value) =>
    Math.max(20, Math.round(value * fitRatio)),
  );
  const usedHeight = lineBoxes.reduce((total, value) => total + value, 0);
  const gapTwips =
    lines.length > 1
      ? Math.max(
          0,
          Math.floor(
            (WORD_LABEL_CONTENT_HEIGHT_TWIPS - usedHeight) /
              (lines.length - 1),
          ),
        )
      : 0;
  const paragraphs = lines.length
    ? lines
        .map((line, index) =>
          buildWordParagraph(
            line,
            index < lines.length - 1 ? gapTwips : 0,
            lineBoxes[index],
          ),
        )
        .join("")
    : `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>`;
  const borders = `
    <w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  `;
  return `
    <w:tc>
      <w:tcPr>
        <w:tcW w:w="${WORD_LABEL_WIDTH_TWIPS}" w:type="dxa"/>
        <w:tcBorders>${borders}</w:tcBorders>
        <w:tcMar>
          <w:top w:w="0" w:type="dxa"/>
          <w:left w:w="${WORD_LABEL_MARGIN_X_TWIPS}" w:type="dxa"/>
          <w:bottom w:w="0" w:type="dxa"/>
          <w:right w:w="${WORD_LABEL_MARGIN_X_TWIPS}" w:type="dxa"/>
        </w:tcMar>
        <w:vAlign w:val="top"/>
      </w:tcPr>
      ${paragraphs}
    </w:tc>
  `;
}

function buildWordSpacerCell(widthTwips) {
  return `
    <w:tc>
      <w:tcPr>
        <w:tcW w:w="${widthTwips}" w:type="dxa"/>
        <w:tcBorders>
          <w:top w:val="nil"/><w:left w:val="nil"/>
          <w:bottom w:val="nil"/><w:right w:val="nil"/>
        </w:tcBorders>
        <w:tcMar>
          <w:top w:w="0" w:type="dxa"/>
          <w:left w:w="0" w:type="dxa"/>
          <w:bottom w:w="0" w:type="dxa"/>
          <w:right w:w="0" w:type="dxa"/>
        </w:tcMar>
      </w:tcPr>
      <w:p>
        <w:pPr>
          <w:spacing w:before="0" w:after="0" w:line="10" w:lineRule="exact"/>
          <w:rPr><w:sz w:val="1"/><w:szCs w:val="1"/></w:rPr>
        </w:pPr>
      </w:p>
    </w:tc>
  `;
}

function buildWordLabelRow(rowItems, columns) {
  const cells = [];
  rowItems.forEach((item, index) => {
    cells.push(buildWordLabelCell(item));
    if (index < rowItems.length - 1) {
      cells.push(buildWordSpacerCell(WORD_LABEL_GAP_TWIPS));
    }
  });
  return `
    <w:tr>
      <w:trPr>
        <w:trHeight w:val="${WORD_LABEL_HEIGHT_TWIPS}" w:hRule="exact"/>
        <w:cantSplit/>
      </w:trPr>
      ${cells.join("")}
    </w:tr>
  `;
}

function buildWordSpacerRow(columns) {
  const cells = [];
  for (let index = 0; index < columns; index += 1) {
    cells.push(buildWordSpacerCell(WORD_LABEL_WIDTH_TWIPS));
    if (index < columns - 1) {
      cells.push(buildWordSpacerCell(WORD_LABEL_GAP_TWIPS));
    }
  }
  return `
    <w:tr>
      <w:trPr>
        <w:trHeight w:val="${WORD_LABEL_GAP_TWIPS}" w:hRule="exact"/>
        <w:cantSplit/>
      </w:trPr>
      ${cells.join("")}
    </w:tr>
  `;
}

function buildWordTable(items, columns) {
  const tableWidth =
    columns * WORD_LABEL_WIDTH_TWIPS +
    (columns - 1) * WORD_LABEL_GAP_TWIPS;
  const gridColumns = [];
  for (let index = 0; index < columns; index += 1) {
    gridColumns.push(`<w:gridCol w:w="${WORD_LABEL_WIDTH_TWIPS}"/>`);
    if (index < columns - 1) {
      gridColumns.push(`<w:gridCol w:w="${WORD_LABEL_GAP_TWIPS}"/>`);
    }
  }
  const rows = [];
  const rowCount = Math.ceil(items.length / columns);
  for (let row = 0; row < rowCount; row += 1) {
    const rowItems = items.slice(row * columns, (row + 1) * columns);
    rows.push(buildWordLabelRow(rowItems, columns));
    if (row < rowCount - 1) {
      rows.push(buildWordSpacerRow(columns));
    }
  }
  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${tableWidth}" w:type="dxa"/>
        <w:jc w:val="left"/>
        <w:tblLayout w:type="fixed"/>
        <w:tblBorders>
          <w:top w:val="nil"/><w:left w:val="nil"/>
          <w:bottom w:val="nil"/><w:right w:val="nil"/>
          <w:insideH w:val="nil"/><w:insideV w:val="nil"/>
        </w:tblBorders>
        <w:tblCellMar>
          <w:top w:w="0" w:type="dxa"/>
          <w:left w:w="0" w:type="dxa"/>
          <w:bottom w:w="0" w:type="dxa"/>
          <w:right w:w="0" w:type="dxa"/>
        </w:tblCellMar>
      </w:tblPr>
      <w:tblGrid>${gridColumns.join("")}</w:tblGrid>
      ${rows.join("")}
    </w:tbl>
  `;
}

function buildWordPageBreak() {
  return `
    <w:p>
      <w:pPr>
        <w:spacing w:before="0" w:after="0" w:line="10" w:lineRule="exact"/>
        <w:rPr><w:sz w:val="1"/><w:szCs w:val="1"/></w:rPr>
      </w:pPr>
      <w:r>
        <w:rPr><w:sz w:val="1"/><w:szCs w:val="1"/></w:rPr>
        <w:br w:type="page"/>
      </w:r>
    </w:p>
  `;
}

function buildDocumentXml(pageTables) {
  const body = [];
  pageTables.forEach((tableXml, index) => {
    body.push(tableXml);
    if (index < pageTables.length - 1) {
      body.push(buildWordPageBreak());
    }
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${body.join("")}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="510" w:right="510" w:bottom="510" w:left="510" w:header="0" w:footer="0" w:gutter="0"/>
      <w:cols w:space="720"/>
      <w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/>
        <w:sz w:val="8"/>
        <w:szCs w:val="8"/>
        <w:lang w:val="en-US" w:eastAsia="zh-CN"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="0"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="table" w:default="1" w:styleId="TableNormal">
    <w:name w:val="Normal Table"/>
  </w:style>
</w:styles>`;
}

function buildContentTypesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
}

function buildRootRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function buildDocumentRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
}

function buildCorePropsXml() {
  const timestamp = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>双翅目标本标签</dc:title>
  <dc:creator>沈阳大学生命科学与工程学院双翅目标本库</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:modified>
</cp:coreProperties>`;
}

function buildAppPropsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Diptera Collection</Application>
</Properties>`;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value =
        value & 1
          ? 0xedb88320 ^ (value >>> 1)
          : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let value = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    value =
      CRC32_TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function createStoreZipBlob(files, contentType) {
  const encoder = new TextEncoder();
  const parts = [];
  const centralParts = [];
  const now = new Date();
  const dosTime =
    ((now.getHours() & 31) << 11) |
    ((now.getMinutes() & 63) << 5) |
    (Math.floor(now.getSeconds() / 2) & 31);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) |
    (((now.getMonth() + 1) & 15) << 5) |
    (now.getDate() & 31);
  let offset = 0;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const dataBytes =
      typeof file.content === "string"
        ? encoder.encode(file.content)
        : file.content;
    const checksum = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, dataBytes.length, true);
    localView.setUint32(22, dataBytes.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    parts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, dataBytes.length, true);
    centralView.setUint32(24, dataBytes.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + dataBytes.length;
  });

  const centralOffset = offset;
  let centralSize = 0;
  centralParts.forEach((part) => {
    parts.push(part);
    centralSize += part.length;
  });
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, centralOffset, true);
  endView.setUint16(20, 0, true);
  parts.push(end);
  return new Blob(parts, { type: contentType });
}

function buildA4WordBlob() {
  const columns = Math.min(7, Math.max(4, Number(a4Columns) || 7));
  const capacity = columns * 31;
  const chunks = [];
  for (let index = 0; index < a4Items.length; index += capacity) {
    chunks.push(a4Items.slice(index, index + capacity));
  }
  const pageTables = chunks.map((chunk) =>
    buildWordTable(chunk, columns),
  );
  return createStoreZipBlob(
    [
      { name: "[Content_Types].xml", content: buildContentTypesXml() },
      { name: "_rels/.rels", content: buildRootRelsXml() },
      { name: "word/document.xml", content: buildDocumentXml(pageTables) },
      { name: "word/styles.xml", content: buildStylesXml() },
      {
        name: "word/_rels/document.xml.rels",
        content: buildDocumentRelsXml(),
      },
      { name: "docProps/core.xml", content: buildCorePropsXml() },
      { name: "docProps/app.xml", content: buildAppPropsXml() },
    ],
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
}

function setA4Zoom(nextZoom, options = {}) {
  const save = options.save !== false;
  const clamped = Math.min(
    2.5,
    Math.max(0.5, Math.round(Number(nextZoom || 1) * 10) / 10),
  );
  a4Zoom = clamped;
  const slider = $("#a4Zoom");
  if (slider) slider.value = String(Math.round(a4Zoom * 100));
  const value = $("#a4ZoomValue");
  if (value) value.textContent = `${Math.round(a4Zoom * 100)}%`;
  $$("#a4Pages .a4-sheet").forEach((sheet) => {
    sheet.style.setProperty("--a4-zoom", String(a4Zoom));
  });
  if (save) saveA4Layout();
  updateA4HorizontalScroll();
}

function handleA4PreviewWheel(event) {
  if (!event.deltaY) return;
  event.preventDefault();
  const now = performance.now();
  if (now - a4LastWheelZoomAt < 55) return;
  a4LastWheelZoomAt = now;
  setA4Zoom(a4Zoom + (event.deltaY < 0 ? 0.1 : -0.1));
}

function updateA4HorizontalScroll() {
  const scroll = $("#a4PreviewScroll");
  const bar = $("#a4HorizontalScroll");
  const track = $("#a4HorizontalTrack");
  const thumb = $("#a4HorizontalThumb");
  if (!scroll || !bar || !track || !thumb) return;

  const viewportWidth = scroll.clientWidth;
  const contentWidth = scroll.scrollWidth;
  const maxScroll = Math.max(0, contentWidth - viewportWidth);
  const disabled = maxScroll < 2 || contentWidth <= 0;
  bar.classList.toggle("is-disabled", disabled);
  bar.setAttribute("aria-disabled", String(disabled));

  const trackWidth = Math.max(0, track.clientWidth);
  const thumbWidth = disabled
    ? trackWidth
    : Math.max(
        42,
        Math.min(
          trackWidth,
          (trackWidth * viewportWidth) / contentWidth,
        ),
      );
  thumb.style.width = `${thumbWidth}px`;
  const travel = Math.max(0, trackWidth - thumbWidth);
  const progress = maxScroll > 0 ? scroll.scrollLeft / maxScroll : 0;
  thumb.style.transform = `translateX(${Math.max(0, Math.min(1, progress)) * travel}px)`;
  thumb.style.pointerEvents = disabled ? "none" : "";
  thumb.setAttribute(
    "aria-valuenow",
    String(maxScroll > 0 ? Math.round(progress * 100) : 0),
  );
}

function scrollA4Horizontal(direction) {
  const scroll = $("#a4PreviewScroll");
  if (!scroll) return;
  const maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
  if (!maxScroll) return;
  const amount = Math.max(140, scroll.clientWidth * 0.65);
  scroll.scrollBy({ left: direction * amount, behavior: "smooth" });
}

function handleA4HorizontalThumbDown(event) {
  if (event.button !== 0) return;
  const scroll = $("#a4PreviewScroll");
  const track = $("#a4HorizontalTrack");
  const thumb = $("#a4HorizontalThumb");
  if (!scroll || !track || !thumb) return;
  const maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
  if (!maxScroll) return;
  event.preventDefault();
  event.stopPropagation();
  const thumbWidth = thumb.getBoundingClientRect().width;
  a4HorizontalDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startScroll: scroll.scrollLeft,
    maxScroll,
    travel: Math.max(1, track.clientWidth - thumbWidth),
  };
  thumb.setPointerCapture?.(event.pointerId);
  document.body.classList.add("a4-horizontal-dragging");
}

function handleA4HorizontalTrackDown(event) {
  if (event.button !== 0 || event.target.closest("#a4HorizontalThumb")) {
    return;
  }
  const scroll = $("#a4PreviewScroll");
  const track = $("#a4HorizontalTrack");
  if (!scroll || !track) return;
  const maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
  if (!maxScroll) return;
  const rect = track.getBoundingClientRect();
  const ratio = Math.max(
    0,
    Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)),
  );
  scroll.scrollLeft = maxScroll * ratio;
  updateA4HorizontalScroll();
}

function handleA4HorizontalPointerMove(event) {
  if (
    !a4HorizontalDragState ||
    event.pointerId !== a4HorizontalDragState.pointerId
  ) {
    return;
  }
  const scroll = $("#a4PreviewScroll");
  if (!scroll) return;
  const deltaX = event.clientX - a4HorizontalDragState.startX;
  scroll.scrollLeft =
    a4HorizontalDragState.startScroll +
    (deltaX / a4HorizontalDragState.travel) *
      a4HorizontalDragState.maxScroll;
  updateA4HorizontalScroll();
}

function handleA4HorizontalPointerUp(event) {
  if (
    !a4HorizontalDragState ||
    event.pointerId !== a4HorizontalDragState.pointerId
  ) {
    return;
  }
  const thumb = $("#a4HorizontalThumb");
  thumb?.releasePointerCapture?.(event.pointerId);
  a4HorizontalDragState = null;
  document.body.classList.remove("a4-horizontal-dragging");
  updateA4HorizontalScroll();
}

function renderA4Editor() {
  const pages = $("#a4Pages");
  if (!pages) return;
  upgradeA4ItemsMarkup();
  updateA4UndoButton();
  $("#a4Columns").value = String(a4Columns);
  $("#a4Zoom").value = String(Math.round(a4Zoom * 100));
  $("#a4ZoomValue").textContent = `${Math.round(a4Zoom * 100)}%`;
  updateA4ItemControls();

  if (!a4Items.length) {
    pages.innerHTML = `
      <div class="a4-empty">
        <div>还没有加入打印标签</div>
      </div>
    `;
    requestAnimationFrame(updateA4HorizontalScroll);
    return;
  }

  const capacity = a4Columns * 31;
  const chunks = [];
  for (let index = 0; index < a4Items.length; index += capacity) {
    chunks.push(a4Items.slice(index, index + capacity));
  }

  pages.innerHTML = chunks
    .map(
      (chunk) => `
        <section
          class="a4-sheet"
          style="--a4-columns:${a4Columns};--a4-zoom:${a4Zoom}"
        >
          <div class="a4-grid">
            ${chunk
              .map(
                (item) => `
                  <div class="a4-label-wrapper">
                    <div
                      class="a4-label ${item.type}-label ${
                        item.id === activeA4ItemId ? "active" : ""
                      }"
                      contenteditable="true"
                      spellcheck="false"
                      data-a4-item-id="${escapeHtml(item.id)}"
                      style="--label-font-scale:${item.fontScale || 1}"
                    >${item.contentHtml}</div>
                  </div>
                `,
              )
              .join("")}
          </div>
        </section>
      `,
    )
    .join("");
  requestAnimationFrame(updateA4HorizontalScroll);
}

function updateA4ItemControls() {
  const controls = $("#a4ItemControls");
  if (!controls) return;
  controls.hidden = !a4Items.some((item) => item.id === activeA4ItemId);
}

function handleA4Focus(event) {
  const label = event.target.closest("[data-a4-item-id]");
  if (!label) return;
  a4EditingItemId = null;
  activeA4ItemId = label.dataset.a4ItemId;
  document.querySelectorAll(".a4-label.active").forEach((item) => {
    item.classList.remove("active");
  });
  label.classList.add("active");
  updateA4ItemControls();
}

function handleA4FocusOut(event) {
  if (event.target.closest("[data-a4-item-id]")) {
    a4EditingItemId = null;
  }
}

function handleA4Input(event) {
  const label = event.target.closest("[data-a4-item-id]");
  if (!label) return;
  const item = a4Items.find((entry) => entry.id === label.dataset.a4ItemId);
  if (!item) return;
  if (a4EditingItemId !== item.id) {
    pushA4Undo();
    a4EditingItemId = item.id;
  }
  item.contentHtml = label.innerHTML;
  item.customEdited = true;
  saveA4Layout();
}

function handleA4ItemAction(event) {
  const button = event.target.closest("[data-a4-action]");
  if (!button) return;
  const index = a4Items.findIndex((item) => item.id === activeA4ItemId);
  if (index < 0) return;
  const item = a4Items[index];
  const action = button.dataset.a4Action;
  pushA4Undo();

  if (action === "font-down") {
    item.fontScale = Math.max(0.55, Number(item.fontScale || 1) - 0.1);
  }
  if (action === "font-up") {
    item.fontScale = Math.min(1.6, Number(item.fontScale || 1) + 0.1);
  }
  if (action === "duplicate") {
    const duplicate = {
      ...item,
      id: makeId(),
      contentHtml: item.contentHtml,
    };
    a4Items.splice(index + 1, 0, duplicate);
    activeA4ItemId = duplicate.id;
  }
  if (action === "delete") {
    a4Items.splice(index, 1);
    activeA4ItemId =
      a4Items[index]?.id || a4Items[index - 1]?.id || null;
  }

  saveA4Layout();
  renderA4Editor();
}

async function exportA4Pdf() {
  if (!a4Items.length) {
    showToast("请先加入需要打印的标签");
    return;
  }
  const button = $("#exportA4PdfButton");
  const buttonText = button?.querySelector("span");
  if (button?.disabled) return;
  const originalText = buttonText?.textContent || "导出 PDF";
  if (button) button.disabled = true;
  if (buttonText) buttonText.textContent = "正在生成…";
  try {
    showToast("正在生成 A4 PDF…");
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await ensureTaxonomyCatalog().catch(() => {});
    upgradeA4ItemsMarkup();
    const pdfBlob = await buildA4PdfBlob();
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const stamp =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `-${pad(now.getHours())}${pad(now.getMinutes())}`;
    downloadBlob(
      pdfBlob,
      `双翅目标本标签-${stamp}.pdf`,
      "application/pdf",
    );
    showToast("PDF 已下载");
  } catch (error) {
    console.error("导出 A4 PDF 失败", error);
    showToast("PDF 生成失败，请重试");
  } finally {
    if (button) button.disabled = false;
    if (buttonText) buttonText.textContent = originalText;
  }
}

async function exportA4Word() {
  if (!a4Items.length) {
    showToast("请先加入需要打印的标签");
    return;
  }
  const button = $("#exportA4WordButton");
  const buttonText = button?.querySelector("span");
  if (button?.disabled) return;
  const originalText = buttonText?.textContent || "导出 Word";
  if (button) button.disabled = true;
  if (buttonText) buttonText.textContent = "正在生成…";
  try {
    showToast("正在生成 Word 文件…");
    await ensureTaxonomyCatalog().catch(() => {});
    upgradeA4ItemsMarkup();
    const wordBlob = buildA4WordBlob();
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const stamp =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `-${pad(now.getHours())}${pad(now.getMinutes())}`;
    downloadBlob(
      wordBlob,
      `双翅目标本标签-${stamp}.docx`,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    showToast("Word 文件已下载");
  } catch (error) {
    console.error("导出 A4 Word 失败", error);
    showToast("Word 文件生成失败，请重试");
  } finally {
    if (button) button.disabled = false;
    if (buttonText) buttonText.textContent = originalText;
  }
}

function buildPrintSet(record) {
  if (record.recordType === "originalBottle") {
    return `
      <div class="print-set single-label">
        ${buildCollectionLabel(record)}
      </div>
    `;
  }
  return `
    <div class="print-set">
      ${buildCollectionLabel(record)}
      ${buildLocationLabel(record)}
    </div>
  `;
}

const COLLECTION_HABITAT_TERMS = [
  "村间粪堆",
  "腐烂牛尸",
  "山间灌木",
  "牛粪堆",
  "山脚下",
  "山脚",
  "山腰",
  "山顶",
  "草原",
  "杂草",
  "牛粪",
  "农田",
  "林间",
  "林下",
  "灌木",
  "水库",
  "湖边",
  "小河",
  "垃圾",
  "厕所",
  "腐叶",
  "粪堆",
  "牛尸",
  "蓝花",
  "野草",
  "草地",
];
const PROVINCE_BADGE_CHARACTERS =
  "蒙黑桂藏宁新京津沪渝冀豫云辽吉湘皖鲁苏浙赣鄂粤琼川贵陕甘青闽晋";

function getCollectionHabitatTokens(record) {
  const tokens = new Set();
  const habitat = String(record.habitat || "").trim();
  const method = String(record.method || "").trim();
  const add = (value) => {
    const normalized = String(value || "").trim();
    if (normalized.length >= 2) tokens.add(normalized);
  };
  add(habitat);
  habitat
    .split(/[、，,；;。.\s]+/)
    .filter(Boolean)
    .forEach((part) => {
      add(part);
      if (method) add(part.replaceAll(method, ""));
      add(
        part.replace(
          /(附近|周围|旁边|中|上|下|边|旁|堆|地|区)$/,
          "",
        ),
      );
      for (let length = 2; length <= Math.min(6, part.length); length += 1) {
        add(part.slice(0, length));
      }
    });
  return [...tokens].sort((a, b) => b.length - a.length);
}

function isCollectionMethodText(text, record) {
  const value = String(text || "");
  const method = String(record.method || "").trim();
  if (method && value.includes(method)) return true;
  return ["扫网", "黄盘", "捕蝇笼", "灯诱", "水盘", "马氏网", "诱蝇笼", "网捕", "手捡"].some(
    (item) => value.includes(item),
  );
}

function isLikelyCollectionHabitatText(text, tokens, record) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value || isCollectionMethodText(value, record)) return false;
  if (tokens.some((token) => value.includes(token))) return true;
  return COLLECTION_HABITAT_TERMS.some((term) => value.includes(term));
}

function removeTrailingCollectionHabitat(text, tokens, record) {
  let value = String(text || "").replace(/\s+$/, "");
  if (!value) return value;
  let changed = true;
  while (changed) {
    changed = false;
    for (const token of tokens) {
      const pattern = new RegExp(
        `\\s*${escapeRegExp(token)}\\s*$`,
      );
      if (pattern.test(value)) {
        value = value.replace(pattern, "").replace(/\s+$/, "");
        changed = true;
        break;
      }
    }
    if (changed) continue;
    const trailing = value.match(/^(.*?)(\s+)(\S+)$/);
    if (
      trailing &&
      isLikelyCollectionHabitatText(trailing[3], tokens, record)
    ) {
      value = trailing[1].replace(/\s+$/, "");
      changed = true;
    }
  }
  return value;
}

function removeHabitatFromCollectionLine(line, index, record, tokens) {
  let value = line;
  if (index === 0) {
    const badgeMatch = value.match(
      new RegExp(`([${PROVINCE_BADGE_CHARACTERS}])(.*)$`),
    );
    if (badgeMatch) {
      const rest = badgeMatch[2].trim();
      if (
        rest &&
        !isCollectionMethodText(rest, record) &&
        isLikelyCollectionHabitatText(rest, tokens, record)
      ) {
        value = value
          .slice(0, value.length - badgeMatch[2].length)
          .replace(/\s+$/, "");
      }
    }
  } else if (index === 1) {
    const coordinateMatch = value.match(/E\d/);
    if (coordinateMatch && coordinateMatch.index > 0) {
      const prefix = value.slice(0, coordinateMatch.index);
      const coordinates = value.slice(coordinateMatch.index);
      const cleaned = removeTrailingCollectionHabitat(
        prefix,
        tokens,
        record,
      );
      value = `${cleaned ? `${cleaned} ` : ""}${coordinates}`;
    } else {
      value = removeTrailingCollectionHabitat(value, tokens, record);
    }
  }
  return value;
}

function removeHabitatFromCollectionLines(record, lines) {
  const tokens = getCollectionHabitatTokens(record);
  return lines.map((line, index) =>
    removeHabitatFromCollectionLine(line, index, record, tokens),
  );
}

function stripHabitatFromCollectionLocality(value, record, tokens) {
  let result = String(value || "");
  result = result.replace(
    /[（(]([^（）()]*)[）)]/g,
    (match, inner) =>
      isLikelyCollectionHabitatText(inner, tokens, record) ? "" : match,
  );
  return removeTrailingCollectionHabitat(result, tokens, record).trim();
}

function buildCollectionLabel(record) {
  const importedLines = record.collectionLabel?.lines;
  if (Array.isArray(importedLines) && importedLines.length) {
    const lines = removeHabitatFromCollectionLines(
      record,
      importedLines,
    )
      .map((line, index) => {
        const strong =
          index === 0 || index === importedLines.length - 1
            ? " collection-line-strong"
            : "";
        return `<div class="collection-line${strong}">${escapeHtml(line)}</div>`;
      })
      .join("");
    return `<article class="print-label collection-label imported-collection-label">${lines}</article>`;
  }
  const collection = resolveCollectionData(record);
  const badge = provinceBadge(collection.province);
  const habitatTokens = getCollectionHabitatTokens(record);
  const firstLine = [
    collectionNumberWithPrefix(collection.bottleNo || ""),
    badge,
  ]
    .filter(Boolean)
    .join("   ");
  const locality = stripHabitatFromCollectionLocality(
    collection.labelLocality || collection.locality || "地点未填写",
    record,
    habitatTokens,
  );
  const longitude = coordinateText("E", collection.longitude);
  const latitude = coordinateText("N", collection.latitude);
  const elevation = collection.elevation
    ? `${elevationValue(collection.elevation)}m`
    : "";
  const coordinateLine = [longitude + latitude, elevation]
    .filter(Boolean)
    .join("  ");
  const dateLine = `${collection.collector || ""}${collection.collectionDate || ""}`;
  return `
    <article class="print-label collection-label">
      <div class="collection-line collection-line-strong">${escapeHtml(firstLine)}</div>
      <div class="collection-line">${escapeHtml(locality)}</div>
      <div class="collection-line">${escapeHtml(coordinateLine)}</div>
      <div class="collection-line">${escapeHtml(dateLine)}</div>
    </article>
  `;
}

function isDeterminedSpeciesRecord(record) {
  const species = String(record.species || "").trim();
  if (!species) return false;
  if (record.rank === "形态种" || record.rank === "种团") return false;
  return !/^sp\.?(?:\s|$)|^spp\.?(?:\s|$)|^sp\s+\d/i.test(
    species,
  );
}

function getSpeciesLatinName(record) {
  const rawSpecies = String(record.species || "").trim();
  if (!rawSpecies) return "";
  const genus = String(record.genus || "").trim();
  if (!genus) return rawSpecies;
  if (rawSpecies.toLowerCase().startsWith(`${genus.toLowerCase()} `)) {
    return rawSpecies;
  }
  return `${genus} ${rawSpecies}`;
}

function getSpeciesChineseName(record) {
  if (record.speciesChinese) return String(record.speciesChinese).trim();
  if (!taxonomyCatalog) return "";
  const entry = findSpeciesEntry(
    record.group,
    record.family,
    record.genus,
    record.species,
  );
  return entry?.chinese || "";
}

function taxonLatinHtml(text) {
  return `<em class="taxon-latin">${escapeHtml(text)}</em>`;
}

function buildLocationLabel(record) {
  if (record.recordType === "originalBottle") {
    return `
      <article class="print-label location-label">
        <div class="location-code">${escapeHtml(buildLocationCode(record))}</div>
        <div class="location-line">属：</div>
        <div class="location-line">种：</div>
      </article>
    `;
  }
  const genusPieces = [];
  if (record.genus) {
    const genusLatin = [
      record.genus,
      record.subgenus ? `(${record.subgenus})` : "",
    ]
      .filter(Boolean)
      .join(" ");
    genusPieces.push(taxonLatinHtml(genusLatin));
  }
  if (record.genusChinese) {
    genusPieces.push(escapeHtml(record.genusChinese));
  }
  const secondLine = `属：${genusPieces.join(" ")}`;

  const rawSpecies = String(record.species || "").trim();
  const determinedSpecies = isDeterminedSpeciesRecord(record);
  const speciesChinese = determinedSpecies
    ? getSpeciesChineseName(record)
    : "";
  const speciesLatin = getSpeciesLatinName(record);
  let speciesHtml = "";
  if (speciesLatin) {
    if (determinedSpecies) {
      speciesHtml = taxonLatinHtml(speciesLatin);
    } else {
      const genus = String(record.genus || "").trim();
      if (
        genus &&
        speciesLatin.toLowerCase().startsWith(`${genus.toLowerCase()} `)
      ) {
        speciesHtml =
          `${taxonLatinHtml(genus)} ` +
          escapeHtml(speciesLatin.slice(genus.length + 1));
      } else {
        speciesHtml = escapeHtml(speciesLatin);
      }
    }
  }
  if (speciesChinese) {
    speciesHtml += ` <span class="species-chinese">${escapeHtml(speciesChinese)}</span>`;
  }
  const thirdLine = `种：${speciesHtml}`;
  return `
    <article class="print-label location-label">
      <div class="location-code">${escapeHtml(buildLocationCode(record))}</div>
      <div class="location-line">${secondLine}</div>
      <div class="location-line">${thirdLine}</div>
    </article>
  `;
}

function getA4SourceRecord(item) {
  if (!item?.recordId) return null;
  if (item.sourceKind === "original") {
    return getOriginal(item.recordId);
  }
  return getRecord(item.recordId) || getOriginal(item.recordId);
}

function normalizeA4MarkupForCompare(html) {
  return String(html || "")
    .replace(/>\s+</g, "><")
    .trim();
}

function buildLegacyLocationContentHtml(record) {
  if (record.recordType === "originalBottle") {
    return (
      `<div class="location-code">${escapeHtml(buildLocationCode(record))}</div>` +
      `<div class="location-line">属：</div>` +
      `<div class="location-line">种：</div>`
    );
  }
  const genusLatinText = [
    record.genus,
    record.subgenus ? `(${record.subgenus})` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const genusText = [record.genusChinese, genusLatinText]
    .filter(Boolean)
    .join(" ");
  const speciesText = record.species
    ? [record.genus, record.species].filter(Boolean).join(" ")
    : "";
  return (
    `<div class="location-code">${escapeHtml(buildLocationCode(record))}</div>` +
    `<div class="location-line">${escapeHtml(`属：${genusText}`)}</div>` +
    `<div class="location-line">${escapeHtml(`种：${speciesText}`)}</div>`
  );
}

function buildLegacyCollectionContentHtml(record) {
  const importedLines = record.collectionLabel?.lines;
  if (Array.isArray(importedLines) && importedLines.length) {
    return importedLines
      .map((line, index) => {
        const strong =
          index === 0 || index === importedLines.length - 1
            ? " collection-line-strong"
            : "";
        return `<div class="collection-line${strong}">${escapeHtml(line)}</div>`;
      })
      .join("");
  }
  const collection = resolveCollectionData(record);
  const badge = provinceBadge(collection.province);
  const firstLine = [
    collectionNumberWithPrefix(collection.bottleNo || ""),
    badge,
    collection.habitat,
  ]
    .filter(Boolean)
    .join("   ");
  const locality =
    collection.labelLocality || collection.locality || "地点未填写";
  const longitude = coordinateText("E", collection.longitude);
  const latitude = coordinateText("N", collection.latitude);
  const elevation = collection.elevation
    ? `${elevationValue(collection.elevation)}m`
    : "";
  const coordinateLine = [longitude + latitude, elevation]
    .filter(Boolean)
    .join("  ");
  const dateLine = `${collection.collector || ""}${collection.collectionDate || ""}`;
  return (
    `<div class="collection-line collection-line-strong">${escapeHtml(firstLine)}</div>` +
    `<div class="collection-line">${escapeHtml(locality)}</div>` +
    `<div class="collection-line">${escapeHtml(coordinateLine)}</div>` +
    `<div class="collection-line">${escapeHtml(dateLine)}</div>`
  );
}

function upgradeA4ItemsMarkup() {
  let changed = false;
  a4Items.forEach((item) => {
    const record = getA4SourceRecord(item);
    if (!record) return;
    if (typeof item.customEdited !== "boolean") {
      const legacy =
        item.type === "location"
          ? buildLegacyLocationContentHtml(record)
          : buildLegacyCollectionContentHtml(record);
      item.customEdited =
        normalizeA4MarkupForCompare(item.contentHtml) !==
        normalizeA4MarkupForCompare(legacy);
      changed = true;
    }
    if (!item.customEdited) {
      const fresh = labelInnerHtml(
        item.type === "location"
          ? buildLocationLabel(record)
          : buildCollectionLabel(record),
      );
      if (item.contentHtml !== fresh) {
        item.contentHtml = fresh;
        changed = true;
      }
    }
  });
  if (changed) saveA4Layout();
}

function buildLocationCode(record) {
  if (record.recordType === "originalBottle") {
    return collectionNumberWithPrefix(record.bottleNo || record.barcode || "");
  }

  const collection = resolveCollectionData(record);
  const collectionNo = collectionNumberWithPrefix(
    record.originalBottle || collection.bottleNo || record.bottleNo || "",
  );
  const familyCode = getFamilyCode(record);

  if (record.group === "CAL") {
    const coarseCode = getCalyptrataeCoarseCode(record) || "CAL";
    return [collectionNo, coarseCode, familyCode].filter(Boolean).join("-");
  }

  if (record.group === "PHO" || record.group === "ULI") {
    return [collectionNo, familyCode || record.group].filter(Boolean).join("-");
  }

  return record.bottleNo || collectionNo;
}

function getLabelValidationIssue(record) {
  if (!record || record.recordType === "originalBottle") return "";
  if (!record.family) {
    return "定位签缺少科：请先填写科中文名和拉丁名。";
  }
  const expectedLatin = FAMILY_INDEX.get(record.family);
  if (!expectedLatin || record.familyLatin !== expectedLatin) {
    return "科中文名与拉丁名不匹配，请重新选择科。";
  }
  if (!getFamilyCode(record)) {
    return "这个科还没有可靠的科代码，请先补充科代码对照。";
  }
  if (record.group === "CAL" && !getCalyptrataeCoarseCode(record)) {
    return "有瓣定位签缺少粗分类编号，请从有瓣分瓶继续生成。";
  }
  if (record.species && !record.genus) {
    return "填写种名时必须同时填写属中文名和属拉丁名。";
  }
  if (record.genus || record.genusChinese) {
    if (!record.genus || !record.genusChinese) {
      return "属中文名和属拉丁名必须同时填写。";
    }
    if (!record.taxonVerified) {
      return "请勾选“科、属中文名与拉丁名已核对”后再打印。";
    }
  }
  return "";
}

function getFamilyCode(record) {
  return (
    FAMILY_CODE_BY_LATIN[record.familyLatin] ||
    FAMILY_CODE_BY_CN[record.family] ||
    ""
  );
}

function collectionNumberWithPrefix(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const compact = text.replace(/[\s_-]/g, "");
  return /^NM/i.test(compact) ? text : `NM${text}`;
}

function inferYear(value) {
  const text = String(value || "").trim();
  return /^\d{4}/.test(text) ? text.slice(0, 4) : "";
}

function getCalyptrataeCoarseCode(record) {
  const candidates = [record.parentBottle, record.bottleNo].filter(Boolean);
  for (const candidate of candidates) {
    const numbered = String(candidate).match(/CAL[-_]?(\d{1,3})/i);
    if (numbered) {
      return `CAL${String(Number(numbered[1])).padStart(2, "0")}`;
    }
    if (/CAL/i.test(String(candidate))) {
      return "CAL";
    }
  }
  return "";
}

function resolveCollectionData(record) {
  const original =
    record.recordType === "originalBottle"
      ? record
      : appState.originalBottles.find(
          (item) =>
            item.id === record.sourceOriginalId ||
            item.bottleNo === record.originalBottle ||
            item.barcode === record.originalBottle,
        );
  return {
    bottleNo:
      original?.bottleNo || record.originalBottle || record.bottleNo || "",
    province: original?.province || "",
    habitat: original?.habitat || record.habitat || "",
    locality: original?.locality || record.locality || "",
    labelLocality:
      original?.labelLocality || record.locality || "",
    longitude:
      original?.longitudeStart || original?.longitudeEnd || "",
    latitude: original?.latitudeStart || original?.latitudeEnd || "",
    elevation: original?.elevationStart || original?.elevationEnd || "",
    collector: original?.collector || record.collector || "",
    collectionDate:
      original?.collectionDate || record.collectionDate || "",
    method: original?.method || record.method || "",
  };
}

function provinceBadge(province) {
  const value = String(province || "");
  const badges = [
    ["内蒙古", "蒙"],
    ["黑龙江", "黑"],
    ["广西", "桂"],
    ["西藏", "藏"],
    ["宁夏", "宁"],
    ["新疆", "新"],
    ["北京", "京"],
    ["天津", "津"],
    ["上海", "沪"],
    ["重庆", "渝"],
    ["河北", "冀"],
    ["河南", "豫"],
    ["云南", "云"],
    ["辽宁", "辽"],
    ["吉林", "吉"],
    ["湖南", "湘"],
    ["安徽", "皖"],
    ["山东", "鲁"],
    ["江苏", "苏"],
    ["浙江", "浙"],
    ["江西", "赣"],
    ["湖北", "鄂"],
    ["广东", "粤"],
    ["海南", "琼"],
    ["四川", "川"],
    ["贵州", "贵"],
    ["陕西", "陕"],
    ["甘肃", "甘"],
    ["青海", "青"],
    ["福建", "闽"],
    ["山西", "晋"],
  ];
  return badges.find(([name]) => value.includes(name))?.[1] || "";
}

function coordinateText(prefix, value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.toUpperCase().startsWith(prefix) ? text : `${prefix}${text}`;
}

function elevationValue(value) {
  return String(value || "")
    .trim()
    .replace(/\s*(米|m)$/i, "");
}

function fitLabelText(root) {
  root
    .querySelectorAll(".collection-line, .location-line, .location-code")
    .forEach((line) => {
      line.style.transform = "";
      const available = line.clientWidth;
      const natural = line.scrollWidth;
      if (available > 0 && natural > available) {
        const ratio = Math.min(1, (available - 1) / natural);
        line.style.transform = `scaleX(${ratio})`;
      }
    });
}

function openSelectedInLabelView() {
  const entities = getSelectedPrintEntities();
  if (!entities.length) {
    showToast("请先在瓶库中勾选记录");
    return;
  }
  labelPreviewId = entities[0].key;
  setView("labels");
  renderLabelView();
}

function printRecords(records, copies = 1) {
  if (!records.length) return;
  printEntities(
    records.map((record) => ({
      key: labelEntityKey(
        record.recordType === "originalBottle" ? "original" : "record",
        record.id,
      ),
      kind: record.recordType === "originalBottle" ? "original" : "record",
      record,
    })),
    copies,
  );
}

function printEntities(entities, copies = 1) {
  if (!entities.length) return;
  const invalid = entities
    .map((entity) => ({
      entity,
      issue: getLabelValidationIssue(entity.record),
    }))
    .find((item) => item.issue);
  if (invalid) {
    showToast(`${invalid.entity.record.bottleNo}：${invalid.issue}`);
    return;
  }
  const safeCopies = Math.max(1, Math.min(99, Number(copies) || 1));
  const sets = entities.flatMap((entity) =>
    Array.from({ length: safeCopies }, () => buildPrintSet(entity.record)),
  );
  const printRoot = $("#printRoot");
  printRoot.innerHTML = `
    <section class="print-page">
      ${sets.join("")}
    </section>
  `;
  printRoot.classList.add("measure-labels");
  fitLabelText(printRoot);
  printRoot.classList.remove("measure-labels");
  printRoot.setAttribute("aria-hidden", "false");
  window.print();
}

function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons({
      attrs: {
        "stroke-width": 1.8,
        "aria-hidden": "true",
      },
    });
  }
}

function openRecordDialog(record = null, options = {}) {
  const focusStorage = Boolean(options.focusStorage);
  const sourceRecord = options.sourceRecord || null;
  const sourceOriginal = options.sourceOriginal || null;
  const downstreamContext = Boolean(
    sourceRecord || sourceOriginal || record?.parentBottle,
  );
  const isNewDownstream = !record && Boolean(sourceRecord || sourceOriginal);
  $("#recordFirstSectionTitle").textContent = downstreamContext
    ? "瓶与溯源"
    : "瓶与采集";
  $("#recordFirstSectionDescription").textContent = downstreamContext
    ? "只保留原瓶号和上一瓶号"
    : "固定瓶号与原采集瓶";
  const form = $("#recordForm");
  form.reset();
  $("#recordModalEyebrow").textContent = record
    ? "编辑记录"
    : sourceRecord
      ? "继续分瓶"
      : "新增记录";
  $("#recordModalTitle").textContent = record
    ? "编辑瓶记录"
    : sourceRecord
      ? `从 ${sourceRecord.bottleNo} 分瓶`
      : "登记新瓶";
  $("#recordId").value = record?.id || "";
  $("#sourceOriginalId").value = record?.sourceOriginalId || "";
  $("#parentRecordId").value = record?.parentRecordId || "";

  const today = new Date().toISOString().slice(0, 10);
  $("#collectionDate").value = record?.collectionDate || today;
  $("#detDate").value = record?.detDate || today;
  $("#quantity").value = record?.quantity ?? 1;
  $("#detStatus").value = record?.detStatus || "待鉴定";
  $("#bottleType").value =
    record?.bottleType || (sourceRecord ? "批量" : "单头");
  $("#group").value = record?.group || sourceRecord?.group || "CAL";
  populateFamilySelect($("#group").value, record?.family || "");

  [
    "bottleNo",
    "originalBottle",
    "parentBottle",
    "collector",
    "locality",
    "method",
    "habitat",
    "familyLatin",
    "subfamily",
    "subfamilyLatin",
    "genusChinese",
    "genus",
    "subgenus",
    "speciesGroup",
    "species",
    "rank",
    "determiner",
    "dnaId",
    "cabinet",
    "shelf",
    "box",
    "slot",
    "notes",
  ].forEach((id) => {
    const field = document.getElementById(id);
    if (field) field.value = record?.[id] ?? "";
  });
  const collectionFieldIds = [
    "collectionDate",
    "collector",
    "locality",
    "method",
    "habitat",
  ];
  collectionFieldIds.forEach((id) => {
    const field = document.getElementById(id);
    field.closest("label").hidden = downstreamContext;
    if (isNewDownstream) field.value = "";
  });

  if (record?.family && !$("#familyLatin").value) {
    $("#familyLatin").value = FAMILY_INDEX.get(record.family) || "";
  }
  $("#taxonVerified").checked = Boolean(record?.taxonVerified);
  if (sourceOriginal && !record) {
    $("#sourceOriginalId").value = sourceOriginal.id;
    $("#originalBottle").value = sourceOriginal.bottleNo;
    $("#parentBottle").value = sourceOriginal.bottleNo;
    $("#notes").value = `原瓶：${sourceOriginal.bottleNo}`;
  }
  if (sourceRecord && !record) {
    const sourceOriginalRecord = appState.originalBottles.find(
      (item) =>
        item.id === sourceRecord.sourceOriginalId ||
        item.bottleNo === sourceRecord.originalBottle,
    );
    $("#parentRecordId").value = sourceRecord.id;
    $("#sourceOriginalId").value =
      sourceRecord.sourceOriginalId || sourceOriginalRecord?.id || "";
    $("#bottleNo").value = nextChildBottleNo(sourceRecord);
    $("#originalBottle").value =
      sourceRecord.originalBottle || sourceOriginalRecord?.bottleNo || "";
    $("#parentBottle").value = sourceRecord.bottleNo;
    $("#notes").value = `父瓶：${sourceRecord.bottleNo}`;
  }
  updateTaxonomyPreview();
  updateTaxonomyCatalogStatus();
  ensureTaxonomyCatalog()
    .then(syncTaxonomyCatalogToForm)
    .catch(() => {});
  $("#recordDialog").showModal();
  renderIcons();

  if (focusStorage) {
    window.setTimeout(() => {
      $("#cabinet").focus();
      $("#cabinet").scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  } else {
    window.setTimeout(() => $("#bottleNo").focus(), 60);
  }
}

function startChildFromRecord(sourceRecord) {
  closeDrawer();
  openRecordDialog(null, { sourceRecord });
}

function nextChildBottleNo(parent) {
  const parentBottleNo =
    typeof parent === "string" ? parent : String(parent?.bottleNo || "");
  let prefix = parentBottleNo;
  if (typeof parent === "object" && parent?.family) {
    const collectionNo =
      parent.originalBottle || resolveCollectionData(parent).bottleNo || "";
    const familyCode =
      getFamilyCode(parent) ||
      GROUP_META[parent.group]?.short ||
      parent.group ||
      "";
    if (collectionNo && familyCode) {
      const familyBase = `${collectionNo}-${familyCode}`;
      prefix = parentBottleNo.startsWith(`${familyBase}-`)
        ? parentBottleNo
        : familyBase;
    }
  }
  prefix = `${prefix}-`;
  const pattern = new RegExp(`^${escapeRegExp(prefix)}(\\d{2,3})$`, "i");
  const used = appState.records
    .map((record) => record.bottleNo.match(pattern)?.[1])
    .filter(Boolean)
    .map(Number);
  const next = used.length ? Math.max(...used) + 1 : 1;
  return `${prefix}${String(next).padStart(2, "0")}`;
}

function syncOriginalBottleFields() {
  const bottleNo = $("#originalBottle").value.trim();
  const original = appState.originalBottles.find(
    (record) =>
      record.bottleNo === bottleNo || record.barcode === bottleNo,
  );
  if (!original) return;
  $("#sourceOriginalId").value = original.id;
  if (!$("#parentBottle").value) {
    $("#parentBottle").value = original.bottleNo;
  }
  if (!$("#collectionDate").value) {
    $("#collectionDate").value = dateInputValue(original.collectionDate);
  }
  if (!$("#collector").value) {
    $("#collector").value = original.collector || "";
  }
  if (!$("#locality").value) {
    $("#locality").value =
      original.labelLocality ||
      [original.province, original.county, original.locality]
        .filter(Boolean)
        .join(" ");
  }
  if (!$("#method").value) {
    $("#method").value = original.method || "";
  }
  if (!$("#habitat").value) {
    $("#habitat").value = original.habitat || "";
  }
}

async function handleRecordSubmit(event) {
  event.preventDefault();
  const existingId = $("#recordId").value;
  const existing = existingId ? getRecord(existingId) : null;
  const data = collectFormData();

  if (!data.bottleNo) {
    showToast("瓶号不能为空");
    $("#bottleNo").focus();
    return;
  }

  const duplicate = appState.records.find(
    (record) =>
      record.id !== existingId &&
      record.bottleNo.toLowerCase() === data.bottleNo.toLowerCase(),
  );
  if (duplicate) {
    showToast("这个瓶号已经存在");
    $("#bottleNo").focus();
    return;
  }

  if (existing) {
    updateRecord(existing, data);
  } else {
    createRecord(data);
  }

  bottlePeriod = "today";
  $("#recordDialog").close();
  renderAll();
  persistState();
  showToast(existing ? "记录已更新" : "瓶记录已添加");
}

function collectFormData() {
  const numberValue = Number($("#quantity").value || 0);
  return {
    bottleNo: $("#bottleNo").value.trim(),
    originalBottle: $("#originalBottle").value.trim(),
    parentBottle: $("#parentBottle").value.trim(),
    collectionDate: $("#collectionDate").value,
    collector: $("#collector").value.trim(),
    locality: $("#locality").value.trim(),
    method: $("#method").value.trim(),
    habitat: $("#habitat").value.trim(),
    group: $("#group").value,
    family: $("#family").value,
    familyLatin: $("#familyLatin").value.trim(),
    subfamily: $("#subfamily").value.trim(),
    subfamilyLatin: $("#subfamilyLatin").value.trim(),
    rank: $("#rank").value,
    genus: $("#genus").value.trim(),
    genusChinese: $("#genusChinese").value.trim(),
    subgenus: $("#subgenus").value.trim(),
    speciesGroup: $("#speciesGroup").value.trim(),
    species: $("#species").value.trim(),
    detStatus: $("#detStatus").value,
    taxonVerified: $("#taxonVerified").checked,
    determiner: $("#determiner").value.trim(),
    detDate: $("#detDate").value,
    bottleType: $("#bottleType").value,
    quantity: Number.isFinite(numberValue) ? numberValue : 0,
    dnaId: $("#dnaId").value.trim(),
    cabinet: $("#cabinet").value.trim(),
    shelf: $("#shelf").value.trim(),
    box: $("#box").value.trim(),
    slot: $("#slot").value.trim(),
    notes: $("#notes").value.trim(),
    sourceOriginalId: $("#sourceOriginalId").value,
    parentRecordId: $("#parentRecordId").value,
  };
}

function createRecord(data) {
  const timestamp = new Date().toISOString();
  const record = {
    id: makeId(),
    ...data,
    isSample: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    history: [
      {
        at: timestamp,
        type: "created",
        message: data.parentRecordId
          ? `从父瓶 ${data.parentBottle} 继续分瓶`
          : "创建瓶记录",
      },
    ],
  };
  appState.records.push(record);
  addActivity("created", `新增瓶 ${record.bottleNo}`, record.id);
  labelPreviewId = labelEntityKey("record", record.id);
  selectedForPrint.add(labelEntityKey("record", record.id));
}

function updateRecord(existing, data) {
  const oldBottleNo = existing.bottleNo;
  const oldLocation = getLocationLabel(existing);
  const oldTaxon = `${getTaxonTitleText(existing)} · ${existing.detStatus || ""}`;
  const timestamp = new Date().toISOString();
  Object.assign(existing, data, {
    isSample: false,
    updatedAt: timestamp,
  });
  if (oldBottleNo !== existing.bottleNo) {
    appState.records
      .filter((record) => record.parentRecordId === existing.id)
      .forEach((record) => {
        record.parentBottle = existing.bottleNo;
        record.updatedAt = timestamp;
      });
  }
  const newLocation = getLocationLabel(existing);
  const newTaxon = `${getTaxonTitleText(existing)} · ${existing.detStatus || ""}`;

  if (oldLocation !== newLocation) {
    existing.history.unshift({
      at: timestamp,
      type: "location",
      message: `位置：${oldLocation} → ${newLocation}`,
    });
  }
  if (oldTaxon !== newTaxon) {
    existing.history.unshift({
      at: timestamp,
      type: "determination",
      message: `鉴定：${oldTaxon} → ${newTaxon}`,
    });
  }
  if (oldLocation === newLocation && oldTaxon === newTaxon) {
    existing.history.unshift({
      at: timestamp,
      type: "updated",
      message: "更新瓶记录",
    });
  }
  addActivity("updated", `更新瓶 ${existing.bottleNo}`, existing.id);
}

function updateTaxonomyPreview() {
  const preview = {
    group: $("#group").value,
    family: $("#family").value,
    familyLatin: $("#familyLatin").value.trim(),
    subfamily: $("#subfamily").value.trim(),
    genusChinese: $("#genusChinese").value.trim(),
    genus: $("#genus").value.trim(),
    subgenus: $("#subgenus").value.trim(),
    speciesGroup: $("#speciesGroup").value.trim(),
    species: $("#species").value.trim(),
    rank: $("#rank").value,
  };
  const title = getTaxonTitleText(preview);
  const rank = getEffectiveRank(preview);
  const genusPair = [preview.genusChinese, preview.genus]
    .filter(Boolean)
    .join(" ");
  const familyPair = [preview.family, preview.familyLatin]
    .filter(Boolean)
    .join(" ");
  $("#taxonomyPreview strong").textContent =
    `${title} · ${rank}${familyPair ? ` · 科：${familyPair}` : ""}${genusPair ? ` · 属：${genusPair}` : ""}`;
}

function generateBottleNo() {
  const parentRecordId = $("#parentRecordId").value;
  if (parentRecordId) {
    const parent = getRecord(parentRecordId);
    if (parent) {
      $("#bottleNo").value = nextChildBottleNo(parent);
      $("#parentBottle").value = parent.bottleNo;
      return;
    }
  }
  const original = $("#originalBottle").value.trim();
  const group = $("#group").value;
  if (!original) {
    showToast("请先填写原采集瓶");
    $("#originalBottle").focus();
    return;
  }
  const familyCode = getFamilyCode({
    group,
    family: $("#family").value.trim(),
    familyLatin: $("#familyLatin").value.trim(),
  });
  const code =
    group === "CAL"
      ? "CAL"
      : familyCode || GROUP_META[group]?.short || group;
  const prefix = `${original}-${code}`;
  const pattern = new RegExp(
    `^${escapeRegExp(prefix)}-(\\d{2,3})$`,
    "i",
  );
  const used = appState.records
    .map((record) => record.bottleNo.match(pattern)?.[1])
    .filter(Boolean)
    .map(Number);
  const next = `${String((used.length ? Math.max(...used) : 0) + 1).padStart(2, "0")}`;
  $("#bottleNo").value = `${prefix}-${next}`;
  if (!$("#parentBottle").value) {
    $("#parentBottle").value = original;
  }
}

function openOriginalDetail(originalId) {
  const record = getOriginal(originalId);
  if (!record) return;
  activeOriginalId = record.id;
  activeRecordId = null;
  $("#detailBottleNo").textContent = record.bottleNo;
  renderOriginalDetail(record);
  $("#detailDrawer").classList.add("open");
  $("#detailDrawer").setAttribute("aria-hidden", "false");
  $("#drawerScrim").classList.add("open");
}

function renderOriginalDetail(record) {
  const rawEntries = Object.entries(record.sourceRaw || {});
  $("#detailBody").innerHTML = `
    <div class="detail-actions">
      <button class="button primary compact" type="button" data-original-detail-action="split">
        <i data-lucide="split"></i>
        <span>从这瓶分瓶</span>
      </button>
      <button class="button secondary compact" type="button" data-original-detail-action="edit">
        <i data-lucide="pencil"></i>
        <span>编辑原瓶</span>
      </button>
      <button class="button secondary compact" type="button" data-original-detail-action="print">
        <i data-lucide="printer"></i>
        <span>打印两签</span>
      </button>
      <button class="icon-button" type="button" data-original-detail-action="copy" aria-label="复制原瓶号" title="复制原瓶号">
        <i data-lucide="copy"></i>
      </button>
    </div>

    <section class="detail-section">
      <div class="detail-taxon">
        <strong>${escapeHtml(record.bottleNo)}</strong>
        <span>${escapeHtml(record.status || "原瓶")} · ${escapeHtml(record.preservationStatus || "保藏未填写")}</span>
      </div>
    </section>

    <section class="detail-section">
      <h3>采集</h3>
      <div class="detail-grid">
        ${detailField("采集日期", record.collectionDate || "—")}
        ${detailField("采集人", record.collector || "—")}
        ${detailField("采集时段", record.collectionTime || "—")}
        ${detailField("采集方法", record.method || "—")}
        ${detailField("省市", record.province || "—")}
        ${detailField("区县", record.county || "—")}
        ${detailField("地点", record.locality || "—")}
        ${detailField("小标签地点", record.labelLocality || "—")}
      </div>
    </section>

    <section class="detail-section">
      <h3>生境与坐标</h3>
      <div class="detail-grid">
        ${detailField("生境", record.habitat || "—")}
        ${detailField(
          "海拔",
          record.elevationStart || record.elevationEnd || "—",
        )}
        ${detailField(
          "经度 E",
          record.longitudeStart || record.longitudeEnd || "—",
        )}
        ${detailField(
          "纬度 N",
          record.latitudeStart || record.latitudeEnd || "—",
        )}
      </div>
    </section>

    <section class="detail-section">
      <h3>保藏与位置</h3>
      <div class="detail-location">${escapeHtml(getAnyLocationLabel(record) || "原瓶柜位未填写")}</div>
      <div class="detail-grid" style="margin-top:12px">
        ${detailField("保藏状态", record.preservationStatus || "—")}
        ${detailField("保藏地点", record.preservationLocation || "—")}
        ${detailField("保藏方式", record.preservationMethod || "—")}
      </div>
    </section>

    <section class="detail-section">
      <h3>来源</h3>
      <div class="detail-grid">
        ${detailField("来源文件", record.sourceFile || "—")}
        ${detailField("Sheet", record.sourceSheet || "—")}
        ${detailField("源行号", record.sourceRow || "—")}
      </div>
      ${
        rawEntries.length
          ? `
            <details class="raw-details">
              <summary>原始字段（${rawEntries.length}）</summary>
              <div class="raw-grid">
                ${rawEntries
                  .map(
                    ([key, value]) => `
                      <div>
                        <span>${escapeHtml(key)}</span>
                        <strong>${escapeHtml(value)}</strong>
                      </div>
                    `,
                  )
                  .join("")}
              </div>
            </details>
          `
          : ""
      }
    </section>
  `;

  $("#detailBody")
    .querySelectorAll("[data-original-detail-action]")
    .forEach((button) => {
      button.addEventListener("click", () =>
        handleOriginalDetailAction(button.dataset.originalDetailAction, record),
      );
    });
  renderIcons();
}

async function handleOriginalDetailAction(action, record) {
  if (action === "edit") {
    closeDrawer();
    openOriginalDialog(record);
    return;
  }
  if (action === "split") {
    startChildFromOriginal(record);
    return;
  }
  if (action === "print") {
    printRecords([record]);
    return;
  }
  if (action === "copy") {
    await copyText(record.bottleNo);
    showToast("原瓶号已复制");
  }
}

function startChildFromOriginal(original) {
  closeDrawer();
  openRecordDialog(null, { sourceOriginal: original });
}

function openOriginalDialog(record) {
  $("#originalId").value = record.id;
  $("#originalModalTitle").textContent = `编辑原瓶 ${record.bottleNo}`;
  const fields = {
    originalBarcode: record.bottleNo || record.barcode,
    originalCollectionDate: record.collectionDate || "",
    originalCollector: record.collector || "",
    originalCollectionTime: record.collectionTime || "",
    originalMethod: record.method || "",
    originalCountry: record.country || "",
    originalProvince: record.province || "",
    originalCounty: record.county || "",
    originalLocality: record.locality || "",
    originalLabelLocality: record.labelLocality || "",
    originalHabitat: record.habitat || "",
    originalElevation: record.elevationStart ?? "",
    originalLongitude: record.longitudeStart || "",
    originalLatitude: record.latitudeStart || "",
    originalPreservationStatus: record.preservationStatus || "",
    originalPreservationLocation: record.preservationLocation || "",
    originalPreservationMethod: record.preservationMethod || "",
    originalCabinet: record.cabinet || "",
    originalShelf: record.shelf || "",
    originalBox: record.box || "",
    originalSlot: record.slot || "",
    originalNotes: record.notes || "",
  };
  Object.entries(fields).forEach(([id, value]) => {
    document.getElementById(id).value = value;
  });
  $("#originalDialog").showModal();
  renderIcons();
  window.setTimeout(() => $("#originalBarcode").focus(), 60);
}

function handleOriginalSubmit(event) {
  event.preventDefault();
  const record = getOriginal($("#originalId").value);
  if (!record) return;
  const newBottleNo = $("#originalBarcode").value.trim();
  if (!newBottleNo) {
    showToast("原瓶号不能为空");
    return;
  }
  const duplicate = appState.originalBottles.find(
    (item) =>
      item.id !== record.id &&
      item.bottleNo.toLowerCase() === newBottleNo.toLowerCase(),
  );
  if (duplicate) {
    showToast("这个原瓶号已经存在");
    return;
  }

  const timestamp = new Date().toISOString();
  Object.assign(record, {
    bottleNo: newBottleNo,
    barcode: newBottleNo,
    collectionNo: newBottleNo,
    collectionDate: $("#originalCollectionDate").value.trim(),
    collector: $("#originalCollector").value.trim(),
    collectionTime: $("#originalCollectionTime").value.trim(),
    method: $("#originalMethod").value.trim(),
    country: $("#originalCountry").value.trim(),
    province: $("#originalProvince").value.trim(),
    county: $("#originalCounty").value.trim(),
    locality: $("#originalLocality").value.trim(),
    labelLocality: $("#originalLabelLocality").value.trim(),
    habitat: $("#originalHabitat").value.trim(),
    elevationStart: $("#originalElevation").value.trim(),
    longitudeStart: $("#originalLongitude").value.trim(),
    latitudeStart: $("#originalLatitude").value.trim(),
    preservationStatus: $("#originalPreservationStatus").value.trim(),
    preservationLocation: $("#originalPreservationLocation").value.trim(),
    preservationMethod: $("#originalPreservationMethod").value.trim(),
    cabinet: $("#originalCabinet").value.trim(),
    shelf: $("#originalShelf").value.trim(),
    box: $("#originalBox").value.trim(),
    slot: $("#originalSlot").value.trim(),
    notes: $("#originalNotes").value.trim(),
    updatedAt: timestamp,
  });
  record.status =
    record.collector || record.collectionDate || record.locality
      ? "原瓶"
      : "待补录";
  record.history = Array.isArray(record.history) ? record.history : [];
  record.history.unshift({
    at: timestamp,
    type: "updated",
    message: "更新原瓶记录",
  });
  addActivity("updated", `更新原瓶 ${record.bottleNo}`, record.id);
  $("#originalDialog").close();
  renderAll();
  persistState();
  showToast("原瓶记录已更新");
}

function openDetail(recordId) {
  const record = getRecord(recordId);
  if (!record) return;
  activeRecordId = record.id;
  $("#detailBottleNo").textContent = record.bottleNo;
  renderDetail(record);
  $("#detailDrawer").classList.add("open");
  $("#detailDrawer").setAttribute("aria-hidden", "false");
  $("#drawerScrim").classList.add("open");
}

function renderDetail(record) {
  const collection = resolveCollectionData(record);
  const collectionLocality =
    collection.locality ||
    collection.labelLocality ||
    record.locality ||
    record.labelLocality ||
    "—";
  const familyText = record.family
    ? `${record.family}${record.familyLatin ? ` · ${record.familyLatin}` : ""}`
    : groupDisplayName(record.group);
  const path = buildTracePath(record);
  const history = Array.isArray(record.history) ? record.history : [];
  $("#detailBody").innerHTML = `
    <div class="detail-actions">
      <button class="button primary compact" type="button" data-detail-action="edit">
        <i data-lucide="pencil"></i>
        <span>编辑记录</span>
      </button>
      <button class="button secondary compact" type="button" data-detail-action="split">
        <i data-lucide="split"></i>
        <span>继续分瓶</span>
      </button>
      <button class="button secondary compact" type="button" data-detail-action="move">
        <i data-lucide="move"></i>
        <span>移动位置</span>
      </button>
      <button class="button secondary compact" type="button" data-detail-action="print">
        <i data-lucide="printer"></i>
        <span>两签预览</span>
      </button>
      <button class="icon-button" type="button" data-detail-action="copy" aria-label="复制瓶号" title="复制瓶号">
        <i data-lucide="copy"></i>
      </button>
      <button class="icon-button" type="button" data-detail-action="delete" aria-label="删除记录" title="删除记录">
        <i data-lucide="trash-2"></i>
      </button>
    </div>

    <section class="detail-section">
      <div class="detail-taxon">
        <strong>${getTaxonTitleHtml(record)}</strong>
        <span>${escapeHtml(getEffectiveRank(record))} · ${escapeHtml(record.detStatus || "待鉴定")}</span>
      </div>
    </section>

    <section class="detail-section">
      <h3>分类</h3>
      <div class="detail-grid">
        ${detailField("类群", groupFullName(record.group))}
        ${detailField("科", familyText)}
        ${detailField("亚科", record.subfamily || "—")}
        ${detailField(
          "属",
          [record.genusChinese, record.genus].filter(Boolean).join(" ") || "—",
        )}
        ${detailField("亚属", record.subgenus || "—")}
        ${detailField("种团", record.speciesGroup || "—")}
        ${detailField("种", record.species || "—")}
        ${detailField("鉴定人", record.determiner || "—")}
      </div>
    </section>

    <section class="detail-section">
      <h3>存放位置</h3>
      <div class="detail-location">${escapeHtml(getLocationLabel(record))}</div>
    </section>

    <section class="detail-section">
      <h3>溯源</h3>
      <div class="detail-grid">
        ${detailField("原采集瓶", record.originalBottle || "—")}
        ${detailField("父瓶", record.parentBottle || "—")}
        ${detailField("瓶类型", record.bottleType || "—")}
        ${detailField("数量", `${record.quantity ?? 0} 头`)}
        ${detailField("DNA / 提取号", record.dnaId || "—")}
        ${detailField("路径", path)}
      </div>
    </section>

    <section class="detail-section">
      <h3>采集</h3>
      <div class="detail-grid">
        ${detailField("日期", collection.collectionDate || "—")}
        ${detailField("采集人", collection.collector || "—")}
        ${detailField("采集地", collectionLocality)}
        ${detailField("方式", collection.method || "—")}
        ${detailField("生境", collection.habitat || "—")}
        ${detailField("更新", formatDateTime(record.updatedAt))}
      </div>
    </section>

    ${
      record.notes
        ? `
          <section class="detail-section">
            <h3>备注</h3>
            <p class="detail-notes">${escapeHtml(record.notes)}</p>
          </section>
        `
        : ""
    }

    <section class="detail-section">
      <h3>记录历史</h3>
      <div class="history-list">
        ${
          history.length
            ? history
                .map(
                  (item) => `
                    <div class="history-item">
                      <span class="history-dot"></span>
                      <div>
                        <p>${escapeHtml(item.message)}</p>
                        <span>${escapeHtml(formatDateTime(item.at))}</span>
                      </div>
                    </div>
                  `,
                )
                .join("")
            : '<p class="taxon-subline">暂无历史记录</p>'
        }
      </div>
    </section>
  `;

  $("#detailBody")
    .querySelectorAll("[data-detail-action]")
    .forEach((button) => {
      button.addEventListener("click", () =>
        handleDetailAction(button.dataset.detailAction, record),
      );
    });
  renderIcons();
}

function detailField(label, value) {
  return `
    <div class="detail-field">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value || "—")}</strong>
    </div>
  `;
}

async function handleDetailAction(action, record) {
  if (action === "edit") {
    closeDrawer();
    openRecordDialog(record);
    return;
  }
  if (action === "split") {
    startChildFromRecord(record);
    return;
  }
  if (action === "move") {
    closeDrawer();
    openRecordDialog(record, { focusStorage: true });
    return;
  }
  if (action === "print") {
    selectedForPrint.add(labelEntityKey("record", record.id));
    labelPreviewId = labelEntityKey("record", record.id);
    closeDrawer();
    setView("labels");
    renderLabelView();
    return;
  }
  if (action === "copy") {
    await copyText(record.bottleNo);
    showToast("瓶号已复制");
    return;
  }
  if (action === "delete") {
    if (appState.records.some((item) => item.parentRecordId === record.id)) {
      showToast("这瓶还有下级分瓶，先处理下级记录");
      return;
    }
    if (!window.confirm(`确定删除 ${record.bottleNo}？`)) return;
    appState.records = appState.records.filter((item) => item.id !== record.id);
    selectedForPrint.delete(labelEntityKey("record", record.id));
    addActivity("deleted", `删除瓶 ${record.bottleNo}`, record.id);
    closeDrawer();
    renderAll();
    persistState();
    showToast("记录已删除");
  }
}

function closeDrawer() {
  activeRecordId = null;
  activeOriginalId = null;
  $("#detailDrawer")?.classList.remove("open");
  $("#detailDrawer")?.setAttribute("aria-hidden", "true");
  $("#drawerScrim")?.classList.remove("open");
}

function closeMobileSidebar() {
  document.body.classList.remove("sidebar-open");
}

function handleRecordLinkClick(event) {
  const button = event.target.closest("[data-open-record]");
  if (button) {
    openDetail(button.dataset.openRecord);
    return;
  }
  const originalButton = event.target.closest("[data-open-original]");
  if (originalButton) {
    openOriginalDetail(originalButton.dataset.openOriginal);
  }
}

function getRecord(id) {
  return appState.records.find((record) => record.id === id);
}

function getOriginal(id) {
  return appState.originalBottles.find((record) => record.id === id);
}

function originalSearchText(record) {
  return [
    record.bottleNo,
    record.year,
    record.sourceYear,
    record.barcode,
    record.collectionNo,
    record.collector,
    record.collectionDate,
    record.province,
    record.county,
    record.locality,
    record.labelLocality,
    record.habitat,
    record.preservationStatus,
    record.preservationLocation,
    record.status,
    record.notes,
    record.cabinet,
    record.shelf,
    record.box,
    record.slot,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function recordSearchText(record) {
  return [
    record.bottleNo,
    record.originalBottle,
    record.parentBottle,
    record.group,
    groupDisplayName(record.group),
    record.family,
    record.familyLatin,
    record.subfamily,
    record.subfamilyLatin,
    record.genus,
    record.subgenus,
    record.speciesGroup,
    record.species,
    record.detStatus,
    record.dnaId,
    record.cabinet,
    record.shelf,
    record.box,
    record.slot,
    getLocationLabel(record),
    record.locality,
    record.collector,
    record.notes,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function getEffectiveRank(record) {
  if (record.species) {
    return /(^|\s)(sp\.?|spp\.?)/i.test(record.species) ||
      record.species.includes("形态")
      ? "形态种"
      : "种";
  }
  if (record.speciesGroup) return "种团";
  if (record.subgenus) return "亚属";
  if (record.genus || record.genusChinese) return "属";
  if (record.subfamily) return "亚科";
  if (record.family) return "科";
  if (record.rank) return record.rank;
  return "类群";
}

function getTaxonTitleText(record) {
  const genusLabel = [record.genusChinese, record.genus]
    .filter(Boolean)
    .join(" ");
  if (record.species) {
    if (record.genus) {
      return `${genusLabel} ${record.species}`.trim();
    }
    if (record.genusChinese) return `${genusLabel} ${record.species}`.trim();
    return record.species;
  }
  if (record.speciesGroup) {
    return `${genusLabel || groupDisplayName(record.group)} ${record.speciesGroup} species group`;
  }
  if (record.subgenus) {
    return `${genusLabel} (${record.subgenus})`.trim();
  }
  if (genusLabel) return genusLabel;
  if (record.subfamily) return record.subfamily;
  if (record.family) return record.family;
  return groupDisplayName(record.group);
}

function getTaxonTitleHtml(record) {
  const genusHtml = [
    record.genusChinese ? escapeHtml(record.genusChinese) : "",
    record.genus ? `<em>${escapeHtml(record.genus)}</em>` : "",
  ]
    .filter(Boolean)
    .join(" ");
  if (record.species) {
    if (record.genus) {
      return `${genusHtml} ${escapeHtml(record.species)}`.trim();
    }
    if (record.genusChinese) {
      return `${genusHtml} ${escapeHtml(record.species)}`.trim();
    }
    return escapeHtml(record.species);
  }
  if (record.speciesGroup) {
    return `${genusHtml || escapeHtml(groupDisplayName(record.group))} ${escapeHtml(record.speciesGroup)} species group`;
  }
  if (record.subgenus) {
    return `${genusHtml || escapeHtml(groupDisplayName(record.group))} (${escapeHtml(record.subgenus)})`;
  }
  if (genusHtml) return genusHtml;
  if (record.subfamily) return escapeHtml(record.subfamily);
  if (record.family) return escapeHtml(record.family);
  return escapeHtml(groupDisplayName(record.group));
}

function getTaxonLatinText(record) {
  if (record.species && record.genus) {
    return `${record.genus} ${record.species}`;
  }
  if (record.genus) {
    return `${record.genus}${record.subgenus ? ` (${record.subgenus})` : ""} sp.`;
  }
  return record.familyLatin || GROUP_META[record.group]?.latin || "";
}

function groupDisplayName(group) {
  return GROUP_META[group]?.name || group || "未分类";
}

function groupFullName(group) {
  return GROUP_META[group]?.fullName || groupDisplayName(group);
}

function buildTracePath(record) {
  const items = [
    record.originalBottle,
    record.parentBottle,
    record.bottleNo,
  ].filter(Boolean);
  return items.filter((item, index) => index === 0 || item !== items[index - 1]).join(" → ");
}

function getLocationLabel(record) {
  return [record.cabinet, record.shelf, record.box, record.slot]
    .filter(Boolean)
    .join(" / ");
}

function getAnyLocationLabel(record) {
  return getLocationLabel(record);
}

function statusClass(status) {
  return STATUS_CLASS[status] || "pending";
}

function originalStatusClass(status) {
  return status === "原瓶" ? "verified" : "pending";
}

function dateInputValue(value) {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }
  return "";
}

function pruneSelections() {
  const ids = new Set(appState.records.map((record) => record.id));
  const originalIds = new Set(
    appState.originalBottles.map((record) => record.id),
  );
  const labelKeys = new Set([
    ...appState.records.map((record) => labelEntityKey("record", record.id)),
    ...appState.originalBottles.map((record) =>
      labelEntityKey("original", record.id),
    ),
  ]);
  selectedForPrint = new Set(
    [...selectedForPrint].filter((key) => labelKeys.has(key)),
  );
  if (labelPreviewId && !labelKeys.has(labelPreviewId)) {
    labelPreviewId = null;
  }
  if (activeRecordId && !ids.has(activeRecordId)) {
    activeRecordId = null;
  }
  if (activeOriginalId && !originalIds.has(activeOriginalId)) {
    activeOriginalId = null;
  }
}

const AUDIT_IGNORED_FIELDS = new Set([
  "id",
  "recordType",
  "createdAt",
  "updatedAt",
  "history",
  "sourceRaw",
  "sourceHistory",
  "sourceFile",
  "sourceSheet",
  "sourceRow",
  "sourceColumn",
  "collectionLabel",
  "collectionLabelVariants",
  "isSample",
  "sourceYear",
  "year",
]);

const AUDIT_FIELD_LABELS = {
  bottleNo: "瓶号",
  barcode: "条形码",
  collectionNo: "采集号",
  status: "状态",
  preservationStatus: "保藏状态",
  preservationLocation: "保藏地点",
  preservationMethod: "保藏方式",
  cabinet: "柜",
  shelf: "层",
  box: "盒",
  slot: "格位",
  notes: "备注",
  collector: "采集人",
  collectionDate: "采集日期",
  collectionTime: "采集时段",
  method: "采集方法",
  country: "国家",
  province: "省份",
  county: "区县",
  locality: "地点",
  labelLocality: "标签地点",
  habitat: "生境",
  elevationStart: "起点海拔",
  elevationEnd: "终点海拔",
  longitudeStart: "起点经度",
  latitudeStart: "起点纬度",
  longitudeEnd: "终点经度",
  latitudeEnd: "终点纬度",
  specimenAttribute: "标本属性",
  quantity: "个体数量",
  dataEntryBy: "录入员",
  dataEntryDate: "录入日期",
  originalBottle: "原瓶号",
  parentBottle: "上一瓶号",
  parentRecordId: "父记录",
  group: "类群",
  family: "科",
  familyLatin: "科拉丁名",
  subfamily: "亚科",
  subfamilyLatin: "亚科拉丁名",
  genusChinese: "属中文名",
  genus: "属拉丁名",
  subgenus: "亚属",
  speciesGroup: "种团",
  species: "种",
  rank: "鉴定阶元",
  detStatus: "鉴定状态",
  taxonVerified: "分类已核对",
  determiner: "鉴定人",
  detDate: "鉴定日期",
  bottleType: "瓶类型",
  dnaId: "DNA 编号",
  sourceStatus: "原始状态",
};

const AUDIT_PRESERVATION_FIELDS = new Set([
  "preservationStatus",
  "preservationLocation",
  "preservationMethod",
]);

const AUDIT_LOCATION_FIELDS = new Set(["cabinet", "shelf", "box", "slot"]);

const AUDIT_TAXONOMY_FIELDS = new Set([
  "group",
  "family",
  "familyLatin",
  "subfamily",
  "subfamilyLatin",
  "genusChinese",
  "genus",
  "subgenus",
  "speciesGroup",
  "species",
  "rank",
  "detStatus",
  "taxonVerified",
  "determiner",
  "detDate",
]);

function auditSnapshot(record) {
  const snapshot = {};
  Object.keys(record || {})
    .sort()
    .forEach((key) => {
      if (AUDIT_IGNORED_FIELDS.has(key)) return;
      const value = record[key];
      if (value === undefined) return;
      snapshot[key] =
        value === null
          ? ""
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
    });
  return snapshot;
}

function captureAuditBaseline() {
  auditBaseline = {
    original: new Map(
      appState.originalBottles.map((record) => [
        record.id,
        {
          bottleNo: record.bottleNo || record.barcode || record.id,
          snapshot: auditSnapshot(record),
        },
      ]),
    ),
    record: new Map(
      appState.records.map((record) => [
        record.id,
        {
          bottleNo: record.bottleNo || record.id,
          snapshot: auditSnapshot(record),
        },
      ]),
    ),
  };
}

function auditText(value, limit = 220) {
  const text =
    value === null || value === undefined || value === ""
      ? "（空）"
      : String(value);
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function auditChanges(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes = [];
  keys.forEach((key) => {
    const oldValue = before[key] ?? "";
    const newValue = after[key] ?? "";
    if (oldValue === newValue) return;
    changes.push({
      field: key,
      label: AUDIT_FIELD_LABELS[key] || key,
      before: auditText(oldValue),
      after: auditText(newValue),
    });
  });
  return changes;
}

function auditActor() {
  if (supabaseUser) {
    const email = supabaseUser.email || "云端用户";
    return {
      id: supabaseUser.id || email,
      email: supabaseUser.email || "",
      label: email,
    };
  }
  return backendMode === "supabase"
    ? { id: "anonymous", email: "", label: "匿名用户" }
    : { id: "local", email: "", label: "本地用户" };
}

function auditActionForChanges(changes) {
  const fields = changes.map((change) => change.field);
  if (fields.every((field) => AUDIT_PRESERVATION_FIELDS.has(field))) {
    return "修改保藏状态";
  }
  if (fields.every((field) => AUDIT_LOCATION_FIELDS.has(field))) {
    return "调整存放位置";
  }
  if (fields.some((field) => AUDIT_TAXONOMY_FIELDS.has(field))) {
    return "修改分类鉴定";
  }
  return "修改标本";
}

function createAuditEntry({
  action,
  entity,
  recordId = "",
  bottleNo = "",
  message = "",
  changes = [],
}) {
  const actor = auditActor();
  return {
    id: makeId(),
    at: new Date().toISOString(),
    actorId: actor.id,
    actorEmail: actor.email,
    actorLabel: actor.label,
    action,
    entity,
    recordId,
    bottleNo,
    message,
    changes: changes.slice(0, 30),
  };
}

function appendAuditEntry(entry) {
  appState.auditLog = [
    createAuditEntry(entry),
    ...(appState.auditLog || []),
  ].slice(0, 1200);
  renderAuditLog();
}

function buildAuditEntries(message = "") {
  const currentMaps = {
    original: new Map(
      appState.originalBottles.map((record) => [record.id, record]),
    ),
    record: new Map(appState.records.map((record) => [record.id, record])),
  };
  const entries = [];

  ["original", "record"].forEach((entity) => {
    const baseline = auditBaseline[entity];
    const current = currentMaps[entity];
    const entityName = entity === "original" ? "原瓶" : "分瓶";

    current.forEach((record, id) => {
      const before = baseline.get(id);
      const bottleNo = record.bottleNo || record.barcode || id;
      if (!before) {
        entries.push({
          action: `新增${entityName}`,
          entity,
          recordId: id,
          bottleNo,
          message,
          changes: [],
        });
        return;
      }
      const afterSnapshot = auditSnapshot(record);
      const changes = auditChanges(before.snapshot, afterSnapshot);
      if (!changes.length) return;
      entries.push({
        action: auditActionForChanges(changes),
        entity,
        recordId: id,
        bottleNo,
        message,
        changes,
      });
    });

    baseline.forEach((before, id) => {
      if (current.has(id)) return;
      entries.push({
        action: `删除${entityName}`,
        entity,
        recordId: id,
        bottleNo: before.bottleNo || id,
        message,
        changes: [],
      });
    });
  });

  if (!entries.length) return [];
  if (entries.length <= 20) {
    return entries.map(createAuditEntry);
  }

  const counts = countBy(entries, (entry) => entry.action);
  const summary = [...counts.entries()]
    .map(([action, count]) => `${action} ${count} 条`)
    .join("，");
  return [
    createAuditEntry({
      action: "批量变更",
      entity: "mixed",
      bottleNo: `${entries.length} 条`,
      message: message || summary,
      changes: [],
    }),
  ];
}

function auditSearchText(entry) {
  return [
    entry.actorLabel,
    entry.actorEmail,
    entry.action,
    entry.bottleNo,
    entry.message,
    ...(entry.changes || []).flatMap((change) => [
      change.label,
      change.before,
      change.after,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function filteredAuditLog() {
  const query = auditFilters.q.trim().toLowerCase();
  return [...(appState.auditLog || [])]
    .sort((a, b) => toMillis(b.at) - toMillis(a.at))
    .filter((entry) => !query || auditSearchText(entry).includes(query));
}

function auditChangeHtml(entry) {
  if (!entry.changes?.length) {
    return `<span class="audit-summary">${escapeHtml(entry.message || "—")}</span>`;
  }
  return `<div class="audit-change-list">${entry.changes
    .map(
      (change) => `
        <div class="audit-change">
          <span class="audit-field">${escapeHtml(change.label)}</span>
          <span class="audit-before">${escapeHtml(change.before)}</span>
          <span class="audit-arrow">→</span>
          <span class="audit-after">${escapeHtml(change.after)}</span>
        </div>
      `,
    )
    .join("")}</div>`;
}

function renderAuditLog() {
  const body = $("#auditTableBody");
  if (!body) return;
  const entries = filteredAuditLog();
  const visible = entries.slice(0, 500);
  $("#auditResultCount").textContent = String(entries.length);
  $("#auditResultNote").textContent =
    entries.length > visible.length
      ? `显示最近 ${visible.length} 条`
      : "按时间倒序";
  body.innerHTML = visible.length
    ? visible
        .map(
          (entry) => `
            <tr>
              <td>${escapeHtml(formatDateTime(entry.at))}</td>
              <td>
                <strong class="audit-actor">${escapeHtml(entry.actorLabel || "未知用户")}</strong>
                ${
                  entry.actorEmail && entry.actorEmail !== entry.actorLabel
                    ? `<span class="audit-email">${escapeHtml(entry.actorEmail)}</span>`
                    : ""
                }
              </td>
              <td>
                <span class="audit-action">${escapeHtml(entry.action || "修改")}</span>
                ${
                  entry.message && entry.changes?.length
                    ? `<span class="audit-email">${escapeHtml(entry.message)}</span>`
                    : ""
                }
              </td>
              <td><strong>${escapeHtml(entry.bottleNo || "—")}</strong></td>
              <td>${auditChangeHtml(entry)}</td>
            </tr>
          `,
        )
        .join("")
    : `<tr><td colspan="5"><div class="audit-empty">暂无符合条件的操作记录</div></td></tr>`;
}

function exportAuditCsv() {
  const entries = filteredAuditLog();
  if (!entries.length) {
    showToast("没有可导出的操作日志");
    return;
  }
  const header = ["时间", "操作人", "邮箱", "动作", "瓶号", "修改内容"].join(",");
  const rows = entries.map((entry) => {
    const changes = (entry.changes || [])
      .map(
        (change) =>
          `${change.label}: ${change.before} -> ${change.after}`,
      )
      .join("；");
    return [
      entry.at,
      entry.actorLabel,
      entry.actorEmail,
      entry.action,
      entry.bottleNo,
      changes || entry.message,
    ]
      .map((value) => csvEscape(value ?? ""))
      .join(",");
  });
  downloadBlob(
    `\uFEFF${[header, ...rows].join("\r\n")}`,
    `operation-audit-${dateStamp()}.csv`,
    "text/csv;charset=utf-8",
  );
  showToast("操作日志 CSV 已导出");
}

function addActivity(type, message, recordId = "") {
  pendingAuditMessage = message;
  appState.activity.unshift({
    id: makeId(),
    type,
    message,
    recordId,
    at: new Date().toISOString(),
  });
  appState.activity = appState.activity.slice(0, 300);
}

function openSettings() {
  updateStorageHealth();
  updateSupabaseAuthUI();
  $("#editTokenInput").value = editToken;
  $("#auditSearchInput").value = auditFilters.q;
  renderAuditLog();
  $("#settingsDialog").showModal();
  renderIcons();
}

function saveEditToken() {
  editToken = $("#editTokenInput").value.trim();
  if (editToken) {
    localStorage.setItem(EDIT_TOKEN_KEY, editToken);
    showToast("编辑口令已保存在本机浏览器");
    setConnection(apiConnected ? "connected" : "offline", "编辑口令已保存");
  } else {
    localStorage.removeItem(EDIT_TOKEN_KEY);
    showToast("编辑口令为空");
  }
}

function clearEditToken() {
  editToken = "";
  localStorage.removeItem(EDIT_TOKEN_KEY);
  $("#editTokenInput").value = "";
  showToast("编辑口令已清除");
}

function updateSupabaseAuthUI() {
  if (backendMode !== "supabase") return;
  const signedIn = Boolean(supabaseUser);
  $("#supabaseAuthStatus").textContent = supabaseUser
    ? `已登录：${supabaseUser.email || "云端用户"}，现在可以修改数据。`
    : "未登录，网站内容仍可公开查看。";
  $("#supabaseLoginPanel").hidden = signedIn;
  $("#supabasePasswordPanel").hidden = !signedIn;
  $("#supabaseSignOutButton").hidden = !signedIn;
}

function handlePendingAuthAction() {
  if (!supabaseUser || !pendingAuthAction) return;
  const action = pendingAuthAction;
  pendingAuthAction = "";
  setTimeout(() => {
    openSettings();
    $("#supabaseNewPassword").focus();
    setSupabasePasswordStatus("请设置登录密码后继续使用。");
    showToast(
      action === "invite" ? "邀请已接受，请设置登录密码" : "请设置新密码",
    );
  }, 0);
}

function setSupabasePasswordStatus(message, state = "") {
  const status = $("#supabasePasswordStatus");
  status.hidden = !message;
  status.textContent = message;
  if (state) status.dataset.state = state;
  else delete status.dataset.state;
}

async function supabaseSignIn() {
  if (!supabaseClient) return;
  const email = $("#supabaseEmail").value.trim();
  const password = $("#supabasePassword").value;
  if (!email || !password) {
    showToast("请输入邮箱和密码");
    return;
  }
  const { error } = await supabaseClient.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    showToast(`登录失败：${error.message}`);
    return;
  }
  showToast("云端登录成功");
}

function authRedirectUrl() {
  return `${location.origin}${location.pathname}`;
}

async function supabaseResetPassword() {
  if (!supabaseClient) return;
  const email = $("#supabaseEmail").value.trim();
  if (!email) {
    showToast("请先填写登录邮箱");
    return;
  }
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
    redirectTo: authRedirectUrl(),
  });
  if (error) {
    showToast(`发送失败：${error.message}`);
    return;
  }
  showToast("密码重置邮件已发送，请到邮箱打开链接");
}

async function supabaseSetPassword() {
  if (!supabaseClient || !supabaseUser) {
    showToast("请先通过邀请链接登录");
    return;
  }
  const password = $("#supabaseNewPassword").value;
  const confirmation = $("#supabaseConfirmPassword").value;
  if (password.length < 8) {
    showToast("新密码至少需要 8 位");
    return;
  }
  if (password !== confirmation) {
    showToast("两次输入的密码不一致");
    return;
  }
  const button = $("#supabaseSetPasswordButton");
  button.disabled = true;
  button.textContent = "正在保存…";
  setSupabasePasswordStatus("正在保存密码，请稍候…");
  showToast("正在保存密码，请稍候");
  let result;
  try {
    result = await Promise.race([
      supabaseClient.auth.updateUser({ password }),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("网络响应超时，请稍后重试")),
          30000,
        ),
      ),
    ]);
  } catch (error) {
    setSupabasePasswordStatus(`密码设置失败：${error.message}`, "error");
    showToast(`密码设置失败：${error.message}`);
    return;
  } finally {
    button.disabled = false;
    button.textContent = "保存新密码";
  }
  const { error } = result;
  if (error) {
    setSupabasePasswordStatus(`密码设置失败：${error.message}`, "error");
    showToast(`密码设置失败：${error.message}`);
    return;
  }
  $("#supabaseNewPassword").value = "";
  $("#supabaseConfirmPassword").value = "";
  setSupabasePasswordStatus("密码已设置，可以正常登录和修改数据。", "success");
  showToast("密码已设置，可以正常登录和修改数据");
}

async function supabaseSignOut() {
  if (!supabaseClient) return;
  await supabaseClient.auth.signOut();
  $("#supabasePassword").value = "";
  $("#supabaseNewPassword").value = "";
  $("#supabaseConfirmPassword").value = "";
  setSupabasePasswordStatus("");
  showToast("已退出云端账号");
}

function clearSamples() {
  const count = appState.records.filter((record) => record.isSample).length;
  if (!count) {
    showToast("没有示例数据");
    return;
  }
  if (!window.confirm(`清除 ${count} 条示例记录？`)) return;
  appState.records = appState.records.filter((record) => !record.isSample);
  addActivity("maintenance", `清除 ${count} 条示例记录`);
  pruneSelections();
  $("#settingsDialog").close();
  renderAll();
  persistState();
  showToast("示例数据已清除");
}

function clearAllRecords() {
  const total = appState.records.length + appState.originalBottles.length;
  if (!total) {
    showToast("当前没有记录");
    return;
  }
  if (
    !window.confirm(
      `删除全部 ${appState.originalBottles.length} 条原瓶和 ${appState.records.length} 条分瓶记录？建议先导出 JSON 备份。`,
    )
  ) {
    return;
  }
  appState.records = [];
  appState.originalBottles = [];
  appState.activity = [];
  selectedForPrint.clear();
  labelPreviewId = null;
  $("#settingsDialog").close();
  renderAll();
  persistState();
  showToast("全部记录已删除");
}

function exportJson() {
  const payload = {
    ...appState,
    meta: {
      ...appState.meta,
      exportedAt: new Date().toISOString(),
      app: "沈阳大学生命科学与工程学院双翅目标本库",
    },
  };
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `specimen-locator-${dateStamp()}.json`,
    "application/json;charset=utf-8",
  );
  showToast("JSON 备份已导出");
}

function exportCsv() {
  if (!appState.records.length) {
    showToast("没有可导出的记录");
    return;
  }
  const columns = [
    "bottleNo",
    "originalBottle",
    "parentBottle",
    "group",
    "family",
    "familyLatin",
    "subfamily",
    "genusChinese",
    "genus",
    "subgenus",
    "speciesGroup",
    "species",
    "rank",
    "detStatus",
    "taxonVerified",
    "determiner",
    "detDate",
    "collectionDate",
    "locality",
    "collector",
    "method",
    "habitat",
    "bottleType",
    "quantity",
    "dnaId",
    "cabinet",
    "shelf",
    "box",
    "slot",
    "notes",
    "updatedAt",
  ];
  const header = columns.join(",");
  const rows = appState.records.map((record) =>
    columns.map((column) => csvEscape(record[column] ?? "")).join(","),
  );
  downloadBlob(
    `\uFEFF${[header, ...rows].join("\r\n")}`,
    `specimen-locator-${dateStamp()}.csv`,
    "text/csv;charset=utf-8",
  );
  showToast("CSV 已导出");
}

function exportOriginalCsv() {
  if (!appState.originalBottles.length) {
    showToast("没有可导出的原瓶记录");
    return;
  }
  const columns = [
    "bottleNo",
    "collectionNo",
    "collectionDate",
    "collector",
    "collectionTime",
    "method",
    "country",
    "province",
    "county",
    "locality",
    "labelLocality",
    "habitat",
    "elevationStart",
    "longitudeStart",
    "latitudeStart",
    "preservationStatus",
    "preservationLocation",
    "preservationMethod",
    "quantity",
    "cabinet",
    "shelf",
    "box",
    "slot",
    "status",
    "notes",
    "sourceSheet",
    "sourceRow",
    "updatedAt",
  ];
  const header = columns.join(",");
  const rows = appState.originalBottles.map((record) =>
    columns.map((column) => csvEscape(record[column] ?? "")).join(","),
  );
  downloadBlob(
    `\uFEFF${[header, ...rows].join("\r\n")}`,
    `original-bottles-${dateStamp()}.csv`,
    "text/csv;charset=utf-8",
  );
  showToast("原瓶 CSV 已导出");
}

function importJson(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!Array.isArray(parsed.records)) {
        throw new Error("缺少 records 数组");
      }
      if (
        !window.confirm(
          `导入后将替换当前 ${appState.records.length} 条记录，是否继续？`,
        )
      ) {
        return;
      }
      const previousAuditLog = [...(appState.auditLog || [])];
      replaceState(parsed);
      appState.auditLog = [
        ...(appState.auditLog || []),
        ...previousAuditLog,
      ]
        .filter(
          (entry, index, list) =>
            entry?.id &&
            list.findIndex((candidate) => candidate?.id === entry.id) === index,
        )
        .sort((a, b) => toMillis(b.at) - toMillis(a.at))
        .slice(0, 1200);
      addActivity("maintenance", "从 JSON 备份恢复数据");
      appendAuditEntry({
        action: "导入备份",
        entity: "mixed",
        bottleNo: `${appState.originalBottles.length + appState.records.length} 条`,
        message: "从 JSON 备份恢复数据",
      });
      captureAuditBaseline();
      $("#settingsDialog").close();
      renderAll();
      persistState();
      showToast("备份已导入");
    } catch (error) {
      showToast(`导入失败：${error.message}`);
    }
  };
  reader.readAsText(file, "utf-8");
}

function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function csvEscape(value) {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 2400);
}

function emptyStateHtml(icon, title, detail) {
  return `
    <div class="empty-state">
      <i data-lucide="${escapeHtml(icon)}"></i>
      <strong>${escapeHtml(title)}</strong>
      <span>${escapeHtml(detail)}</span>
    </div>
  `;
}

function groupRecords(records, keyFn) {
  const map = new Map();
  records.forEach((record) => {
    const key = keyFn(record);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(record);
  });
  return map;
}

function countBy(records, keyFn) {
  const map = new Map();
  records.forEach((record) => {
    const key = keyFn(record);
    map.set(key, (map.get(key) || 0) + 1);
  });
  return map;
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), "zh-CN", { numeric: true }),
  );
}

function formatShortDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function toMillis(value) {
  const time = new Date(value || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function dateStamp() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `record-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
