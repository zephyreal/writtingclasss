'use strict';
let studioAssignment=0,studioModalVersion=0;
const studioModalBase=modal;modal=function(...args){studioModalVersion++;return studioModalBase(...args)};
const studioCloseBase=$('#closeModal').onclick;$('#closeModal').onclick=e=>{studioModalVersion++;studioCloseBase(e)};
$('#modal').addEventListener('cancel',()=>studioModalVersion++);
const studioLabels={draft:'采用建议分为草稿',publish_rounds:'发布分轮成绩',publish_totals:'发布加权总成绩'};
const studioFeedbackBase=writingFeedback;
writingFeedback=function(r){return `<div class="studio-reader-entry"><button class="text-btn" data-document-coach="${r.id}">原文与反馈对照 ↗</button></div>`+studioFeedbackBase(r)};

async function openDocumentCoach(rid){
 modal('原文与反馈对照','<div class="loading">正在准备文档，不调用AI…</div>');
 const actor=user,origin=page,version=studioModalVersion;
 let d;try{d=await api('/writing/rounds/'+rid+'/source');if(user!==actor||page!==origin||version!==studioModalVersion)return}catch(e){if(user!==actor||page!==origin||version!==studioModalVersion)return;$('#modalBody').innerHTML=`<p class="note">${esc(e.message)}</p><a href="/api/writing/rounds/${rid}/file">下载原文件</a>`;return}
 const issues=d.review?.issues||[],pages=d.pages||[];
 modal('第'+d.round_no+'轮 · '+d.filename,`<section class="document-coach"><div class="coach-toolbar"><a href="/api/writing/rounds/${rid}/file">下载原稿</a><button id="coach-back" class="text-btn">${user.role==='teacher'?'返回评分':'关闭对照'}</button></div>${d.warnings?.length?`<p class="note">${d.warnings.map(esc).join(' ')}</p>`:''}<div class="coach-columns"><article class="coach-source"><div id="coach-pages"></div></article><aside class="coach-comments"><h3>本轮反馈</h3><p>${esc(d.review?.summary||'本轮尚未检查，可先阅读原稿。')}</p>${d.review?.tracking?.length?`<details><summary>上轮问题变化</summary>${d.review.tracking.map(t=>`<p><b>${esc({improved:'有改善依据',persists:'仍需处理',uncertain:'尚待确认'}[t.status]||'尚待确认')}</b> · ${esc(t.problem)}</p><p>${esc(t.reason)}</p><blockquote>${esc(t.quote)}</blockquote>`).join('')}</details>`:''}<p class="small muted">点意见可定位已匹配的原文。定位只是文字匹配，不代表AI判断一定正确。</p>${issues.map((i,n)=>`<article class="coach-issue"><button class="coach-locate" data-coach-issue="${esc(i.id)}">${n+1}. ${esc(i.problem)}</button><span class="badge ${i.needs_review?'warn':''}">${esc(i.dismissed?'教师已驳回':i.needs_review?'待教师确认':i.category||'写作建议')}</span><blockquote>${esc(i.quote)}</blockquote><p>${esc(i.suggestion)}</p><small>依据：${esc(i.criterion||'尚未关联标准')} · ${d.anchors.some(a=>a.issue_id===i.id)?'原文已定位':'未能可靠定位，请结合摘录核对'}</small></article>`).join('')||'<p class="muted">暂时没有逐条意见。</p>'}</aside></div></section>`);
 function render(selected=null){
  $('#coach-pages').innerHTML=pages.map(p=>{const a=selected?.page_no===p.page_no?selected:null,text=p.text||'',chars=Array.from(text);return `<section id="coach-page-${p.page_no}" class="coach-page"><h4>${d.text_only?'文字片段':'第 '+p.page_no+' 页'}</h4><div class="coach-text">${a?esc(chars.slice(0,a.start).join(''))+'<mark>'+esc(chars.slice(a.start,a.end).join(''))+'</mark>'+esc(chars.slice(a.end).join('')):esc(text)||'本页未提取到文字，请查看排版图或下载原稿。'}</div>${p.image_url?`<details><summary>查看排版图（图表与公式）</summary><img loading="lazy" src="${esc(p.image_url)}" alt="第${p.page_no}页排版图"></details>`:''}</section>`}).join('');
  if(selected)$('#coach-page-'+selected.page_no)?.scrollIntoView?.({behavior:'smooth',block:'start'});
 }
 render();document.querySelectorAll('[data-coach-issue]').forEach(b=>b.onclick=()=>{const a=d.anchors.find(a=>a.issue_id===b.dataset.coachIssue);if(a)render(a);else toast('未找到可靠位置，请对照该条原文摘录查看。')});
 $('#coach-back').onclick=()=>user.role==='teacher'?openWritingReview(d.submission_id):$('#modal').close();
}

