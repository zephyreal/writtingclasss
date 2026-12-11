const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const nodes=new Map();function node(s){if(!nodes.has(s))nodes.set(s,{innerHTML:'',textContent:'',value:'',hidden:false,disabled:false,style:{},classList:{toggle(){}},setAttribute(){},querySelector(){return {required:false}},querySelectorAll(){return []},addEventListener(){},close(){},showModal(){}});return nodes.get(s)}
const ctx=vm.createContext({console,document:{querySelector:node,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},history:{replaceState(){}},location:{hash:'#design'},FormData:class{},setTimeout,clearTimeout,setInterval,clearInterval});
for(const f of ['app.js','english.js','teacher-writing.js','writing-workflow.js','adaptive-practice.js','course-admin.js','writing-studio.js','design-arena.js','course-messages.js','password-recovery.js','guest-mode.js','plc-lab.js'])vm.runInContext(fs.readFileSync('static/'+f,'utf8'),ctx);
(async()=>{
 vm.runInContext(`user={role:'student',name:'test'};activeCourse='design';api=async()=>[];renderNavigation()`,ctx);
 assert(node('#nav').innerHTML.indexOf('PLC虚拟调试')<node('#nav').innerHTML.indexOf('五子棋'));
 const view=await vm.runInContext('views.plc()',ctx);assert(view.html.includes('plc-real')&&view.html.includes('controller.scl'));assert(!view.html.includes('id="plc-teacher"'));
 vm.runInContext(`user={role:'teacher'}`,ctx);assert((await vm.runInContext('views.plc()',ctx)).html.includes('id="plc-teacher"'));
 ctx.fixture={id:'test',mode:'plc',gateway_online:false,assessment:'教师核实',score:{total:20},state:{t:1,correct:0,wrong:0,unsafe:0,events:[],done:false,running:true,estop:false,motor:true,push:false},inputs:{start:true,estop:false}};
 vm.runInContext(`plcScene={update(s){globalThis.visual=s},dispose(){}};plcPaint(fixture)`,ctx);
 assert.equal(ctx.visual.motor,false);assert(node('#plc-connection').textContent.includes('仿真暂停'));
 const prior=vm.runInContext('plcSequence',ctx);vm.runInContext('plcStopView()',ctx);assert(vm.runInContext('plcSequence',ctx)>prior);
 // Stale in-flight ticks may not paint a new experiment or restart its timer.
 vm.runInContext(`page='plc';plcRun=fixture;api=()=>new Promise(r=>globalThis.complete=r)`,ctx);
 const pending=vm.runInContext('plcLoop(plcVersion)',ctx);vm.runInContext('plcStopView()',ctx);ctx.complete(ctx.fixture);await pending;
 assert.equal(vm.runInContext('plcRun',ctx),null);
 console.log('PLC UI: navigation, role controls, offline state and stale-response cleanup passed');
})().catch(e=>{console.error(e);process.exitCode=1});
