// Pixistone · Grand Workshop. Coordinates and mesh data stay in their original orientation.
(() => {
  'use strict';
  const width = 1440, height = 1080, cx = width/2;
  const scenes = new WeakMap(), sprites = new Map(), boards = new Map();
  const valid = i => Number.isInteger(i) && i >= 0 && i < 36;
  const grid = cells => Array.from({length:36}, (_,i) => cells?.[i] || null);
  const surface = (w,h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  function turn(x,z,view) {
    switch (view & 3) {
      case 1: return [-z,x];
      case 2: return [-x,-z];
      case 3: return [z,-x];
      default: return [x,z];
    }
  }
  function frame(tall) {
    const w = tall ? 93 : 98, h = tall ? 49 : 59;
    return {w,h, rise:Math.round(Math.sqrt(2*(w*w-h*h))), cy:tall ? 656 : 576};
  }
  // An orthographic projection with the same world scale on all three axes.
  function point(s,u,v,y=0) {
    return [cx+(u-v)*s.w, s.cy+(u+v)*s.h-y*s.rise];
  }
  function position(s,i,layer) {
    return point(s,...turn(i%6-2.5, Math.floor(i/6)-2.5, s.view),layer);
  }
  function center(canvas,i) {
    const s = scenes.get(canvas);
    if (!s || !valid(i)) return null;
    const [x,y] = position(s,i,s.layer===2 ? 2 : 0);
    return {x:x/width,y:y/height};
  }
  function hit(canvas,event) {
    const s = scenes.get(canvas);
    if (!s || s.layer===1) return -1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const across = ((event.clientX-rect.left)*width/rect.width-cx)/s.w;
    const along = ((event.clientY-rect.top)*height/rect.height-s.cy+s.layer*s.rise)/s.h;
    const [x,z] = turn((along+across)/2,(along-across)/2,-s.view);
    return x>=-3 && x<3 && z>=-3 && z<3 ? Math.floor(z+3)*6+Math.floor(x+3) : -1;
  }

  function path(ctx,corners) {
    ctx.beginPath();
    ctx.moveTo(...corners[0]);
    for (let i=1;i<corners.length;i++) ctx.lineTo(...corners[i]);
    ctx.closePath();
  }
  function face(ctx,corners,fill,edge,weight=1) {
    path(ctx,corners);
    if (fill) {ctx.fillStyle=fill;ctx.fill();}
    if (edge) {ctx.strokeStyle=edge;ctx.lineWidth=weight;ctx.stroke();}
  }
  function line(ctx,a,b,color,weight=1) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.lineWidth=weight;
    ctx.strokeStyle=color;
    ctx.stroke();
  }
  function diamond(s,x,y,size) {
    const u=s.w*size, v=s.h*size;
    return [[x,y-v],[x+u,y],[x,y+v],[x-u,y]];
  }
  function board(s) {
    if (boards.has(s.w)) return boards.get(s.w);
    const sheet=surface(width,height), ctx=sheet.getContext('2d');
    ctx.fillStyle='#f8f7ef';
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#dddccd';
    for (let x=20;x<width;x+=40) for (let y=20;y<height;y+=40) ctx.fillRect(x-1,y-1,2,2);
    const outline = diamond(s,cx,s.cy,7);
    const [back,right,front,left]=outline;
    const down = ([x,y])=>[x,y+23];
    ctx.save();
    ctx.shadowColor='rgba(53,34,19,.24)';
    ctx.shadowBlur=26;
    ctx.shadowOffsetY=12;
    face(ctx,outline.map(down),'#4a2a19');
    ctx.restore();
    // Two solid walnut rails and their lighter inlaid edge.
    face(ctx,[left,front,down(front),down(left)],'#75412c','#482b1f',2);
    face(ctx,[right,front,down(front),down(right)],'#442819','#382318',2);
    for(const a of [right,left]) line(ctx,[a[0],a[1]+16],[cx,front[1]+16],'#af7450',2);
    const wood = ctx.createLinearGradient(0,back[1],0,front[1]);
    wood.addColorStop(0,'#95603c');
    wood.addColorStop(.52,'#79472c');
    wood.addColorStop(1,'#563320');
    face(ctx,outline,wood,'#4c2b1d',3);
    for (const [extent,ink,lw] of [[6.94,'#ce9961',3],[6.88,'#542c1a',2],[6.14,'#bd8751',2],
                                      [6.08,'#4b2a1c',4],[6.025,'#f1ce95',3]]) {
      face(ctx,diamond(s,cx,s.cy,extent),null,ink,lw);
    }
    // Mitered corners and fine grain on the four lengths of wood.
    for(let edge=0;edge<4;edge++) {
      const rail=(u,v)=>point(s,...turn(u,v,edge));
      line(ctx,rail(3,3),rail(3.5,3.5),'#56331f',2);
      for(let i=0;i<8;i++) {
        const offset=3.1+i*.047;
        const span=1.1+(i*11%7)/2;
        const from=-3+(i*5%7)/4;
        line(ctx,rail(offset,from),rail(offset+.015,from+span),'rgba(255,209,148,.11)',1.5);
      }
    }
    for (const a of [-1,1]) for (const b of [-1,1]) {
      const [x,y]=point(s,3.25*a,3.25*b);
      face(ctx,diamond(s,x,y,.185),'#c99753','#492817',2);
      face(ctx,diamond(s,x,y,.08),'#f8da98');
    }
    // Light and dark end-grain squares make a cell readable without a hover state.
    face(ctx,diamond(s,cx,s.cy,6),'#b69771');
    for(let i=0;i<6;i++) for(let j=0;j<6;j++){
      const [x,y]=point(s,i-2.5,j-2.5);
      const tile=diamond(s,x,y,.978);
      const glaze=ctx.createLinearGradient(x,y-s.h,x,y+s.h);
      glaze.addColorStop(0,(i+j)%2 ? '#f5e6ca' : '#fef5e0');
      glaze.addColorStop(1,(i+j)%2 ? '#ead3ad' : '#f6e8cd');
      face(ctx,tile,glaze);
      line(ctx,tile[0],tile[1],'rgba(255,255,255,.55)',2);
      line(ctx,tile[0],tile[3],'rgba(255,255,255,.55)',2);
    }
    boards.set(s.w,sheet);
    return sheet;
  }

  // Bake one sprite per distinct mesh, camera and framing. Texels are read directly from the
  // shared sixteen-pixel atlas. A depth buffer resolves overlapping boxes within each model.
  function bake(s,id,boxes,textures) {
    const key=s.view+'-'+s.w+'-'+Number(s.lit)+'-'+id;
    const existing=sprites.get(key);
    if (existing) {
      sprites.delete(key);
      sprites.set(key,existing);
      return existing;
    }
    const ox=s.w+2, oy=s.h+s.rise+2;
    const w=2*ox,h=oy+s.h+2;
    const image=surface(w,h), ctx=image.getContext('2d');
    const frame=ctx.createImageData(w,h), rgba=frame.data;
    const depth=new Float32Array(w*h).fill(-Infinity);
    function project(x,y,z) {
      const [u,v]=turn((8-x)/16,(8-z)/16,s.view);
      return [ox+(u-v)*s.w,oy+(u+v)*s.h-y*s.rise/16,u+v+y/16];
    }
    function plane(origin,along,down,tile,tx,ty,du,dv,light) {
      const [x,y,z]=project(...origin);
      const [ax,ay,az]=project(...along), [bx,by,bz]=project(...down);
      const ux=ax-x,uy=ay-y, vx=bx-x,vy=by-y, det=ux*vy-uy*vx;
      const startX=Math.floor(x+Math.min(0,ux)+Math.min(0,vx));
      const stopX=Math.ceil(x+Math.max(0,ux)+Math.max(0,vx));
      const startY=Math.floor(y+Math.min(0,uy)+Math.min(0,vy));
      const stopY=Math.ceil(y+Math.max(0,uy)+Math.max(0,vy));
      for(let j=startY;j<stopY;j++) {
        const dy=j+.5-y;
        for(let i=startX;i<stopX;i++) {
          const dx=i+.5-x;
          const u=(dx*vy-dy*vx)/det, v=(dy*ux-dx*uy)/det;
          if(u<0 || u>1 || v<0 || v>1) continue;
          const distance=z+(az-z)*u+(bz-z)*v, index=j*w+i;
          if(distance<depth[index]) continue;
          const col=Math.min(15,Math.floor(tx+du*u)), row=Math.min(15,Math.floor(ty+dv*v));
          const p=4*(row*16+col), q=4*index;
          if(!tile[p+3]) continue;
          depth[index]=distance;
          rgba[q]=tile[p]*light;
          rgba[q+1]=tile[p+1]*light;
          rgba[q+2]=tile[p+2]*light;
          rgba[q+3]=tile[p+3];
        }
      }
    }
    const [east,south]=turn(-1,-1,-s.view);
    const xLight=s.view%2===0 ? .73 : .96, zLight=s.view%2===0 ? .96 : .73;
    for(const [x,y,z,X,Y,Z,t] of boxes) {
      const img=textures[t],a=X-x,b=Y-y,c=Z-z;
      if(east>0) plane([X,Y,Z],[X,Y,z],[X,y,Z],img,16-Z,16-Y,c,b,xLight);
      else plane([x,Y,z],[x,Y,Z],[x,y,z],img,z,16-Y,c,b,xLight);
      if(south>0) plane([x,Y,Z],[X,Y,Z],[x,y,Z],img,x,16-Y,a,b,zLight);
      else plane([X,Y,z],[x,Y,z],[X,y,z],img,16-X,16-Y,a,b,zLight);
      plane([x,Y,z],[X,Y,z],[x,Y,Z],img,x,z,a,c,1.05);
    }
    ctx.putImageData(frame,0,0);
    // Keep an entire two-layer scene available without retaining all angles of all designs.
    if (sprites.size>=96) sprites.delete(sprites.keys().next().value);
    const sprite={image,ox,oy};
    sprites.set(key,sprite);
    return sprite;
  }

  function upperGrid(ctx,s) {
    ctx.save();
    for(const a of [-3,3]) for(const b of [-3,3]) {
      ctx.setLineDash([9,7]);
      line(ctx,point(s,a,b),point(s,a,b,2),'#477066',4);
    }
    ctx.setLineDash([]);
    const top=s.cy-2*s.rise;
    const rim=diamond(s,cx,top,7), inside=diamond(s,cx,top,6);
    path(ctx,rim);
    ctx.moveTo(...inside[0]);
    for(let k=1;k<4;k++) ctx.lineTo(...inside[k]);
    ctx.closePath();
    ctx.fillStyle='#275044';
    ctx.fill('evenodd');
    face(ctx,rim,null,'#193f33',3);
    face(ctx,diamond(s,cx,top,6.94),null,'#adce9d',2);
    face(ctx,inside,'rgba(213,235,222,.78)','#274e42',3);
    for(let i=1;i<6;i++) {
      line(ctx,point(s,i-3,-3,2),point(s,i-3,3,2),'#7a9c8d',2);
      line(ctx,point(s,-3,i-3,2),point(s,3,i-3,2),'#7a9c8d',2);
    }
    ctx.restore();
  }

  function labels(ctx,s) {
    if(s.layer===1) return;
    ctx.save();
    ctx.fillStyle='#fff9e6';
    ctx.font='700 36px system-ui, sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    // Label the two nearer edges. The values come from the inverse camera rotation.
    for(let i=0;i<6;i++) for(const side of [0,1]) {
      const along=i-2.5;
      const coords=side ? [3.25,along] : [along,3.25];
      const [x,y]=point(s,...coords,s.layer);
      const [u,v]=turn(...coords,-s.view);
      const text=Math.abs(u)>3 ? String(Math.floor(v+3)+1) : 'ABCDEF'[Math.floor(u+3)];
      const match=i=>valid(i) && (Math.abs(u)>3 ? Math.floor(i/6)===Math.floor(v+3) : i%6===Math.floor(u+3));
      if(match(s.hover) || match(s.focus)) {
        const rail=(a,b)=>point(s,...(side ? [a,along+b] : [along+b,a]),s.layer);
        face(ctx,[rail(3.035,-.38),rail(3.465,-.38),rail(3.465,.38),rail(3.035,.38)],
             match(s.hover) ? '#aa4519' : '#0b6049','#f6dd9e',2);
      }
      ctx.fillStyle='#fff9e6';
      ctx.fillText(text,x,y);
    }
    ctx.restore();
  }

  function highlight(ctx,s,i,hover,foreground) {
    if(!valid(i) || s.layer===1) return;
    const [x,y]=position(s,i,s.layer);
    const edge=hover ? '#ac4916' : '#0b6049';
    const fill=hover ? '#ffca76' : '#a9dbb0';
    if(!foreground) {
      face(ctx,diamond(s,x,y,.99),fill,edge,5);
      return;
    }
    // Draw the marker last as well, so a full-width cabinet cannot hide the active cell.
    ctx.save();
    ctx.lineJoin='round';
    const points=diamond(s,x,y,.98);
    face(ctx,points,null,'#fffbe6',11);
    if(hover && s.focus!==s.hover) ctx.setLineDash([20,10]);
    face(ctx,points,null,edge,6);
    ctx.restore();
  }

  function layer(ctx,s,cells,y,assets) {
    const active=y===s.layer;
    const objects=[];
    for(let i=0;i<36;i++) {
      const preview=active && i===s.hover && s.ghost;
      const id=preview || cells[i];
      if(!id || !Object.hasOwn(assets.pieces,id)) continue;
      const [x,base]=position(s,i,y);
      const sprite=bake(s,id,assets.pieces[id],assets.textures);
      objects.push({x,base,sprite,preview});
    }
    objects.sort((a,b)=>a.base-b.base);
    ctx.save();
    if(y===2 && s.layer===0) ctx.globalAlpha=.23;
    if(y===0 && s.layer===2) ctx.globalAlpha=.65;
    if(!y || active) {
      for(const {x,base} of objects) {
        ctx.save();
        ctx.translate(x+5,base+6);
        ctx.scale(s.w,s.h);
        const shade=ctx.createRadialGradient(0,0,.1,0,0,.92);
        shade.addColorStop(0,'rgba(49,26,12,.42)');
        shade.addColorStop(.64,'rgba(49,26,12,.23)');
        shade.addColorStop(1,'rgba(49,26,12,0)');
        ctx.fillStyle=shade;
        ctx.fillRect(-1,-1,2,2);
        ctx.restore();
      }
    }
    if(active) {
      highlight(ctx,s,s.focus,false,false);
      highlight(ctx,s,s.hover,true,false);
    }
    for(const {x,base,sprite,preview} of objects) {
      const alpha=ctx.globalAlpha;
      if(preview) ctx.globalAlpha=.62;
      ctx.drawImage(sprite.image,x-sprite.ox,base-sprite.oy);
      ctx.globalAlpha=alpha;
    }
    ctx.restore();
  }

  async function draw(canvas,cells,options={}) {
    const layerID=options.activeLayer===1 || options.activeLayer===2 ? options.activeLayer : 0;
    const upper=grid(options.upper);
    const s={...frame(layerID===2 || upper.some(Boolean)),layer:layerID,view:options.view&3,
      focus:options.focus,hover:options.hover,ghost:options.ghost,lit:options.lit!==false};
    const lower=grid(cells);
    scenes.set(canvas,s);
    if(canvas.width!==width) canvas.width=width;
    if(canvas.height!==height) canvas.height=height;
    const ctx=canvas.getContext('2d');
    if(!ctx) return false;
    let assets;
    try {
      assets=await window.workshopRoomModels(s.lit);
    } catch {
      return false;
    }
    if(scenes.get(canvas)!==s) return false;
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(board(s),0,0);
    layer(ctx,s,lower,0,assets);
    if(s.layer===2) upperGrid(ctx,s);
    layer(ctx,s,upper,2,assets);
    labels(ctx,s);
    if(s.focus!==s.hover) highlight(ctx,s,s.focus,false,true);
    highlight(ctx,s,s.hover,true,true);
    ctx.restore();
    return true;
  }
  window.WorkshopRoomRenderer={draw,hit,center};
})();
