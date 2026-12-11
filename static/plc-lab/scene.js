/* Parametric Three.js station; presentation only, authoritative state is server-side. */
export function createStation(host){
 let disposed=false,state=null,frame=0,renderer=null;
 const fallback=document.createElement('canvas');fallback.width=960;fallback.height=540;fallback.style.width='100%';host.replaceChildren(fallback);
 const ctx=fallback.getContext('2d');
 function draw2d(){
  if(!ctx)return;ctx.fillStyle='#101e2a';ctx.fillRect(0,0,960,540);ctx.fillStyle='#b9d8e4';ctx.font='24px sans-serif';ctx.fillText('虚拟分拣工站 · 俯视图',40,50);
  ctx.fillStyle='#354c5a';ctx.fillRect(55,220,840,110);ctx.strokeStyle='#5e8192';
  for(let x=65;x<890;x+=24){ctx.beginPath();ctx.moveTo(x,225);ctx.lineTo(x,325);ctx.stroke()}
  ctx.fillStyle='#b8c9d3';ctx.fillRect(515,110,55,80+(state?.cylinder||0)*85);
  ctx.strokeStyle='#58d3e8';ctx.strokeRect(530,212,65,128);ctx.fillStyle='#a5c8d9';ctx.font='18px sans-serif';ctx.fillText('检测 / 推料',510,380);
  for(const b of state?.boxes||[]){ctx.fillStyle=b.color==='red'?'#ed6e58':'#40c99a';ctx.fillRect(65+b.x*100,245,40,55)}
  ctx.fillStyle='#b9d8e4';ctx.fillText('红件剔除 ↓    绿件通过 →',50,460);
 }
 draw2d();
 const api={update(s){state=s;if(!renderer)draw2d()},dispose(){disposed=true;cancelAnimationFrame(frame);renderer?.dispose();host.replaceChildren()}};
 const status=document.createElement('div');status.className='plc-render-status';status.textContent='正在加载三维视图；可先使用俯视图完成实验';host.append(status);
 async function initialize(){
 let THREE;
 for(const url of ['/static/plc-lab/three.module.js','https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js']){
  try{THREE=await Promise.race([import(url),new Promise((_,reject)=>setTimeout(()=>reject(Error('3D resource timeout')),5000))]);break}catch{}
 }
 if(disposed)return api;
 if(!THREE){status.textContent='三维资源不可用，已使用俯视图；仿真与评分不受影响';return api}
 try{
  renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;
 }catch{status.textContent='当前设备不支持WebGL，使用俯视图';return api}
 if(disposed){renderer.dispose();return api}
 const scene=new THREE.Scene();scene.background=new THREE.Color('#101e2a');
 const camera=new THREE.PerspectiveCamera(42,1,.1,100);let angle=.85,height=7,distance=13;
 const target=new THREE.Vector3(4,0,0);const aim=()=>{camera.position.set(4+Math.cos(angle)*distance,height,Math.sin(angle)*distance);camera.lookAt(target)};aim();
 scene.add(new THREE.HemisphereLight(0xc9ecff,0x30434d,2));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(1,10,5);light.castShadow=true;scene.add(light);
 const materials={};function mat(color){return materials[color]??=(new THREE.MeshStandardMaterial({color,roughness:.45,metalness:.25}))}
 function box(w,h,d,x,y,z,color){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m}
 const floor=box(16,.15,9,4,-1.2,0,'#253946');
 box(8.8,.25,1.8,4,0,0,'#263b48');box(8.8,.3,.12,4,.15,.95,'#9baeb8');box(8.8,.3,.12,4,.15,-.95,'#9baeb8');
 for(const x of [0,3,6,8])for(const z of [-.65,.65])box(.13,1,.13,x,-.65,z,'#9baeb8');
 const rollers=[];for(let x=0;x<=8;x+=.3){const r=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,1.5,12),mat('#576f7c'));r.rotation.x=Math.PI/2;r.position.set(x,.06,0);scene.add(r);rollers.push(r)}
 box(.6,.4,.8,4.95,.35,-1.6,'#d9e1e5');const rod=box(.12,.12,1.2,4.95,.35,-.75,'#d4e7f0');const pad=box(.7,.3,.12,4.95,.35,-.2,'#f6b54a');
 box(.12,1.2,.12,4.6,.6,.95,'#57d5e5');box(.12,1.2,.12,4.6,.6,-.95,'#57d5e5');box(.12,.12,2,4.6,1.15,0,'#57d5e5');
 box(1.5,.1,1.6,4.95,-.7,2.2,'#985a4b');box(1.5,.6,.1,4.95,-.4,3,'#b16c58');
 box(1.4,.1,1.8,9.1,-.4,0,'#328970');
 const parts=new Map();let previous=performance.now();
 host.replaceChildren(renderer.domElement);status.textContent='拖动旋转 · 滚轮缩放 · 数据由服务器计算';host.append(status);
 let drag=null;renderer.domElement.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)};
 renderer.domElement.onpointermove=e=>{if(!drag)return;angle+=(e.clientX-drag.x)*.008;height=Math.max(3,Math.min(12,height+(e.clientY-drag.y)*.025));drag={x:e.clientX,y:e.clientY};aim()};
 renderer.domElement.onpointerup=renderer.domElement.onpointercancel=()=>drag=null;
 renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(7,Math.min(20,distance+e.deltaY*.01));aim()},{passive:false});
 function render(){
  if(disposed)return;const now=performance.now(),dt=Math.min(.1,(now-previous)/1000);previous=now;
  const width=host.clientWidth||800,h=Math.max(320,Math.min(540,width*.6));renderer.setSize(width,h,false);camera.aspect=width/h;camera.updateProjectionMatrix();
  if(state){
   pad.position.z=-.6+state.cylinder*1.7;rod.position.z=-1.1+state.cylinder*.85;rod.scale.z=.3+state.cylinder;
   for(const r of rollers)if(state.motor&&!state.done)r.rotation.y+=dt*3;
   const ids=new Set(state.boxes.map(b=>b.id));for(const [id,m] of parts)if(!ids.has(id)){scene.remove(m);m.geometry.dispose();parts.delete(id)}
   for(const b of state.boxes){let m=parts.get(b.id);if(!m){m=box(.4,.35,.55,b.x,.33,0,b.color==='red'?'#ed6e58':'#40c99a');parts.set(b.id,m)}m.position.x+=(b.x-m.position.x)*Math.min(1,dt*14)}
  }
  renderer.render(scene,camera);frame=requestAnimationFrame(render);
 }
 const baseDispose=api.dispose;api.dispose=()=>{baseDispose();scene.traverse(o=>o.geometry?.dispose());Object.values(materials).forEach(m=>m.dispose())};render();return api;
 }
 initialize().catch(()=>{if(!disposed)status.textContent='三维加载失败，继续使用俯视图'});
 return api;
}
