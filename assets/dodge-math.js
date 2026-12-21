/* Planar practice board. Coordinates are blocks east and north of the cast origin. */
(function(host, factory) {
    'use strict';
    if (typeof module !== 'undefined' && module.exports) module.exports=factory();
    else host.PixistoneDodge=factory();
})(globalThis, function() {
    'use strict';
    const attacks=['slam','marks','lanes'];
    const ticks={slam:35,marks:40,lanes:40};
    const starts={slam:3,marks:8,lanes:10};
    const angles=[-.30,0,.30];
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
    const centers=rage=>rage?[-3,0,3]:[0];
    const northLimit=k=>k==='slam'?8.55:17.3;
    const origin=k=>k==='slam'?240:444;
    const speed=.22;
    const trajectory=[0];
    for(let v=.42,y=0;y+v>0;v=(v-.08)*.98){
        y+=v;
        trajectory.push(y);
    }
    function jump(age) {return trajectory[age]||0;}
    function laneCount(x,north){
        let count=0;
        for(const a of angles){
            const along=north*Math.cos(a)+x*Math.sin(a);
            const across=x*Math.cos(a)-north*Math.sin(a);
            if(along>=0&&along<=16&&Math.abs(across)<=.9)count++;
        }
        return count;
    }
    function hit(attack,x,north,feet,rage){
        if(attack==='slam')return feet>-1.5&&feet<.9&&x*x+north*north<=36;
        if(Math.abs(feet)>=3)return false;
        if(attack==='marks')return centers(rage).some(c=>(x-c)**2+(north-8)**2<=6.25);
        if(attack==='lanes')return laneCount(x,north)>0;
        throw new RangeError('Unknown attack');
    }
    function start(attack,rage){
        if(!attacks.includes(attack))throw new RangeError('Unknown attack');
        return {attack,rage,tick:0,x:0,north:starts[attack],feet:0,launched:null};
    }
    // One fixed game tick. Both input methods have the same maximum planar speed.
    function step(prev,input){
        if(prev.tick>=ticks[prev.attack])return prev;
        const s={...prev,tick:prev.tick+1};
        const v=input.target;
        let dx=v?v.x-s.x:input.x||0, dn=v?v.north-s.north:input.north||0;
        const len=Math.hypot(dx,dn);
        if(len>0){
            const scale=(v?Math.min(speed,len):speed)/len;
            s.x=clamp(s.x+dx*scale,-10.25,10.25);
            s.north=clamp(s.north+dn*scale,s.attack==='slam'?-8.55:-.5,northLimit(s.attack));
        }
        if(input.jump&&!s.feet)s.launched=prev.tick;
        s.feet=s.launched===null?0:jump(s.tick-s.launched);
        return s;
    }
    function judge(s){
        const {attack:k,x,north,feet,rage}=s;
        const struck=hit(k,x,north,feet,rage);
        const radial=Math.hypot(x,north);
        let reason;
        if(k==='slam'){
            if(radial>6)reason='You cleared the six-block circle.';
            else if(!struck)reason='Your feet cleared the low hit at impact.';
            else if(s.launched===null)reason='The whole circle hits at once. Jump near the end or cross the rim.';
            else if(s.tick-s.launched>8)reason='Too early. Your feet were coming down. Wait for the marked jump window.';
            else reason='Too late. Your feet need three movement ticks to clear the hit.';
        }else if(k==='marks'){
            const middle=x*x+(north-8)**2<=6.25;
            if(!struck)reason=rage?'You cleared all three fixed circles.':'You stepped clear of the original mark.';
            else if(!middle)reason='You left the middle but entered a side mark. Try moving north or south.';
            else reason='Move more than 2.5 blocks from the mark. A normal jump stays in reach.';
        }else{
            if(struck)reason=laneCount(x,north)>1?'These lanes overlap here. Back up or move outside the fan.':
                'A lane caught you. At ten blocks out, move about 1.5 blocks to one side.';
            else if(north>16.04)reason='You backed beyond the far end of all three lanes.';
            else if(north>0&&Math.abs(x)<north*Math.tan(.30))reason='You found the gap between two lanes.';
            else reason='You moved outside the fan.';
        }
        return {struck,reason};
    }
    return {attacks,ticks,starts,angles,centers,northLimit,origin,speed,start,step,jump,hit,judge,laneCount};
});
