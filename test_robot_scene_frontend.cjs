const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const labDir = path.join(__dirname, "course_assets", "robot-gomoku");
const html = fs.readFileSync(path.join(labDir, "index.html"), "utf8");

function loadLab(webglAvailable) {
  const nodes = new Map();
  function element() {
    return {
      children: [], dataset: {}, listeners: {}, classList: {toggle() {}},
      append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
      addEventListener(name, callback) { this.listeners[name] = callback; },
      set id(value) { nodes.set(value, this); },
    };
  }
  for (const [, tag, id] of html.matchAll(/(<[^>]*?\bid="([^"]+)"[^>]*>)/g)) {
    const node = element();
    node.hidden = /\shidden(?:\s|>)/.test(tag);
    nodes.set(id, node);
  }

  const document = {
    getElementById: id => nodes.get(id),
    createElement: element,
    querySelectorAll: () => [],
  };
  class Renderer {
    constructor(surface) { surface.renderer = this; }
    reset(board) { this.board = board; }
    render(board) { this.board = board; }
    pick() {}
    aim() {}
    place() {}
  }
  class SpatialRenderer extends Renderer {
    constructor(surface) {
      if (!webglAvailable) throw Error("WebGL unavailable");
      super(surface);
    }
    setView(name) { this.onViewChange(name); }
    zoomBy(factor) { this.zoom = (this.zoom || 1) * factor; }
  }
  const window = {RobotScene3D: SpatialRenderer, RobotScene: Renderer};
  const context = vm.createContext({document, window, console: {warn() {}}});
  for (const file of ["lessons.js", "lab.js"]) {
    vm.runInContext(fs.readFileSync(path.join(labDir, file), "utf8"), context, {filename: file});
  }
  return document.getElementById;
}

async function checkFallback(byId) {
  assert.equal(byId("spatial-scene").hidden, true);
  assert.equal(byId("camera-controls").hidden, true);
  assert.ok(!byId("scene").hidden);
  assert.equal(typeof byId("scene").renderer.onCell, "function");
  byId("answer").value = "(7, 7)";
  byId("code-form").onsubmit({preventDefault() {}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId("scene").renderer.board[7][7], 1);
  assert.equal(byId("progress").textContent, "已完成 1 / 3");
}

(async () => {
  const byId = loadLab(true);
  assert.ok(byId("scene").hidden);
  byId("top-view").onclick();
  assert.equal(byId("top-view")["aria-pressed"], "true");
  byId("perspective-view").onclick();
  assert.equal(byId("top-view")["aria-pressed"], "false");
  assert.equal(byId("perspective-view")["aria-pressed"], "true");
  byId("zoom-in").onclick();
  assert.ok(byId("spatial-scene").renderer.zoom > 1);
  byId("zoom-out").onclick();
  assert.ok(Math.abs(byId("spatial-scene").renderer.zoom - 1) < 1e-6);
  byId("spatial-scene").listeners.webglcontextlost();
  await checkFallback(byId);
  await checkFallback(loadLab(false));
  console.log("Robot camera navigation and planar fallback exercises passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
