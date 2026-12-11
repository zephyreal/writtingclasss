import json,struct
import pytest
from test_app import a,client
from test_course_admin import setup
from plc_lab import engine
from plc_lab.gateway import Modbus,flags


def test_baseline_sorts_across_random_batches():
    for seed in range(30):
        s=engine.new(seed)
        while not s['done']:engine.step(s,*engine.baseline(s))
        assert s['correct']==12 and s['wrong']==s['unsafe']==0
        assert engine.score(s)['total']==100
        assert s['t']>=21  # includes automatic emergency stop


def test_bad_controller_interlock_and_no_efficiency_credit():
    s=engine.new(1)
    while not s['done']:engine.step(s,True,False)
    assert s['correct']==6 and s['wrong']==6 and s['unsafe']==1
    assert engine.score(s)['efficiency']==0
    s=engine.new(1);engine.step(s,True,True)
    assert s['unsafe']==1 and not s['motor']
    s['estop']=True;engine.step(s,True,True)
    assert not s['motor'] and not s['push']


def start(c,mode='demo'):
    r=c.post('/api/plc/runs',json={'mode':mode});assert r.status_code==200,r.text
    return r.json()


def test_api_permissions_idempotence_and_computed_score(setup):
    t,s,o=setup;anon=client()
    assert anon.get('/api/plc/runs').status_code==401
    d=start(s);rid=d['id'];path='/api/plc/runs/'+rid
    assert o.get(path).status_code==404
    assert s.post('/api/teacher/plc/runs/'+rid+'/pair').status_code==403
    body={'step':0,'motor':False,'push':False,'score':100}
    first=s.post(path+'/step',json=body).json()
    assert first['state']['step']==1
    assert s.post(path+'/step',json=body).json()['state']['step']==1
    assert s.post(path+'/step',json={**body,'step':99}).status_code==409
    assert s.post(path+'/step',json={**body,'step':1,'motor':'false'}).status_code==422
    s.post(path+'/finish')
    assert s.get(path).json()['score']['total']<100
    assert t.post('/api/teacher/plc/runs/'+rid+'/confirm',json={'verified':True,'feedback':'教师测试确认记录'}).status_code==409
    new=start(s,'manual');latest=start(s)
    assert s.get('/api/plc/runs/'+new['id']).json()['state']['done']
    assert anon.get('/api/plc/resources/gateway.py').status_code==401
    assert s.get('/api/plc/resources/gateway.py').status_code==200


def test_gateway_authorization_completion_and_teacher_confirmation(setup):
    t,s,o=setup;d=start(s,'plc');rid=d['id'];path='/api/plc-gateway/'+rid
    assert s.post('/api/plc/runs/'+rid+'/step',json={'step':0}).status_code==403
    assert client().get(path).status_code==401
    key=t.post('/api/teacher/plc/runs/'+rid+'/pair').json()['token']
    g=client();g.headers['Authorization']='Bearer '+key
    assert g.get(path).status_code==200
    assert g.post(path,json={'step':0,'motor':True,'push':False}).status_code==200
    assert g.post(path,json={'step':0,'motor':True,'push':False}).json()['state']['step']==1
    assert g.post(path,json={'step':1,'motor':True,'push':False}).status_code==429
    assert g.get(path).json()['gateway_online']
    s.post('/api/plc/runs/'+rid+'/finish')
    r=t.post('/api/teacher/plc/runs/'+rid+'/confirm',json={'verified':True,'feedback':'隔离教学PLC，已核查联调过程'})
    assert r.status_code==200 and r.json()['grade']==r.json()['score']['total']
    assert s.get('/api/plc/runs/'+rid).json()['grade'] is not None
    assert g.post(path,json={'step':1}).json()['state']['step']==1


def test_gateway_token_rotation_expiry_and_course_revocation(setup):
    t,s,o=setup;rid=start(s,'plc')['id'];path='/api/plc-gateway/'+rid
    g=client();old=t.post('/api/teacher/plc/runs/'+rid+'/pair').json()['token'];g.headers['Authorization']='Bearer '+old
    key=t.post('/api/teacher/plc/runs/'+rid+'/pair').json()['token']
    assert g.get(path).status_code==401
    g.headers['Authorization']='Bearer '+key
    uid=s.get('/api/me').json()['id']
    t.put(f'/api/teacher/students/{uid}/courses',json={'courses':['writing']})
    assert g.get(path).status_code==403 and s.get('/api/plc/runs').status_code==403
    t.put(f'/api/teacher/students/{uid}/courses',json={'courses':['design']})
    with a.db() as c:c.execute('UPDATE plc_runs SET created=0 WHERE id=?',(rid,))
    assert g.get(path).status_code==401


def test_modbus_framing_partial_reads_and_no_process_image_functions():
    class Sock:
        def __init__(self):self.data=b'';self.requests=[]
        def sendall(self,data):
            self.requests.append(data);tid,proto,length,unit=struct.unpack('>HHHB',data[:7]);pdu=data[7:]
            response=struct.pack('>BHH',16,0,3) if pdu[0]==16 else b'\x03\x06'+struct.pack('>HHH',1,0,7)
            self.data=struct.pack('>HHHB',tid,0,len(response)+1,unit)+response
        def recv(self,n):out=self.data[:min(n,2)];self.data=self.data[len(out):];return out
    m=Modbus.__new__(Modbus);m.sock=Sock();m.tx=0;m.unit=1
    m.write_inputs(17,7,1);assert m.outputs()==(True,False,7)
    assert [r[7] for r in m.sock.requests]==[16,3]
    assert m.sock.requests[0][8:12]==struct.pack('>HH',0,3)
    assert m.sock.requests[1][8:12]==struct.pack('>HH',16,3)
    assert flags({'start':True,'estop':False,'detected':False,'red':False,'retracted':True,'extended':False})==17


def test_gateway_loop_requires_echo_and_clears_virtual_enable(monkeypatch):
    import plc_lab.gateway as g
    calls=[]
    state=engine.new(1)
    class FakePLC:
        def __init__(self):self.sequence=0;self.closed=False
        def write_inputs(self,flags,sequence,enabled):self.sequence=sequence;calls.append((flags,sequence,enabled))
        def outputs(self):return True,False,self.sequence
        def close(self):self.closed=True
    plc=FakePLC()
    def fake_api(site,rid,token,body=None):
        if body:
            engine.step(state,body['motor'],body['push'])
            if state['step']==2:state['done']=True
        return {'state':state,'inputs':engine.sensors(state),'score':engine.score(state)}
    monkeypatch.setattr(g,'api',fake_api);monkeypatch.setattr(g.time,'sleep',lambda _:None)
    g.run('https://example.invalid','test','secret',plc)
    assert state['step']==2 and plc.closed
    assert [r[2] for r in calls]==[1,1,0]
    assert calls[-1][0]==2  # disable and virtual emergency stop


def test_stop_input_blocks_motion_and_wrong_commands_lose_marks():
    s=engine.new(1);s['running']=False
    engine.step(s,True,True)
    assert not s['motor'] and not s['push'] and s['unsafe']==1
