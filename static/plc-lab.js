'use strict';
let plcSequence=0;
let plcRun=null,plcTimer=null,plcScene=null,plcVersion=0,plcMotor=false,plcPush=false;
function plcStopView(){plcSequence++;plcVersion++;clearTimeout(plcTimer);plcTimer=null;plcScene?.dispose();plcScene=null;plcRun=null}
const plcShowBase=show;
show=async function(id){plcStopView();return plcShowBase(id)};
const plcLogoutBase=$('#logout').onclick;$('#logout').onclick=e=>{plcStopView();return plcLogoutBase(e)};
window.addEventListener('pagehide',plcStopView);
function plcPaint(d){
 plcRun=d;const s=d.state;plcScene?.update(d.mode==='plc'&&!d.gateway_online?{...s,motor:false}:s);
 $('#plc-time').textContent=s.t.toFixed(1)+' s';$('#plc-result').textContent=s.correct+' / 12';$('#plc-errors').textContent=s.wrong+' 误分 · '+s.unsafe+' 次互锁违规';
 $('#plc-score').textContent=d.score.total+' / 100';$('#plc-connection').textContent=d.mode==='plc'?(s.done?'联调已结束 · 查看教师确认状态':d.gateway_online?'网关心跳正常 · 待教师核实实机':'等待网关 / 已断开 · 仿真暂停'):(d.mode==='demo'?'示例控制器 · 非真实PLC':'手动调试 · 非真实PLC');
 $('#plc-io').innerHTML=Object.entries(d.inputs).map(([k,v])=>`<span class="${v?'on':''}">${esc(({start:'启动允许',estop:'急停',detected:'工件到位',red:'红件检测',retracted:'气缸缩回',extended:'气缸伸出'})[k])}<b>${v?1:0}</b></span>`).join('')+`<span class="${s.motor?'on':''}">电机运行<b>${s.motor?1:0}</b></span><span class="${s.push?'on':''}">气缸指令<b>${s.push?1:0}</b></span>`;
 $('#plc-log').innerHTML=s.events.slice(-8).reverse().map(e=>`<p><small>${e.t.toFixed(1)}s</small> ${esc(e.text)}</p>`).join('')||'<p>等待工件进入检测工位。</p>';
 $('#plc-run-info').textContent='实验编号：'+d.id+' · '+(d.grade==null?d.assessment:'教师已确认：'+d.grade+'分；'+d.feedback)+(s.done?' · 本轮已结束':'');
 $('#plc-manual').hidden=d.mode!=='manual';$('#plc-end').disabled=s.done;
 $('#plc-stop').textContent=s.running?'停止按钮':'启动按钮';$('#plc-estop').textContent=s.estop?'释放急停':'按下急停';
}
async function plcLoop(version,sequence=plcSequence){
 if(sequence!==plcSequence||version!==plcVersion||!plcRun||page!=='plc')return;
 try{
  const r=plcRun.mode==='plc'?await api('/plc/runs/'+plcRun.id):await api('/plc/runs/'+plcRun.id+'/step','POST',{step:plcRun.state.step,motor:plcMotor,push:plcPush});
  if(sequence!==plcSequence||version!==plcVersion)return;plcPaint(r);
  if(!r.state.done)plcTimer=setTimeout(()=>plcLoop(version,sequence),200);
 }catch(e){if(sequence===plcSequence&&version===plcVersion){$('#plc-connection').textContent='通信暂停：'+e.message+'；点击“继续当前轮”重试。'}}
}
views.plc=async()=>{
 const records=await api('/plc/runs');
 return {html:heading('PLC虚拟调试实验室','第一版 · 西门子 S7-1200 / S7-1500 接入方案 · 真实控制器驱动虚拟工站')+`<div class="plc-intro"><b>任务：12个工件，红件剔除、绿件通过。</b><p>先看示例，再手动认识I/O，最后在TIA Portal编程并连接隔离教学PLC。第18—21秒自动注入一次急停；推杆未回位时不得开输送带。</p><div class="actions"><button id="plc-demo" class="primary">① 看自动示例</button><button id="plc-manual-start">② 手动认识I/O</button><button id="plc-real">③ 新建真实PLC联调</button><button id="plc-resume">继续当前轮</button></div></div><div class="plc-layout"><section><div id="plc-scene" class="plc-scene"><div class="empty">选择上方模式，开始虚拟工站实验</div></div><p id="plc-connection" class="plc-status">尚未开始；真实PLC模式不会自动连接设备</p><div class="actions"><button id="plc-stop">停止按钮</button><button id="plc-estop" class="danger">按下急停</button><button id="plc-end">结束并保存结果</button></div><div id="plc-manual" class="actions" hidden><label><input id="plc-motor" type="checkbox">输送电机</label><label><input id="plc-push" type="checkbox">推杆伸出</label><span class="small muted">取消推杆指令后自动回缩</span></div></section><aside class="card"><h3>运行与评分</h3><div class="plc-metrics"><div>虚拟工时<strong id="plc-time">—</strong></div><div>正确分拣<strong id="plc-result">—</strong></div><div>参考分<strong id="plc-score">—</strong></div></div><p id="plc-errors">—</p><div id="plc-io" class="plc-io"></div><div id="plc-log" class="plc-log"></div></aside></div><p id="plc-run-info" class="small muted">浏览器只显示工站，服务器计算状态与参考分。模拟时间与网络墙钟时间分开。</p><details class="card"><summary>接线表、操作教程与评分规则</summary><ol><li>观看示例，观察检测信号与电机、气缸指令的变化。</li><li>手动尝试：红件到位→停带→伸出→缩回→确认回位→开带；绿件直接通过。</li><li>下载SCL示例，在TIA Portal建立专用DB与FB，循环调用MB_SERVER和控制FB。不要连接实体执行机构。</li><li>新建PLC联调，把实验编号交给教师；教师配对后，在实验室电脑启动网关。</li><li>观察I/O与日志，改进程序，重新测试。网关断开时暂停推进，PLC程序需有通信看门狗。</li></ol><div class="actions"><a href="/api/plc/resources/controller.scl" download>下载SCL教学示例</a><a href="/api/plc/resources/gateway.py" download>下载电脑网关</a><a href="/api/plc/resources/README.md" download>下载接入说明</a></div><p>参考分：正确分拣60分（每件5分）；互锁20分（每次违规扣5分）；效率20分（全部正确才计，45秒内满分，之后按45/工时折算）。未处理工件不计质量分。演示/手动分不计正式课程成绩，PLC记录须教师核实后采用。</p><p>数据区：HR0为6位传感器位图，HR1为递增心跳，HR2为网关使能；HR16电机、HR17推杆、HR18为PLC心跳回显。均为0起始的协议地址，仅交换专用DB，不写物理I/Q。</p></details><section class="card"><h3>最近实验</h3>${records.map(r=>`<p>${esc(r.id)} · ${{demo:'示例',manual:'手动',plc:'PLC联调'}[r.mode]} · ${r.state.done?'已结束':'未结束'} · ${r.score.total}参考分${r.grade!=null?' · 教师确认 '+r.grade+'分':''} <button data-plc-load="${r.id}">查看 / 继续</button></p>`).join('')||'<p>完成实验后，记录保存在这里。</p>'}</section>${user.role==='teacher'?'<section class="card"><h3>教师工作台</h3><button id="plc-teacher">查看学生记录与网关配对</button></section>':''}`,bind(){
  const version=plcVersion;let requestSerial=0;
  async function load(fetcher){const serial=++requestSerial;plcSequence++;clearTimeout(plcTimer);const d=await fetcher();if(serial===requestSerial&&version===plcVersion)await display(d)}
  async function display(d){if(version!==plcVersion)return;clearTimeout(plcTimer);const sequence=++plcSequence;plcMotor=plcPush=false;$('#plc-motor').checked=$('#plc-push').checked=false;plcPaint(d);
   if(!plcScene){const host=$('#plc-scene');const mod=await import('/static/plc-lab/scene.js');if(sequence!==plcSequence||version!==plcVersion)return;const scene=mod.createStation(host);plcScene=scene;plcScene.update(plcRun.state)}
   if(!d.state.done&&sequence===plcSequence)plcLoop(version,sequence);
  }
  for(const [id,mode] of [['plc-demo','demo'],['plc-manual-start','manual'],['plc-real','plc']])$('#'+id).onclick=busy(async()=>{await load(()=>api('/plc/runs','POST',{mode}))});
  $('#plc-resume').onclick=busy(async()=>{if(plcRun)await load(()=>api('/plc/runs/'+plcRun.id));else if(records[0])await load(()=>api('/plc/runs/'+records[0].id));else toast('请先选择一种模式')});
  $('#plc-motor').onchange=e=>plcMotor=e.target.checked;$('#plc-push').onchange=e=>plcPush=e.target.checked;
  for(const id of ['plc-stop','plc-estop'])$('#'+id).onclick=busy(async()=>{if(!plcRun||plcRun.state.done)return;const s=plcRun.state,rid=plcRun.id;const d=await api('/plc/runs/'+rid+'/buttons','PUT',{running:id==='plc-stop'?!s.running:s.running,estop:id==='plc-estop'?!s.estop:s.estop});if(version===plcVersion&&plcRun?.id===rid)plcPaint(d)});
  $('#plc-end').onclick=busy(async()=>{if(!plcRun)return;plcSequence++;clearTimeout(plcTimer);const rid=plcRun.id;const d=await api('/plc/runs/'+rid+'/finish','POST');if(plcRun?.id===rid)plcPaint(d)});
  document.querySelectorAll('[data-plc-load]').forEach(b=>b.onclick=busy(async()=>load(()=>api('/plc/runs/'+b.dataset.plcLoad))));
  $('#plc-teacher')?.addEventListener('click',busy(plcTeacher));
 }};
};
async function plcTeacher(){
 const rows=await api('/teacher/plc/runs');
 modal('PLC实验记录与配对',`<p>配对码仅交给实验室网关操作人员。网关心跳证明通信，不独立证明使用了真实硬件；正式采用成绩前需核实PLC程序和联调过程。</p>${rows.map(r=>`<article class="card"><b>${esc(r.name)} · ${esc(r.student_no)}</b><p>${esc(r.id)} · ${esc(r.mode)} · ${r.score.total}分 · ${r.state.done?'已结束':'未结束'}</p>${r.grade!=null?'<p>已确认 '+r.grade+'分 · '+esc(r.feedback)+'</p>':''}${r.mode==='plc'&&r.state.done?`<button data-plc-confirm="${r.id}">核实并确认成绩</button>`:''}${r.mode==='plc'&&!r.state.done?`<button data-plc-pair="${r.id}">生成 / 更新网关配对码</button>`:''}</article>`).join('')||'<p>暂无实验</p>'}`);
 document.querySelectorAll('[data-plc-confirm]').forEach(b=>b.onclick=()=>{modal('核实联调与确认成绩',`<form id="plc-confirm-form"><p>请核查学生TIA程序、真实PLC型号及联调过程；平台不会仅凭网关心跳认定实机接入。</p><label><input type="checkbox" name="verified" required>已核实上述内容，同意采用本轮服务器计算的成绩</label><label>核查说明<textarea name="feedback" required minlength="5" maxlength="500" placeholder="记录PLC型号、程序与联调核查情况"></textarea></label><button class="primary">确认并发布本轮成绩</button></form>`);$('#plc-confirm-form').onsubmit=busy(async e=>{const f=new FormData(e.target);await api('/teacher/plc/runs/'+b.dataset.plcConfirm+'/confirm','POST',{verified:f.get('verified')==='on',feedback:f.get('feedback')});toast('成绩已确认');await plcTeacher()})});
 document.querySelectorAll('[data-plc-pair]').forEach(b=>b.onclick=busy(async()=>{const d=await api('/teacher/plc/runs/'+b.dataset.plcPair+'/pair','POST');modal('网关配对',`<p>实验编号：${esc(d.run_id)}</p><label>临时配对码<input readonly value="${esc(d.token)}"></label><p>仅本次显示。更新配对码使旧码失效，实验开始30分钟后过期。停止旧网关后再连接新网关。</p>`)}));
}

const plcDesignBase=views.design;
views.design=async()=>{const v=await plcDesignBase();v.html=`<article class="card"><span class="eyebrow">VIRTUAL COMMISSIONING · 项目一</span><h2>数字孪生与PLC虚拟调试</h2><p>从输送、检测到气缸分拣：在TIA Portal编程，用西门子PLC控制网页工站，观察I/O、诊断互锁并优化节拍。</p><button class="primary" id="plc-open">进入虚拟调试实验室 →</button><p class="small muted">项目二：激光焊接工艺优化，规划中。</p></article>`+v.html;const bind=v.bind;v.bind=()=>{bind?.();$('#plc-open').onclick=()=>show('plc')};return v};
