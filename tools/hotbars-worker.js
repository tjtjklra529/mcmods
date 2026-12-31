// Called only on complete, validated slot trees, before shortening any previews.
// Keep the layout separate from the comparison. Extra or unusual fields still
// take part in the original comparison but need individual review for a move.
function savedLayout(copy) {
  if (!copy) return null;
  return copy.slots.map(({raw,id,count})=>{
    const keys=Object.keys(raw);
    if (!keys.length) return 'modern';
    const old=Object.hasOwn(raw,'Count');
    const air=id==='minecraft:air' || id==='air';
    if (keys.some(k=>!['id',old?'Count':'count',old?'tag':'components'].includes(k))) return 'review';
    if (air) return old && count===0 && !Object.hasOwn(raw,'tag')?'legacy':'review';
    if (!count) return 'review';
    return old?'legacy':'modern';
  });
}

self.onmessage=async({data})=>{
  let side='A';
  async function read(file){
    if(file.size>Hotbars.limit) throw new Error('Pick a copy up to 16 MiB.');
    const bytes=await file.arrayBuffer();
    return Hotbars.parse(bytes);
  }
  try {
    const a=await read(data[0]);
    side='B';
    const b=data[1]?await read(data[1]):null;
    side='';
    postMessage({report:{...Hotbars.compare(a,b),trace:Hotbars.trace(a,b),layouts:{a:savedLayout(a),b:savedLayout(b)}}});
  } catch(e) {
    const reason=e instanceof Error && e.constructor===Error?e.message:'Could not read the file. Try a fresh copy.';
    postMessage({error:(side?'Copy '+side+' · ':'')+reason});
  }
};
