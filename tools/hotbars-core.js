// Read only the saved 9 x 9 rows. No world or registry lookup.
const Hotbars = (() => {
  'use strict';
  const limit = 16 * 1024 * 1024;
  const fail = s => { throw new Error(s); };
  const record = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === null;
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const clip = (s,max=100) => s.length > max ? s.slice(0,max)+'…' : s;
  class Numeric { constructor(raw) { this.raw=raw; } }

  // Preserve numeric tokens (including long-valued tags), and detect duplicate
  // decoded keys. A normal JSON.parse would lose both before a reviver runs.
  function decode(text) {
    let i=0, budget=320000;
    const token=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
    const bad=()=>fail('The JSON is incomplete or invalid. Check the original copy.');
    function ws(){while (i<text.length && ' \t\r\n'.includes(text[i])) i++;}
    function str() {
      const start=i;
      if(text[i++]!=='"') bad();
      while(i<text.length) {
        const c=text[i++];
        if(c==='\\') i++;
        else if(c==='"') {
          try { return JSON.parse(text.slice(start,i)); } catch (_) { bad(); }
        }
      }
      bad();
    }
    function item(depth) {
      if(depth>96 || --budget<0) fail('This file is too complex for the viewer. Keep the original unchanged.');
      ws();
      if(text[i]==='"') return str();
      if(text[i]==='[' || text[i]==='{') {
        const array=text[i++]==='[', close=array?']':'}', out=array?[]:Object.create(null);
        ws();
        if(text[i]===close) { i++; return out; }
        while(true) {
          if(array) out.push(item(depth+1));
          else {
            ws();
            const k=str();
            if(k.length>4096) fail('This file contains an unusually long field name.');
            if(own(out,k)) fail('The same JSON key occurs twice. Compare another copy.');
            ws();
            if(text[i++]!==':') bad();
            out[k]=item(depth+1);
          }
          ws();
          if(text[i]===close) { i++; return out; }
          if(text[i++]!==',') bad();
        }
      }
      token.lastIndex=i;
      const m=token.exec(text);
      if(!m) bad();
      i=token.lastIndex;
      return /^[tfn]/.test(m[0]) ? JSON.parse(m[0]) : new Numeric(m[0]);
    }
    const root=item(0);
    ws();
    if(i!==text.length) bad();
    return root;
  }
  function parse(bytes) {
    if(!bytes.byteLength || bytes.byteLength>limit) fail('Pick a nonempty copy up to 16 MiB.');
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch (_) { fail('This file is not UTF-8. Choose a palette JSON or its .bak copy.'); }
    const rows=decode(text);
    if(!Array.isArray(rows) || rows.length!==9) fail('Expected nine saved rows. Choose praseodymium-hotbars.json or its .bak copy.');
    const slots=[], formats=new Set(), notices=new Set();
    rows.forEach((row,r)=>{
      if(!Array.isArray(row) || row.length!==9) fail('Row '+(r+1)+' must have nine slots.');
      row.forEach((raw,s)=>{
        const error=why=>fail('Row '+(r+1)+', slot '+(s+1)+' · '+why);
        if(!record(raw)) error('Expected an item object or an empty object.');
        if(!Object.keys(raw).length) {
          slots.push({id:'',count:0,raw,empty:true});
          return;
        }
        const {id}=raw;
        if(typeof id!=='string' || id.length>512 || !/^(?:[a-z0-9._-]+:)?[a-z0-9._/-]+$/.test(id)) error('Check the item ID.');
        const old=own(raw,'Count');
        if((old && (own(raw,'count') || own(raw,'components'))) || (!old && own(raw,'tag'))) error('Mixed or missing stack fields.');
        const field=old?'tag':'components';
        if(own(raw,field) && !record(raw[field])) error('Expected an object for '+field+'.');
        if(Object.keys(raw).some(k=>!['id',old?'Count':'count',field].includes(k)))
          notices.add('Some slots contain extra fields. They count toward the comparison.');
        const qty=old?raw.Count:own(raw,'count')?raw.count:new Numeric('1');
        if(!(qty instanceof Numeric) || !/^(0|[1-9]\d{0,2})$/.test(qty.raw)) error('Check the stack count.');
        const count=Number(qty.raw);
        if(count>99 || (!old && count<1)) error('Count outside the reviewed range.');
        const air=id==='minecraft:air' || id==='air';
        if((air && (!old || count!==0)) || (!air && !count)) notices.add('Unusual air or zero-count stack. Check its saved fields before using it.');
        formats.add(old?'Count / tag':'count / components');
        slots.push({id,count,raw,empty:air || !count});
      });
    });
    if(formats.size>1) notices.add('This file mixes two stack formats. Check the game version.');
    return {slots,occupied:slots.filter(s=>!s.empty).length,formats:[...formats],notices:[...notices]};
  }

  // RFC 6901-style paths. Compare object members by key, arrays in order.
  function different(a,b,path,changes) {
    if(a===b || changes.length>=8) return;
    if(a instanceof Numeric && b instanceof Numeric && a.raw===b.raw) return;
    if(Array.isArray(a) && Array.isArray(b)) {
      for(let i=0; i<Math.max(a.length,b.length) && changes.length<8; i++) different(a[i],b[i],path+'/'+i,changes);
    } else if(record(a) && record(b)) {
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])) {
        const escaped=clip(k,120).replace(/~/g,'~0').replace(/\//g,'~1');
        different(a[k],b[k],path+'/'+escaped,changes);
        if(changes.length>=8) break;
      }
    } else changes.push(clip(path,360));
  }
  function preview(raw) {
    let text='', cut=false;
    const add=s=>{ if(s.length>8192-text.length) cut=true; text+=s.slice(0,8192-text.length); };
    function show(v,step) {
      if(cut) return;
      if(v instanceof Numeric) { add(v.raw); return; }
      if(v===null || typeof v!=='object') {
        add(JSON.stringify(typeof v==='string'?v.slice(0,8193):v)); return;
      }
      const list=Array.isArray(v);
      add(list?'[':'{');
      const keys=Object.keys(v);
      for(const [i,k] of keys.entries()) {
        if(cut) break;
        add((i?',':'')+'\n'+step+'  ');
        if(!list) add(JSON.stringify(k)+': ');
        show(v[k],step+'  ');
      }
      if(keys.length) add('\n'+step);
      add(list?']':'}');
    }
    show(raw,'');
    return text+(cut?'\n… Preview shortened. The comparison used the whole slot.':'');
  }
  function summary(s) {
    return {id:s.id, count:s.count, empty:s.empty, text:preview(s.raw)};
  }
  // A large component can fill every visible path. Check top-level changes
  // separately so an additional count or format change stays visible.
  function changedKeys(left,right) {
    return [...new Set([...Object.keys(left),...Object.keys(right)])].filter(k=>{
      const changes=[];
      different(left[k],right[k],'',changes);
      return changes.length;
    });
  }
  function compare(a,b) {
    const slots=a.slots.map((left,i)=>{
      const right=b?.slots[i], paths=[];
      const keys=right?changedKeys(left.raw,right.raw):[];
      if(keys.length) different(left.raw,right.raw,'',paths);
      let kind=right?'same':'single';
      if(paths.length) {
        if(!left.empty && right.empty) kind='lost';
        else if(left.empty && !right.empty) kind='added';
        else if(left.id!==right.id && !left.empty) kind='replaced';
        else if(left.count!==right.count && keys.every(k=>k==='count'||k==='Count')) kind='count';
        else if(keys.every(k=>k==='components'||k==='tag')) kind='components';
        else kind='fields';
      }
      return {row:Math.floor(i/9)+1,slot:i%9+1,kind,paths,keys:keys.slice(0,12).map(k=>clip(k)),a:summary(left),b:right?summary(right):null};
    });
    const describe=s=>({occupied:s.occupied,format:s.formats.join(' + ') || 'All slots empty'});
    const notices=[...new Set([...a.notices,...(b?.notices||[])])];
    if(b && a.formats.length && b.formats.length && a.formats[0]!==b.formats[0])
      notices.push('These copies use different stack formats. A changed field can reflect the format alone.');
    return {slots,a:describe(a),b:b?describe(b):null,notices};
  }
  // Only for the validated, bounded trees produced by parse(). Build a single
  // exact JSON key per occupied slot. Never use previews, hashes or JS numbers.
  function stackKey(raw) {
    const parts=[];
    function write(v) {
      if(v instanceof Numeric) parts.push(v.raw);
      else if(Array.isArray(v)) {
        parts.push('[');
        for(let i=0;i<v.length;i++) {
          if(i) parts.push(',');
          write(v[i]);
        }
        parts.push(']');
      } else if(record(v)) {
        parts.push('{');
        let sep='';
        for(const key of Object.keys(v).sort()) {
          parts.push(sep,JSON.stringify(key),':');
          write(v[key]);
          sep=',';
        }
        parts.push('}');
      } else parts.push(JSON.stringify(v));
    }
    write(raw);
    return parts.join('');
  }

  // Match identical occupied positions first. Remaining stacks of one shape
  // are interchangeable. Count possible pairs without choosing among copies.
  function trace(a,b) {
    if(!a || !b) return null;
    const groups=new Map();
    function group(s) {
      if(!s || s.empty || !record(s.raw) || !s.count || !s.id) return null;
      const key=stackKey(s.raw);
      if(!groups.has(key)) groups.set(key,{fixed:[],a:[],b:[]});
      return groups.get(key);
    }
    const out={a:Array(81).fill(null),b:Array(81).fill(null),same:0,unique:0,ambiguous:0,extraA:0,extraB:0};
    for(let i=0;i<81;i++) {
      const left=group(a.slots[i]), right=group(b.slots[i]);
      if(left && left===right) left.fixed.push(i);
      else {
        if(left) left.a.push(i);
        if(right) right.b.push(i);
      }
    }
    for(const g of groups.values()) {
      const fixed=g.fixed.length;
      const pairs=Math.min(g.a.length,g.b.length);
      const kind=!pairs?'none':g.a.length===1 && g.b.length===1?'unique':'ambiguous';
      out.same+=fixed;
      if(pairs) out[kind]+=pairs;
      out.extraA+=g.a.length-pairs;
      out.extraB+=g.b.length-pairs;
      function describe(dest,these,those) {
        const own=these.length, other=those.length;
        for(const i of g.fixed) dest[i]={kind:'same',matches:[i],own,other,fixed};
        for(const i of these) dest[i]={kind,matches:those.slice(),own,other,fixed};
      }
      describe(out.a,g.a,g.b);
      describe(out.b,g.b,g.a);
    }
    return out;
  }
  return {parse,compare,limit,trace};
})();
if(typeof module!=='undefined') module.exports=Hotbars;
