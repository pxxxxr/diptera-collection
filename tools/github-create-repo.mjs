const port = 9666;
const repoName = process.argv[2] || "diptera-collection";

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
  await send("Page.navigate", { url: "https://github.com/new" });
  await wait(5000);

  const existing = await evaluate(
    `document.body.innerText.includes('Name already exists') ||
     document.body.innerText.includes('already exists')`,
  );
  if (existing) throw new Error("Repository may already exist");

  await evaluate(`
    (() => {
      const input = document.querySelector('#repository-name-input');
      if (!input) throw new Error('Repository name input not found');
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      ).set;
      setter.call(input, '');
      input.focus();
      return true;
    })();
  `);
  await send("Input.insertText", { text: repoName });
  await wait(700);

  const createButtonState = await evaluate(`
    (() => {
      const button = Array.from(document.querySelectorAll('button'))
        .find((item) => item.innerText.trim() === 'Create repository');
      if (!button) throw new Error('Create repository button not found');
      button.scrollIntoView({ block: 'center' });
      return {
        disabled: button.disabled,
        type: button.type,
        formAction: button.form?.action || '',
        rect: (() => {
          const rect = button.getBoundingClientRect();
          return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2
          };
        })(),
        outer: button.outerHTML.slice(0, 500)
      };
    })();
  `);
  console.log(JSON.stringify({ createButtonState }, null, 2));
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: createButtonState.rect.x,
    y: createButtonState.rect.y,
    button: "left",
    clickCount: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: createButtonState.rect.x,
    y: createButtonState.rect.y,
    button: "left",
    clickCount: 1,
  });
  await wait(8000);

  const result = await evaluate(`({
    title: document.title,
    url: location.href,
    text: document.body.innerText.slice(0, 2500)
  })`);
  console.log(JSON.stringify(result, null, 2));
  socket.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
