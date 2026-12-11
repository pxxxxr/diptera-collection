import fs from "node:fs";

const port = 9666;
const publicKeyPath =
  "C:\\Users\\pxxxxr\\.codex\\ssh\\github_diptera_ed25519.pub";
const title = "Codex Diptera Collection";
const publicKey = fs.readFileSync(publicKeyPath, "utf8").trim();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then(
    (response) => response.json(),
  );
  const page = pages.find((item) => item.type === "page");
  if (!page) throw new Error("No Edge page found");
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
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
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

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url: "https://github.com/settings/ssh/new" });
  await wait(5000);

  const selectors = await evaluate(`({
    title: Boolean(document.querySelector('#ssh_key_title')),
    key: Boolean(document.querySelector('#ssh_key_key')),
    text: document.body.innerText.slice(0, 1500)
  })`);
  if (!selectors.title || !selectors.key) {
    console.log(JSON.stringify(selectors, null, 2));
    throw new Error("SSH key form not available");
  }

  await evaluate(`document.querySelector('#ssh_key_title').focus(); true`);
  await send("Input.insertText", { text: title });
  await evaluate(`document.querySelector('#ssh_key_key').focus(); true`);
  await send("Input.insertText", { text: publicKey });
  await wait(500);

  const button = await evaluate(`
    (() => {
      const button = Array.from(document.querySelectorAll('button'))
        .find((item) => item.innerText.trim() === 'Add SSH key');
      if (!button) throw new Error('Add SSH key button not found');
      button.scrollIntoView({ block: 'center' });
      const rect = button.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        disabled: button.disabled
      };
    })();
  `);
  if (button.disabled) throw new Error("Add SSH key button is disabled");
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: button.x,
    y: button.y,
    button: "left",
    clickCount: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: button.x,
    y: button.y,
    button: "left",
    clickCount: 1,
  });

  await wait(6000);
  const result = await evaluate(`({
    title: document.title,
    url: location.href,
    text: document.body.innerText.slice(0, 2000)
  })`);
  console.log(JSON.stringify(result, null, 2));
  socket.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
