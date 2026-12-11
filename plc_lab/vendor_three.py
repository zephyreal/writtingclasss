"""Install pinned Three.js locally; failing offline keeps the 2D fallback usable."""
import hashlib
from pathlib import Path
from urllib.request import urlopen
URL='https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'
SHA256='76dea8151bc9352aef3528b4262e249b2604f62543828328db978d060d61a495'

def install():
    path=Path(__file__).resolve().parent.parent/'static/plc-lab/three.module.js'
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest()==SHA256:return
    data=urlopen(URL,timeout=20).read(2_000_000)
    if hashlib.sha256(data).hexdigest()!=SHA256:raise ValueError('Three.js checksum mismatch')
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp');tmp.write_bytes(data);tmp.replace(path)

if __name__=='__main__':
    try:install();print('Pinned Three.js ready locally')
    except Exception as e:print('Three.js local download unavailable; CDN/2D fallback retained:',type(e).__name__)
