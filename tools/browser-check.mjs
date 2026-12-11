import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const chromePath =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const appUrl = process.env.APP_URL || "http://127.0.0.1:8765/";
const debugPort = Number(process.env.CHROME_DEBUG_PORT || 9333);
const reviewDir = process.env.REVIEW_DIR || "";
const profileDir = path.join(
  os.tmpdir(),
  `specimen-locator-browser-check-${Date.now()}`,
);

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson(url, attempts = 80) {
  let lastError;
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await wait(100);
  }
  throw lastError || new Error(`Timed out waiting for ${url}`);
}

async function createTarget(url) {
  let lastError;
  for (let index = 0; index < 80; index += 1) {
    try {
      const response = await fetch(
        `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(url)}`,
        { method: "PUT" },
      );
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await wait(100);
  }
  throw lastError || new Error("Timed out creating Chrome target");
}

class CdpClient {
  constructor(webSocketUrl) {
    this.socket = new WebSocket(webSocketUrl);
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const payload = JSON.parse(String(event.data));
      if (payload.id) {
        const pending = this.pending.get(payload.id);
        if (!pending) return;
        this.pending.delete(payload.id);
        if (payload.error) {
          pending.reject(new Error(payload.error.message));
        } else {
          pending.resolve(payload.result);
        }
        return;
      }
      const callbacks = this.listeners.get(payload.method) || [];
      callbacks.forEach((callback) => callback(payload.params));
    });
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, callback) {
    const callbacks = this.listeners.get(method) || [];
    callbacks.push(callback);
    this.listeners.set(method, callbacks);
  }

  close() {
    this.socket.close();
  }
}

