const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert');
const nodes=new Map(),groups=new Map(),clicks=[];
function node(s){if(!nodes.has(s))nodes.set(s,{innerHTML:'',textContent:'',value:'',hidden:false,disabled:false,style:{},listeners:{},addEventListener(k,f){this.listeners[k]=f},showModal(){},close(){},scrollIntoView(){}});return nodes.get(s)}
const ctx=vm.createContext({window:{addEventListener(){}},document:{querySelector:node,querySelectorAll:s=>groups.get(s)||[],addEventListener(k,f){if(k==='click')clicks.push(f)}},fetch:async()=>({ok:false,status:401,json:async()=>({})}),FormData:class{},setTimeout,clearTimeout,console,confirm:()=>false});
for(const f of ['app.js','english.js','teacher-writing.js','writing-workflow.js','adaptive-practice.js','course-admin.js','writing-studio.js'])vm.runInContext(fs.readFileSync(__dirname+'/static/'+f,'utf8'),ctx);
ctx.source={round_id:1,submission_id:8,round_no:1,filename:'学生稿.docx',warnings:['<script>warning</script>'],text_only:true,pages:[{page_no:1,text:'😀原文 <script>bad</script>'}],anchors:[{issue_id:'q',page_no:1,start:1,end:3}],review:{summary:'修改建议',issues:[{id:'q',problem:'问题 <x>',quote:'原文',suggestion:'建议',category:'论证结构',criterion:'研究问题',needs_review:false}]}};
vm.runInContext("user={id:3,role:'teacher'};api=async()=>source",ctx);
(async()=>{
 const locate={dataset:{coachIssue:'q'}};groups.set('[data-coach-issue]',[locate]);
 await vm.runInContext('openDocumentCoach(1)',ctx);
 assert(node('#modalBody').innerHTML.includes('未能可靠定位')===false);
 assert(node('#modalBody').innerHTML.includes('&lt;script&gt;warning')&&!node('#modalBody').innerHTML.includes('<script>'));
 locate.onclick();assert(node('#coach-pages').innerHTML.includes('<mark>原文</mark>')&&node('#coach-pages').innerHTML.includes('😀'));
 assert(!node('#coach-pages').innerHTML.includes('<script>'));
 let resolve;ctx.pending=new Promise(r=>resolve=r);vm.runInContext('api=async()=>pending',ctx);
 const wait=vm.runInContext('openDocumentCoach(1)',ctx);vm.runInContext("user={id:4,role:'student'}",ctx);resolve(ctx.source);await wait;
 assert(!node('#modalBody').innerHTML.includes('document-coach'),'迟到的响应不可显示给切换后的账号');
 ctx.assignment={id:2,title:'科研写作',workflow:true,round_weights:[10,20,30,40],rubric:[],stage_rubrics:[]};
 ctx.cohort={assignment:ctx.assignment,students:[{id:3,name:'同学 <script>',student_no:'2026001',ppt_presented:0,ppt_date:'',ppt_topic:'',submission_id:8,published:false,needs_review:1,unconfirmed:1,status:'已检查',grading:{total:null},rounds:[{id:1,round_no:1,checked:true,teacher_score:null,grade_published:false,needs_review:1}]}]};
 vm.runInContext("user={id:1,role:'teacher'};api=async p=>p==='/assignments'?[assignment]:cohort",ctx);
 let page=await vm.runInContext('views.writingWorklist()',ctx);
 assert(page.html.includes('第1轮 10%')&&page.html.includes('未提交')&&page.html.includes('未分享'));
 assert(page.html.includes('页面筛选不改变操作范围')&&page.html.includes('&lt;script&gt;')&&!page.html.includes('<script>'));

 // The first assignment in the API is the newest. Each roster also contains
 // students who submitted only to another assignment, in a different order.
 function student(id,sid,count,returned=false){
  const rounds=Array.from({length:count},(_,i)=>({id:sid*10+i+1,round_no:i+1,
   checked:!returned||i<count-1,teacher_score:null,grade_published:false,needs_review:0}));
  return {id,name:id===11||id===13?'同名 <script>':'同学'+id,student_no:'demo-'+id,
   ppt_presented:0,ppt_date:'',ppt_topic:'',submission_id:sid,published:false,needs_review:0,
   unconfirmed:rounds.filter(r=>r.checked).length,grading:sid?{total:null}:null,rounds,
   status:returned?'篇幅超限，已自动退回：超过页数上限':sid?'已检查':'尚未提交'};
 }
 ctx.rosters={
  2:{assignment:{...ctx.assignment,title:'任务甲 <script>'},students:[
   student(11,211,4),student(12,212,2),student(13,null,0),student(14,null,0),student(15,215,1)]},
  3:{assignment:{...ctx.assignment,id:3,title:'任务乙'},students:[
   student(15,315,4),student(14,314,4,true),student(13,null,0),student(12,312,2),student(11,null,0)]}
 };
 ctx.apiForRosters=async p=>{
  if(p==='/assignments')return [ctx.rosters[3].assignment,ctx.rosters[2].assignment];
  const match=p.match(/^\/teacher\/writing\/assignments\/(2|3)\/cohort$/);
  assert(match,'Unexpected roster endpoint '+p);return ctx.rosters[match[1]];
 };
 const rowFor=(html,id)=>{
  const matches=html.match(new RegExp('<tr[^>]*data-studio-student="'+id+'"[^>]*>[\\s\\S]*?</tr>','g'))||[];
  assert.equal(matches.length,1,'Expected one row for student '+id);return matches[0];
 };
 const overview=await vm.runInContext('studioAssignment=0;api=apiForRosters;views.writingWorklist()',ctx);
 assert(!overview.html.includes('data-studio-batch=')&&!overview.html.includes('data-studio-select='));
 assert(!overview.html.includes('<script>'));
 for(const [id,complete,empty] of [[11,1,0],[12,0,0],[13,0,1],[14,0,0],[15,1,0]]){
  const row=rowFor(overview.html,id);
  assert(row.includes('data-complete="'+complete+'"'),'Completion for '+id);
  assert(row.includes('data-empty="'+empty+'"'),'Empty status for '+id);
 }
 const earlier=rowFor(overview.html,11),both=rowFor(overview.html,12);
 assert(earlier.includes('同名 &lt;script&gt;')&&earlier.includes('任务甲 &lt;script&gt;'));
 assert(earlier.includes('data-studio-review="211"')&&!rowFor(overview.html,13).includes('data-studio-review='));
 for(const [aid,title] of [[2,'任务甲'],[3,'任务乙']]){
  assert(both.includes(title)&&both.includes('data-studio-review="'+aid+'12"'));
  assert(both.includes('/api/writing/assignments/'+aid+'/portfolio?user_id=12'));
 }
 const single=await vm.runInContext('studioAssignment=3;views.writingWorklist()',ctx);
 assert(/任务甲|其他作业/.test(rowFor(single.html,11)));
 assert(single.html.includes('data-studio-batch="draft"'));
 const draft={dataset:{studioBatch:'draft'}};
 groups.set('[data-studio-batch]',[draft]);
 groups.set('[data-studio-select]:checked',[{dataset:{studioSelect:'12'}}]);
 single.bind();
 ctx.draftCalls=[];
 vm.runInContext("api=async(p,m,d)=>{draftCalls.push({p,m,d});return {items:[],skipped:[]}}",ctx);
 await draft.onclick({preventDefault(){}});
 assert.equal(ctx.draftCalls.length,1);
 assert.equal(ctx.draftCalls[0].p,'/teacher/writing/assignments/3/batch-preview');
 assert.equal(JSON.stringify(ctx.draftCalls[0].d.student_ids),'[12]');

 ctx.preview={token:'preview-token',items:[{name:'学生',student_no:'2026001',round_no:1,score:80}],skipped:[{name:'其他学生',round_no:2,reason:'待核验'}]};ctx.calls=[];
 vm.runInContext("api=async(p,m,d)=>{calls.push({p,m,d});return p.endsWith('batch-preview')?preview:{affected:1}};show=async()=>{}",ctx);
 await vm.runInContext("openStudioBatch(2,'draft',[3])",ctx);
 assert(ctx.calls.length===1&&ctx.calls[0].p.endsWith('batch-preview'));
 assert(node('#modalBody').innerHTML.includes('不发布')&&node('#modalBody').innerHTML.includes('待核验'));
 await node('#studio-batch-confirm').onclick({currentTarget:node('#studio-batch-confirm'),preventDefault(){}});
 assert(ctx.calls.length===2&&ctx.calls[1].p.endsWith('batch-apply')&&ctx.calls[1].d.token==='preview-token');
 assert(JSON.stringify(ctx.calls[1].d.student_ids)==='[3]');
 console.log('Writing studio: original grounding/escaping/Unicode, late-response privacy, worklist and explicit scoped batch confirmation passed');
})().catch(e=>{console.error(e);process.exitCode=1});
