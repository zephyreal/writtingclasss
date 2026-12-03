(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {home, compile} = MotionCode;
  const exercises = [
    {task:'把第二行的 X40 改为 X60，让夹爪停在 (60, 30, 20)。', code:'G90\nG1 X40 Y30 F1500', goal:[[60,30,20]]},
    {task:'前三段已画好。把最后一行改成返回起点的指令，在 Z20 高度闭合边长 40 mm 的正方形。', code:'G90\nG1 X40 F1800\nG1 Y40\nG1 X0\nG1 Y15', goal:[[40,0,20],[40,40,20],[0,40,20],[0,0,20]]},
    {task:'在最后补一行，让夹爪在 (90, 50) 正上方垂直下降至 Z10。', code:'G90\nG0 X20 Y50\nG1 Z50 F1800\nG1 X90\n; 在此补上下落指令', goal:[[20,50,20],[20,50,50],[90,50,50],[90,50,10]]}
  ];
  const drafts = exercises.map(item=>item.code);
  let lesson=0, steps=[], position=[...home], index=0, elapsed=0;
  let running=false, single=false, previous=null, frame=0, robot=null, problem='';
  const world = ([x,y,z]) => [x/10-7,z/10+.49,6-y/10];
  const close = (a,b) => a.every((n,i)=>Math.abs(n-b[i])<.001);
  function surface(g) {
    g.box([-1,.25,0],[13.5,.42,13.5],'#788c8d');
    for(let n=0;n<=120;n+=10){
      g.line(world([n,0,0]),world([n,120,0]),'#526d73');
      g.line(world([0,n,0]),world([120,n,0]),'#526d73');
    }
    for(const [to,label,color] of [[[120,0,0],'X','#f7a881'],[[0,120,0],'Y','#93e1ad'],[[0,0,80],'Z','#93c9fc']]){
      g.line(world([0,0,0]),world(to),color,2);
      g.label(world(to),label,color,14);
    }
    steps.forEach((s,i)=>{
      const a=world(s.from);
      g.line(a,world(s.to),'#b4c0c5',2);
      if(i<=index) g.line(a,world(i===index?position:s.to),'#ff983e',3);
    });
  }
  function plan() {
    const cv=$('plan'), ctx=cv.getContext('2d'), w=cv.width=660,h=cv.height=480;
    const p=v=>[122+v[0]*3.4,420-v[1]*3.1];
    function line(a,b,color,width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...p(a));ctx.lineTo(...p(b));ctx.stroke();}
    ctx.fillStyle='#203540';ctx.fillRect(0,0,w,h);
    for(let n=0;n<=120;n+=10){line([0,n],[120,n],'#506674',1);line([n,0],[n,120],'#506674',1);}
    steps.forEach((s,i)=>{line(s.from,s.to,'#b4c0c5',2);if(i<=index)line(s.from,i===index?position:s.to,'#ff983e',4);});
    ctx.fillStyle='#fff';ctx.font='18px sans-serif';ctx.fillText('XY 俯视 · Z 高度见坐标栏',20,26);ctx.fillText('X',550,425);ctx.fillText('Y',115,43);
    ctx.beginPath();ctx.arc(...p(position),6,0,Math.PI*2);ctx.fill();
  }
  function draw(){
    if(robot){robot.hand=world(position);robot.draw();}else plan();
    ['x','y','z'].forEach((id,i)=>$(id).value=position[i].toFixed(1));
  }
  function planar(){robot?.dispose();robot=null;$('spatial-scene').hidden=true;$('camera').hidden=true;$('plan').hidden=false;plan();}
  try{
    robot=new RobotScene3D($('spatial-scene'),surface);
    robot.onViewChange=view=>{ $('iso').setAttribute('aria-pressed',view==='perspective');$('top').setAttribute('aria-pressed',view==='top'); };
    $('spatial-scene').addEventListener('webglcontextlost',planar,{once:true});
    $('iso').onclick=()=>robot.setView('perspective');$('top').onclick=()=>robot.setView('top');
  }catch(err){planar();}
  function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
  function controls(){
    $('run').disabled=running||!!problem;$('step').disabled=running||!!problem;$('pause').disabled=!running;
    $('code').readOnly=running;
  }
  function halt(){running=false;previous=null;cancelAnimationFrame(frame);controls();}
  function reset(){
    halt();position=[...home];index=0;elapsed=0;
    try{steps=compile($('code').value);problem='';}
    catch(err){steps=[];problem=err.message;}
    controls();$('state').textContent=problem?'待修改':'就绪';
    message(problem||'已规划 '+steps.length+' 段移动。点击单步可观察第一段。',!!problem);draw();
  }
  function activeLine(){
    const s=steps[index];message('第 '+s.line+' 行 · G'+s.motion+' · 目标 ('+s.to.join(', ')+')');
    const rows=$('code').value.split('\n'), start=rows.slice(0,s.line-1).reduce((v,l)=>v+l.length+1,0);
    $('code').setSelectionRange(start,start+rows[s.line-1].length);
  }
  function tick(time){
    if(!running)return;
    const dt=previous===null?0:Math.max(0,time-previous);previous=time;
    const s=steps[index];elapsed+=dt;
    const t=s.duration?Math.min(1,elapsed/s.duration):1;
    position=s.from.map((n,i)=>n+(s.to[i]-n)*t);draw();
    if(t===1){
      index++;elapsed=0;
      if(index===steps.length){
        halt();$('state').textContent='运行完成';
        const goal=exercises[lesson].goal;
        const passed=lesson===0?close(position,goal[0]):steps.length===goal.length&&steps.every((s,i)=>close(s.to,goal[i]));
        message(passed?'练习完成，末端已按要求到位。':'程序已走完。请对照题目检查终点和各段轨迹。');return;
      }
      if(single){halt();$('state').textContent='单步完成';message('已完成第 '+s.line+' 行。下一条移动在第 '+steps[index].line+' 行。');return;}
      activeLine();
    }
    frame=requestAnimationFrame(tick);
  }
  function start(one){
    if(running||problem)return;
    if(index===steps.length)reset();
    running=true;single=one;previous=null;controls();$('state').textContent=one?'单步执行':'运行中';activeLine();frame=requestAnimationFrame(tick);
  }
  $('run').onclick=()=>start(false);$('step').onclick=()=>start(true);
  $('pause').onclick=()=>{halt();$('state').textContent='已暂停';message('停在第 '+steps[index].line+' 行。点击运行或单步可从当前位置继续。');};
  $('reset').onclick=reset;
  $('code').oninput=()=>{drafts[lesson]=$('code').value;reset();};
  function load(){lesson=$('lesson').selectedIndex;$('task').textContent=exercises[lesson].task;$('code').value=drafts[lesson];reset();}
  $('lesson').onchange=load;load();
})();
