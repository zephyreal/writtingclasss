import hashlib,json,secrets,time
from pathlib import Path
from typing import Literal
from fastapi import Depends,HTTPException,Request
from fastapi.responses import FileResponse
from pydantic import BaseModel,StrictBool,StrictInt,Field
from . import engine

ROOT=Path(__file__).parent

def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS plc_runs(id TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),mode TEXT NOT NULL,created REAL NOT NULL,updated REAL NOT NULL,state TEXT NOT NULL,token_hash TEXT NOT NULL DEFAULT '',gateway_seen REAL NOT NULL DEFAULT 0,finished INTEGER NOT NULL DEFAULT 0)''')
    columns={r['name'] for r in c.execute('PRAGMA table_info(plc_runs)')}
    if 'grade' not in columns:c.execute('ALTER TABLE plc_runs ADD COLUMN grade REAL')
    if 'feedback' not in columns:c.execute("ALTER TABLE plc_runs ADD COLUMN feedback TEXT NOT NULL DEFAULT ''")
    c.execute('CREATE INDEX IF NOT EXISTS plc_runs_user ON plc_runs(user_id,created)')

class Start(BaseModel):mode:Literal['demo','manual','plc']='demo'
class Control(BaseModel):
    step:StrictInt=Field(ge=0)
    motor:StrictBool=False
    push:StrictBool=False
class Confirmation(BaseModel):
    verified:StrictBool
    feedback:str=Field(min_length=5,max_length=500)

class Buttons(BaseModel):
    running:StrictBool=True
    estop:StrictBool=False

def register(app,env):
    db=lambda:env['db']();current=env['current'];teacher=env['teacher']
    def row(c,rid,u):
        r=c.execute('SELECT * FROM plc_runs WHERE id=?',(rid,)).fetchone()
        if not r or (r['user_id']!=u['id'] and u['role']!='teacher'):raise HTTPException(404,'实验记录不存在')
        return r
    def output(r):
        s=json.loads(r['state']);age=time.time()-r['gateway_seen']
        return {'id':r['id'],'mode':r['mode'],'state':s,'inputs':engine.sensors(s),'score':engine.score(s),
                'grade':r['grade'],'feedback':r['feedback'],
                'gateway_online':r['mode']=='plc' and 0<=age<3 and not r['finished'],
                'assessment':'教师核实实机后确认' if r['mode']=='plc' else '练习参考分，不计正式成绩'}
    def save(c,r,s,seen=None):
        c.execute('UPDATE plc_runs SET state=?,updated=?,finished=?,gateway_seen=? WHERE id=?',
                  (json.dumps(s),time.time(),int(s['done']),seen if seen is not None else r['gateway_seen'],r['id']))
        return output(c.execute('SELECT * FROM plc_runs WHERE id=?',(r['id'],)).fetchone())
    @app.post('/api/plc/runs')
    def start(x:Start,u=Depends(current)):
        env['throttle']('plc-start:'+str(u['id']),30,3600)
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            # One active run per student, including any existing gateway lease.
            for old in c.execute('SELECT * FROM plc_runs WHERE user_id=? AND finished=0',(u['id'],)).fetchall():
                s=json.loads(old['state']);s['done']=True;s['motor']=s['push']=False;engine.event(s,'开启新一轮，旧实验已停止');save(c,old,s)
            rid=secrets.token_hex(12);s=engine.new(secrets.randbits(32));stamp=time.time()
            c.execute('INSERT INTO plc_runs(id,user_id,mode,created,updated,state) VALUES(?,?,?,?,?,?)',(rid,u['id'],x.mode,stamp,stamp,json.dumps(s)))
            return output(c.execute('SELECT * FROM plc_runs WHERE id=?',(rid,)).fetchone())
    @app.get('/api/plc/runs')
    def history(u=Depends(current)):
        with db() as c:return [output(r) for r in c.execute('SELECT * FROM plc_runs WHERE user_id=? ORDER BY created DESC LIMIT 20',(u['id'],))]
    @app.get('/api/plc/runs/{rid}')
    def state(rid:str,u=Depends(current)):
        with db() as c:return output(row(c,rid,u))
    @app.post('/api/plc/runs/{rid}/step')
    def tick(rid:str,x:Control,u=Depends(current)):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');r=row(c,rid,u)
            if r['mode']=='plc':raise HTTPException(403,'PLC模式只能由已配对网关推进')
            s=json.loads(r['state'])
            if s['done']:return output(r)
            if x.step<s['step']:return output(r)
            if x.step!=s['step']:raise HTTPException(409,'步骤不同步，请刷新')
            motor,push=engine.baseline(s) if r['mode']=='demo' else (x.motor,x.push)
            return save(c,r,engine.step(s,motor,push))
    @app.put('/api/plc/runs/{rid}/buttons')
    def buttons(rid:str,x:Buttons,u=Depends(current)):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');r=row(c,rid,u);s=json.loads(r['state'])
            s.update(running=x.running,estop=x.estop)
            return save(c,r,s)
    @app.post('/api/plc/runs/{rid}/finish')
    def finish(rid:str,u=Depends(current)):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');r=row(c,rid,u);s=json.loads(r['state']);s['done']=True;s['motor']=s['push']=False
            return save(c,r,s)
    @app.post('/api/teacher/plc/runs/{rid}/pair')
    def pair(rid:str,u=Depends(teacher)):
        key=secrets.token_urlsafe(32)
        with db() as c:
            r=row(c,rid,u)
            if r['mode']!='plc' or r['finished'] or time.time()-r['created']>1800:raise HTTPException(409,'请学生新建PLC实验后配对')
            c.execute('UPDATE plc_runs SET token_hash=?,gateway_seen=0 WHERE id=?',(hashlib.sha256(key.encode()).hexdigest(),rid))
            c.execute('INSERT INTO audit(user_id,action,target,created) VALUES(?,?,?,?)',(u['id'],'plc-pair',rid,env['now']()))
        return {'token':key,'run_id':rid,'expires':r['created']+1800}
    @app.post('/api/teacher/plc/runs/{rid}/confirm')
    def confirm(rid:str,x:Confirmation,u=Depends(teacher)):
        if not x.verified:raise HTTPException(400,'请核实实机联调、学生程序与实验过程')
        with db() as c:
            c.execute('BEGIN IMMEDIATE');r=row(c,rid,u)
            if r['mode']!='plc' or not r['finished'] or not r['gateway_seen']:raise HTTPException(409,'仅能确认有网关扫描记录且已结束的PLC实验')
            total=engine.score(json.loads(r['state']))['total']
            c.execute('UPDATE plc_runs SET grade=?,feedback=? WHERE id=?',(total,x.feedback.strip(),rid))
            c.execute('INSERT INTO audit(user_id,action,target,created) VALUES(?,?,?,?)',(u['id'],'plc-grade-confirm',rid,env['now']()))
            return output(row(c,rid,u))

    @app.get('/api/teacher/plc/runs')
    def teacher_runs(u=Depends(teacher)):
        with db() as c:
            return [{**output(r),'name':r['name'],'student_no':r['student_no']} for r in c.execute("SELECT p.*,u.name,u.student_no FROM plc_runs p JOIN users u ON u.id=p.user_id WHERE u.deleted_at='' ORDER BY p.created DESC LIMIT 100")]
    def gateway_row(c,rid,request):
        token=request.headers.get('authorization','').removeprefix('Bearer ')
        r=c.execute('SELECT * FROM plc_runs WHERE id=? AND token_hash=? AND token_hash<>\'\'',(rid,hashlib.sha256(token.encode()).hexdigest())).fetchone()
        if not r or r['mode']!='plc' or time.time()-r['created']>1800:raise HTTPException(401,'配对失效，请教师重新配对新实验')
        # Revocation/deletion is checked even though no browser session is involved.
        u=c.execute("SELECT role FROM users WHERE id=? AND deleted_at=''",(r['user_id'],)).fetchone()
        if not u or (u['role']!='teacher' and not c.execute("SELECT 1 FROM course_memberships WHERE user_id=? AND course_id='design' AND active=1",(r['user_id'],)).fetchone()):raise HTTPException(403,'课程权限已撤销')
        return r
    @app.get('/api/plc-gateway/{rid}')
    def gateway_state(rid:str,request:Request):
        with db() as c:return output(gateway_row(c,rid,request))
    @app.post('/api/plc-gateway/{rid}')
    def gateway_step(rid:str,x:Control,request:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');r=gateway_row(c,rid,request);s=json.loads(r['state'])
            if s['done'] or x.step<s['step']:return output(r)
            if x.step!=s['step']:raise HTTPException(409,'步骤不同步')
            if time.time()-r['gateway_seen']<.15:raise HTTPException(429,'网关扫描过快')
            return save(c,r,engine.step(s,x.motor,x.push),time.time())
    @app.get('/api/plc/resources/{name}')
    def resource(name:str,u=Depends(current)):
        allowed={'gateway.py','controller.scl','README.md'}
        if name not in allowed:raise HTTPException(404)
        return FileResponse(ROOT/name,filename=name)
