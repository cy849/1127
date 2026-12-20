import { WORLD, direction, random } from './world.js';

const VERT=`
attribute vec3 aPosition, aColor;
attribute float aMaterial;
uniform mat4 uView;
uniform vec4 uLens;
varying vec3 vPos, vColor;
varying float vMaterial;
void main(){
  vec4 q=uView*vec4(aPosition,1.0);
  gl_Position=vec4(q.x*uLens.x,q.y*uLens.y,q.z*uLens.z+uLens.w,-q.z);
  vPos=aPosition;vColor=aColor;vMaterial=aMaterial;
}`;
const FRAG=`
precision mediump float;
varying vec3 vPos, vColor;
varying float vMaterial;
uniform vec3 uEye;
uniform vec2 uSize;
uniform vec3 uZone;
float noise(vec2 p){return fract(sin(dot(mod(p,289.0),vec2(12.9898,78.233)))*4375.5453);}
void main(){
  vec3 col=vColor;
  if(vMaterial>0.5&&vMaterial<1.5){
    vec2 p=vPos.xz;
    float patch=noise(floor(p*1.3))*.045+sin(p.x*.47+p.y*.64)*.023+sin(p.y*.16)*.032;
    col+=patch;
    float road=1.0-smoothstep(1.85,2.9,abs(p.x+.37*sin(p.y*.2)));
    col=mix(col,vec3(.30,.29,.247)+patch*.7,road*.76);
    float painted=(1.0-smoothstep(.028,.048,abs(p.x)))*step(.72,fract(p.y*.26));
    col=mix(col,vec3(.56,.48,.32),painted*.62);
    float dg=abs(length(p-uZone.xy)-uZone.z);
    col=mix(col,vec3(.31,.67,.66),.68*(1.0-smoothstep(.1,.33,dg)));
  }
  if(vMaterial>1.5&&vMaterial<2.5){
    float scan=smoothstep(.76,.98,fract(vPos.y*1.18));
    gl_FragColor=vec4(col,.105+scan*.15);return;
  }
  if(vMaterial<3.5){
    float fog=1.0-exp(-length(vPos-uEye)*.016);
    col=mix(col,vec3(.50,.53,.48),fog*.88);
  }
  gl_FragColor=vec4(col,1.0);
}`;
const SKY_VERT=`attribute vec2 aPoint;varying vec2 vUV;void main(){vUV=aPoint;gl_Position=vec4(aPoint,0.,1.);}`;
const SKY_FRAG=`
precision mediump float;varying vec2 vUV;uniform vec3 uCamera;
void main(){
  float h=vUV.y+uCamera.y*1.31;
  vec3 col=mix(vec3(.55,.57,.50),vec3(.15,.22,.23),smoothstep(-.10,1.0,h));
  vec2 p=vec2(vUV.x+sin(uCamera.x)*.55,h);
  float ribbon=.5+.5*sin(p.x*6.3+h*14.5+sin(p.x*5.));
  col+=ribbon*.049*exp(-abs(h-.47)*7.);
  float glow=exp(-length(vec2((p.x+.42)*1.03,(h-.31)*1.75))*4.5);
  col+=vec3(.37,.22,.095)*glow;
  gl_FragColor=vec4(col,1.);
}`;

function shader(gl,type,source){
  const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;
}
function program(gl,vs,fs){
  const p=gl.createProgram();gl.attachShader(p,shader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;
}
const colorCache=new Map();
function rgb(hex){if(!colorCache.has(hex))colorCache.set(hex,[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));return colorCache.get(hex);}
function vertex(a,p,c,m){a.push(...p,...c,m);}
function quad(a,p,q,r,s,c,m=0){for(const v of [p,q,r,p,r,s])vertex(a,v,c,m);}
function box(a,x,y,z,w,h,d,hex,transform=null,mat=0){
  const pts=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([i,j,k])=>{
    const p=[x+i*w/2,y+j*h/2,z+k*d/2];return transform?transform(...p):p;
  });
  const c=rgb(hex);
  for(const [i,j,k,l,light] of [[0,1,2,3,.79],[5,4,7,6,.90],[4,0,3,7,.70],[1,5,6,2,.86],[3,2,6,7,1.13],[4,5,1,0,.56]])quad(a,pts[i],pts[j],pts[k],pts[l],c.map(v=>Math.min(1,v*light)),mat);
}
const kinds={ammo:'#f4be72',med:'#92e7a8',shield:'#78e0ed'};

