"""Deterministic 5 Hz virtual plant. Never controls physical actuators."""
import random
DT=.2
LIMIT=120
COUNT=12

def new(seed):
    colors=['red','green']*6;random.Random(seed).shuffle(colors)
    return dict(t=0.0,step=0,queue=colors,boxes=[],next_id=0,next_feed=0.0,cylinder=0.0,
                running=True,estop=False,motor=False,push=False,correct=0,wrong=0,
                unsafe=0,unsafe_active=False,events=[],done=False,controller_phase=0)

def sensors(s):
    at=next((b for b in s['boxes'] if 4.6<=b['x']<=5.4),None)
    return dict(start=s['running'],estop=s['estop'] or 18<=s['t']<21,
                detected=at is not None,red=bool(at and at['color']=='red'),
                retracted=s['cylinder']<=.001,extended=s['cylinder']>=.999)

def baseline(s):
    i=sensors(s)
    if i['estop'] or not i['start']:
        s['controller_phase']=0;return False,False
    phase=s['controller_phase']
    if phase==0 and i['detected'] and i['red']:phase=1
    if phase==1 and i['extended']:phase=2
    if phase==2 and i['retracted']:phase=0
    s['controller_phase']=phase
    return phase==0 and i['retracted'],phase==1

def event(s,msg):
    s['events'].append({'t':round(s['t'],1),'text':msg});s['events']=s['events'][-80:]

def step(s,motor,push):
    if s['done']:return s
    i=sensors(s)
    unsafe=((i['estop'] or not i['start']) and (motor or push)) or (motor and (push or not i['retracted']))
    if unsafe and not s['unsafe_active']:
        s['unsafe']+=1;event(s,'互锁违规：停止/急停时输出未复位，或推杆未回位时要求输送')
    s['unsafe_active']=unsafe
    # The plant interlock blocks hazardous motion; the raw request still loses marks.
    s['push']=bool(push and i['start'] and not i['estop'])
    s['motor']=bool(motor and i['start'] and not i['estop'] and not s['push'] and i['retracted'])
    old=s['cylinder'];s['cylinder']=max(0,min(1,old+(DT*2 if s['push'] else -DT*2)))
    if old<.99 and s['cylinder']>=.99:
        at=next((b for b in s['boxes'] if 4.6<=b['x']<=5.4),None)
        if at:
            s['boxes'].remove(at);good=at['color']=='red';s['correct' if good else 'wrong']+=1
            event(s,('正确剔除红件' if good else '误剔除绿件')+' #'+str(at['id']))
    if s['motor']:
        if s['queue'] and s['t']>=s['next_feed'] and all(b['x']>1.5 for b in s['boxes']):
            s['next_id']+=1;s['boxes'].append({'id':s['next_id'],'color':s['queue'].pop(0),'x':0})
            s['next_feed']=s['t']+2.2
        for b in s['boxes']:b['x']=round(b['x']+DT*1.2,4)
        for b in list(s['boxes']):
            if b['x']>=8:
                s['boxes'].remove(b);good=b['color']=='green';s['correct' if good else 'wrong']+=1
                event(s,('正确通过绿件' if good else '漏剔除红件')+' #'+str(b['id']))
    s['step']+=1;s['t']=round(s['step']*DT,2)
    if not s['queue'] and not s['boxes'] or s['t']>=LIMIT:s['done']=True;event(s,'本轮结束')
    return s

def score(s):
    # Fixed published rubric, independent of client-provided totals or rendering FPS.
    quality=round(60*s['correct']/COUNT,1)
    safety=max(0,20-5*s['unsafe'])
    efficiency=round(20*min(1,45/max(45,s['t'])),1) if s['correct']==COUNT and s['wrong']==0 else 0
    return {'quality':quality,'interlock':safety,'efficiency':efficiency,
            'total':round(quality+safety+efficiency,1),'complete':s['done'],
            'missing':COUNT-s['correct']-s['wrong']}