async function main() {
  await waitForJson(`http://127.0.0.1:${debugPort}/json/version`);
  const target = await createTarget(appUrl);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  const errors = [];
  client.on("Runtime.exceptionThrown", (payload) => {
    errors.push(payload.exceptionDetails?.text || "Runtime exception");
  });
  client.on("Log.entryAdded", (payload) => {
    if (payload.entry?.level === "error") {
      errors.push(payload.entry.text);
    }
  });

  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Log.enable");
  await client.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await client.send("Page.navigate", { url: appUrl });
  await wait(300);

  const evaluate = async (expression) => {
    const result = await client.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    }
    return result.result?.value;
  };

  const capture = async (name) => {
    if (!reviewDir) return;
    const result = await client.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    });
    await fs.mkdir(reviewDir, { recursive: true });
    await fs.writeFile(
      path.join(reviewDir, name),
      Buffer.from(result.data, "base64"),
    );
  };

  const waitForAppReady = async (attempts = 80) => {
    for (let index = 0; index < attempts; index += 1) {
      if (
        await evaluate(
          `document.documentElement.dataset.appReady === 'true'`,
        )
      ) {
        return;
      }
      await wait(100);
    }
    throw new Error("Timed out waiting for the app to initialize");
  };

  await waitForAppReady();
  const initialState = await fetch(`${appUrl}api/state`).then((response) =>
    response.json(),
  );
  const initialRecordIds = new Set(
    initialState.records.map((record) => record.id),
  );

  const desktopMetrics = await evaluate(`({
    title: document.title,
    total: document.querySelector('#metricTotal')?.textContent,
    rows: document.querySelectorAll('#bottleTableBody tr').length,
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth
  })`);
  await capture("desktop-cdp.png");

  await client.send("Page.navigate", { url: `${appUrl}#originals` });
  await waitForAppReady();
  await wait(500);
  const originalMetrics = await evaluate(`({
    rows: document.querySelectorAll('#originalTableBody tr[data-original-id]').length,
    total: document.querySelector('#originalResultCount')?.textContent,
    missing: document.querySelector('#originalMissingNote')?.textContent
  })`);
  const originalLabelText = await evaluate(`
    (async () => {
      const state = await fetch('/api/state').then(response => response.json());
      const wrapper = document.createElement('div');
      wrapper.innerHTML = buildPrintSet(state.originalBottles[0]);
      return wrapper.innerText.replace(/\\n{2,}/g, '\\n').trim();
    })();
  `);
  const labelFitMetrics = await evaluate(`
    (async () => {
      const state = await fetch('/api/state').then(response => response.json());
      const host = document.createElement('div');
      host.className = 'label-preview-stage';
      host.style.position = 'fixed';
      host.style.left = '-10000px';
      host.style.top = '0';
      host.innerHTML = buildPrintSet(state.originalBottles[0]);
      document.body.appendChild(host);
      fitLabelText(host);
      const rows = Array.from(host.querySelectorAll('.collection-line')).map(line => {
        const match = line.style.transform.match(/scaleX\\(([^)]+)\\)/);
        const scale = match ? Number(match[1]) : 1;
        return {
          text: line.textContent,
          clientWidth: line.clientWidth,
          visualWidth: line.scrollWidth * scale,
          scale
        };
      });
      host.remove();
      return rows;
    })();
  `);
  const locationCodeExamples = await evaluate(`
    (() => {
      const cal = {
        group: 'CAL',
        originalBottle: '25-529',
        parentBottle: '25-529-CAL01',
        family: '丽蝇科',
        familyLatin: 'Calliphoridae',
        genusChinese: '丽蝇属',
        genus: 'Calliphora',
        species: 'vicina'
      };
      const pho = {
        group: 'PHO',
        originalBottle: '25-529',
        family: '蚤蝇科',
        familyLatin: 'Phoridae',
        genusChinese: '蚤蝇属',
        genus: 'Phora',
        species: 'sp. 01'
      };
      const uli = {
        group: 'ULI',
        originalBottle: '25-529',
        family: '鼓翅蝇科',
        familyLatin: 'Ulidiidae',
        genusChinese: '',
        genus: '',
        species: ''
      };
      const wrapper = document.createElement('div');
      wrapper.innerHTML = buildLocationLabel(cal);
      const familyOnly = {
        group: 'CAL',
        originalBottle: '25-529',
        parentBottle: '25-529-CAL01',
        family: '丽蝇科',
        familyLatin: 'Calliphoridae',
        genusChinese: '',
        genus: '',
        species: ''
      };
      const familyOnlyWrapper = document.createElement('div');
      familyOnlyWrapper.innerHTML = buildLocationLabel(familyOnly);
      return {
        cal: buildLocationCode(cal),
        pho: buildLocationCode(pho),
        uli: buildLocationCode(uli),
        calLines: wrapper.innerText.replace(/\\n{2,}/g, '\\n').trim(),
        familyOnlyLines: familyOnlyWrapper.innerText
          .replace(/\\n{2,}/g, '\\n')
          .trim()
      };
    })();
  `);
  const rankExamples = await evaluate(`
    (() => {
      const examples = {
        group: { group: 'CAL' },
        family: { group: 'CAL', family: '丽蝇科', familyLatin: 'Calliphoridae' },
        genusChinese: {
          group: 'CAL',
          family: '丽蝇科',
          familyLatin: 'Calliphoridae',
          genusChinese: '丽蝇属'
        },
        genusBoth: {
          group: 'CAL',
          family: '丽蝇科',
          familyLatin: 'Calliphoridae',
          genusChinese: '丽蝇属',
          genus: 'Calliphora'
        }
      };
      return Object.fromEntries(
        Object.entries(examples).map(([key, record]) => [
          key,
          { title: getTaxonTitleText(record), rank: getEffectiveRank(record) }
        ])
      );
    })();
  `);
  const batchSummary = await evaluate(`
    (() => {
      const source = document.querySelector('#labelSourceFilter');
      source.value = 'original';
      source.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#addFilteredToQueueButton').click();
      const copies = document.querySelector('#labelCopies');
      copies.value = '2';
      copies.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        selected: Number(document.querySelector('#labelQueueCount').textContent),
        summary: document.querySelector('#labelPrintSummary').textContent
      };
    })();
  `);
  await evaluate(`
    document.querySelector('#clearLabelQueueButton').click();
    document.querySelector('#labelCopies').value = '1';
    document.querySelector('#labelCopies').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#labelSourceFilter').value = '';
    document.querySelector('#labelSourceFilter').dispatchEvent(new Event('change', { bubbles: true }));
    true;
  `);
  let batchPrintCount = 0;
  if (reviewDir) {
    batchPrintCount = await evaluate(`
      (async () => {
        const state = await fetch('/api/state').then(response => response.json());
        const root = document.querySelector('#printRoot');
        root.innerHTML = '<section class="print-page">' +
          state.originalBottles.map(record => buildPrintSet(record)).join('') +
          '</section>';
        return state.originalBottles.length;
      })();
    `);
    await client.send("Emulation.setEmulatedMedia", { media: "print" });
    const batchPdf = await client.send("Page.printToPDF", {
      printBackground: true,
      paperWidth: 8.27,
      paperHeight: 11.69,
      marginTop: 0.35,
      marginBottom: 0.35,
      marginLeft: 0.35,
      marginRight: 0.35,
    });
    await fs.mkdir(reviewDir, { recursive: true });
    await fs.writeFile(
      path.join(reviewDir, "batch-labels-print.pdf"),
      Buffer.from(batchPdf.data, "base64"),
    );
    await client.send("Emulation.setEmulatedMedia", { media: "screen" });
  }
  await evaluate(`
    (() => {
      const search = document.querySelector('#globalSearch');
      search.value = '20260613';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })();
  `);
  await wait(150);
  const originalSearchRows = await evaluate(
    `document.querySelectorAll('#originalTableBody tr[data-original-id]').length`,
  );
  await evaluate(`
    (() => {
      document.querySelector('#clearOriginalFiltersButton').click();
      const select = document.querySelector('#filterOriginalStatus');
      select.value = '待补录';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })();
  `);
  await wait(150);
  const originalMissingRows = await evaluate(
    `document.querySelectorAll('#originalTableBody tr[data-original-id]').length`,
  );
  await evaluate(`document.querySelector('#clearOriginalFiltersButton').click(); true`);
  const originalYearCounts = await evaluate(`
    (() => {
      const select = document.querySelector('#filterOriginalYear');
      const result = {};
      for (const year of ['2024', '2025', '2026']) {
        select.value = year;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        result[year] = document.querySelectorAll('#originalTableBody tr[data-original-id]').length;
      }
      document.querySelector('#clearOriginalFiltersButton').click();
      return result;
    })();
  `);
  await capture("originals-cdp.png");
  await evaluate(`document.querySelector('#originalTableBody tr[data-original-id]').click(); true`);
  await wait(200);
  const detailOpened = await evaluate(
    `document.querySelector('#detailDrawer').classList.contains('open')`,
  );
  await evaluate(
    `document.querySelector('[data-original-detail-action="edit"]').click(); true`,
  );
  await wait(200);
  const originalEdit = await evaluate(`({
    dialogOpen: document.querySelector('#originalDialog').open,
    barcode: document.querySelector('#originalBarcode').value
  })`);
  await evaluate(`document.querySelector('#originalDialog').close(); true`);
  await evaluate(`document.querySelector('#closeDrawerButton').click(); true`);

  await client.send("Page.navigate", { url: `${appUrl}#storage` });
  await waitForAppReady();
  await wait(500);
  await capture("storage-cdp.png");

  await client.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await client.send("Page.navigate", { url: `${appUrl}#bottles` });
  await waitForAppReady();
  await wait(500);
  const mobileMetrics = await evaluate(`({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    topbarWidth: document.querySelector('.topbar')?.getBoundingClientRect().width,
    actionsRight: document.querySelector('.topbar-actions')?.getBoundingClientRect().right,
    bodyClass: document.body.className,
    mobileQuery: matchMedia('(max-width: 980px)').matches,
    sidebarPosition: getComputedStyle(document.querySelector('.sidebar')).position,
    sidebarTransform: getComputedStyle(document.querySelector('.sidebar')).transform,
    appColumns: getComputedStyle(document.querySelector('.app-shell')).gridTemplateColumns
  })`);
  await capture("mobile-cdp.png");

  await client.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await client.send("Page.navigate", { url: `${appUrl}#bottles` });
  await waitForAppReady();
  await wait(500);

  await evaluate(`
    document.querySelector('#addRecordButton').click();
    true;
  `);
  await wait(150);
  const dialogOpen = await evaluate(
    `document.querySelector('#recordDialog').open`,
  );
  await capture("dialog-cdp.png");

  const testBottleNo = `TEST-${Date.now()}-CAL-99`;
  await evaluate(`
    (() => {
      const values = {
        '#bottleNo': ${JSON.stringify(testBottleNo)},
        '#originalBottle': 'TEST-ORIGINAL',
        '#parentBottle': 'TEST-ORIGINAL',
        '#collectionDate': '2026-12-11',
        '#collector': '自动检查',
        '#locality': '测试地点',
        '#group': 'CAL',
        '#family': '丽蝇科',
        '#familyLatin': 'Calliphoridae',
        '#genusChinese': '丽蝇属',
        '#genus': 'Calliphora',
        '#species': 'sp. 99',
        '#detStatus': '暂定',
        '#determiner': '自动检查',
        '#detDate': '2026-12-11',
        '#cabinet': '测试柜',
        '#shelf': '1层',
        '#box': '1盒',
        '#slot': '99位'
      };
      Object.entries(values).forEach(([selector, value]) => {
        const field = document.querySelector(selector);
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
      document.querySelector('#taxonVerified').checked = true;
      document.querySelector('#recordForm').requestSubmit();
      return true;
    })();
  `);
  await wait(900);

  const stateOnServer = await fetch(`${appUrl}api/state`).then((response) =>
    response.json(),
  );
  const createdRecord = stateOnServer.records.find(
    (record) => record.bottleNo === testBottleNo,
  );
  const persisted = Boolean(createdRecord);
  let latestState = stateOnServer;
  let childRecord = null;
  let childSplit = null;
  if (createdRecord) {
    await evaluate(`location.hash = '#bottles'; true`);
    await wait(350);
    await evaluate(`
      document.querySelector('[data-action="split"][data-id="${createdRecord.id}"]').click();
      true;
    `);
    await wait(250);
    childSplit = await evaluate(`({
      dialogOpen: document.querySelector('#recordDialog').open,
      bottleNo: document.querySelector('#bottleNo').value,
      parentBottle: document.querySelector('#parentBottle').value,
      parentRecordId: document.querySelector('#parentRecordId').value,
      originalBottle: document.querySelector('#originalBottle').value,
      sectionTitle: document.querySelector('#recordFirstSectionTitle').textContent,
      collectionFieldsHidden: ['collectionDate','collector','locality','method','habitat']
        .every(id => document.querySelector('#' + id).closest('label').hidden)
    })`);
    await evaluate(`
      (() => {
        const family = document.querySelector('#family');
        family.value = '丽蝇科';
        family.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('#recordForm').requestSubmit();
        return true;
      })();
    `);
    await wait(900);
    latestState = await fetch(`${appUrl}api/state`).then((response) =>
      response.json(),
    );
    childRecord = latestState.records.find(
      (record) => record.parentRecordId === createdRecord.id,
    );
  }
  await evaluate(`location.hash = '#labels'; true`);
  await wait(400);
  if (createdRecord) {
    await evaluate(`
      (() => {
        const target = Array.from(document.querySelectorAll('[data-queue-preview]'))
          .find(button => button.dataset.queuePreview === ${JSON.stringify(`record:${createdRecord.id}`)});
        target?.click();
        return Boolean(target);
      })();
    `);
    await wait(200);
  }
  const labelCount = await evaluate(
    `document.querySelectorAll('#labelPreviewStage .print-label').length`,
  );
  const a4Editor = await evaluate(`
    (() => {
      document.querySelector('#addCurrentToA4Button').click();
      const labels = Array.from(document.querySelectorAll('#a4Pages .a4-label'));
      if (labels[0]) {
        labels[0].innerHTML = '<div class="collection-line">A4 EDIT TEST</div>';
        labels[0].dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
      window.print = () => {};
      document.querySelector('#exportA4PdfButton').click();
      return {
        labels: labels.length,
        editable: labels.every((label) => label.isContentEditable),
        printSheets: document.querySelectorAll('#printRoot .a4-sheet').length,
        printLabels: document.querySelectorAll('#printRoot .a4-label').length
      };
    })();
  `);
  await wait(300);
  let a4PrintMetrics = null;
  if (reviewDir) {
    a4PrintMetrics = await evaluate(`
      (() => {
        const copies = document.querySelector('#labelCopies');
        copies.value = '110';
        copies.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#fillA4FromQueueButton').click();
        window.print = () => {};
        document.querySelector('#exportA4PdfButton').click();
        return {
          editorLabels: document.querySelectorAll('#a4Pages .a4-label').length,
          sheets: document.querySelectorAll('#printRoot .a4-sheet').length,
          printLabels: document.querySelectorAll('#printRoot .a4-label').length
        };
      })();
    `);
    await wait(500);
  }
  await capture("a4-editor-cdp.png");
  const created = createdRecord
    ? {
        id: createdRecord.id,
        bottleNo: createdRecord.bottleNo,
        location: [
          createdRecord.cabinet,
          createdRecord.shelf,
          createdRecord.box,
          createdRecord.slot,
        ]
          .filter(Boolean)
          .join(" / "),
        labels: labelCount,
      }
    : null;
  await capture("labels-cdp.png");
  let printSizes = null;
  if (reviewDir) {
    await client.send("Emulation.setEmulatedMedia", { media: "print" });
    const a4Pdf = await client.send("Page.printToPDF", {
      printBackground: true,
      paperWidth: 8.27,
      paperHeight: 11.69,
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
    });
    await fs.mkdir(reviewDir, { recursive: true });
    await fs.writeFile(
      path.join(reviewDir, "a4-labels-print.pdf"),
      Buffer.from(a4Pdf.data, "base64"),
    );
    await client.send("Emulation.setEmulatedMedia", { media: "screen" });
    await evaluate(`
      (() => {
        const source = document.querySelector('#labelPreviewStage .print-set');
        const root = document.querySelector('#printRoot');
        root.innerHTML = '';
        if (source) {
          const page = document.createElement('section');
          page.className = 'print-page';
          page.appendChild(source.cloneNode(true));
          root.appendChild(page);
        }
        return Boolean(source);
      })();
    `);
    await client.send("Emulation.setEmulatedMedia", { media: "print" });
    printSizes = await evaluate(`
      (() => {
        const labels = Array.from(document.querySelectorAll('#printRoot .print-label'));
        return labels.map((label) => {
          const rect = label.getBoundingClientRect();
          return {
            widthMm: rect.width * 25.4 / 96,
            heightMm: rect.height * 25.4 / 96
          };
        });
      })();
    `);
    const pdf = await client.send("Page.printToPDF", {
      printBackground: true,
      paperWidth: 8.27,
      paperHeight: 11.69,
      marginTop: 0.35,
      marginBottom: 0.35,
      marginLeft: 0.35,
      marginRight: 0.35,
    });
    await fs.mkdir(reviewDir, { recursive: true });
    await fs.writeFile(
      path.join(reviewDir, "labels-print.pdf"),
      Buffer.from(pdf.data, "base64"),
    );
    await client.send("Emulation.setEmulatedMedia", { media: "screen" });
  }

  const cleaned = {
    ...latestState,
    records: latestState.records.filter((record) =>
      initialRecordIds.has(record.id),
    ),
  };
  await fetch(`${appUrl}api/state`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cleaned),
  });

  console.log(
    JSON.stringify(
      {
        desktopMetrics,
        originalMetrics,
        originalLabelText,
        labelFitMetrics,
        locationCodeExamples,
        rankExamples,
        batchSummary,
        batchPrintCount,
        originalSearchRows,
        originalMissingRows,
        originalYearCounts,
        detailOpened,
        originalEdit,
        mobileMetrics,
        dialogOpen,
        created,
        a4Editor,
        a4PrintMetrics,
        childRecord: childRecord
          ? {
              bottleNo: childRecord.bottleNo,
              parentBottle: childRecord.parentBottle,
              parentRecordId: childRecord.parentRecordId,
              family: childRecord.family,
            }
          : null,
        childSplit,
        printSizes,
        persisted,
        errors,
      },
      null,
      2,
    ),
  );

  client.close();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    chrome.kill("SIGKILL");
    await wait(400);
    try {
      await fs.rm(profileDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
    } catch {
      // Chrome may keep a cache file open briefly after termination.
    }
  });