// Each cohort contains the entire class, including students with no work in
// that assignment. Only group identities; never merge grades or round numbers.
function studioReturned(record){
 return record.returned==null ? /退回/.test(record.status||'') : !!record.returned;
}
function studioComplete(record){
 return !studioReturned(record)&&[1,2,3,4].every(n=>record.rounds.some(r=>r.round_no===n));
}
function studioRoster(data,selected){
 const roster=new Map();
 for(const {assignment,students} of data){
  for(const record of students){
   if(!roster.has(record.id))roster.set(record.id,{student:record,works:[]});
   const group=roster.get(record.id);
   if(assignment.id===selected)group.student=record;
   if(record.submission_id||record.rounds.length)group.works.push({assignment,record});
  }
 }
 // Never let two different snapshots of enrolment expand a batch selection.
 if(data.some(d=>d.students.length!==roster.size))throw Error('班级名单刚有变化，请刷新清单。');
 return [...roster.values()].map(({student,works})=>{
  const scope=selected?works.filter(w=>w.assignment.id===selected):works;
  const sum=key=>scope.reduce((total,w)=>total+(w.record[key]||0),0);
  return {...student,works,empty:!scope.length,complete:scope.some(w=>studioComplete(w.record)),
   hasReturn:scope.some(w=>studioReturned(w.record)),needs_review:sum('needs_review'),unconfirmed:sum('unconfirmed')};
 }).sort((x,y)=>(y.needs_review-x.needs_review)||(y.unconfirmed-x.unconfirmed)||String(x.student_no).localeCompare(String(y.student_no)));
}
function studioProgress(s){
 if(studioReturned(s))return '<span class="badge warn">已退回 · 待修改</span>';
 if(studioComplete(s))return '<span class="badge">已交齐四轮</span>';
 return '<span class="badge warn">已交 '+s.rounds.length+' / 4 轮</span>';
}
function studioPresentation(s){
 return `<button class="text-btn" data-studio-ppt="${s.id}">${s.ppt_presented?'✓ 已分享':'○ 未分享'}</button><small>${esc(s.ppt_date||'')}</small>`;
}
function studioReviewLinks(a,s){
 if(!s.submission_id)return '';
 return `<button class="text-btn" data-studio-review="${s.submission_id}">打开评分 / 核验</button><a href="/api/writing/assignments/${a.id}/portfolio?user_id=${s.id}">下载学习档案</a>`;
}
function studioOtherWork(s,aid){
 const others=s.works.filter(w=>w.assignment.id!==aid);
 if(!others.length)return '';
 return `<small>已交其他作业</small>`+others.map(({assignment:a,record:r})=>
  `<button style="white-space:normal;text-align:left;max-width:200px" class="text-btn" data-writing-worklist="${a.id}">${esc(a.title)} · ${studioReturned(r)?'已退回':r.rounds.length+'/4 轮'} ↗</button>`).join('');
}
function studioOverview(s){
 return `<td><b>${esc(s.name)}</b><small>${esc(s.student_no)}</small></td><td>${s.works.map(({assignment:a,record:r})=>{
  const last=Math.max(0,...r.rounds.map(v=>v.round_no));
  return `<div class="studio-entry">
   <div class="actions">${studioProgress(r)}<button class="text-btn" data-writing-worklist="${a.id}" title="查看这项作业的全班清单">${esc(a.title)} ↗</button></div>
   <div class="studio-round-links">${[1,2,3,4].map(n=>{
    const round=r.rounds.find(x=>x.round_no===n);
    if(!round)return `<span class="muted">第${n}轮 · 未交</span>`;
    const state=n===last&&studioReturned(r)?'退回':round.checked?'已检查':'待检查';
    return `<button data-document-coach="${round.id}" title="原文与反馈对照">第${n}轮 · ${state}</button>`;
   }).join('')}</div>
   <div class="actions"><span class="muted">${esc(r.status)}</span>${r.needs_review?`<span class="badge warn">${r.needs_review} 条待核验</span>`:''}${studioReviewLinks(a,r)}</div>
  </div>`;
 }).join('')||'<span class="muted">所有作业均未提交</span>'}</td><td>${studioPresentation(s)}</td>`;
}
function studioSingleRow(s,a){
 const other=studioOtherWork(s,a.id);
 return `<td><label class="writing-consent"><input type="checkbox" data-studio-select="${s.id}">${esc(s.name)}</label><small>${esc(s.student_no)}</small>
  ${!s.empty?studioProgress(s):'<span class="muted">本作业未提交</span>'}${other}</td>
  ${s.empty&&other?'<td colspan="4">本作业未提交，请在左侧查看已交的其他作业。</td>':[1,2,3,4].map(n=>{
   const r=s.rounds.find(r=>r.round_no===n);
   if(!r)return '<td><span class="muted">未提交</span></td>';
   return `<td><a href="/api/writing/rounds/${r.id}/file">下载原稿</a><button class="text-btn" data-document-coach="${r.id}">原文对照</button>
    <small>${s.hasReturn&&n===s.rounds.at(-1).round_no?'已退回':r.checked?'已检查':'待检查'} · ${r.teacher_score==null?'待确认分数':r.teacher_score+'分'+(r.grade_published?' · 已发布':' · 草稿')}</small>
    ${r.stale_grade?'<small class="warning">评分标准已更新，需重新确认</small>':''}${r.needs_review?`<span class="badge warn">${r.needs_review}条待核验</span>`:''}</td>`;
  }).join('')}
  <td>${studioPresentation(s)}</td><td>${s.empty?'—':`${s.published?`<b>${s.grading?.total??'—'} · 已发布</b>`:`<span>${s.grading?.total!=null?'总分草稿 '+s.grading.total:'待完成评分'}</span>`}${studioReviewLinks(a,s)}<small>${esc(s.status)}</small>`}</td>`;
}
function studioBatchControls(a){
 return `<div class="studio-weight-line">${a.round_weights.map((w,i)=>`<span>第${i+1}轮 ${w}%</span>`).join('')}<button class="text-btn" id="studio-edit">修改标准与权重</button></div>
 <div class="studio-batch-bar"><button data-studio-batch="draft">① 采用建议分为草稿</button><button data-studio-batch="publish_rounds">② 发布分轮成绩</button><button data-studio-batch="publish_totals">③ 发布加权总成绩</button>
 <p class="small muted">仅处理《${esc(a.title)}》。已勾选时只处理选中者，未勾选时处理本作业全班。页面筛选不改变操作范围。请先预览再确认。</p></div>`;
}

