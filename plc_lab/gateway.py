#!/usr/bin/env python3
"""Local Siemens MB_SERVER bridge; only holding-register functions 3 and 16.
Run on the laboratory PC, never the public cloud. Python 3.10+, no dependencies.
The target must be an isolated teaching PLC with NO physical output mapping.
"""
import argparse,getpass,hashlib,ipaddress,json,os,socket,struct,tempfile,time
from contextlib import contextmanager
import urllib.request
from urllib.parse import urlparse

class Modbus:
    def __init__(self,host,port=502,unit=1):
        if not ipaddress.ip_address(host).is_private:raise ValueError('PLC must use a private laboratory IP address')
        self.sock=socket.create_connection((host,port),timeout=2);self.sock.settimeout(2)
        self.tx=0;self.unit=unit
    def close(self):self.sock.close()
    def read_exact(self,n):
        data=b''
        while len(data)<n:
            part=self.sock.recv(n-len(data))
            if not part:raise ConnectionError('PLC connection closed')
            data+=part
        return data
    def call(self,pdu):
        self.tx=(self.tx+1)%65536
        self.sock.sendall(struct.pack('>HHHB',self.tx,0,len(pdu)+1,self.unit)+pdu)
        tid,proto,length,unit=struct.unpack('>HHHB',self.read_exact(7))
        if tid!=self.tx or proto!=0 or unit!=self.unit or not 2<=length<=254:raise ValueError('Invalid Modbus header')
        response=self.read_exact(length-1)
        if response[0]!=pdu[0]:raise ValueError('PLC Modbus error: '+response.hex())
        return response
    def write_inputs(self,flags,sequence,enabled):
        # Only DB-backed virtual input registers 0,1,2; never coils/process-image I/Q.
        response=self.call(struct.pack('>BHHBHHH',16,0,3,6,flags,sequence,enabled))
        if response!=struct.pack('>BHH',16,0,3):raise ValueError('Invalid write acknowledgement')
    def outputs(self):
        response=self.call(struct.pack('>BHH',3,16,3))
        if len(response)!=8 or response[:2]!=b'\x03\x06':raise ValueError('Invalid output response')
        motor,push,echo=struct.unpack('>HHH',response[2:])
        if motor not in (0,1) or push not in (0,1):raise ValueError('PLC outputs must be 0 or 1')
        return bool(motor),bool(push),echo

def flags(inputs):
    return sum(int(inputs[k])<<i for i,k in enumerate(('start','estop','detected','red','retracted','extended')))

def api(site,rid,token,body=None):
    url=site.rstrip('/')+'/api/plc-gateway/'+rid
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers={
        'Authorization':'Bearer '+token,'X-App-Request':'1','Content-Type':'application/json'})
    # Never forward a pairing token across redirects.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args):return None
    with urllib.request.build_opener(NoRedirect).open(req,timeout=3) as r:return json.load(r)

def run(site,rid,token,plc):
    sequence=1
    try:
        state=api(site,rid,token)
        while not state['state']['done']:
            started=time.monotonic();sequence=(state['state']['step']+1)%65536
            plc.write_inputs(flags(state['inputs']),sequence,1)
            deadline=time.monotonic()+1
            while True:
                motor,push,echo=plc.outputs()
                if echo==sequence:break
                if time.monotonic()>deadline:raise TimeoutError('PLC heartbeat echo missing; check OB1 / MB_SERVER / registers')
                time.sleep(.02)
            # Both network delays and PLC scans slow wall time; virtual time remains fixed at 0.2s per step.
            state=api(site,rid,token,{'step':state['state']['step'],'motor':motor,'push':push})
            print('t=%5.1fs correct=%s wrong=%s'%(state['state']['t'],state['state']['correct'],state['state']['wrong']),end='\r',flush=True)
            time.sleep(max(0,.2-(time.monotonic()-started)))
        print('\nCompleted. Reference score:',state['score']['total'],'Teacher must verify the hardware setup.')
    finally:
        try:plc.write_inputs(2,(sequence+1)%65536,0)
        except (OSError,ValueError):pass
        plc.close()

@contextmanager
def plc_lock(host):
    # Per-PC exclusivity; lab staff must additionally prevent gateways on other PCs.
    path=os.path.join(tempfile.gettempdir(),'course-plc-'+hashlib.sha256(host.encode()).hexdigest()[:20]+'.lock')
    with open(path,'a+b') as f:
        f.seek(0);f.write(b'0');f.flush();f.seek(0)
        if os.name=='nt':
            import msvcrt
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--site',required=True,help='HTTPS course site, no path')
    p.add_argument('--run',required=True,help='Run ID from student page')
    p.add_argument('--plc-ip',required=True,help='Isolated teaching PLC private IPv4 address')
    p.add_argument('--port',type=int,default=502)
    p.add_argument('--isolated-lab',action='store_true',help='Confirm dedicated virtual DB, no real actuator mapping')
    a=p.parse_args();url=urlparse(a.site)
    if url.scheme!='https' or not url.hostname or url.username or url.password or url.path not in ('','/') or url.query or url.fragment:p.error('--site must be an HTTPS origin')
    if not a.isolated_lab:p.error('Confirm an isolated training PLC and virtual DB with --isolated-lab')
    if len(a.run)!=24 or any(c not in '0123456789abcdef' for c in a.run):p.error('Invalid run ID')
    token=os.environ.get('PLC_PAIR_TOKEN') or getpass.getpass('Teacher pairing token (hidden): ')
    if not token:p.error('Pairing token required')
    try:
        with plc_lock(a.plc_ip):run(a.site,a.run,token,Modbus(a.plc_ip,a.port))
    except (OSError,ValueError,TimeoutError) as e:raise SystemExit('Stopped: '+str(e)+'\nCheck the PLC watchdog: outputs must clear after heartbeat loss.')

if __name__=='__main__':main()
