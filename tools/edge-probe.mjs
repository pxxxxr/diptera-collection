import { spawn } from "node:child_process";

const edgePath =
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const profile =
  "C:\\Users\\pxxxxr\\.codex\\visualizations\\2026\\12\\10\\01a25e3a-ed37-7060-a787-da3118542cad\\edge-session-copy-20261211-1";
const port = 9666;
const url = process.argv[2] || "https://supabase.com/dashboard/projects";
const useExisting = process.env.EDGE_EXISTING === "1";

const edge = useExisting
  ? null
  : spawn(
      edgePath,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profile}`,
        "--profile-directory=Default",
        url,
      ],
      { stdio: "ignore" },
    );

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson(targetUrl, attempts = 100) {
  let lastError;
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(targetUrl);
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await wait(100);
  }
  throw lastError || new Error(`Timed out waiting for ${targetUrl}`);
}

async function main() {
  const pages = await waitForJson(`http://127.0.0.1:${port}/json/list`);
  const page = pages.find((item) => item.type === "page") || pages[0];
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const payload = JSON.parse(String(event.data));
    if (!payload.id) return;
    const request = pending.get(payload.id);
    if (!request) return;
    pending.delete(payload.id);
    if (payload.error) request.reject(new Error(payload.error.message));
    else request.resolve(payload.result);
  });

  const send = (method, params = {}) => {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url });
  await wait(6000);
  const result = await send("Runtime.evaluate", {
    expression: `
      (() => ({
        title: document.title,
        url: location.href,
        text: document.body.innerText.slice(0, 5000),
        elements: Array.from(document.querySelectorAll('a, button'))
          .map((element) => ({
            tag: element.tagName,
            text: (element.innerText || element.textContent || '').trim(),
            href: element.href || '',
            aria: element.getAttribute('aria-label') || ''
          }))
          .filter((item) => item.text || item.href)
          .slice(0, 200),
        inputs: Array.from(document.querySelectorAll('input, textarea'))
          .map((element) => ({
            id: element.id || '',
            name: element.name || '',
            type: element.type || element.tagName,
            value: element.value || '',
            placeholder: element.placeholder || '',
            aria: element.getAttribute('aria-label') || ''
          }))
          .slice(0, 100),
        forms: Array.from(document.querySelectorAll('form')).map((form) => ({
          action: form.action,
          method: form.method,
          html: form.outerHTML.slice(0, 4000)
        }))
      }))();
    `,
    returnByValue: true,
  });
  console.log(JSON.stringify(result.result.value, null, 2));
  socket.close();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    edge?.kill("SIGKILL");
  });
