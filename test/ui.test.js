const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const core = require("../inventory-core.js");
const messages = require("../inventory-messages.js");

function setup() {
  const elements = new Map();
  const events = new Map();
  let downloads = 0;
  let fail = false;
  let parses = 0;
  function element() {
    const listeners = {};
    return {
      value: "", children: [], classList: { add() {}, remove() {}, toggle() {} },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
      addEventListener(name, fn) { listeners[name] = fn; },
      click() { listeners.click?.(); },
      focus() {}, remove() {},
      createCaption: element, createTHead: element, createTBody: element,
      insertRow: element, insertCell: element,
      querySelector() { return this.children[0] || null; }
    };
  }
  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  const document = {
    body: element(), readyState: "loading", getElementById: get,
    addEventListener(name, fn) { events.set(name, fn); },
    createElement(tag) {
      const el = element();
      if (tag === "a") el.click = () => { downloads++; };
      return el;
    }
  };
  const I18N = { lang: "ja", onChange(fn) { this.notify = fn; } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../script.js"), "utf8"), {
    InventoryCore: { ...core, parseInventory(...args) { parses++; return core.parseInventory(...args); } },
    InventoryMessages: messages, I18N, document, Blob, setTimeout() {},
    URL: { createObjectURL() { if (fail) throw new Error("blocked"); return "blob:test"; } }
  });
  get("inputFormat").value = "columns";
  return {
    get, status: () => get("resultStatus").textContent,
    init() { I18N.lang = "en"; events.get("DOMContentLoaded")?.(); },
    change(lang) { I18N.lang = lang; I18N.notify(); },
    fail(value) { fail = value; },
    parses: () => parses, downloads: () => downloads
  };
}

test("saved language also applies to the initial status and counter", () => {
  const ui = setup();
  ui.init();
  assert.equal(ui.status(), messages.en.initial);
  assert.equal(ui.get("inputCount").textContent, messages.en.inputCount.replace("{count}", "0"));
});

test("changing language translates errors and cleared state", () => {
  const ui = setup();
  ui.get("processBtn").click();
  ui.change("en");
  assert.equal(ui.status(), messages.en.emptyInput);
  ui.get("clearBtn").click();
  ui.change("ja");
  assert.equal(ui.status(), messages.ja.cleared);
});

test("translation preserves the collapsed list and never parses again", () => {
  const ui = setup();
  ui.get("rawInput").value = "Tool 1\nambiguous";
  ui.get("processBtn").click();
  ui.get("issueArea").children[0].open = false;
  ui.change("en");
  assert.equal(ui.get("issueArea").children[0].open, false);
  assert.equal(ui.parses(), 1);
  assert.match(ui.status(), /accepted 1 lines/);
});

test("failed downloads stay visible across languages and clear on retry", () => {
  const ui = setup();
  ui.get("rawInput").value = "Tool 1";
  ui.get("processBtn").click();
  ui.fail(true);
  ui.get("exportCsv").click();
  assert.equal(ui.status(), messages.ja.exportFailed);
  ui.change("en");
  assert.equal(ui.status(), messages.en.exportFailed);
  ui.fail(false);
  ui.get("exportJson").click();
  assert.equal(ui.downloads(), 1);
  assert.match(ui.status(), /accepted 1 lines/);
  assert.equal(ui.parses(), 1);
});
