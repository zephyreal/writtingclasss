(() => {
  'use strict';

  // All machine positions use a right-handed space. Y is height, and a grid step is one unit.
  const N = 15;
  const BOARD = { x: -2.8, z: .25, top: .65 };
  const REST = [6.25, 2.75, -1.30];
  const FEED = [8.7, .91, .95];
  const CARRY_Y = 2.45;
  const RAIL_Z = -8.85;
  const HOME_VIEW = {yaw: .53, pitch: .60};
  const UPPER = 5.35;
  const clamp = (x, low, high) => Math.min(high, Math.max(low,x));
  const between = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
  const plus = (p,axis,k) => p.map((v,i)=>v+axis[i]*k);
  const valid = (r,c) => Number.isInteger(r) && Number.isInteger(c) && r>=0 && r<N && c>=0 && c<N;
  const cell = (r,c,y=BOARD.top) => [BOARD.x+c-7,y,BOARD.z+r-7];
  const blank = () => Array.from({length:N},()=>Array(N).fill(0));

  function vertical(g,x,z,lo,hi,r,color,sides=24) {
    g.cylinder([x,lo,z],[x,hi,z],r,color,sides);
  }

  function bench(g) {
    // A low steel plinth and rubber feet keep the entire working envelope visible when orbiting.
    g.box([0,-.75,0],[24.5,.76,20.5],'#293d49');
    g.box([0,-.29,0],[24.65,.17,20.65],'#71848b');
    g.box([0,-.1,0],[24.7,.3,20.7],'#3a505b');
    for (const x of [-11.5,11.5]) {
      for (const z of [-9.6,9.6]) {
        vertical(g,x,z,-1.5,-1.12,.48,'#192932');
        vertical(g,x,z,.05,.10,.14,'#a1b0af',8);
      }
    }
    // The linear slide lets the robot reach the full fifteen-by-fifteen board.
    g.box([-.3,.22,RAIL_Z],[21.6,.35,1.1],'#22333d');
    for (const z of [RAIL_Z-.37,RAIL_Z+.37]) {
      g.cylinder([-10.9,.42,z],[10.36,.42,z],.095,'#b8c6c8',12);
    }
    g.box([-.3,.36,RAIL_Z],[21.25,.17,.31],'#5b6971');
    for (const x of [-10.95,10.35]) g.box([x,.48,RAIL_Z],[.3,.65,1.32],'#e39846');
  }

  function playingSurface(g, width) {
    const {x,z,top} = BOARD;
    g.box([x,.17,z],[16.2,.23,16.2],'#293a3c');
    g.box([x,.39,z],[16.13,.26,16.13],'#a7784b');
    g.box([x,.565,z],[16.16,.17,16.16],'#edc993');
    for (let i=0; i<N; i++) {
      g.line(cell(i,0,top+.008),cell(i,14,top+.008),'#705639',1);
      g.line(cell(0,i,top+.008),cell(14,i,top+.008),'#705639',1);
    }
    // Thin inlaid borders and star points stay affixed to the board at every viewing angle.
    for (const [r,c] of [[3,3],[3,11],[7,7],[11,3],[11,11]]) {
      const p=cell(r,c);
      vertical(g,p[0],p[2],top+.009,top+.022,.105,'#624b33',12);
    }
    const size = clamp(width/76,7.5,12);
    for(let i=0;i<N;i++) {
      g.label(cell(-.57,i,top+.03),String(i),'#533e28',size);
      g.label(cell(i,-.6,top+.03),String(i),'#533e28',size);
    }
  }

  function stone(g,p,player) {
    g.sphere(p,[.438,.185,.438],player===1?'#333e49':'#f4f3e9');
  }

  function hopper(g,loaded) {
    // A steel magazine with an individual pickup nest at its open end.
    const x=FEED[0];
    g.box([x,.16,-1.12],[3.72,.2,5.42],'#22323a');
    g.box([x,.37,-1.12],[3.66,.31,5.36],'#879b9f');
    g.box([x,.565,-1.33],[3.36,.1,4.62],'#344850');
    for (const side of [-1,1]) {
      g.box([x+side*1.73,.78,-1.37],[.17,.52,4.9],'#a5b4b5');
      g.box([x+side*1.73,1.07,-1.37],[.19,.08,4.91],'#d4d8cf');
    }
    g.box([x,.78,-3.72],[3.6,.55,.19],'#aebdbb');
    for (let i=0;i<9;i++) {
      stone(g,[x+(i%3-1)*.98,.804,-3.05+Math.floor(i/3)*.96],1);
    }
    vertical(g,x,FEED[2],.53,.69,.65,'#cbd1ca');
    vertical(g,x,FEED[2],.69,.73,.52,'#2b3b43');
    if (loaded) stone(g,FEED,1);
  }

  // Solve two-link inverse kinematics in the vertical plane from shoulder to wrist.
  // The outer boom extends only when a fixed-length forearm cannot reach the target.
  function armJoints(tip) {
    const baseX=clamp(tip[0]+2.3,-9.4,8.95);
    const shoulder=[baseX,2.67,RAIL_Z];
    const wrist=[tip[0],tip[1]+1.38,tip[2]];
    const dx=wrist[0]-baseX, dz=wrist[2]-RAIL_Z;
    const horizontal=Math.hypot(dx,dz), dy=wrist[1]-shoulder[1];
    const d=Math.hypot(horizontal,dy);
    const lower=Math.max(5.65,d-UPPER+1.0);
    const along=(UPPER*UPPER-lower*lower+d*d)/(2*d);
    const offset=Math.sqrt(Math.max(0,UPPER*UPPER-along*along));
    const reach=(along*horizontal-offset*dy)/d;
    const rise=(along*dy+offset*horizontal)/d;
    const elbow=[baseX+dx/horizontal*reach,shoulder[1]+rise,RAIL_Z+dz/horizontal*reach];
    const axis=[dz/horizontal,0,-dx/horizontal];
    return {baseX,shoulder,wrist,elbow,axis,lower};
  }

  function hinge(g,center,axis,radius,halfWidth) {
    g.cylinder(plus(center,axis,-halfWidth),plus(center,axis,halfWidth),radius,'#dc803a',24);
    for (const side of [-1,1]) {
      const outer=plus(center,axis,side*(halfWidth+.09));
      g.cylinder(plus(center,axis,side*halfWidth),outer,radius*.81,'#bac6c4',24);
      g.cylinder(outer,plus(outer,axis,side*.055),radius*.59,'#41515b',20);
      g.cylinder(plus(outer,axis,side*.055),plus(outer,axis,side*.09),radius*.26,'#aeb9b6',12);
    }
  }

  function manipulator(g,tip,opening,holding) {
    const {baseX:x,shoulder,wrist,elbow,axis,lower}=armJoints(tip);
    const z=RAIL_Z;
    g.box([x,.65,z],[2.75,.41,1.85],'#273d49');
    g.box([x,.91,z],[2.65,.15,1.81],'#abbab8');
    vertical(g,x,z,.99,1.56,1.05,'#d77c37');
    vertical(g,x,z,1.56,1.78,.89,'#233843');
    vertical(g,x,z,1.78,2.72,.77,'#e99648');
    for(const s of [-1,1]) {
      const off=s*.42;
      g.cylinder(plus(shoulder,axis,off),plus(elbow,axis,off),.34,'#df8038',10);
    }
    g.cylinder(between(shoulder,elbow,.16),between(shoulder,elbow,.83),.53,'#eb9347',8);
    // Outboard servo and cylinder hardware makes the changing linkage readable in projection.
    const actuatorA=plus(between(shoulder,elbow,.14),axis,.66);
    const actuatorB=plus(between(shoulder,elbow,.78),axis,.66);
    g.cylinder(actuatorA,between(actuatorA,actuatorB,.62),.15,'#354954',12);
    g.cylinder(between(actuatorA,actuatorB,.55),actuatorB,.09,'#bbc9c8',12);
    const socketEnd=between(elbow,wrist,4.22/lower);
    g.cylinder(elbow,socketEnd,.48,'#f0a154',8);
    g.cylinder(between(elbow,socketEnd,.88),socketEnd,.50,'#404e52',8);
    g.cylinder(socketEnd,wrist,.29,'#aababe',8);
    const hoseA=plus(between(elbow,socketEnd,.12),axis,-.48);
    const hoseB=plus(between(elbow,socketEnd,.89),axis,-.48);
    g.cylinder(hoseA,hoseB,.075,'#263a42',8);
    hinge(g,shoulder,axis,.79,.70);
    hinge(g,elbow,axis,.65,.57);
    hinge(g,wrist,axis,.41,.35);
    const [tx,ty,tz]=tip;
    vertical(g,tx,tz,ty+.62,ty+1.38,.25,'#879898',16);
    vertical(g,tx,tz,ty+.54,ty+.74,.31,'#303e46',16);
    g.box([tx,ty+.5,tz],[1.13,.28,.49],'#e79949');
    for (const side of [-1,1]) {
      const spread=.445+opening*.26;
      g.box([tx+side*spread,ty+.275,tz],[.11,.47,.235],'#b6c5c6');
      g.box([tx+side*(spread-.024),ty+.038,tz],[.148,.16,.245],'#344952');
    }
    if(holding) stone(g,tip,1);
  }

  class RobotScene3D {
    constructor(canvas, workSurface = null) {
      this.workSurface = workSurface;
      this.canvas=canvas;
      this.graphics=new window.RobotGeometry(canvas);
      this.view='perspective';
      this.yaw=HOME_VIEW.yaw;
      this.pitch=HOME_VIEW.pitch;
      this.zoom=1;
      this.onCell=null;
      this.onViewChange=null;
      this.pointers=new Map();
      this.events=new AbortController();
      this.frame=0;
      this.generation=0;
      this.reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
      this.installInput();
      this.reset(blank());
      this.resizeObserver=new ResizeObserver(()=>this.draw());
      this.resizeObserver.observe(canvas);
    }

    render(board) {
      this.board=Array.from({length:N},(_,r)=>Array.from({length:N},(_,c)=>board?.[r]?.[c]||0));
      this.draw();
    }

    draw() {
      if (this.disposed) return;
      const canvas=this.canvas, g=this.graphics;
      const w=canvas.clientWidth, h=canvas.clientHeight;
      if (w<2 || h<2) return;
      const aspect=w/h;
      const fitKey=[w,h,this.yaw,this.pitch].join('|');
      const camera={yaw:this.yaw,pitch:this.pitch,distance:34,target:[0,1.4,-.1]};
      if (this.fitKey!==fitKey) {
        // Fit the whole footprint and rear shoulder at the chosen angle before applying user zoom.
        const bounds=[];
        for(const x of [-12.4,12.4]) for(const z of [-10.4,10.4]) bounds.push([x,-1.50,z],[x,.15,z]);
        bounds.push([-8,7.8,-7],[9.3,7.8,-7]);
        let distance=Math.max(26,29/aspect);
        // Center the perspective silhouette, including the nearer overhanging edge of the bench.
        const right=[Math.cos(this.yaw),0,-Math.sin(this.yaw)];
        const up=[-Math.sin(this.yaw)*Math.sin(this.pitch),Math.cos(this.pitch),-Math.cos(this.yaw)*Math.sin(this.pitch)];
        for(let i=0;i<6;i++) {
          camera.distance=distance;
          g.begin(w,h,camera);
          const points=bounds.map(p=>g.project(p));
          const xs=points.map(p=>p.x/w), ys=points.map(p=>p.y/h);
          const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
          const span=2*distance*Math.tan(37*Math.PI/360);
          const ox=(x0+x1-1)*.5*span*aspect, oy=(1-y0-y1)*.5*span;
          camera.target=plus(plus(camera.target,right,ox*.86),up,oy*.86);
          const ratio=Math.max(x1-x0,y1-y0)/.935;
          distance*=clamp(1+(ratio-1)*.78,.8,1.35);
          if(Math.abs(ratio-1)<.005 && Math.abs(ox)+Math.abs(oy)<.12) break;
        }
        this.fitDistance=distance;
        this.fitTarget=camera.target;
        this.fitKey=fitKey;
      }
      camera.target=this.fitTarget;
      camera.distance=this.fitDistance/this.zoom;
      g.begin(w,h,camera);
      bench(g);
      if (this.workSurface) this.workSurface(g);
      else this.drawGame(g,w);
      manipulator(g,this.hand,this.opening,this.holding);
      g.finish();
    }

    drawGame(g,w) {
      playingSurface(g,w);
      hopper(g,this.loaded);
      for(let r=0;r<N;r++) for(let c=0;c<N;c++) {
        if(this.board[r][c]) {
          const p=cell(r,c,BOARD.top+.03);
          g.sphere([p[0]+.056,p[1],p[2]-.045],[.45,.015,.423],'#ac8c63');
          stone(g,cell(r,c,BOARD.top+.166),this.board[r][c]);
        }
      }
      if (this.target) {
        const [r,c]=this.target;
        for (let i=0;i<24;i+=2) {
          const center=cell(r,c,BOARD.top+.036);
          const rim=n=>[center[0]+Math.cos(n*Math.PI/12)*.54,center[1],center[2]+Math.sin(n*Math.PI/12)*.54];
          g.line(rim(i),rim(i+1),'#b95124',2);
        }
      }
    }

    cancel() {
      this.generation++;
      cancelAnimationFrame(this.frame);
      if(this.stop) this.stop(false);
      this.stop=null;
      return this.generation;
    }

    reset(board) {
      this.cancel();
      this.hand=[...REST];
      this.holding=false;
      this.loaded=true;
      this.opening=1;
      this.target=null;
      this.render(board);
    }

    tween(generation,to,opening,ms) {
      if(generation!==this.generation) return Promise.resolve(false);
      const from=this.hand, gap=this.opening;
      const paint=t=>{
        const eased=t*t*(3-2*t);
        this.hand=between(from,to,eased);
        this.opening=gap+(opening-gap)*eased;
        this.draw();
      };
      if(this.reduced.matches) {
        paint(1);
        return Promise.resolve(true);
      }
      return new Promise(resolve=>{
        const start=performance.now();
        this.stop=resolve;
        const tick=now=>{
          if(generation!==this.generation) return;
          const t=clamp((now-start)/ms,0,1);
          paint(t);
          if(t<1) this.frame=requestAnimationFrame(tick);
          else {this.stop=null;resolve(true);}
        };
        this.frame=requestAnimationFrame(tick);
      });
    }

    setTarget(r,c) {
      this.target=valid(r,c)?[r,c]:null;
      this.draw();
    }

    async pick() {
      const id=this.cancel();
      this.target=null;
      this.loaded=true;
      const hover=[FEED[0],CARRY_Y,FEED[2]];
      if(!await this.tween(id,hover,1,270)) return false;
      if(!await this.tween(id,FEED,1,260)) return false;
      if(!await this.tween(id,FEED,0,160) || id!==this.generation) return false;
      this.holding=true;
      this.loaded=false;
      return this.tween(id,hover,0,270);
    }

    aim(r,c) {
      if(!valid(r,c)) return Promise.resolve(false);
      const id=this.cancel();
      this.target=[r,c];
      return this.tween(id,cell(r,c,CARRY_Y),0,780);
    }

    async place(r,c) {
      if(!valid(r,c)) return false;
      const id=this.cancel(), surface=cell(r,c,BOARD.top+.166);
      if(!await this.tween(id,surface,0,300)) return false;
      if(!await this.tween(id,surface,1,145) || id!==this.generation) return false;
      this.board[r][c]=1;
      this.holding=false;
      this.target=null;
      if(!await this.tween(id,cell(r,c,CARRY_Y),1,230)) return false;
      if(!await this.tween(id,REST,1,450) || id!==this.generation) return false;
      this.loaded=true;
      this.draw();
      return true;
    }

    setView(view) {
      if(view!=='perspective' && view!=='top') return;
      this.view=view;
      this.yaw=view==='top'?0:HOME_VIEW.yaw;
      this.pitch=view==='top'?Math.PI/2-.0001:HOME_VIEW.pitch;
      this.zoom=1;
      this.draw();
      this.onViewChange?.(view);
    }

    zoomBy(factor) {
      if(!Number.isFinite(factor) || factor<=0) return;
      this.zoom=clamp(this.zoom*factor,.72,1.85);
      this.draw();
    }

    selectAt(clientX,clientY) {
      if(typeof this.onCell!=='function') return;
      const rect=this.canvas.getBoundingClientRect();
      const x=clientX-rect.left, y=clientY-rect.top;
      // Each projected quadrilateral covers the half-step around exactly one intersection.
      for(let r=0;r<N;r++) for(let c=0;c<N;c++) {
        const vertices=[[-.5,-.5],[-.5,.5],[.5,.5],[.5,-.5]].map(([dr,dc])=>
          this.graphics.project(cell(r+dr,c+dc)));
        const cross=vertices.map((a,i)=>{
          const b=vertices[(i+1)%4];
          return (b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);
        });
        if(cross.every(v=>v>=0) || cross.every(v=>v<=0)) {
          this.onCell(r,c);
          return;
        }
      }
    }

    installInput() {
      const canvas=this.canvas;
      const listen=(name,fn,extra={})=>canvas.addEventListener(name,fn,{...extra,signal:this.events.signal});
      const pinch=()=>{
        const [a,b]=this.pointers.values();
        return Math.hypot(a.x-b.x,a.y-b.y);
      };
      listen('pointerdown',e=>{
        if(e.pointerType==='mouse' && e.button!==0) return;
        this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,drag:false});
        canvas.setPointerCapture(e.pointerId);
        if(this.pointers.size>1) for(const p of this.pointers.values()) p.drag=true;
      });
      listen('pointermove',e=>{
        const p=this.pointers.get(e.pointerId);
        if(!p) return;
        const oldPinch=this.pointers.size===2?pinch():0;
        const dx=e.clientX-p.x, dy=e.clientY-p.y;
        p.x=e.clientX; p.y=e.clientY;
        if(this.pointers.size>1) {
          if(oldPinch>1) this.zoomBy(pinch()/oldPinch);
          return;
        }
        if(Math.hypot(p.x-p.startX,p.y-p.startY)>4) p.drag=true;
        if(!p.drag) return;
        this.yaw-=dx*.009;
        this.pitch=clamp(this.pitch+dy*.007,.22,Math.PI/2-.0001);
        if(this.view!=='custom') {this.view='custom';this.onViewChange?.('custom');}
        this.draw();
      });
      listen('pointerup',e=>{
        const p=this.pointers.get(e.pointerId);
        this.pointers.delete(e.pointerId);
        if(p&&!p.drag) this.selectAt(e.clientX,e.clientY);
      });
      const forget=e=>this.pointers.delete(e.pointerId);
      listen('pointercancel',forget);
      listen('lostpointercapture',forget);
      listen('wheel',e=>{
        e.preventDefault();
        const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
        this.zoomBy(Math.exp(-clamp(delta,-240,240)*.0017));
      },{passive:false});
    }

    dispose() {
      this.cancel();
      this.disposed=true;
      this.resizeObserver.disconnect();
      this.events.abort();
      this.graphics.dispose?.();
    }
  }

  window.RobotScene3D=RobotScene3D;
})();
