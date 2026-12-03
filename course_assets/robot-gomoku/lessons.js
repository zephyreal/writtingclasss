(() => {
  "use strict";

  const size = 15;
  const center = 7;
  const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const findPrefix = "def choose_move(board):\n    point = find_five(board, ";
  const findSuffix = ")\n    if point is None:\n        return nearest_empty(board)\n    return point";
  const lessons = [
    {
      id: "center", title: "占领天元",
      goal: "让机器人把第一颗黑子放在棋盘正中央。",
      hint: "行和列都从 0 数到 14，中间是 7。按“行, 列”的顺序填写两个数。",
      prefix: "def choose_move(board):\n    return ", suffix: "",
      placeholder: "行, 列", answerLabel: "中心的行、列",
    },
    {
      id: "attack", title: "连成五子",
      goal: "黑棋已经横向连四。让机器人寻找黑棋的连五点，这一手直接取胜。",
      hint: "find_five(board, 棋方) 会寻找能让该方连五的空位。黑棋是自己，在 board 中用 1 表示。",
      prefix: findPrefix, suffix: findSuffix,
      placeholder: "棋方", answerLabel: "寻找哪一方的连五点",
    },
    {
      id: "defend", title: "挡住四连",
      goal: "白棋只差一子就会获胜。让机器人找到这个空位，抢先用黑棋堵住它。",
      hint: "传给 find_five 的是要检查的棋方。对手在 board 中用 -1 表示，机器人落下的仍然是黑子。",
      prefix: findPrefix, suffix: findSuffix,
      placeholder: "棋方", answerLabel: "寻找哪一方的连五点",
    },
  ];

  // Each position is reachable with alternating moves, with Black to play.
  const setups = {
    center: {black: [], white: []},
    attack: {
      black: [[7, 4], [7, 5], [7, 6], [7, 7], [10, 5]],
      white: [[7, 3], [10, 6], [10, 7], [10, 8], [10, 9]],
    },
    defend: {
      black: [[4, 9], [6, 5], [7, 5], [8, 5]],
      white: [[5, 9], [6, 9], [7, 9], [8, 9]],
    },
  };

  function makeBoard(id) {
    const {black, white} = setups[id];
    const board = Array.from({length: size}, () => Array(size).fill(0));
    for (const [row, col] of black) board[row][col] = 1;
    for (const [row, col] of white) board[row][col] = -1;
    return board;
  }

  function winsAt(board, row, col, player) {
    if (board[row][col] !== 0) return false;
    for (const [dr, dc] of directions) {
      let count = 1;
      for (const sign of [-1, 1]) {
        let r = row + dr * sign;
        let c = col + dc * sign;
        while (board[r]?.[c] === player) {
          count++;
          r += dr * sign;
          c += dc * sign;
        }
      }
      if (count >= 5) return true;
    }
    return false;
  }

  function findFive(board, player) {
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (winsAt(board, row, col, player)) return {row, col};
      }
    }
    return null;
  }

  function nearestEmpty(board) {
    let best = null;
    let distance = Infinity;
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const d = Math.abs(row - center) + Math.abs(col - center);
        if (board[row][col] === 0 && d < distance) {
          distance = d;
          best = {row, col};
        }
      }
    }
    return best;
  }

  function parse(id, input) {
    const value = String(input ?? "").trim();
    if (!value) throw new Error("先补上代码中的空格，再运行机器人。");
    if (id === "center") {
      const pair = value.startsWith("(") && value.endsWith(")") ? value.slice(1, -1).trim() : value;
      const coords = /^(-?(?:0|[1-9]\d*))\s*,\s*(-?(?:0|[1-9]\d*))$/.exec(pair);
      if (!coords) throw new Error("请用英文逗号分隔行和列，例如 3, 5。");
      const row = Number(coords[1]), col = Number(coords[2]);
      if (row < 0 || row >= size || col < 0 || col >= size) {
        throw new Error("坐标超出棋盘。行和列都可以填 0 到 14 之间的整数。");
      }
      return {row, col};
    }
    if (id !== "attack" && id !== "defend") throw new Error("找不到这个练习。");
    if (!/^([+]?1|-1)$/.test(value)) throw new Error("棋方只能填 1（自己）或 -1（对手）。");
    return Number(value);
  }

  function run(id, input, board = makeBoard(id)) {
    let value;
    try {
      value = parse(id, input);
    } catch (error) {
      return {ok: false, message: error.message};
    }
    const point = id === "center" ? value : findFive(board, value) ?? nearestEmpty(board);
    if (!point) return {ok: false, message: "棋盘已满，请重置本关再试。"};
    const {row, col} = point;
    if (board[row][col] !== 0) return {ok: false, message: "这个交点已有棋子，请选择空位。"};
    let passed, message;
    if (id === "center") {
      passed = row === center && col === center;
      message = passed ? "黑子落在天元 (7, 7)，第一关完成。" : `黑子落在 (${row}, ${col})。再看看棋盘两条中线在哪里相交。`;
    } else if (id === "attack") {
      passed = winsAt(board, row, col, 1);
      message = passed ? `黑棋在 (${row}, ${col}) 连成五子，这一步获胜。` : "这一手挡住了白棋。黑棋本来可以直接取胜，试试检查另一方的连五点。";
    } else {
      passed = winsAt(board, row, col, -1);
      message = passed ? `黑子占住 (${row}, ${col})，白棋的四连被封住了。` : "黑棋没有立即取胜的点，程序选了靠近中心的空位。白棋的四连仍有一个缺口。";
    }
    return {ok: true, row, col, passed, message};
  }

  function readAnswers(answers) {
    return {
      opening: parse("center", answers.center),
      attack: parse("attack", answers.attack),
      defend: parse("defend", answers.defend),
    };
  }

  function matchMove(board, answers) {
    const {opening, attack, defend} = readAnswers(answers);
    if (board.every(row => row.every(cell => cell === 0))) return opening;
    return findFive(board, attack) ?? findFive(board, defend) ?? nearestEmpty(board);
  }

  const pythonHelpers = `def find_five(board, player):
    """返回一手能让 player 连成五子的空位。找不到时返回 None。"""
    for row in range(15):
        for col in range(15):
            if board[row][col] != 0:
                continue
            for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                count = 1
                for sign in (-1, 1):
                    r, c = row + sign * dr, col + sign * dc
                    while 0 <= r < 15 and 0 <= c < 15 and board[r][c] == player:
                        count += 1
                        r, c = r + sign * dr, c + sign * dc
                if count >= 5:
                    return row, col
    return None


def nearest_empty(board):
    """选择距离天元最近的空位。距离相同则按行、列顺序选取。"""
    empty = [(r, c) for r in range(15) for c in range(15) if board[r][c] == 0]
    return min(empty, key=lambda p: abs(p[0] - 7) + abs(p[1] - 7), default=None)
`;

  function exportAgent(answers, input) {
    let body;
    if (typeof answers === "string") {
      const value = parse(answers, input);
      if (answers === "center") {
        body = `def choose_move(board):\n    if board[${value.row}][${value.col}] == 0:\n        return ${value.row}, ${value.col}\n    return nearest_empty(board)`;
      } else {
        body = findPrefix + value + findSuffix;
      }
    } else {
      const {opening, attack, defend} = readAnswers(answers);
      body = `def choose_move(board):
    if all(cell == 0 for row in board for cell in row):
        return ${opening.row}, ${opening.col}
    move = find_five(board, ${attack})
    if move is None:
        move = find_five(board, ${defend})
    if move is None:
        move = nearest_empty(board)
    return move`;
    }
    return `"""机器人五子棋练习。15×15 棋盘，1 是自己，-1 是对手，0 是空位。"""\n\n\n${pythonHelpers}\n\n${body}\n`;
  }

  window.RobotLessons = {
    lessons, makeBoard, run, matchMove, exportAgent,
    evaluate: (index, input) => run(lessons[index].id, input),
  };
})();
