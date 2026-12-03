const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");

global.window = {};
require("./course_assets/robot-gomoku/lessons.js");
const { makeBoard, run, matchMove, exportAgent } = window.RobotLessons;

for (const [id, answer, passed, row, col] of [
  ["center", "(7, 7)", true, 7, 7], ["center", "0, 0", false, 0, 0],
  ["attack", "1", true, 7, 8], ["attack", "-1", false, 10, 10],
  ["defend", "-1", true, 9, 9], ["defend", "1", false, 7, 7],
]) {
  const board = makeBoard(id);
  const result = run(id, answer, board);
  assert.deepEqual([result.ok, result.passed, result.row, result.col], [true, passed, row, col]);
  assert.deepEqual(board, makeBoard(id), "A decision must leave the board unchanged until placement");
}
for (const [id, answer] of [["center", "15, 0"], ["center", "7"], ["attack", "0"], ["defend", ""]]) {
  const result = run(id, answer);
  assert.equal(result.ok, false);
  assert.ok(result.message);
}

const quiet = makeBoard("center");
quiet[7][7] = -1;
const boards = [makeBoard("center"), makeBoard("attack"), makeBoard("defend"), quiet];
const comparePython = `
import json, sys
source, boards, expected = json.load(sys.stdin.buffer)
agent = {}
exec(source, agent)
for board, move in zip(boards, expected, strict=True):
    assert agent["choose_move"](board) == tuple(move)
`;
for (const [answers, expected] of [
  [{ center: "7, 7", attack: "1", defend: "-1" }, [[7, 7], [7, 8], [9, 9], [6, 7]]],
  [{ center: "4, 5", attack: "-1", defend: "1" }, [[4, 5], [10, 10], [9, 9], [6, 7]]],
]) {
  const moves = boards.map(board => {
    const { row, col } = matchMove(board, answers);
    return [row, col];
  });
  assert.deepEqual(moves, expected);
  execFileSync(process.env.PYTHON || "python", ["-I", "-c", comparePython], {
    input: JSON.stringify([exportAgent(answers), boards, moves]),
  });
}
console.log("Robot Gomoku lessons and exported Python decisions passed");
