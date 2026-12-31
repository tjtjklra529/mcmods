"""Build the single-file, read-only Carry & Quarry upgrade checklist."""
from pathlib import Path
import hashlib, runpy
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']

def build(plan, index, site):
    supported={n for n,(p,f) in index.items() if p['id']==1720494 and f['role']=='Primary'}
    if sorted(supported)!=[9025143, 9128694, 9129328, 9129933, 9130056, 9130117, 9130274, 9156169, 9156177, 9156186, 9156195, 9156206, 9156518, 9170782, 9205151, 9205319, 9237428, 9237500, 9237631, 9306071, 9856531, 9856757, 9857299, 9860852, 9860923, 9966492, 9973248, 9974261, 9979281, 9980008, 9980010, 9980052, 9981839, 9981852, 9982076, 9982079, 9987264, 9987370, 10023626, 10265204]:
        raise ValueError('Verify the new Carry & Quarry files against both item formats.')
    modern=read('tools/cargo-modern.json').strip()
    if hashlib.sha256(modern.encode()).hexdigest()!='e97f49abbce18932cb386c6d55031308688e9c971d6c404b2ab3cd83587a4647':
        raise ValueError('Check the artificial component example.')
    voyage=read('tools/cargo-voyage.json').strip()
    if hashlib.sha256(voyage.encode()).hexdigest()!='1e3e5ce8b11e9c0269ea12af63ecd3041d420fa3faa729bb1e4d5f31fa905196':
        raise ValueError('Check the synthetic sailing example.')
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
        'Check bindles, boat gear and sailing compasses in a local Java world backup. Compare older tags and modern component storage before you upgrade.',
        read('tools/cargo.html').replace('@@EXAMPLE@@',modern).replace('@@VOYAGE@@',voyage),code,read('tools/cargo-compare.js')+'\n'+read('tools/cargo-ui.js'),sample)
