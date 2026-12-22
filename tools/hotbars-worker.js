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
    postMessage({report:{...Hotbars.compare(a,b),trace:Hotbars.trace(a,b)}});
  } catch(e) {
    const reason=e instanceof Error && e.constructor===Error?e.message:'Could not read the file. Try a fresh copy.';
    postMessage({error:(side?'Copy '+side+' · ':'')+reason});
  }
};
