/* Top-down SCARA arm on a linear track. The competition uses (row, col). */
(() => {
  'use strict';

  const GRID = { x: 62, y: 49, step: 22.5, size: 15 };
  const HOME = { x: 470, y: 179 };
  const FEED = { x: 491, y: 132 };
  const SHOULDER_Y = 404;
  const UPPER = 183;
  const FOREARM = 180;
  const range = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  const onBoard = (row, col) => Number.isInteger(row) && Number.isInteger(col)
    && row >= 0 && row < GRID.size && col >= 0 && col < GRID.size;
  const point = (row, col) => ({ x: GRID.x + col * GRID.step, y: GRID.y + row * GRID.step });
  const move = (x, y) => 'translate(' + x + ' ' + y + ')';
  let instance = 0;

  function boardDrawing(id) {
    const lines = range(GRID.size, i => {
      const p = point(i, i);
      return `<path d="M ${p.x} 49 v315 M62 ${p.y} h315"/>`;
    });
    const labels = range(GRID.size, i => {
      const p = point(i, i);
      return `<text x="${p.x}" y="37">${i}</text><text x="44" y="${p.y + 3.5}">${i}</text>`;
    });
    const stars = [[3,3],[3,11],[7,7],[11,3],[11,11]].map(([r,c]) => {
      const p = point(r,c);
      return `<circle cx="${p.x}" cy="${p.y}" r="2.65"/>`;
    }).join('');
    return `
      <rect x="25" y="21" width="377" height="369" rx="9" fill="#0d1b23" opacity=".68"/>
      <rect x="23" y="15" width="377" height="371" rx="8" fill="#946b40" stroke="#17252b" stroke-width="2"/>
      <rect x="23" y="12" width="377" height="369" rx="8" fill="url(#${id}-wood)" stroke="#edcd9e" stroke-width="1.1"/>
      <rect x="25" y="14" width="373" height="365" rx="7" fill="url(#${id}-grain)"/>
      <g fill="none" stroke="#755936" stroke-width=".9">${lines}</g>
      <rect x="62" y="49" width="315" height="315" fill="none" stroke="#58462f" stroke-width="1.45"/>
      <g fill="#5c442b">${stars}</g>
      <g fill="#634c33" font-family="ui-monospace,Consolas,monospace" font-size="9.7" text-anchor="middle">${labels}</g>`;
  }

  function definitions(id) {
    return `<defs>
      <linearGradient id="${id}-metal" x2="0.3" y2="1"><stop stop-color="#b8c8ca"/><stop offset=".46" stop-color="#819599"/><stop offset="1" stop-color="#50646c"/></linearGradient>
      <linearGradient id="${id}-wood" x2="1" y2=".6"><stop stop-color="#edd6ae"/><stop offset=".55" stop-color="#e5c493"/><stop offset="1" stop-color="#cfaa74"/></linearGradient>
      <linearGradient id="${id}-paint" x2="0.14" y2="1"><stop stop-color="#ffd298"/><stop offset=".18" stop-color="#f5a454"/><stop offset=".68" stop-color="#df7832"/><stop offset="1" stop-color="#b55627"/></linearGradient>
      <radialGradient id="${id}-black" cx=".32" cy=".23" r=".79"><stop stop-color="#59636a"/><stop offset=".36" stop-color="#343d43"/><stop offset=".8" stop-color="#1b232a"/><stop offset="1" stop-color="#0c1217"/></radialGradient>
      <radialGradient id="${id}-white" cx=".3" cy=".24" r=".86"><stop stop-color="#fff"/><stop offset=".54" stop-color="#f8f5eb"/><stop offset="1" stop-color="#bec1bc"/></radialGradient>
      <pattern id="${id}-floor" patternUnits="userSpaceOnUse" width="13" height="13"><circle cx="2" cy="2" r=".8" fill="#d1dee3" opacity=".18"/></pattern>
      <pattern id="${id}-grain" patternUnits="userSpaceOnUse" width="317" height="51"><path d="M0 8 Q80 14 145 8 T317 7 M0 24 Q92 19 167 26 T317 25 M0 47 Q38 44 98 47 T196 46 T317 46" fill="none" stroke="#9f7043" stroke-opacity=".16" stroke-width=".8"/></pattern>
      <g id="${id}-bolt"><circle r="3.1" fill="#293c45"/><path d="m-1.2 .8 2.4-1.6" stroke="#a5b5b5" stroke-width=".85"/></g>
      <g id="${id}-stone-b"><ellipse cx=".7" cy="1.9" rx="9.7" ry="9.1" fill="#332519" opacity=".35"/><circle r="9.25" fill="url(#${id}-black)" stroke="#13191c" stroke-width=".75"/></g>
      <g id="${id}-stone-w"><ellipse cx=".7" cy="1.9" rx="9.7" ry="9.1" fill="#332519" opacity=".35"/><circle r="9.25" fill="url(#${id}-white)" stroke="#9c9585" stroke-width=".75"/></g>
      <g id="${id}-joint"><circle cy="1.8" r="14" fill="#223039"/><circle r="13" fill="url(#${id}-metal)" stroke="#32454c" stroke-width="1.3"/><circle r="8.1" fill="#40515b" stroke="#aab8b9"/><circle r="4" fill="#7f8e91"/><path d="m-2 .9 4-1.8" stroke="#374851" stroke-width="1.4"/></g>
    </defs>`;
  }

  function track(id) {
    return `<rect x="48" y="392" width="433" height="25" rx="7" fill="#132029" stroke="#42545e"/>
      <rect x="53" y="397" width="423" height="13" rx="4" fill="#6f858b"/>
      <path d="M58 399h412" stroke="#b6c3c4" stroke-width="1.5"/><path d="M58 405h412" stroke="#25363e" stroke-width="4"/>
      <path d="M66 404h393" stroke="#8c9da1" stroke-width="2" stroke-dasharray="2 4"/>
      <use href="#${id}-bolt" x="55" y="403.5"/><use href="#${id}-bolt" x="475" y="403.5"/>`;
  }

  function feeder(id) {
    const stock = range(10, i => {
      const x = 448 + (i % 5) * 21.3;
      const y = 65 + Math.floor(i / 5) * 20;
      return `<use href="#${id}-stone-b" x="${x}" y="${y}"/>`;
    });
    return `<g>
      <rect x="422" y="17" width="140" height="137" rx="12" fill="#101e27" opacity=".65" transform="translate(2 4)"/>
      <rect x="422" y="17" width="140" height="137" rx="12" fill="#41535c" stroke="#6c8085"/>
      <text x="492" y="39" text-anchor="middle" fill="#e2eae8" font-family="system-ui,sans-serif" font-size="12">黑子供料仓</text>
      <rect x="432" y="47" width="120" height="56" rx="8" fill="#182731" stroke="#75868a"/>
      ${stock}
      <path d="M475 106h34v25q0 17-18 17t-17-17z" fill="#273a44" stroke="#91a2a3"/>
      <path d="m485 112 6 4 6-4" fill="none" stroke="#8e9fa2" stroke-width="1.5"/>
      <circle cx="491" cy="132" r="11.5" fill="#102029"/>
      <use data-part="supply" href="#${id}-stone-b" x="491" y="132"/>
      <use href="#${id}-bolt" x="431" y="28"/><use href="#${id}-bolt" x="553" y="28"/>
    </g>`;
  }

  function section(id, name, length, width) {
    const end = length - 12;
    return `<g data-part="${name}">
      <path d="M2 3 L${length} 3" stroke="#142028" stroke-opacity=".42" stroke-width="${width*2+8}" stroke-linecap="round" transform="translate(1 2)"/>
      <path d="M0 ${-width} Q8 ${-width-3} 24 ${-width+1} L${end} ${-width+4} Q${length+7} ${-width+3} ${length+7} 0 Q${length+7} ${width-3} ${end} ${width-4} L24 ${width-1} Q9 ${width+3} 0 ${width} Q-11 ${width} -11 0 Q-11 ${-width} 0 ${-width}Z" fill="url(#${id}-paint)" stroke="#7c452c" stroke-width="1.4"/>
      <path d="M23 ${-width+4} L${end-8} ${-width+7}" stroke="#ffe0a9" opacity=".75" stroke-width="1.5"/>
      <rect x="28" y="-4.6" width="${length-60}" height="9.2" rx="4.6" fill="#cd783c" stroke="#aa6334" stroke-width=".65"/>
      <path d="M32 -1.8h${length-68}" stroke="#f1aa6b" stroke-width="1.2"/>
      <path d="M31 ${width+1} Q45 ${width+7} 65 ${width+4} L${length-42} ${width+1} Q${length-26} ${width+1} ${length-19} ${width-2}" fill="none" stroke="#24383e" stroke-width="3.7"/>
    </g>`;
  }

  function arm(id) {
    return `<g data-part="base">
      <rect x="-26" y="-17" width="52" height="35" rx="7" fill="#182a33" stroke="#71858b" stroke-width="1.4"/>
      <rect x="-22" y="-14" width="44" height="28" rx="5" fill="url(#${id}-metal)"/>
      <circle r="17" fill="#d48443" stroke="#3a474b" stroke-width="2"/>
    </g>
    ${section(id, 'upper', UPPER, 11.2)}
    ${section(id, 'forearm', FOREARM, 9)}
    <use data-part="shoulder" href="#${id}-joint"/><use data-part="elbow" href="#${id}-joint"/>
    <g data-part="hand">
      <use data-part="held" href="#${id}-stone-b"/>
      <g fill="#c7d4d2" stroke="#31424a" stroke-width="1.5" stroke-linejoin="round">
        <path data-part="topJaw" d="M17 -2 10 -8 4 -10 -3 -10 -5 -7 2 -7 8 -5 13 0Z"/>
        <path data-part="bottomJaw" d="M17 2 10 8 4 10 -3 10 -5 7 2 7 8 5 13 0Z"/>
      </g>
      <rect x="10" y="-7" width="21" height="14" rx="4" fill="#54666b" stroke="#263942"/>
      <circle cx="21" r="5.1" fill="url(#${id}-metal)" stroke="#273c43"/>
    </g>`;
  }

  class RobotScene {
    constructor(svgElement) {
      this.svg = svgElement;
      this.id = 'gomoku-workbench-' + (++instance);
      this.onCell = null;
      this.motion = null;
      this.generation = 0;
      this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.svg.setAttribute('viewBox', '0 0 616 438');
      this.svg.setAttribute('role', 'img');
      this.svg.setAttribute('aria-labelledby', this.id + '-title');
      this.svg.innerHTML = `<title id="${this.id}-title">机械臂五子棋工作台，棋盘左上角为第 0 行第 0 列</title>
        ${definitions(this.id)}
        <rect width="616" height="438" rx="9" fill="#233743"/>
        <rect width="616" height="438" rx="9" fill="url(#${this.id}-floor)"/>
        ${boardDrawing(this.id)}${track(this.id)}${feeder(this.id)}
        <g data-part="stones"></g>
        <g data-part="target" fill="none" stroke="#9d3b1a" stroke-width="1.9"><circle r="9.6" stroke-dasharray="3 2"/><path d="M-15 0h6m18 0h6M0 -15v6m0 18v6"/></g>
        ${arm(this.id)}`;
      this.parts = Object.fromEntries(Array.from(this.svg.querySelectorAll('[data-part]'), el => [el.dataset.part, el]));
      this.svg.addEventListener('click', event => this.clickCell(event));
      this.reset([]);
    }

    clickCell(event) {
      if (typeof this.onCell !== 'function') return;
      const matrix = this.svg.getScreenCTM();
      if (!matrix) return;
      const svgPoint = this.svg.createSVGPoint();
      svgPoint.x = event.clientX;
      svgPoint.y = event.clientY;
      const p = svgPoint.matrixTransform(matrix.inverse());
      const row = Math.round((p.y - GRID.y) / GRID.step);
      const col = Math.round((p.x - GRID.x) / GRID.step);
      if (onBoard(row,col)) this.onCell(row,col);
    }

    render(board) {
      this.board = Array.from({ length: GRID.size }, (_, r) =>
        Array.from({ length: GRID.size }, (_, c) => board?.[r]?.[c] || 0));
      const stones = [];
      for (let r = 0; r < GRID.size; r++) {
        for (let c = 0; c < GRID.size; c++) {
          const value = this.board[r][c];
          if (value !== 1 && value !== -1) continue;
          const p = point(r,c);
          stones.push(`<use href="#${this.id}-stone-${value === 1 ? 'b' : 'w'}" x="${p.x}" y="${p.y}"/>`);
        }
      }
      this.parts.stones.innerHTML = stones.join('');
    }

    setTarget(row,col) {
      const target = this.parts.target;
      const valid = onBoard(row,col);
      target.style.display = valid ? '' : 'none';
      if (valid) {
        const p = point(row,col);
        target.setAttribute('transform', move(p.x,p.y));
      }
    }

    drawArm() {
      const { x, y } = this.hand;
      const baseX = Math.min(432, Math.max(103, x + 60));
      const dx = x + 21 - baseX, dy = y - SHOULDER_Y;
      const d = Math.hypot(dx,dy);
      const along = (UPPER * UPPER - FOREARM * FOREARM + d * d) / (2 * d);
      const across = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
      const ex = baseX + (dx * along - dy * across) / d;
      const ey = SHOULDER_Y + (dy * along + dx * across) / d;
      const degrees = (ay,ax) => Math.atan2(ay,ax) * 180 / Math.PI;
      this.parts.base.setAttribute('transform', move(baseX,SHOULDER_Y));
      this.parts.shoulder.setAttribute('transform', move(baseX,SHOULDER_Y));
      this.parts.elbow.setAttribute('transform', move(ex,ey));
      this.parts.upper.setAttribute('transform', move(baseX,SHOULDER_Y) + ' rotate(' + degrees(ey-SHOULDER_Y,ex-baseX) + ')');
      this.parts.forearm.setAttribute('transform', move(ex,ey) + ' rotate(' + degrees(y-ey,x+21-ex) + ')');
      this.parts.hand.setAttribute('transform', move(x,y));
      this.parts.topJaw.setAttribute('transform', move(0,-this.aperture));
      this.parts.bottomJaw.setAttribute('transform', move(0,this.aperture));
    }

    cancel() {
      this.generation++;
      if (this.motion) {
        cancelAnimationFrame(this.motion.frame);
        this.motion.resolve(false);
        this.motion = null;
      }
      return this.generation;
    }

    reset(board) {
      this.cancel();
      this.render(board);
      this.hand = { ...HOME };
      this.aperture = 3.5;
      this.parts.held.style.display = 'none';
      this.parts.supply.style.display = '';
      this.setTarget();
      this.drawArm();
    }

    tween(generation, destination, aperture, duration) {
      if (generation !== this.generation) return Promise.resolve(false);
      const start = { ...this.hand }, opening = this.aperture;
      const update = t => {
        const u = t * t * (3 - 2 * t);
        this.hand = { x: start.x + (destination.x-start.x)*u, y: start.y + (destination.y-start.y)*u };
        this.aperture = opening + (aperture-opening)*u;
        this.drawArm();
      };
      if (this.reduced?.matches) {
        update(1);
        return Promise.resolve(true);
      }
      return new Promise(resolve => {
        const started = performance.now();
        const motion = { frame: 0, resolve };
        this.motion = motion;
        const tick = now => {
          if (generation !== this.generation) return;
          const t = Math.min(1, Math.max(0,(now-started)/duration));
          update(t);
          if (t < 1) motion.frame = requestAnimationFrame(tick);
          else {
            this.motion = null;
            resolve(true);
          }
        };
        motion.frame = requestAnimationFrame(tick);
      });
    }

    async pick() {
      const generation = this.cancel();
      this.setTarget();
      this.parts.supply.style.display = '';
      if (!await this.tween(generation, FEED, 4, 420)) return false;
      if (!await this.tween(generation, FEED, 0, 200) || generation !== this.generation) return false;
      this.parts.supply.style.display = 'none';
      this.parts.held.style.display = '';
      return this.tween(generation, { x: FEED.x, y: FEED.y+17 }, 0, 140);
    }

    aim(row,col) {
      if (!onBoard(row,col)) return Promise.resolve(false);
      const generation = this.cancel();
      this.setTarget(row,col);
      return this.tween(generation, point(row,col), 0, 720);
    }

    async place(row,col) {
      if (!onBoard(row,col)) return false;
      const generation = this.cancel();
      const p = point(row,col);
      if (Math.hypot(this.hand.x-p.x,this.hand.y-p.y) > .1) {
        if (!await this.tween(generation, p, 0, 420)) return false;
      }
      if (!await this.tween(generation, p, 4, 195) || generation !== this.generation) return false;
      this.parts.held.style.display = 'none';
      this.board[row][col] = 1;
      this.render(this.board);
      this.setTarget();
      if (!await this.tween(generation, HOME, 3.5, 530) || generation !== this.generation) return false;
      this.parts.supply.style.display = '';
      return true;
    }
  }

  window.RobotScene = RobotScene;
})();