// The sidebar opens the whole class. Deep links and refresh retain their scope.
document.addEventListener('click',e=>{
 if(e.target.closest('#nav [data-page="writingWorklist"]'))studioAssignment=0;
},true);
views.writingWorklist=async()=>{
 const owner=user?.id;
 const assignments=(await api('/assignments')).filter(a=>a.workflow);
 if(!assignments.length)return {html:heading('班级交付清单','先发布一个四轮写作任务。')};
 const selected=assignments.length===1?assignments[0].id:assignments.some(a=>a.id===studioAssignment)?studioAssignment:0;
 const data=[];
 // Existing servers expose a separate teacher-only endpoint per assignment.
 for(let i=0;i<assignments.length;i+=2){
  if(owner!==user?.id||user.role!=='teacher')return {html:''};
  data.push(...await Promise.all(assignments.slice(i,i+2).map(a=>api('/teacher/writing/assignments/'+a.id+'/cohort'))));
 }
 if(owner!==user?.id||user.role!=='teacher')return {html:''};
 if(data.some((d,i)=>d.assignment.id!==assignments[i].id))throw Error('作业信息有变化，请刷新清单。');
 const a=data.find(d=>d.assignment.id===selected)?.assignment;
 const rows=studioRoster(data,selected),count=k=>rows.filter(s=>s[k]).length;
 const empty=count('empty'),finished=count('complete');
 const scope=a?'本作业':'全部作业';
 const header=heading('班级交付清单',a?'仅统计当前作业。点击其他作业名称可切换查看。':'按学生汇总。任一作业交齐四轮即计入已交齐人数，已退回的稿件不计入。','<button id="studio-refresh">刷新清单</button>');
 return {html:header+`<style>
 .studio-overview{white-space:normal;min-width:620px}.studio-overview td{vertical-align:top}
 .studio-overview td:first-child{min-width:96px}.studio-overview td:last-child{min-width:90px}
 .studio-entry+.studio-entry{margin-top:12px;border-top:1px solid var(--line);padding-top:12px}
 .studio-entry .text-btn{text-align:left;white-space:normal;padding:3px 0}
 .studio-round-links{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}.studio-round-links>*{font-size:12px;padding:4px 8px;border-radius:5px}
 .studio-round-links button{background:#edf4f2;border:0;color:var(--green)}.studio-round-links button:hover{text-decoration:underline}
 .studio-overview tr[hidden]{display:none}
 @media(max-width:760px){.studio-overview{min-width:0}.studio-overview thead{display:none}.studio-overview tbody,.studio-overview tr,.studio-overview td{display:block}
 .studio-overview tr{border-bottom:1px solid var(--line);padding:12px 0}.studio-overview td{padding:4px;border:0}.studio-overview td small{display:inline;margin-left:8px}}
 </style>
 <section class="card">
 <div class="form-grid"><label>查看范围<select id="studio-assignment">${assignments.length>1?'<option value="0">全部作业 · 按学生汇总</option>':''}${assignments.map(x=>`<option value="${x.id}" ${x.id===selected?'selected':''}>${esc(x.title)}</option>`).join('')}</select></label>
 <label>筛选<select id="studio-filter"><option value="all">全部学生</option><option value="complete">已交齐四轮</option><option value="missing">未交齐四轮</option><option value="empty">${a?'本作业未提交':'从未提交'}</option><option value="returned">有退回稿件</option><option value="pending">有教师待办</option><option value="ppt">尚未 PPT 分享</option></select></label></div>
 <div class="actions"><label>查找学生<input id="studio-search" placeholder="姓名或学号" autocomplete="off"></label>${a&&assignments.length>1?'<button data-writing-worklist="0">返回全班汇总</button>':''}
 <span class="small muted" id="studio-visible" aria-live="polite"></span></div>
 <div class="studio-weight-line"><b>${scope} · ${rows.length} 人</b><span>有提交 ${rows.length-empty} 人</span><span>已交齐四轮 ${finished} 人</span><span>有退回 ${count('hasReturn')} 人</span><span>${a?'本作业未交':'从未提交'} ${empty} 人</span></div>
 <p class="small muted">待核验意见 ${rows.reduce((n,s)=>n+s.needs_review,0)} 条 · 待确认分轮分数 ${rows.reduce((n,s)=>n+s.unconfirmed,0)} 项${a?'':' · 点击轮次查看原稿与反馈。批量评分和发布请先选择一项作业。'}</p>
 ${a?studioBatchControls(a):''}
 <div class="table-wrap"><table class="${a?'studio-worklist':'studio-overview'}"><thead><tr>${a?'<th>选择 / 学生</th>'+[1,2,3,4].map(n=>`<th>第${n}次提交</th>`).join('')+'<th>PPT 分享</th><th>成绩 / 待办</th>':'<th>学生</th><th>已交作业与进度</th><th>PPT 分享</th>'}</tr></thead>
 <tbody>${rows.map(s=>`<tr data-studio-student="${s.id}" data-search="${esc(s.name+' '+s.student_no)}" data-pending="${s.needs_review+s.unconfirmed}" data-complete="${+s.complete}" data-empty="${+s.empty}" data-returned="${+s.hasReturn}" data-ppt="${+s.ppt_presented}">${a?studioSingleRow(s,a):studioOverview(s)}</tr>`).join('')||`<tr><td colspan="${a?7:3}">尚无本课程学生，请先邀请学生加入。</td></tr>`}</tbody></table></div></section>`,bind(){
 $('#studio-assignment').onchange=e=>{studioAssignment=Number(e.target.value);show('writingWorklist')};
 $('#studio-refresh').onclick=()=>show('writingWorklist');
 if(a)$('#studio-edit').onclick=()=>openAssignmentEditor(a);
 function filter(){
  const q=$('#studio-search').value.trim().toLowerCase(),kind=$('#studio-filter').value;
  let visible=0;
  document.querySelectorAll('[data-studio-student]').forEach(r=>{
   const d=r.dataset;
   r.hidden=!d.search.toLowerCase().includes(q)||(kind==='pending'&&Number(d.pending)===0)||
    (kind==='complete'&&d.complete!=='1')||(kind==='missing'&&d.complete==='1')||
    (kind==='empty'&&d.empty!=='1')||(kind==='returned'&&d.returned!=='1')||(kind==='ppt'&&d.ppt==='1');
   if(!r.hidden)visible++;
  });
  $('#studio-visible').textContent=visible?'显示 '+visible+' / '+rows.length+' 人':'没有符合条件的学生';
 }
 $('#studio-search').oninput=filter;$('#studio-filter').onchange=filter;filter();
 document.querySelectorAll('[data-studio-review]').forEach(b=>b.onclick=busy(()=>openWritingReview(Number(b.dataset.studioReview))));
 if(a)document.querySelectorAll('[data-studio-batch]').forEach(b=>b.onclick=busy(()=>openStudioBatch(a.id,b.dataset.studioBatch,[...document.querySelectorAll('[data-studio-select]:checked')].map(x=>Number(x.dataset.studioSelect)))));
 document.querySelectorAll('[data-studio-ppt]').forEach(b=>b.onclick=()=>{const s=rows.find(x=>x.id===Number(b.dataset.studioPpt));modal(esc(s.name)+' · AI科研PPT分享',`<form id="studio-ppt-form"><label class="writing-consent"><input name="presented" type="checkbox" ${s.ppt_presented?'checked':''}>已完成课堂分享</label><label>日期<input name="date" type="date" value="${esc(s.ppt_date)}"></label><label>主题（可选）<input name="topic" maxlength="200" value="${esc(s.ppt_topic)}"></label><button class="primary">保存标记</button></form>`);$('#studio-ppt-form').onsubmit=busy(async e=>{const f=new FormData(e.target);await api('/teacher/students/'+s.id+'/presentation/writing','PUT',{presented:f.get('presented')==='on',date:f.get('date'),topic:f.get('topic')});$('#modal').close();await show('writingWorklist')})});
 }};
};
async function openStudioBatch(aid,action,student_ids){
 const d=await api('/teacher/writing/assignments/'+aid+'/batch-preview','POST',{action,student_ids});
 modal(studioLabels[action]+' · 确认范围',`<div class="studio-batch-preview"><p>${action==='draft'?'只填写未评分轮次的草稿，不发布、不覆盖教师已有分数。':'点击确认后将向学生发布以下成绩。'} 本次可处理 <b>${d.items.length}</b> 项。</p><div class="table-wrap"><table><thead><tr><th>学生</th><th>轮次</th><th>分数</th></tr></thead><tbody>${d.items.map(i=>`<tr><td>${esc(i.name)} · ${esc(i.student_no)}</td><td>${i.round_no?'第'+i.round_no+'轮':'加权总成绩'}</td><td>${i.score}</td></tr>`).join('')}</tbody></table></div><details><summary>跳过 ${d.skipped.length} 项及原因</summary>${d.skipped.map(i=>`<p>${esc(i.name)} · ${i.round_no?'第'+i.round_no+'轮：':''}${esc(i.reason)}</p>`).join('')}</details><button id="studio-batch-confirm" class="primary" ${d.items.length?'':'disabled'}>确认${studioLabels[action]}</button></div>`);
 $('#studio-batch-confirm').onclick=busy(async e=>{const b=e?.currentTarget||$('#studio-batch-confirm');b.disabled=true;try{const r=await api('/teacher/writing/assignments/'+aid+'/batch-apply','POST',{action,student_ids,token:d.token});$('#modal').close();toast('已处理 '+r.affected+' 项');await show('writingWorklist')}finally{b.disabled=false}});
}
document.addEventListener('click',e=>{
 const coach=e.target.closest('[data-document-coach]');if(coach){e.preventDefault();busy(()=>openDocumentCoach(Number(coach.dataset.documentCoach)))();return}
 const list=e.target.closest('[data-writing-worklist]');if(list){e.preventDefault();studioAssignment=Number(list.dataset.writingWorklist);show('writingWorklist')}
});
