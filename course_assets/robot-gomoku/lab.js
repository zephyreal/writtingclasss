(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const lab = window.RobotLessons;
  const canvas = byId("spatial-scene");
  let scene;
  function usePlanView() {
    canvas.hidden = true;
    byId("camera-controls").hidden = true;
    byId("view-tip").textContent = "当前设备使用平面视图";
    const svg = byId("scene");
    svg.removeAttribute("hidden");
    scene = new window.RobotScene(svg);
  }
  try {
    scene = new window.RobotScene3D(canvas);
    scene.onViewChange = view => {
      byId("perspective-view").setAttribute("aria-pressed", String(view === "perspective"));
      byId("top-view").setAttribute("aria-pressed", String(view === "top"));
    };
    byId("perspective-view").onclick = () => scene.setView("perspective");
    byId("top-view").onclick = () => scene.setView("top");
    byId("zoom-in").onclick = () => scene.zoomBy(1.18);
    byId("zoom-out").onclick = () => scene.zoomBy(1 / 1.18);
  } catch (error) {
    console.warn("三维视图不可用", error);
    usePlanView();
  }
  const drafts = {};
  const passed = {};
  const sample = {center: "7, 7", attack: "1", defend: "-1"};
  const stepTitles = ["机械臂待命", "正在拾取", "正在决策", "正在落子"];
  let lesson = lab.lessons[0];
  let mode = "practice";
  let generation = 0;
  let busy = false;
  let game = null;

  function status(id, message, state = "") {
    const el = byId(id);
    el.className = ("feedback " + state).trim();
    el.textContent = message;
  }

  function step(number, finished = false) {
    byId("machine-state").textContent = finished ? "动作完成" : stepTitles[number];
    byId("machine-state").classList.toggle("working", number > 0 && !finished);
    for (const el of document.querySelectorAll("[data-step]")) {
      const n = Number(el.dataset.step);
      el.classList.toggle("current", n === number && !finished);
      el.classList.toggle("done", n < number || finished);
    }
  }

  function resetScene(board) {
    generation++;
    busy = false;
    scene.reset(board);
    byId("coordinates").textContent = "落点 (—, —)";
    byId("run").disabled = false;
    step(0);
  }

  // A reset or tab change invalidates each subsequent animation callback.
  async function robotTurn(board, decide, finish, report) {
    const version = ++generation;
    busy = true;
    byId("run").disabled = true;
    step(1);
    try {
      await scene.pick();
      if (version !== generation) return;
      step(2);
      const move = decide();
      if (!move || !move.ok) {
        resetScene(board);
        report(move?.message || "棋盘已满。");
        return;
      }
      const {row, col} = move;
      byId("coordinates").textContent = "落点 (" + row + ", " + col + ")";
      await scene.aim(row, col);
      if (version !== generation) return;
      step(3);
      await scene.place(row, col);
      if (version !== generation) return;
      board[row][col] = 1;
      scene.render(board);
      step(3, true);
      busy = false;
      byId("run").disabled = false;
      finish(move);
    } catch (error) {
      if (version !== generation) return;
      resetScene(board);
      report("动作中断，请重新运行。" + (error.message || ""));
    }
  }

  function setProgress() {
    const count = Object.keys(passed).length;
    byId("progress").textContent = "已完成 " + count + " / 3";
    for (const button of byId("lesson-nav").children) {
      button.setAttribute("aria-pressed", String(button.dataset.id === lesson.id));
      button.textContent = button.dataset.label + (passed[button.dataset.id] ? " ✓" : "");
    }
  }

  function colorCode(code, source) {
    for (const part of source.split(/\b(def|return|if|is|None)\b/g)) {
      if (/^(def|return|if|is|None)$/.test(part)) {
        const span = document.createElement("span");
        span.className = "keyword";
        span.textContent = part;
        code.append(span);
      } else {
        code.append(part);
      }
    }
  }

  function editor() {
    const lines = byId("code-lines");
    lines.replaceChildren();
    const input = document.createElement("input");
    input.id = "answer";
    input.type = "text";
    input.spellcheck = false;
    input.maxLength = 28;
    input.classList.toggle("pair", lesson.id === "center");
    input.setAttribute("aria-label", lesson.answerLabel);
    input.placeholder = lesson.placeholder;
    input.value = drafts[lesson.id] || "";
    input.addEventListener("input", () => {
      drafts[lesson.id] = input.value;
      byId("next").hidden = true;
      status("feedback", "代码已修改，运行后观察新的落点。");
    });
    const source = lesson.prefix + "\u0000" + lesson.suffix;
    source.split("\n").forEach((line, index) => {
      const wrapper = document.createElement("div");
      wrapper.className = "line";
      const number = document.createElement("span");
      number.className = "line-number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = index + 1;
      const code = document.createElement("code");
      const [before, after] = line.split("\u0000");
      colorCode(code, before);
      if (after !== undefined) {
        code.append(input);
        colorCode(code, after);
      }
      wrapper.append(number, code);
      lines.append(wrapper);
    });
  }

  function showLesson(id) {
    lesson = lab.lessons.find(item => item.id === id);
    resetScene(lab.makeBoard(id));
    byId("lesson-title").textContent = lesson.title;
    byId("lesson-goal").textContent = lesson.goal;
    byId("hint-text").textContent = lesson.hint;
    byId("hint").open = false;
    byId("next").hidden = true;
    setProgress();
    editor();
    status("feedback", "在代码的虚线框里填写" + lesson.answerLabel + "。");
  }

  byId("code-form").onsubmit = event => {
    event.preventDefault();
    if (busy) return;
    const board = lab.makeBoard(lesson.id);
    const input = byId("answer");
    const value = input.value;
    resetScene(board);
    byId("next").hidden = true;
    input.readOnly = true;
    status("feedback", "运行中，观察机械臂的动作和目标坐标。");
    robotTurn(board, () => lab.run(lesson.id, value, board), result => {
      input.readOnly = false;
      status("feedback", result.message, result.passed ? "success" : "retry");
      if (result.passed) {
        passed[lesson.id] = value;
        setProgress();
        byId("next").textContent = Object.keys(passed).length === 3 ? "用我的策略对弈" : "下一关";
        byId("next").hidden = false;
      }
    }, message => {
      input.readOnly = false;
      status("feedback", message, "retry");
      input.focus();
    });
  };

  byId("reset").onclick = () => showLesson(lesson.id);
  byId("next").onclick = () => {
    const next = lab.lessons.find(item => !passed[item.id]);
    if (next) showLesson(next.id);
    else { game = null; setMode("match"); }
  };
  const labels = ["开局", "进攻", "防守"];
  lab.lessons.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = item.id;
    button.dataset.label = labels[index];
    button.onclick = () => showLesson(item.id);
    byId("lesson-nav").append(button);
  });

  function createGame() {
    const own = Object.keys(passed).length === lab.lessons.length;
    return {board: lab.makeBoard("center"), turn: "black", moves: 0, result: "", answers: own ? {...passed} : sample, own};
  }

  function finishMove(row, col, player) {
    game.moves++;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      let count = 1;
      for (const sign of [-1, 1]) {
        let r = row + sign * dr, c = col + sign * dc;
        while (game.board[r]?.[c] === player) {
          count++;
          r += sign * dr;
          c += sign * dc;
        }
      }
      if (count >= 5) {
        game.result = player === 1 ? "黑棋连五，机器人获胜。" : "白棋连五，你赢了！";
        break;
      }
    }
    if (!game.result && game.moves === 225) game.result = "棋盘已满，平局。";
    game.turn = player === 1 ? "white" : "black";
    matchControls();
  }

  function matchControls() {
    byId("move-count").textContent = "已落 " + game.moves + " 手";
    byId("move-fields").disabled = Boolean(game.result) || game.turn !== "white" || busy;
    byId("match-strategy").textContent = game.own
      ? "机器人使用你完成的三条策略。试试能否突破它的防守。"
      : "机器人使用示例策略。完成三关后，可用自己的代码开一局。";
    byId("download").hidden = Object.keys(passed).length !== 3;
    status("match-status", game.result || (game.turn === "white" ? "轮到你了，请选择一个空交点。" : "机器人正在走棋。"), game.result ? "success" : "");
  }

  function blackMove() {
    matchControls();
    robotTurn(game.board, () => {
      const point = lab.matchMove(game.board, game.answers);
      return point && {ok: true, ...point};
    }, ({row, col}) => finishMove(row, col, 1), message => status("match-status", message + " 请重新开局。", "retry"));
  }

  function whiteMove(row, col) {
    if (mode !== "match" || busy || game.result || game.turn !== "white") return;
    if (!Number.isInteger(row) || !Number.isInteger(col) || game.board[row]?.[col] !== 0) {
      status("match-status", "请选择行列为 0 至 14 的空交点。", "retry");
      return;
    }
    game.board[row][col] = -1;
    scene.render(game.board);
    finishMove(row, col, -1);
    if (!game.result) blackMove();
  }

  scene.onCell = whiteMove;
  canvas.addEventListener("webglcontextlost", () => {
    scene.dispose?.();
    usePlanView();
    scene.onCell = whiteMove;
    if (mode === "match") showGame();
    else showLesson(lesson.id);
  }, {once: true});
  byId("move-form").onsubmit = event => {
    event.preventDefault();
    whiteMove(byId("move-row").valueAsNumber, byId("move-col").valueAsNumber);
  };
  byId("download").onclick = () => {
    const blob = new Blob([lab.exportAgent(passed)], {type: "text/x-python;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "agent.py";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  function showGame() {
    game ||= createGame();
    if (!game.own && Object.keys(passed).length === lab.lessons.length) {
      game.answers = {...passed};
      game.own = true;
    }
    resetScene(game.board);
    matchControls();
    if (!game.result && game.turn === "black") blackMove();
  }
  byId("new-game").onclick = () => { game = createGame(); byId("move-form").reset(); showGame(); };

  function setMode(next) {
    if (mode === next) return;
    mode = next;
    byId("practice-tab").setAttribute("aria-pressed", String(mode === "practice"));
    byId("match-tab").setAttribute("aria-pressed", String(mode === "match"));
    byId("practice-panel").hidden = mode !== "practice";
    byId("match-panel").hidden = mode !== "match";
    if (mode === "practice") showLesson(lesson.id);
    else showGame();
  }
  byId("practice-tab").onclick = () => setMode("practice");
  byId("match-tab").onclick = () => setMode("match");
  byId("open-help").onclick = () => byId("help").showModal();
  showLesson(lesson.id);
})();
