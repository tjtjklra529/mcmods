"""Build the single-file, read-only Carry & Quarry upgrade checklist."""
from pathlib import Path
import hashlib, runpy
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']

def build(plan, index, site):
    supported={'1.19.2','1.20.1','1.20.3','1.20.4'}
    files={n for n,(p,f) in index.items() if p['id']==1720494 and f['role']=='Primary' and
           set(f['gameVersions']) & supported}
    if files!={9237428,9237500,9237631,9306071,9860852,9860923,9966492,9973248,9981839,9981852}:
        raise ValueError('Check the legacy Carry & Quarry storage layouts.')
    sample=read('tools/cargo-sample.json')
    if hashlib.sha256(sample.encode()).hexdigest()!='6143e527684f653ad76054bd341018aa7f1333a20eb06df30c5c547be9f612a8':
        raise ValueError('Use only the four synthetic example records.')
    code=read('tools/cargo-nbt.js')+'\n'+read('tools/cargo-scan.js')+"""
self.onmessage=async({data})=>{
  let last=0;
  try {
    const report=await CarryScan.scan(data,(i,n,t)=>{
      if (Date.now()-last<125) return;
      last=Date.now();
      postMessage({progress:[i,n,t]});
    },CarryNBT.readFile);
    postMessage({report});
  } catch (e) {
    postMessage({error:e.message || 'Check interrupted. Verify the copy in the old game.'});
  }
};
"""
    return offline['build_page'](site,'cargo','Find your cargo · Carry & Quarry',
        'Find bindles, boat holds and sails in a local backup before upgrading a Java world to Minecraft 1.20.5 or later.',
        read('tools/cargo.html'),code,read('tools/cargo-ui.js'),sample)
