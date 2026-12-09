import {Graphics} from 'pixi.js';

/**
 * The head of an office figure: face structure, features, facial hair and hairstyle.
 *
 * Coordinates are relative to the head centre: the crown is near y=-10, the chin near y=9.5. `f` is the facing
 * (-1..1): features slide toward the facing side and the far half narrows, which gives a three-quarter view.
 */

// ── Color helpers ─────────────────────────────────────────────────────────────
export const mix=(a:number,b:number,k:number)=>{
  const ch=(s:number)=>{const x=(a>>s)&255,y=(b>>s)&255;return Math.round(x+(y-x)*k)<<s;};
  return ch(16)|ch(8)|ch(0);
};
export const dark=(c:number,k:number)=>mix(c,0x000000,k);
export const lite=(c:number,k:number)=>mix(c,0xffffff,k);
const luminance=(c:number)=>.2126*((c>>16)&255)+.7152*((c>>8)&255)+.0722*(c&255);

// ── Traits ────────────────────────────────────────────────────────────────────
const HAIR=[0x17120f,0x241a15,0x33231a,0x4a3122,0x6a452d,0x8a6240,0xae8656,0x7c3d24];
const GREY=[0x77797d,0x9c9ea1,0xc3c4c5];
const IRIS=[0x3b2314,0x4d2f1a,0x6a4524,0x6b6a35,0x4f7258,0x4a789c,0x687f8e];
const SHORT=['part','crop','pomp','buzz','fade','receding','bald','curls'] as const;
const LONG=['bob','afro','bun','long','ponytail','locs','waves','puffs','scarf','pixie'] as const;
type Hair=typeof SHORT[number]|typeof LONG[number];
type Beard='none'|'stubble'|'moustache'|'goatee'|'short'|'full';
export type Face={
  skin:number;hair:number;iris:number;style:Hair;beard:Beard;
  /** Softer faces have a narrower jaw, fuller lips and longer lashes, and no facial hair. */
  soft:boolean;older:boolean;freckles:boolean;glasses:0|1|2;
  jaw:number;chin:number;nose:number;lips:number;eye:number;tilt:number;brow:number;
  accent:number;
};