export class Renderer{
  constructor(canvas,models){
    this.canvas=canvas;
    const gl=this.gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
    if(!gl)throw new Error('WebGL 不可用');
    const p=this.p=program(gl,VERT,FRAG);const sky=this.sky=program(gl,SKY_VERT,SKY_FRAG);
    this.a=['aPosition','aColor','aMaterial'].map(n=>gl.getAttribLocation(p,n));
    this.u=Object.fromEntries(['uView','uLens','uEye','uZone'].map(n=>[n,gl.getUniformLocation(p,n)]));
    this.skyA=gl.getAttribLocation(sky,'aPoint');this.skyU=gl.getUniformLocation(sky,'uCamera');
    this.skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const a=[],edge=WORLD/2+46;
    quad(a,[-edge,0,-edge],[-edge,0,edge],[edge,0,edge],[edge,0,-edge],rgb('#5e624a'),1);
    for(const b of models){
      if(b.y-b.h/2<.2)quad(a,[b.x-b.w*.57,.005,b.z-b.d*.58],[b.x+b.w*.76,.005,b.z-b.d*.58],[b.x+b.w*.76,.005,b.z+b.d*.72],[b.x-b.w*.57,.005,b.z+b.d*.72],rgb('#474c3b'));
      box(a,b.x,b.y,b.z,b.w,b.h,b.d,b.color);
    }
    const rng=random(605);
    for(let i=0;i<1220;i++){
      const x=(rng()-.5)*134,z=(rng()-.5)*134;
      if(Math.abs(x)<2.4||models.some(b=>b.y<2.6&&Math.abs(b.x-x)<b.w/2&&Math.abs(b.z-z)<b.d/2))continue;
      const h=.12+rng()*.39,c=rgb(i%2?'#70744d':'#82805b');
      vertex(a,[x-.07,.012,z],c,0);vertex(a,[x+.063,.012,z+.052],c,0);vertex(a,[x+.11,h,z-.024],c,0);
      vertex(a,[x,.012,z-.06],c,0);vertex(a,[x+.013,.012,z+.085],c,0);vertex(a,[x-.09,h*.75,z+.065],c,0);
    }
    this.staticBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.staticBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);this.count=a.length/7;
    this.dynamic=gl.createBuffer();this.lost=false;
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;});
  }
  bind(buf){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(let i=0;i<3;i++){gl.enableVertexAttribArray(this.a[i]);gl.vertexAttribPointer(this.a[i],i===2?1:3,gl.FLOAT,false,28,i*12);}}
  verts(a){if(!a.length)return;const gl=this.gl;this.bind(this.dynamic);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,a.length/7);}
  render(match,camera,mode,recoil){
    if(this.lost)return;
    const gl=this.gl,canvas=this.canvas,ratio=Math.min(devicePixelRatio||1,1.5,1440/Math.max(1,canvas.clientWidth));
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    const {x,y,z,yaw,pitch}=camera,eye=[x,y,z],forward=direction(yaw,pitch),right=[Math.cos(yaw),0,Math.sin(yaw)];
    const up=[-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    gl.disable(gl.DEPTH_TEST);gl.useProgram(this.sky);gl.bindBuffer(gl.ARRAY_BUFFER,this.skyBuffer);gl.enableVertexAttribArray(this.skyA);gl.vertexAttribPointer(this.skyA,2,gl.FLOAT,false,0,0);gl.uniform3f(this.skyU,yaw,pitch,0);gl.drawArrays(gl.TRIANGLES,0,3);gl.disableVertexAttribArray(this.skyA);
    gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.useProgram(this.p);
    const f=w/h<.82?1.08:1.35;
    gl.uniform4f(this.u.uLens,f/(w/h),f,-1.0008,-.12005);
    gl.uniformMatrix4fv(this.u.uView,false,[right[0],up[0],-forward[0],0,right[1],up[1],-forward[1],0,right[2],up[2],-forward[2],0,-dot(right,eye),-dot(up,eye),dot(forward,eye),1]);
    gl.uniform3f(this.u.uEye,x,y,z);const zone=match.zone;gl.uniform3f(this.u.uZone,zone.x,zone.z,zone.r);
    this.bind(this.staticBuffer);gl.drawArrays(gl.TRIANGLES,0,this.count);
    const a=[];const tm=match.elapsed;
    for(const s of match.pickups){
      if(!s.active)continue;const c=kinds[s.kind],by=.29+Math.sin(tm*2+s.x)*.065;
      box(a,s.x,.125,s.z,.78,.24,.58,'#282f2b');box(a,s.x,by,s.z,.62,.31,.44,'#4c554a');
      box(a,s.x,by+.03,s.z,.64,.078,.46,c);box(a,s.x,by+.54,s.z,.047,.40,.047,c);
    }
    for(const e of match.enemies){
      if(e.hp<=0)continue;
      const c=Math.cos(e.angle),s=Math.sin(e.angle),col=e.hit?'#e2a56f':'#353e3b';
      const transform=(x,y,z)=>[e.x+x*c+z*s,e.y+y,e.z-x*s+z*c];
      const b=(...args)=>box(a,...args,transform);
      b(0,0,0,.9,.54,.67,col);b(0,.29,0,.56,.17,.5,'#6a6d5f');b(0,0,-.35,.4,.15,.07,'#ff865e');
      for(const k of [-1,1]){b(k*.52,.04,0,.36,.14,.23,'#74776a');b(k*.78,.05,0,.31,.25,.46,col);b(k*.78,-.09,0,.22,.07,.31,'#eab56a');b(k*.78,.18,0,.60,.023,.085,'#8b9080');}
    }
    for(const fx of match.effects){
      const d=.026,p=fx.from,q=fx.to,c=rgb(fx.color);
      quad(a,[p[0]-d,p[1],p[2]],[p[0]+d,p[1],p[2]],[q[0]+d,q[1],q[2]],[q[0]-d,q[1],q[2]],c,4);
      quad(a,[p[0],p[1]-d,p[2]],[p[0],p[1]+d,p[2]],[q[0],q[1]+d,q[2]],[q[0],q[1]-d,q[2]],c,4);
    }
    this.verts(a);
    const ring=[];
    for(let i=0;i<84;i++){
      const t=i*Math.PI/42,u=(i+1)*Math.PI/42;
      const p=[zone.x+Math.cos(t)*zone.r,0,zone.z+Math.sin(t)*zone.r],q=[zone.x+Math.cos(u)*zone.r,0,zone.z+Math.sin(u)*zone.r];
      quad(ring,p,q,[q[0],7,q[2]],[p[0],7,p[2]],rgb('#68c0bd'),2);
    }
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);this.verts(ring);gl.depthMask(true);gl.disable(gl.BLEND);
    if(mode==='playing'||mode==='paused'){
      const gear=[],shift=Math.sin(match.walk)*.029*match.stride,drop=match.reload>0?Math.sin(Math.PI*match.reload/1.12)*.23:0;
      const t=(x,y,z)=>{
        const a=x+(w/h<.82?.19:.31)+shift,b=y-.315+Math.cos(match.walk*2)*.014*match.stride+recoil*.085-drop,c=z+.64-recoil*.14;
        return eye.map((n,i)=>n+right[i]*a+up[i]*b+forward[i]*c);
      };
      const b=(...args)=>box(gear,...args,t,4);
      b(0,0,0,.24,.24,.41,'#333c39');b(0,.10,.045,.20,.09,.27,'#697064');
      b(0,.006,.26,.16,.15,.22,'#485554');b(0,.004,.335,.20,.18,.095,'#252d2c');
      b(0,.105,.19,.065,.021,.30,'#add2ad');b(0,.15,-.02,.08,.048,.055,'#c8ad70');
      b(-.067,-.135,.07,.09,.13,.14,'#9d805f');b(.115,-.14,-.095,.15,.17,.23,'#51594a');
      if(recoil>.65)b(0,.01,.44,.11,.095,.13,'#ffd98c');
      gl.clear(gl.DEPTH_BUFFER_BIT);this.verts(gear);
    }
    for(const i of this.a)gl.disableVertexAttribArray(i);
  }
}
