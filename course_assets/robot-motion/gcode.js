/* Teaching dialect: coordinates in millimetres, feed in millimetres per minute. */
(() => {
  'use strict';
  const home = [0, 0, 20];
  const limits = [120, 120, 80];
  function compile(source) {
    let absolute = true, motion = null, feed = 1200, position = [...home];
    const steps = [];
    const lines = source.split(/\r?\n/);
    if (lines.length > 300) throw Error('每段练习最多 300 行。');
    for (const [index, raw] of lines.entries()) {
      let line = raw.split(';')[0].replace(/\([^()]*\)/g, ' ').trim().toUpperCase();
      if (!line) continue;
      const fail = text => { throw Error('第 ' + (index+1) + ' 行：' + text); };
      const values = {}, groups = new Set();
      let moveWord = false;
      while (line) {
        const word = /^([A-Z])\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/.exec(line);
        if (!word) fail('无法识别这里的指令：' + line.slice(0,18));
        line = line.slice(word[0].length).trimStart();
        const key = word[1], value = Number(word[2]);
        if (key === 'G') {
          if (![0,1,21,90,91].includes(value)) fail('本实验支持 G0、G1、G21、G90、G91。');
          const group = value < 2 ? 'motion' : value === 21 ? 'unit' : 'coordinates';
          if (groups.has(group)) fail('同一行只能设置一次同类指令。');
          groups.add(group);
          if (value < 2) {motion = value; moveWord = true;}
          if (value >= 90) absolute = value === 90;
        } else {
          if (!'XYZF'.includes(key) || key in values) fail('未知或重复的参数 ' + key);
          values[key] = value;
        }
      }
      if ('F' in values) {
        feed = values.F;
        if (!(feed >= 1 && feed <= 6000)) fail('进给速度 F 的范围为 1 至 6000 mm/min。');
      }
      if (![...'XYZ'].some(axis => axis in values)) {
        if (moveWord) fail('移动指令请填写 X、Y 或 Z 坐标。');
        continue;
      }
      if (motion === null) fail('请先指定 G0（快速定位）或 G1（直线移动）。');
      const target = [...'XYZ'].map((axis,i) => !(axis in values) ? position[i] :
        absolute ? values[axis] : position[i] + values[axis]);
      for (const [i,n] of target.entries()) {
        if (n < -1e-9 || n > limits[i]+1e-9) fail('目标 ' + 'XYZ'[i] + ' 超出 0～' + limits[i] + ' mm 工作范围。');
        target[i] = Math.min(limits[i], Math.max(0,n));
      }
      const speed = motion === 0 ? 4800 : feed;
      const length = Math.hypot(...target.map((n,i)=>n-position[i]));
      steps.push({line:index+1, from:position, to:target, motion, duration:length/speed*60000});
      position = target;
    }
    if (!steps.length) throw Error('请至少写一行带坐标的移动指令。');
    return steps;
  }
  globalThis.MotionCode = {home, compile};
})();