/** Everything about a face that doesn't change from frame to frame. */
export function faceOf(seed:number,skin:number,accent:number,isMgr:boolean,retro:boolean):Face{
  // Each trait gets its own well-mixed draw from the seed, so traits vary independently.
  const roll=(k:number,n:number)=>{
    let h=Math.imul(seed^Math.imul(k+1,0x9e3779b1),0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;
    return (h>>>0)%n;
  };
  const deep=luminance(skin)<115;
  const soft=roll(0,2)===0,older=roll(1,isMgr?3:6)===0;
  const styles=soft?LONG:SHORT;
  let style:Hair=styles[roll(2,styles.length)];
  if(!soft&&roll(3,7)===0)style='bun';
  const beards:Beard[]=retro?['moustache','moustache','full','none','none','stubble']:['none','none','none','stubble','stubble','moustache','goatee','short','full'];
  return {
    skin,style,soft,older,accent,
    hair:older?GREY[roll(4,GREY.length)]:HAIR[roll(4,deep?4:HAIR.length)],
    iris:IRIS[roll(5,deep?3:IRIS.length)],
    beard:soft?'none':style==='bald'&&roll(6,2)?'full':beards[roll(6,beards.length)],
    freckles:!deep&&roll(7,6)===0,
    glasses:roll(8,retro?2:isMgr?2:4)===0?(roll(9,2)?1:2):0,
    jaw:(soft?4.9:5.7)+roll(10,4)*.22,chin:(soft?1.9:2.6)+roll(11,3)*.3,
    nose:roll(12,4)*.16+(soft?.85:1),lips:(soft?1.05:.8)+roll(13,4)*.1,
    eye:(soft?1.08:.94)+roll(14,3)*.06,tilt:(roll(15,5)-2)*.14,brow:(soft?.62:.95)+roll(16,3)*.1,
  };
}

// ── Geometry ──────────────────────────────────────────────────────────────────
/** A closed smooth shape pulled toward the given [x,y,…] control points. */
function blob(g:Graphics,p:number[]){
  const n=p.length/2;
  const mx=(i:number)=>(p[i*2]+p[((i+1)%n)*2])/2,my=(i:number)=>(p[i*2+1]+p[((i+1)%n)*2+1])/2;
  g.moveTo(mx(n-1),my(n-1));
  for(let i=0;i<n;i++)g.quadraticCurveTo(p[i*2],p[i*2+1],mx(i),my(i));
  return g.closePath();
}

/** Hair that hangs behind the neck and shoulders; drawn before the body. */
export function drawBackHair(g:Graphics,face:Face,X:number,Y:number,f:number){
  const h=dark(face.hair,.22),b=X-f*1.4;
  switch(face.style){
    case 'bob':blob(g,[b-9.6,Y-6,b+9.6,Y-6,b+9.8,Y+8.5,b+5,Y+9.5,b-5,Y+9.5,b-9.8,Y+8.5]).fill(h);break;
    case 'long':blob(g,[b-9.8,Y-7,b+9.8,Y-7,b+10.4,Y+12,b+7,Y+20,b-7,Y+20,b-10.4,Y+12]).fill(h);break;
    case 'waves':blob(g,[b-10,Y-6,b+10,Y-6,b+9.4,Y+3,b+11.6,Y+9,b+7,Y+15,b-7,Y+15,b-11.6,Y+9,b-9.4,Y+3]).fill(h);break;
    case 'locs':
      for(let i=-4;i<=4;i++)g.roundRect(b+i*2.15-1.1,Y-3,2.2,16.5-Math.abs(i)*.7+(i&1)*1.2,1.1).fill(i&1?h:dark(face.hair,.08));
      break;
    case 'ponytail':{
      const s=f>=0?-1:1;
      blob(g,[b+s*3,Y-6,b+s*9,Y-7,b+s*11.4,Y-2,b+s*10.2,Y+6,b+s*8,Y+13,b+s*6.8,Y+7,b+s*5,Y+1]).fill(h);break;
    }
    case 'afro':for(let i=0;i<11;i++){const a=Math.PI*(.86+i*.128);g.circle(b+Math.cos(a)*8.8,Y-2.6+Math.sin(a)*8.6,4.6).fill(h);}break;
    case 'puffs':for(const s of [-1,1]){g.circle(b+s*8,Y-8,5).fill(h);g.circle(b+s*8.6,Y-8.8,4).fill(face.hair);}break;
    case 'scarf':blob(g,[b-9.6,Y-5,b+9.6,Y-5,b+10.4,Y+9,b+9,Y+15,b-9,Y+15,b-10.4,Y+9]).fill(dark(scarf(face),.22));break;
  }
}
const scarf=(face:Face)=>mix(face.accent,0x4b5563,.5);

export type Mood={t:number;phase:number;blink:boolean;glance:number;typing:boolean;thinking:boolean;error:boolean;done:boolean;speaking:boolean};

export function drawHead(g:Graphics,face:Face,X:number,Y:number,f:number,mood:Mood,retro:boolean){
  const {skin,hair,style,soft}=face,turn=Math.abs(f),far=f>=0?1:-1,near=-far;
  // Shadows and highlights stay in the skin's own hue; mixing toward grey or black makes a face look ashen.
  const shadow=mix(skin,0x4a140a,.34),deep=mix(skin,0x2a0a06,.6),light=mix(skin,0xffe9d2,.38);
  const hairD=dark(hair,.28),hairL=lite(hair,.2);
  /** Outline x: the face front sits slightly toward the facing side. */
  const ox=(x:number)=>X+f*1.35+x*(x*far>0?1-.07*turn:1-.06*turn);
  /** Feature x: features sit on the front plane, so they travel further than the outline. */
  const fx=(x:number,depth=2.1)=>X+f*depth+x*(x*far>0?1-.25*turn:1);

  const covered=style==='scarf';
  const longHair=style==='bob'||style==='long'||style==='waves'||style==='afro'||style==='locs';
  const bare=style==='bald';
  const cx=X-f*.9;

  // ── Skull and hair mass ──
  if(covered)g.ellipse(cx,Y-1.2,9.3,10).fill(scarf(face));
  else if(bare)g.ellipse(cx+f*.5,Y-1.8,7.7,8.4).fill(skin);
  else if(style==='buzz'||style==='fade'||style==='receding')g.ellipse(cx,Y-2,7.9,8).fill(style==='buzz'?mix(hair,skin,.25):hair);
  else if(style==='afro')g.ellipse(cx,Y-4.6,10.8,9).fill(hair);
  else if(style==='curls'){
    for(let i=0;i<9;i++){const a=Math.PI*(.93+i*.1425);g.circle(cx+Math.cos(a)*6.9,Y-3+Math.sin(a)*6.8,2.9).fill(i&1?hair:dark(hair,.1));}
    g.ellipse(cx,Y-2.6,7.8,7.6).fill(hair);
  }else g.ellipse(cx,Y-2.4,8.5,8.5).fill(hair);

  // ── Ears: the far one disappears as the head turns ──
  if(!covered&&!longHair)for(const s of [near,far]){
    if(s===far&&turn>.35)continue;
    const ex=X+s*(6.9-turn*1.3),ey=Y+1.3;
    g.ellipse(ex,ey,1.4,2.3).fill(mix(skin,shadow,.25));
    g.ellipse(ex+s*.15,ey,.65,1.3).fill({color:deep,alpha:.35});
    if(soft)g.circle(ex,ey+2.4,.42).fill(0xe8cf94);
  }

  // ── Face ──
  const top=bare?-8.6:style==='receding'?-8:style==='fade'||style==='buzz'?-7:-6.4,jw=face.jaw,cw=face.chin;
  const outline=[-3.6,top, 3.6,top, 6.9,-4.6, 7,1.2, 6.5,4.2, jw,7.2, cw,10.2, -cw,10.2, -jw,7.2, -6.5,4.2, -7,1.2, -6.9,-4.6];
  const face2=outline.map((v,i)=>i%2?Y+v:ox(v)+(outline[i+1]>6?f*.5:0));
  blob(g,face2).fill(skin);
  // Side plane, from temple to jaw on the side turned to the viewer, and the hollow under the cheekbone.
  blob(g,[ox(near*6.8),Y-4,ox(near*4.9),Y-2,ox(near*5.2),Y+2,ox(near*3.4),Y+6,ox(near*2),Y+9.2,ox(near*jw),Y+6.8,ox(near*6.7),Y+3]).fill({color:shadow,alpha:.36});
  g.ellipse(ox(0),Y+8.9,cw+1.2,.8).fill({color:shadow,alpha:.3});
  // Light on the forehead, the far cheekbone and the chin.
  g.ellipse(fx(far*.6,1.5),Y-3.9,3,1.4).fill({color:light,alpha:.32});
  g.ellipse(fx(far*3.5),Y+2.8,1.5,.9).fill({color:light,alpha:.4});
  g.ellipse(fx(0,2),Y+8,1.2,.7).fill({color:light,alpha:.3});
  for(const s of [-1,1])g.ellipse(fx(s*3.7),Y+3.8,1.6,1.1).fill({color:0xc8402f,alpha:soft?.13:.08});
  if(face.freckles)for(const [x,y] of [[-3.8,2.7],[-2.9,3.4],[-4.4,3.6],[2.9,2.8],[3.8,3.3],[4.3,2.6],[-.5,2.1],[.7,2.6]])g.circle(fx(x),Y+y,.2).fill({color:0x8a4a2a,alpha:.5});

  // ── Facial hair, under the mouth and nose ──
  const my=Y+6.2,mx=fx(0,2.25);
  if(face.beard==='stubble'||face.beard==='short'||face.beard==='full'){
    const full=face.beard==='full',al=face.beard==='stubble'?.22:full?.97:.75,drop=full?12:10.4;
    blob(g,[ox(-6.9),Y+1.6,ox(-5.5),Y+4,mx-3.4,Y+4.5,mx,Y+4.2,mx+3.4,Y+4.5,ox(5.5),Y+4,ox(6.9),Y+1.6,
      ox(jw+.4),Y+7.4,ox(cw+.4),Y+drop,ox(-cw-.4),Y+drop,ox(-jw-.4),Y+7.4]).fill({color:hair,alpha:al});
    if(full)for(let i=-2;i<=2;i++)g.moveTo(mx+i*1.5,Y+8.2).lineTo(mx+i*1.3,Y+9.9).stroke({color:hairL,width:.3,alpha:.5});
    // Bare skin around the mouth.
    g.ellipse(mx,my+.1,2.3,1.15).fill({color:skin,alpha:face.beard==='stubble'?.35:.9});
  }
  if(face.beard==='goatee')blob(g,[mx-1.8,Y+7.5,mx+1.8,Y+7.5,mx+2,Y+9.4,mx,Y+10.6,mx-2,Y+9.4]).fill({color:hair,alpha:.9});
  if(face.beard==='moustache'||face.beard==='goatee'||face.beard==='full')
    blob(g,[mx,Y+4.5,mx+1.8,Y+4.6,mx+3.1,Y+6.3,mx+1.2,Y+5.8,mx,Y+5.5,mx-1.2,Y+5.8,mx-3.1,Y+6.3,mx-1.8,Y+4.6]).fill(hair);

  // ── Eyes: socket, almond-shaped white, iris tucked under the upper lid ──
  const ey=Y+.5,eyes:number[]=[];
  for(const s of [-1,1]){
    const k=1-(s===far?.24:0)*turn,ex=fx(s*2.95),w=1.75*face.eye*k,tl=s*face.tilt;
    eyes.push(ex);
    g.ellipse(ex,ey-.5,w+.65,1.8).fill({color:shadow,alpha:.3});
    if(mood.blink){
      g.moveTo(ex-w,ey+tl*-.5).quadraticCurveTo(ex,ey+1.1,ex+w,ey+tl*.5).stroke({color:deep,width:.6,cap:'round'});
    }else{
      const yl=ey+.15+tl,yr=ey+.15-tl,open=mood.done?1.15:face.older?1.35:1.6*face.eye;
      g.moveTo(ex-w,yl).quadraticCurveTo(ex,ey-open,ex+w,yr).quadraticCurveTo(ex,ey+1.5,ex-w,yl).closePath().fill(0xf1ebe4);
      const gx=ex+f*.35+mood.glance*.4,gy=ey+(mood.typing?.2:mood.thinking?-.25:0);
      g.circle(gx,gy,.84).fill(dark(face.iris,.25));
      g.circle(gx,gy+.12,.6).fill(lite(face.iris,.12));
      g.circle(gx,gy,.38).fill(0x0a0706);
      g.circle(gx-.3,gy-.32,.2).fill(0xffffff);
      // Upper lash line, then the fold of the lid above it.
      g.moveTo(ex-w-.1,yl).quadraticCurveTo(ex,ey-open-.15,ex+w+.1,yr).stroke({color:mix(deep,0x120806,.6),width:soft?.55:.45,cap:'round'});
      if(soft)g.moveTo(ex+s*w,s>0?yr:yl).lineTo(ex+s*(w+.35),ey-.3).stroke({color:0x1a0f0b,width:.35,cap:'round'});
      g.moveTo(ex-w*.85,ey-.95).quadraticCurveTo(ex,ey-open*.5-1.3,ex+w*.85,ey-.95).stroke({color:deep,width:.28,alpha:.5});
      g.moveTo(ex-w*.7,ey+1.05).quadraticCurveTo(ex,ey+1.6,ex+w*.7,ey+1.05).stroke({color:shadow,width:.3,alpha:.6});
    }
    if(face.older){
      g.moveTo(ex-1.3,ey+2).quadraticCurveTo(ex,ey+2.6,ex+1.3,ey+2).stroke({color:shadow,width:.35,alpha:.7});
      if(s===near||turn<.5)g.moveTo(ex+s*(w+.7),ey+.2).lineTo(ex+s*(w+1.5),ey-.2).stroke({color:shadow,width:.3,alpha:.8});
    }
    // Eyebrow: thick near the nose, tapering outward.
    const raise=mood.thinking?(s===1?-.9:-.3):mood.done?-.3:0,inner=mood.error?.75:0,by=ey-2.75+raise,b=face.brow;
    blob(g,[fx(s*1.15),by+inner-b*.1,fx(s*1.3),by+inner+b*.75,fx(s*3.2),by-.35+b*.4,fx(s*5.1),by+.6,fx(s*5),by+.2,fx(s*3.2),by-.6-b*.35]).fill({color:bare||face.older?mix(hair,0x3b3430,.3):dark(hair,.12),alpha:.92});
  }

  // ── Nose: shaded side plane, lit bridge, wings and nostrils ──
  const n=face.nose,nx=fx(0,2.1),tip=nx+f*.95;
  blob(g,[nx+near*.5,ey-.8,nx+near*.2,ey+1,tip+near*.5,Y+3.8,tip+near*1.5*n,Y+4.5,tip+near*1.2*n,Y+3,nx+near*1.1,ey+.6]).fill({color:shadow,alpha:.55});
  g.moveTo(nx+f*.25,ey+.2).lineTo(tip,Y+3.1).stroke({color:light,width:.65,alpha:.5,cap:'round'});
  g.circle(tip,Y+3.5,.5).fill({color:light,alpha:.55});
  g.moveTo(tip-1.35*n,Y+3.9).quadraticCurveTo(tip-1.3*n,Y+4.7,tip-.4,Y+4.5).quadraticCurveTo(tip,Y+4.85,tip+.4,Y+4.5).quadraticCurveTo(tip+1.3*n,Y+4.7,tip+1.35*n,Y+3.9)
   .stroke({color:deep,width:.38,alpha:.75,cap:'round'});
  if(face.older)for(const s of [-1,1])g.moveTo(fx(s*2),Y+4.3).quadraticCurveTo(fx(s*3),Y+5.2,fx(s*3.1),Y+6.4).stroke({color:shadow,width:.35,alpha:.7});

  // ── Mouth ──
  const lipTone=mix(skin,soft?0xa52a35:0x8c3028,soft?.48:.34),lipD=mix(lipTone,0x2a0808,.35),lw=2.15*(1-.1*turn),lh=face.lips;
  if(mood.speaking||mood.done){
    const open=mood.done?1.25:.45+Math.abs(Math.sin(mood.t*9+mood.phase))*1.1,w=mood.done?lw+.45:lw-.3,up=mood.done?-.55:0;
    g.moveTo(mx-w,my+up).quadraticCurveTo(mx,my+.1,mx+w,my+up).quadraticCurveTo(mx,my+open*2,mx-w,my+up).closePath().fill(0x4a1414).stroke({color:lipTone,width:.55});
    g.moveTo(mx-w*.7,my+up*.45).quadraticCurveTo(mx,my+.25,mx+w*.7,my+up*.45).quadraticCurveTo(mx,my+.95,mx-w*.7,my+up*.45).closePath().fill(0xf3ede6);
  }else{
    const bend=mood.error?-.6:.22;
    blob(g,[mx-lw-.3,my-bend*.4,mx-.9,my-lh*.85,mx,my-lh*.45,mx+.9,my-lh*.85,mx+lw+.3,my-bend*.4,mx,my+.35]).fill(lipD);
    blob(g,[mx-lw,my,mx+lw,my,mx+1,my+lh*1.35,mx-1,my+lh*1.35]).fill(lipTone);
    g.ellipse(mx+far*.2,my+lh*.55,.75,.24).fill({color:light,alpha:.4});
    g.moveTo(mx-lw,my-bend).quadraticCurveTo(mx,my+bend,mx+lw,my-bend).stroke({color:mix(lipD,0x1a0505,.45),width:.38,cap:'round'});
  }
  g.ellipse(mx,my+lh*1.35+.45,1.2,.3).fill({color:shadow,alpha:.4});

  // ── Hair in front of the face ──
  const hx=(x:number)=>X+f*.7+x;
  const strand=(p:number[],c=hairL,a=.45,w=.4)=>g.moveTo(p[0],p[1]).quadraticCurveTo(p[2],p[3],p[4],p[5]).stroke({color:c,width:w,alpha:a,cap:'round'});
  const side=near; // Partings fall on the side turned to the viewer.
  switch(style){
    case 'part':case 'ponytail':case 'pixie':{
      const lift=style==='part'?1.4:0;
      blob(g,[hx(side*8),Y-1,hx(side*7.6),Y-8,hx(side*2),Y-11.6-lift,hx(-side*6),Y-10.6,hx(-side*8.6),Y-4,hx(-side*7.2),Y-1.2,hx(-side*5.6),Y-5,hx(-side*1),Y-5.2,hx(side*4.4),Y-7.6,hx(side*6.2),Y-4.4]).fill(hair);
      strand([hx(side*4.2),Y-8,hx(-side*1),Y-9.6,hx(-side*6.2),Y-6]);strand([hx(side*3.6),Y-9.4,hx(-side*1.4),Y-10.6-lift*.4,hx(-side*6),Y-8]);
      if(style==='pixie')blob(g,[hx(-side*2),Y-7,hx(-side*7.4),Y-6,hx(-side*7.6),Y+1.4,hx(-side*6.4),Y+.6,hx(-side*4),Y-3.6]).fill(hair);
      break;
    }
    case 'crop':
      blob(g,[hx(-8),Y-2.6,hx(-7.4),Y-9.6,hx(-2),Y-12,hx(4),Y-11.8,hx(7.8),Y-8.6,hx(7.8),Y-2.8,hx(5.4),Y-5.6,hx(3.4),Y-4.6,hx(1),Y-6,hx(-1.4),Y-4.8,hx(-3.6),Y-6,hx(-5.8),Y-4.6]).fill(hair);
      for(let i=-2;i<=2;i++)strand([hx(i*2.3-.4),Y-6.6,hx(i*2.1-.2),Y-8.6,hx(i*1.6+1),Y-10.2],hairL,.35,.4);
      break;
    case 'pomp':
      blob(g,[hx(-6.6),Y-5,hx(-7),Y-11,hx(-1),Y-14.6,hx(6),Y-13.6,hx(8),Y-8,hx(6.6),Y-4.8,hx(2),Y-7,hx(-3),Y-6.6]).fill(hair);
      for(let i=0;i<4;i++)strand([hx(-4.6+i*2.8),Y-7,hx(-4+i*2.8),Y-10.6,hx(-1.6+i*2.2),Y-12]);
      break;
    case 'fade':
      blob(g,[hx(-7),Y-5,hx(-6.4),Y-10.4,hx(0),Y-11.6,hx(6.4),Y-10.4,hx(7),Y-5,hx(4.6),Y-6.6,hx(-4.6),Y-6.6]).fill(hair);
      break;
    case 'curls':
      for(let i=-3;i<=3;i++)g.circle(hx(i*2),Y-7.2-(i&1)*.8+Math.abs(i)*.4,1.9).fill(i&1?dark(hair,.1):hair);
      for(let i=-2;i<=2;i++)g.circle(hx(i*2.4),Y-9-(i&1)*.5,1).stroke({color:hairL,width:.35,alpha:.5});
      break;
    case 'afro':case 'puffs':
      for(let i=-3;i<=3;i++)g.circle(hx(i*2.1),Y-7.4+Math.abs(i)*.65,style==='afro'?2:1.4).fill(hair);
      if(style==='afro')for(let i=0;i<9;i++)g.circle(cx-7+(i*37%15),Y-12+(i*23%6),.7).fill({color:hairL,alpha:.35});
      break;
    case 'bun':
      g.circle(cx-f*.8,Y-11.8,3.6).fill(hair);strand([cx-f*.8-2.2,Y-12.2,cx-f*.8,Y-14.2,cx-f*.8+2.2,Y-12.2]);
      g.roundRect(cx-f*.8-2.1,Y-9.4,4.2,1.2,.6).fill(face.accent);
      for(let i=-2;i<=2;i++)strand([hx(i*2.4),Y-6.4,hx(i*1.8),Y-8.4,hx(i*.7),Y-10]);
      break;
    case 'bob':case 'long':case 'waves':{
      const drop=style==='bob'?8.4:style==='long'?13:10.5,wv=style==='waves'?1:0;
      for(const s of [-1,1]){
        // The far curtain narrows as the head turns away.
        const k=s===far?1-.35*turn:1;
        blob(g,[hx(s*-.6),Y-11.4,hx(s*8.4),Y-9.6,X+s*9.3,Y-1,X+s*(9+wv*1.4),Y+drop*.6,X+s*8.4,Y+drop,X+s*(8.4-2*k),Y+drop-.6,X+s*(9-2.4*k-wv*.5),Y+2,hx(s*(6.8-f*s*.2)),Y-3.4,hx(s*2),Y-7]).fill(s===far?dark(hair,.08):hair);
        strand([hx(s*2),Y-9.4,X+s*8,Y-7,X+s*8.2,Y+drop*.5]);
      }
      break;
    }
    case 'locs':
      blob(g,[hx(-8.6),Y+1,hx(-8),Y-9,hx(0),Y-12.4,hx(8),Y-9,hx(8.6),Y+1,hx(6.4),Y-4.6,hx(0),Y-7.4,hx(-6.4),Y-4.6]).fill(hair);
      for(let i=-3;i<=3;i++)strand([hx(i*1.9),Y-7,hx(i*1.7),Y-9,hx(i*1.1),Y-10.8],hairD,.7,.5);
      for(const s of [-1,1])if(s===near||turn<.5)for(let i=0;i<2;i++)g.roundRect(X+s*(6.5+i*1.35)-.9,Y-4.5,1.9,13+i*1.6,.9).fill(i?hair:hairD);
      break;
    case 'scarf':{
      const c=scarf(face);
      // The fabric frames the face and wraps under the chin.
      blob(g,[ox(-8.4),Y+4,ox(-5.8),Y+8,ox(0),Y+10.4,ox(5.8),Y+8,ox(8.4),Y+4,X+9.4,Y+11,X+5,Y+14.4,X-5,Y+14.4,X-9.4,Y+11]).fill(c);
      blob(g,[hx(-8.4),Y-2,hx(-7),Y-10,hx(0),Y-12.4,hx(7),Y-10,hx(8.4),Y-2,hx(6),Y-5.4,hx(0),Y-7.2,hx(-6),Y-5.4]).fill(lite(c,.07));
      strand([X-7,Y+8.4,X,Y+13,X+6.6,Y+9.4],dark(c,.4),.5,.5);strand([X-6,Y+11,X+1,Y+14,X+6,Y+11.6],dark(c,.4),.4,.4);
      break;
    }
  }
  if(retro&&!soft&&!bare)for(const s of [-1,1])if(s===near||turn<.5)blob(g,[ox(s*6.9),Y-5,ox(s*5.2),Y-4.6,ox(s*5.5),Y+3.2,ox(s*6.7),Y+3.4]).fill(hair);

  // ── Glasses ──
  if(face.glasses){
    const c=retro?0x4a3018:face.glasses===1?0x23262d:0x9a7a48,r=2.25;
    eyes.forEach((ex,i)=>{
      const w=r*(i===(far>0?1:0)?1-.2*turn:1);
      if(face.glasses===1||retro)g.roundRect(ex-w,ey-1.75,w*2,3.6,1.1).fill({color:0xffffff,alpha:.09}).stroke({color:c,width:.6});
      else g.ellipse(ex,ey+.1,w,2.1).fill({color:0xffffff,alpha:.09}).stroke({color:c,width:.45});
    });
    g.moveTo(eyes[0]+r*.9,ey-.4).quadraticCurveTo((eyes[0]+eyes[1])/2,ey-.9,eyes[1]-r*.9,ey-.4).stroke({color:c,width:.5});
    if(!covered)g.moveTo(eyes[near<0?0:1]+near*r,ey-.4).lineTo(X+near*((longHair?6.2:6.8)-turn),ey+.2).stroke({color:c,width:.5});
  }
}
