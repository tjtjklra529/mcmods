(() => {
    'use strict';
    const root=document.querySelector('[data-drill]');
    const M=window.PixistoneDodge;
    if(!root||!M)return;
    const el=name=>root.querySelector('#d-'+name);
    const buttons=Array.from(root.querySelectorAll('button[data-attack]'));
    const map=el('map'),board=root.querySelector('.d-board');
    const ns=map.namespaceURI;
    const query=new URLSearchParams(location.search);
    const file=query.getAll('file').length===1?query.get('file'):null;
    const index=JSON.parse(el('files').textContent);
    const record=Object.hasOwn(index,file)?index[file]:null;
    const server=record?record[0]===1:query.get('edition')==='server';
    const slug='cinder-tyrant'+(server?'-server-edition':'');
    const project='/projects/'+slug+'/';
    const labels=server?['Cinder Slam','Ashfall','Flame Lanes']:['Faultbreaker','Cinder Eruption','Furnace Volley'];
    const label=a=>labels[M.attacks.indexOf(a)];
    el('project').textContent='Cinder Tyrant'+(server?' · Server Edition':'');
    el('project').href=project;
    el('file').href=project;
    if(record)bindRelease();
    else if(query.has('file'))el('file').textContent='File unavailable · Choose another';
    else el('file').textContent=server?'Get Server Edition':'Get the mod';
    el('switch').href='/dodge/'+(server?'':'?edition=server');
    el('switch').textContent=server?'Practice the full mod':'Practice Server Edition';
    if(!record)el('guide').href='https://wiki.mcmods.esmp.app/mods/'+slug+'/#dodge-map';

    function bindRelease(){
        const [,games,loaders,rule]=record;
        const core=window.PixistoneHunt;
        const game=el('game'),loader=el('loader');
        const valid=(key,values)=>query.getAll(key).length===1&&values.includes(query.get(key));
        const badGame=query.has('game')&&!valid('game',games);
        const badLoader=query.has('loader')&&!valid('loader',loaders);
        function choices(box,values,prompt,bad){
            box.parentElement.hidden=values.length===1&&!bad;
            if(prompt)box.add(new Option(prompt,''));
            for(const value of values)box.add(new Option(value,value));
        }
        choices(game,games,games.length>1||badGame?'Choose version':'',badGame);
        choices(loader,loaders,badLoader?'Choose platform':loaders.length>1?'All':'',badLoader);
        if(!server)el('platform').textContent='Mod loader';
        if(valid('game',games))game.value=query.get('game');
        if(valid('loader',loaders))loader.value=query.get('loader');
        // Keep "All" distinct from an explicitly selected platform. The tracker
        // uses the canonical hunt URL to recover the party's results in this tab.
        const original=query.get('from')==='hunt';
        const supplies=new URLSearchParams();
        let validPlan=true;
        for(const key of Object.keys(core.defaults)){
            if(!query.has(key))continue;
            const value=query.get(key);
            if(query.getAll(key).length!==1||!core.supports(rule,key)||
                !/^(0|[1-9]\d{0,2})$/.test(value)||!core.valid(key,Number(value))){
                validPlan=false;
                break;
            }
            if(Number(value)!==core.defaults[key])supplies.set(key,value);
        }
        function update(changed){
            const mc=game.value;
            const platform=loader.parentElement.hidden?(query.get('loader')||''):loader.value;
            const ready=mc&&(!badLoader||platform);
            const release=new URLSearchParams({q:file});
            if(mc)release.set('game',mc);
            if(platform)release.set('loader',platform);
            el('file').href=project+'?'+release+'#file-'+file;
            el('file').textContent=(platform||loaders.join(' / '))+' · '+(mc||games.join(' / '))+' · #'+file;
            const guide=el('guide'),hunt=el('hunt');
            guide.hidden=hunt.hidden=!ready;
            const status=el('match');
            status.textContent=!ready?(!mc&&badLoader&&!platform?'Choose a version and platform to open the guide and hunt.':
                !mc?'Choose your Minecraft version to open the guide and hunt.':'Choose your platform to open the guide and hunt.'):
                !validPlan?'The hunt quantities are invalid. Start a fresh plan for this file.':'';
            el('choices').hidden=game.parentElement.hidden&&loader.parentElement.hidden&&!status.textContent;
            if(ready){
                guide.href=core.guide(slug,file,mc,platform,loaders)+'#dodge-map';
                const plan=new URLSearchParams({file,game:mc});
                if(platform)plan.set('loader',platform);
                if(validPlan)for(const [k,v]of supplies)plan.set(k,v);
                hunt.href='/hunt/?'+plan;
                hunt.textContent=original&&validPlan&&mc===query.get('game')&&platform===(query.get('loader')||'')?
                    'Back to hunt':'Plan a hunt';
            }else{
                guide.removeAttribute('href');
                hunt.removeAttribute('href');
            }
            if(changed){
                const url=new URL(location.href);
                for(const [k,v]of [['game',mc],['loader',platform]]){
                    if(v)url.searchParams.set(k,v);
                    else if(k==='loader'?badLoader:badGame)url.searchParams.set(k,'');
                    else url.searchParams.delete(k);
                }
                try{history.replaceState(null,'',url.href);}catch{}
            }
        }
        for(const menu of [game,loader])menu.addEventListener('change',()=>update(true));
        update(false);
    }
    const svg=(parent,name,attrs)=>{
        const node=document.createElementNS(ns,name);
        for(const [key,val]of Object.entries(attrs))node.setAttribute(key,val);
        parent.append(node);
        return node;
    };
    let attack='slam',mode='ready',trail=[],state,streak=0;
    let last=0,budget=0,speed=1,token=0,destination=null,pointer=null,jumpQueued=false;
    const keys=new Set();
    const dirs=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
    const unit=24,X=x=>276+unit*x,Y=n=>M.origin(attack)-unit*n;
    const time=()=>M.ticks[attack],rage=()=>el('rage').checked;
    const coord=(obj,x,y)=>obj.setAttribute('transform','translate('+x+' '+y+')');
    const show=(obj,bool)=>obj.setAttribute('visibility',bool?'visible':'hidden');
    const fmt=v=>Math.abs(v)<.005?'0':String(Number(v.toFixed(2)));
    function notice(text){el('report').textContent=text;}
    function clear(){
        keys.clear();
        destination=null;
        jumpQueued=false;
        pointer=null;
        show(el('target'),false);
    }
    function zones(){
        const layer=el('zones');
        layer.replaceChildren();
        const y=M.origin(attack);
        el('squares').setAttribute('y',y%unit);
        for(const name of ['ring','boss','zones'])coord(el(name),276,y);
        if(attack==='slam'){
            svg(layer,'circle',{r:144});
            svg(layer,'circle',{r:137,'stroke-width':1,fill:'none','stroke-dasharray':'3 6'});
        }else if(attack==='marks'){
            for(const x of M.centers(rage())){
                const g=svg(layer,'g',{transform:'translate('+(x*unit)+' -192)'});
                svg(g,'circle',{r:60});
                svg(g,'circle',{r:53,fill:'none','stroke-dasharray':'4 6','stroke-width':1});
                svg(g,'path',{d:'M-8 0H8M0-8V8'});
            }
        }else{
            for(const a of M.angles){
                const g=svg(layer,'g',{transform:'rotate('+(a*180/Math.PI)+')'});
                svg(g,'rect',{x:-21.6,y:-384,width:43.2,height:384});
                svg(g,'path',{d:'M0-24V-384','stroke-dasharray':'1 23','stroke-linecap':'round','stroke-width':5});
            }
        }
        el('window').hidden=attack!=='slam';
    }
    const point=s=>[X(s.x),Y(s.north)];
    function draw(s){
        const [x,y]=point(s);
        const left=time()-s.tick;
        const height=s.feet*unit*.77;
        coord(el('token'),x,y);
        coord(el('top'),0,-height);
        el('height').setAttribute('d','M0 0V'+(-height));
        show(el('you'),mode==='ready');
        show(el('target'),mode==='run'&&!!destination);
        const history=trail.slice(0,s.tick+1);
        const t=el('trace');t.replaceChildren();
        if(history.length>1){
            svg(t,'polyline',{points:history.map(a=>point(a).join(',')).join(' '),stroke:'#e8f7af','stroke-dasharray':'1 6'});
            const [sx,sy]=point(history[0]);
            if(Math.hypot(sx-x,sy-y)>20)svg(t,'circle',{cx:sx,cy:sy,r:5,stroke:'#e8f7af','stroke-width':2});
        }
        if(mode==='run')el('status').textContent=attack==='slam'&&left<=8&&left>=3&&!s.feet?'Jump!':'Dodge';
        el('clock').textContent=left?left+' tick'+(left===1?'':'s')+' · '+(left/20).toFixed(2)+' s':'Impact';
        el('time').style.width=(100*left/time())+'%';
        el('position').textContent=s.feet?'Feet +'+fmt(s.feet)+' blocks':fmt(Math.hypot(s.x,s.north))+' blocks out';
        el('streak').textContent='Streak '+streak;
        if(mode==='over'){
            el('point').textContent='Tick '+s.tick+' / '+time();
            const inside=M.hit(attack,s.x,s.north,s.feet,s.rage);
            const summary=fmt(Math.abs(s.x))+(s.x<-.005?' west, ':' east, ')+
                fmt(Math.abs(s.north))+(s.north<-.005?' south, ':' north, ')+'feet +'+fmt(s.feet)+'. ';
            el('reading').textContent=summary+(s.tick===time()?(inside?'Hit at impact.':'Clear at impact.'):
                (inside?'In range if it hit now.':'Outside the hit here.'));
            el('seek').setAttribute('aria-valuetext','Tick '+s.tick+'. '+el('reading').textContent);
            el('status').textContent=s.tick===time()?(inside?'Hit':'Dodged'):'Review';
            board.dataset.outcome=s.tick<time()?'review':inside?'hit':'clear';
        }
    }
    function controls(){
        board.dataset.mode=mode;
        const run=mode==='run',over=mode==='over',locked=run||mode==='pause';
        el('go').textContent=run?'Pause':over?'Try again':locked?'Resume':'Start drill';
        el('next').hidden=!over;
        el('jump').hidden=over;
        el('jump').disabled=!run;
        el('review').hidden=!over;
        el('tempo').disabled=run;
        el('ragebox').hidden=attack!=='marks';
        el('rage').disabled=locked;
        for(const b of buttons){
            b.disabled=run;
            b.setAttribute('aria-pressed',String(b.dataset.attack===attack));
        }
    }
    function select(a,write=true){
        cancelAnimationFrame(token);
        clear();mode='ready';attack=a;
        state=M.start(a,rage());trail=[state];
        board.dataset.outcome='';
        el('name').textContent=label(a);
        el('tip').textContent=a==='slam'?'Jump as the timer reaches the pale strip, or run beyond six blocks.':
            a==='marks'?(rage()?'The side circles sit east and west. Run north or south before the hit.':'Move more than 2.5 blocks from your starting point before impact.'):
            'Move 1.5 blocks sideways into a gap. The lanes stay fixed once the warning starts.';
        el('status').textContent='Ready';
        el('seek').max=String(time());
        zones();controls();draw(state);
        if(write){
            const u=new URL(location.href);
            u.searchParams.set('attack',a);
            if(a==='marks')u.searchParams.set('rage',rage()?'1':'0');
            else u.searchParams.delete('rage');
            try {history.replaceState(null,'',u.href);} catch {}
            notice(label(a)+'. '+el('tip').textContent);
        }
    }
    function finish(){
        mode='over';clear();
        const verdict=M.judge(state);
        streak=verdict.struck?0:streak+1;
        const title=verdict.struck?'Hit':'Dodged';
        el('name').textContent=title+' · '+label(attack);
        el('tip').textContent=verdict.reason;
        el('seek').value=String(time());
        controls();draw(state);
        notice(title+'. '+verdict.reason+' Streak '+streak+'.');
    }
    const key=(a,b)=>Number(keys.has(a)||keys.has(b));
    function pulse(now){
        if(mode!=='run')return;
        if(now-last>350){pause();return;}
        budget+=Math.max(0,now-last)*speed;
        last=now;
        while(budget>=50){
            budget-=50;
            const prev=state;
            state=M.step(prev,{x:key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),
                north:key('KeyW','ArrowUp')-key('KeyS','ArrowDown'),target:destination,jump:jumpQueued});
            jumpQueued=false;trail.push(state);
            if(destination&&Math.hypot(destination.x-state.x,destination.north-state.north)<.001)destination=null;
            if(state.tick===time()){finish();return;}
            draw(state);
        }
        token=requestAnimationFrame(pulse);
    }
    function pause(){
        if(mode!=='run')return;
        mode='pause';cancelAnimationFrame(token);clear();
        el('status').textContent='Paused';controls();draw(state);notice('Paused.');
    }
    function go(){
        if(mode==='run'){pause();return;}
        if(mode!=='pause'){select(attack,false);budget=0;}
        mode='run';speed=Number(el('tempo').value);
        el('status').textContent='Dodge';controls();draw(state);
        el('go').focus({preventScroll:true});
        const area=board.getBoundingClientRect(),end=el('go').getBoundingClientRect().bottom;
        if(area.top<0||end>innerHeight)board.scrollIntoView({block:'start',behavior:'instant'});
        last=performance.now();token=requestAnimationFrame(pulse);notice(label(attack)+' started.');
    }
    function target(e){
        const r=map.getBoundingClientRect();
        destination={x:Math.max(-10.25,Math.min(10.25,((e.clientX-r.left)*552/r.width-276)/unit)),
            north:Math.max(attack==='slam'?-8.55:-.5,Math.min(M.northLimit(attack),
                (M.origin(attack)-(e.clientY-r.top)*480/r.height)/unit))};
        coord(el('target'),...point(destination));show(el('target'),true);
    }
    map.addEventListener('pointerdown',e=>{
        if(mode!=='run'||pointer!==null||e.button!==0)return;
        pointer=e.pointerId;map.setPointerCapture(pointer);target(e);
    });
    map.addEventListener('pointermove',e=>{if(pointer===e.pointerId&&mode==='run')target(e);});
    for(const ev of ['pointerup','lostpointercapture','pointercancel'])map.addEventListener(ev,e=>{
        if(pointer===e.pointerId)pointer=null;
    });
    el('go').addEventListener('click',go);
    el('next').addEventListener('click',()=>{
        select(M.attacks[(M.attacks.indexOf(attack)+1)%3]);
        el('go').focus({preventScroll:true});
    });
    el('jump').addEventListener('pointerdown',e=>{if(mode==='run'&&e.button===0)jumpQueued=true;});
    el('jump').addEventListener('click',e=>{if(mode==='run'&&e.detail===0)jumpQueued=true;});
    el('seek').addEventListener('input',()=>{if(mode==='over')draw(trail[Number(el('seek').value)]);});
    for(const b of buttons)b.addEventListener('click',()=>select(b.dataset.attack));
    el('rage').addEventListener('change',()=>select('marks'));
    document.addEventListener('keydown',e=>{
        if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea,[contenteditable=true]'))return;
        if(mode==='run'){
            if(dirs.includes(e.code)){
                e.preventDefault();destination=null;show(el('target'),false);keys.add(e.code);
            }else if(e.code==='Space'){e.preventDefault();if(!e.repeat)jumpQueued=true;}
            else if(e.code==='Escape'){e.preventDefault();pause();}
            else if(e.code==='KeyR'&&!e.repeat){select(attack,false);go();}
        }else if(e.code==='Enter'&&!e.repeat&&!e.target.closest('button,a,summary')){e.preventDefault();go();}
    });
    document.addEventListener('keyup',e=>keys.delete(e.code));
    window.addEventListener('blur',pause);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
    el('rage').checked=query.get('rage')!=='0';
    select(M.attacks.includes(query.get('attack'))?query.get('attack'):'slam',false);
    root.querySelector('.d-court').hidden=false;
})();
