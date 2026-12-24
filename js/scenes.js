// 100 animated backgrounds. Each entry picks a scene (drawn by the graphics chip), four colours and four numbers.
// In a scene: u = 0..1 across the picture (y up), p = centred, measured in picture heights, T = seconds,
// K = 0..1 when a right note was just played, A = width / height.
export const COMMON = `precision highp float;
uniform vec2 R;uniform float T,K,A,Dim;uniform vec3 c0,c1,c2,c3;uniform vec4 P;
float h1(float n){vec3 p=fract(vec3(n+1.7)*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h22(vec2 p){float n=h2(p);return vec2(n,h2(p+n*7.3+1.7));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s/.94;}
mat2 rt(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
float glow(float d,float r){return r*r/(d*d+r*r);}
float stars(vec2 p,float s,float den){vec2 g=p*s,i=floor(g),f=fract(g)-.5;vec2 r=h22(i);if(r.x>den)return 0.;vec2 o=(h22(i+9.1)-.5)*.7;float d=length(f-o);return ss(.09*r.y+.03,0.,d)*(.55+.45*sin(T*(1.+3.*r.y)+r.x*60.));}
float drops(vec2 p,float s,float v,float sway,float r){float a=0.;for(int k=0;k<3;k++){float fk=float(k),q=s*(1.+fk*.55);vec2 g=p*q+vec2(sin(T*.5+p.y*2.+fk*2.)*sway,T*v*(1.+fk*.12)+fk*7.);vec2 i=floor(g),f=fract(g)-.5;vec2 o=(h22(i+fk*13.)-.5)*.6;float z=h2(i+fk*3.7);a+=ss(r*(.35+.65*z),r*.1,length(f-o))*(1.-fk*.22)*step(.3,z);}return a;}
float hill(float x,float s,float h,float k){return h+k*(fbm(vec2(x*s,s*3.7))-.5);}
float pine(vec2 q,float h){float y=q.y/h;if(y<0.||y>1.)return 0.;float w=(1.-y)*.3*h*(.62+.38*fract(-y*5.+.02));return ss(.004,-.004,abs(q.x)-max(w,.012*h*step(y,.12)));}
float pines(vec2 p,float base,float s,float h,float sd){float a=0.;float g=p.x*s;for(int k=-1;k<=1;k++){float i=floor(g)+float(k),r=h1(i+sd);float x=(i+.5+(r-.5)*.6)/s;a=max(a,pine(vec2(p.x-x,p.y-base+.02),h*(.6+.6*h1(i*1.7+sd))));}return a;}
vec3 sky(float y){return mix(c1,c0,ss(-.05,.95,y));}
float moon(vec2 p,vec2 c,float r){return ss(r,r-.006,length(p-c));}
`;

export const SCENES = {
  snow: `float hz=.16;vec3 c=sky(u.y);c+=stars(p,16.,.22)*.7*ss(.35,.8,u.y);
vec2 m=vec2(.32*A,.27);float md=length(p-m);c+=c3*(glow(md,.07)*.45)*P.y;c=mix(c,mix(c3,vec3(1),.5)*(.86+.14*fbm(p*18.)),moon(p,m,.075)*P.y);
float a=hill(p.x+4.,1.1,.2,.22);c=mix(c,mix(c1,c2,.35),ss(.003,-.003,u.y-a));
float b=hill(p.x+9.,.9,.12,.14);float t=pines(vec2(p.x,u.y),b,9.,.17,3.)*P.x;c=mix(c,mix(c1,c2,.65),max(t,ss(.003,-.003,u.y-b)));
float d=hill(p.x+2.,.7,.035,.09);t=pines(vec2(p.x+.3,u.y),d,4.5,.3,8.)*P.x;c=mix(c,c2,t);c=mix(c,mix(c3,c1,.45),ss(.004,-.004,u.y-d));
float f=drops(p,7.,.55*P.w,.35,.13)+drops(p*rt(.1)+3.,3.4,.42*P.w,.5,.1)*.8;return c+c3*min(f,1.)*P.z;`,
  xmas: `vec3 c=sky(u.y)+stars(p,15.,.2)*.6;float n=P.x;float g=hill(p.x+1.,.8,.05,.07);
vec3 far=mix(c1,c2,.55);c=mix(c,far,pines(vec2(p.x+2.,u.y),.09,7.,.2,1.));
for(int k=0;k<5;k++){float fk=float(k);if(fk>=n)break;float x=n<1.5?A*.27:(fk/(n-1.)-.5)*A*.82,h=n<1.5?.72:.36+.24*h1(fk+3.);vec2 q=vec2(p.x-x,u.y-.045);float t=pine(q,h);vec3 tc=c2*(.55+.8*ns(q*30.)*(.4+q.y/h));c=mix(c,tc,t);
vec2 lg=q*26./(.6+h),li=floor(lg);float r=h2(li+fk*9.);vec2 lf=fract(lg)-.5;float on=.5+.5*sin(T*(1.5+2.*r)+r*40.);vec3 lc=r<.33?c3:r<.66?vec3(1.,.25,.2):vec3(.35,.75,1.);
if(t>.5&&r>.35)c+=lc*(glow(length(lf),.13)*on*1.2);float st=length(q-vec2(0,h+.012));c+=vec3(1.,.82,.35)*(glow(st,.018)*1.1+glow(st,.06)*.35*(.8+.2*sin(T*2.)));}
c=mix(c,mix(vec3(.93,.96,1.),c1,.42),ss(.004,-.004,u.y-g));
if(P.y>.5){for(int k=0;k<2;k++){float fk=float(k),yy=.95-fk*.07-.05*sin((u.x*2.+fk*.5)*3.14159*2.)*.6,s=u.x*A*11.+fk*.5;float id=floor(s);vec2 q=vec2((fract(s)-.5)/11.,u.y-yy);c=mix(c,c2*.3,ss(.003,.0,abs(q.y-.012)));float r=h1(id+fk*31.);vec3 lc=r<.25?vec3(1.,.3,.25):r<.5?vec3(.3,1.,.45):r<.75?vec3(1.,.8,.3):vec3(.35,.6,1.);c+=lc*(glow(length(q),.011)*1.4+glow(length(q),.04)*.3)*ss(.5,.2,abs(fract(s)-.5))*(.55+.45*sin(T*2.+r*30.));}}
return c+vec3(.95,.98,1.)*min(1.,drops(p,6.,.5,.4,.12)+drops(p+5.,3.,.36,.5,.09))*P.z;`,
  aurora: `vec3 c=sky(u.y)+stars(p,18.,.3)*.8;float e=0.;vec3 a=vec3(0);for(int k=0;k<3;k++){float fk=float(k);float x=p.x*(1.2+fk*.4)+fk*3.+T*.03*(1.+fk);float y=.42+.13*fk+.16*(fbm(vec2(x,T*.05+fk))-.5)*2.;float d=u.y-y;float cur=ss(-.012,.02,d)*exp(-max(d,0.)*(5.-fk))*(.45+.75*ns(vec2(x*16.+sin(T*.2)*2.,T*.35)));a+=mix(c2,c3,clamp(d*3.+fk*.25,0.,1.))*cur*(.85-.18*fk);}c+=a*(P.y+.35*K);
float m=hill(p.x+3.,1.6,.2*P.x,.3);vec3 r=mix(c1,vec3(0),.72);c=mix(c,r,ss(.003,-.003,u.y-m));if(P.z>.5){float b=hill(p.x+7.,.8,.07,.08);c=mix(c,r*.45,max(pines(vec2(p.x,u.y),b,8.,.17,5.),ss(.003,-.003,u.y-b)));}return c;`,
  nebula: `vec2 q=p*P.x*rt(.4)+vec2(T*.012,P.y);float a=fbm(q*2.+fbm(q*3.+T*.02)*1.6),b=fbm(q*3.4-a*1.4+5.);vec3 c=mix(c0,c1,ss(.25,.75,a));c=mix(c,c2,ss(.45,.95,b)*.8);c+=c3*pow(ss(.35,1.,a*b*1.9),2.)*.9;c*=.35+.9*ss(.2,.8,fbm(q*1.3+9.));
c+=stars(p,22.,.4)*.8+stars(p+3.,10.,.16)*1.2;if(P.z>.5){vec2 g=(p-vec2(.08*A,.05))*rt(.5);g.y*=2.3;float r=length(g),th=atan(g.y,g.x);float s=.5+.5*cos(th*2.-log(r+.02)*5.+T*.12);c+=mix(c3,c2,ss(0.,.45,r))*(exp(-r*7.)*(.35+1.1*s)+glow(r,.045)*.9);}return c;`,
  planet: `vec3 c=mix(c1,c0,ss(.1,1.1,length(p-vec2(.2*A,.1))*1.1))*.8+stars(p,20.,.35)+stars(p+2.,9.,.12);vec2 m=vec2(P.x*A,P.y);float r=P.z;vec2 q=p-m;float d=length(q);vec3 L=normalize(vec3(-.6,.5,.55));
float rg=0.;vec2 e=q*rt(-.35);e.y*=4.2;float ed=length(e)/r;if(P.w>.5)rg=ss(1.35,1.4,ed)*ss(2.25,2.15,ed)*(.45+.55*ns(vec2(ed*34.,1.)));
if(d<r){vec3 n=vec3(q/r,sqrt(max(0.,1.-d*d/r/r)));vec2 s=vec2(n.x+T*.02,n.y*1.6+n.x*.25);float b=fbm(vec2(s.x*1.2,s.y*5.)+fbm(s*4.)*.7);vec3 pc=mix(c2,c3,b);c=pc*(.08+1.05*max(0.,dot(n,L)));}c+=c3*.35*exp(-max(d-r,0.)*26.)*step(r,d)*ss(-.8,.6,dot(q/d,L.xy));
if(rg>0.&&(d>r||e.y<0.))c=mix(c,mix(c3,c2,.35)*1.05,rg*.8);vec2 mm=m+vec2(cos(T*.05+1.),sin(T*.05+1.)*.35)*r*2.6;float md=length(p-mm);c=mix(c,c3*(.35+.65*ss(-.03,.03,dot(p-mm,L.xy))),ss(.032,.029,md));return c;`,
  warp: `vec3 c=c0*.5;float a=atan(p.y,p.x),r=length(p)+.0001;for(int k=0;k<4;k++){float fk=float(k),n=40.+fk*18.;float i=floor(a/6.28318*n);float s=h1(i+fk*77.);float z=fract(s*9.+T*(.12+.22*s)*P.x*(1.+K*.6));float rr=z*z*1.3;float w=abs(fract(a/6.28318*n)-.5);float l=ss(rr+.02+.16*z*P.y,rr,r)*ss(rr-.03-.18*z*P.y,rr,r)*ss(.5,.1,w/(.15+r));vec3 col=s<.4?c1:s<.75?c2:c3;c+=col*l*z*1.7;}return c+mix(c2,c3,.5)*glow(r,.07)*.55*P.z;`,
  sea: `float hz=.42;vec2 s=vec2(P.x*A,P.y);vec3 c;float sd=length(vec2(p.x-s.x,u.y-s.y));if(u.y>hz){float y=(u.y-hz)/(1.-hz);c=mix(c1,c0,ss(0.,.95,y));float cl=fbm(vec2(p.x*1.4+T*.012,y*5.));c=mix(c,mix(c2,c1,.4),ss(.5,.85,cl)*.55*(1.-y*.6));c+=stars(p,18.,.25)*P.w*ss(.3,.9,y);c+=c3*(glow(sd,.09)*.55+glow(sd,.3)*.22);c=mix(c,mix(c3,vec3(1),.45),ss(P.z,P.z-.006,sd));}
else{float y=(hz-u.y)/hz;vec2 w=vec2(p.x/(y+.16)*.6,1./(y+.12)*2.);float n=fbm(w*vec2(1.6,2.4)+vec2(T*.12,T*.32))+.35*ns(w*vec2(7.,9.)+vec2(-T*.4,T*.8));c=mix(mix(c1,c2,.35),c0*.55,ss(0.,.85,y));c+=c2*(n-.65)*.3;float gl=ss(.13+.4*y,0.,abs(p.x-s.x+(n-.6)*.22*(y+.15)));c+=c3*gl*ss(.55,1.05,n)*1.1*(1.-.55*y);}return c;`,
  deep: `vec3 c=mix(c1,c0,ss(-.1,1.,1.-u.y));float ray=0.;for(int k=0;k<4;k++){float fk=float(k);float x=p.x+(u.y-1.)*(.35-.12*fk)+(fk-1.5)*.42*A*.6;ray+=ss(.16,0.,abs(x+.05*sin(T*.2+fk*2.)))*(.3+.35*sin(T*.35+fk*1.7));}c+=c2*max(ray,0.)*ss(.05,1.,u.y)*.42;c+=c2*pow(fbm(vec2(p.x*5.+T*.1,u.y*9.-T*.12)),3.)*ss(.55,1.,u.y)*.9;
for(int k=0;k<9;k++){float fk=float(k),r=h1(fk+P.w);vec2 q=vec2(p.x-(fract(r*7.+T*(.012+.02*r)*(r>.5?1.:-1.))-.5)*(A+.3),u.y-(.28+.6*h1(fk*3.1+P.w))-.02*sin(T*.7+fk));q.x*=r>.5?-1.:1.;float s=.022+.026*h1(fk*5.);q/=s;float b=length(vec2(q.x*.55,q.y*(1.15+.25*q.x)))-.6;vec2 tl=q-vec2(1.35,0.);float tt=max(abs(tl.y)-(tl.x+.42)*.75,abs(tl.x)-.4+.12*sin(T*7.+fk));float f=ss(.09,-.02,min(b,tt))*P.x;c=mix(c,mix(c2,c3,h1(fk*9.))*(.55+.45*ss(-.5,.6,q.y)),f*.85);}
vec2 bg=vec2(p.x+.012*sin(T*2.+u.y*20.),u.y-T*.07)*7.;vec2 bi=floor(bg);float br=h2(bi);float bd=length(fract(bg)-.5-(h22(bi)-.5)*.6);if(br>.72)c+=c3*(ss(.02,.0,abs(bd-.1*br))*.55+ss(.1*br,0.,bd)*.1)*P.y;
for(int k=0;k<14;k++){float fk=float(k),x=(h1(fk*2.3+P.w)-.5)*A,h=.12+.24*h1(fk*4.)*P.z;float sw=.03*sin(T*.9+fk+u.y*9.)*u.y/h;float w=.012*(1.-u.y/h);if(u.y<h)c=mix(c,mix(c1,c2,.2+.4*h1(fk))*.55,ss(w,w-.005,abs(p.x-x-sw))*step(.01,P.z));}
float g=hill(p.x,1.3,.03,.07);return mix(c,mix(c1,c3,.22)*.6,ss(.006,-.006,u.y-g));`,
  rain: `vec3 c=sky(u.y);for(int k=0;k<3;k++){float fk=float(k);vec2 g=p*(2.2+fk*1.3)+fk*4.;vec2 i=floor(g),r=h22(i+fk);float d=length(fract(g)-.5-(r-.5)*.5);float s=.12+.2*r.x;c+=mix(c2,c3,r.y)*ss(s,s-.05,d)*(.10+.1*r.x)*ss(.95,.2,u.y)*P.x;}
float a=0.;for(int k=0;k<4;k++){float fk=float(k);vec2 q=p*rt(.12*P.w);q*=vec2(26.+fk*16.,2.+fk*.7);q.y+=T*(4.4+fk)*P.y;vec2 i=floor(q);float r=h2(i+fk*5.);vec2 f=fract(q);a+=step(.62,r)*ss(.12,0.,abs(f.x-.5))*ss(0.,.5,f.y)*ss(1.,.6,f.y)*(.42-.07*fk);}c+=mix(c3,vec3(1),.4)*a*.62;
if(P.z>.5){float tt=T*.35,id=floor(tt),f=fract(tt);if(h1(id)>.45){float fl=exp(-f*9.)*(.6+.4*sin(f*90.));float x=(h1(id+.7)-.5)*A*.8;float bx=x;bx+=(ns(vec2(u.y*7.,id))-.5)*.32+(ns(vec2(u.y*24.,id))-.5)*.08;float b=glow(abs(p.x-bx),.004)*step(.12,u.y);c+=c3*fl*(.28+b*1.6+glow(abs(p.x-bx),.03)*.5);}}
float h=.1+.16*h1(floor(p.x*7.)+2.);c=mix(c,c0*.35,ss(.002,-.002,u.y-h)*P.x);float w=step(.62,h2(floor(p*vec2(42.,34.))))*ss(.0,-.01,u.y-h+.012)*step(.3,fract(p.x*42.))*step(.35,fract(p.y*34.));return c+mix(c3,c2,.4)*w*.34*P.x;`,
  fire: `vec2 q=vec2(p.x*P.x,u.y*1.05);float n=fbm(vec2(q.x*2.4,q.y*2.-T*.9))+.5*fbm(vec2(q.x*6.,q.y*4.6-T*1.9));float f=n*1.25-q.y*P.y-.06+.14*K;vec3 c=mix(c0*.35,c0,ss(1.,0.,u.y));c=mix(c,c1,ss(0.,.28,f));c=mix(c,c2,ss(.2,.52,f));c=mix(c,c3,ss(.46,.86,f));
for(int k=0;k<2;k++){float fk=float(k);vec2 g=vec2(p.x+.05*sin(T+u.y*8.+fk),u.y-T*(.13+.07*fk))*(9.+5.*fk);vec2 i=floor(g);float r=h2(i+fk*4.);float d=length(fract(g)-.5-(h22(i)-.5)*.6);if(r>.7)c+=c3*glow(d,.03)*1.1*(.5+.5*sin(T*6.+r*50.))*ss(1.,.35,u.y);}return c;`,
  lava: `vec2 q=p*P.x+vec2(T*.02,-T*.05);q+=.25*vec2(fbm(q*1.5+T*.04),fbm(q*1.5+7.));vec2 i=floor(q),f=fract(q);float d1=9.,d2=9.;float id=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=h22(i+g);o=.5+.42*sin(T*.18+6.28*o);float d=length(g+o-f);if(d<d1){d2=d1;d1=d;id=h2(i+g);}else if(d<d2)d2=d;}
float e=d2-d1;float cr=fbm(q*7.);vec3 rock=c0*(.35+.8*cr)*(.6+.7*id);float w=.10+.09*sin(T*.5+id*6.)+.06*K;vec3 hot=mix(c1,c2,ss(w*1.5,0.,e));hot=mix(hot,c3,ss(w*.55,0.,e));vec3 c=mix(hot*(.85+.3*fbm(q*4.-T*.2)),rock,ss(w*.6,w*1.7,e+cr*.05));c+=c1*exp(-e*7.)*.42;return c*(.75+.35*ss(1.,0.,u.y));`,
  clouds: `vec3 c=mix(c1,c0,ss(0.,1.,u.y));vec2 s=vec2(P.x*A,P.y);float d=length(p-s);c+=c3*(glow(d,.08)*.6+glow(d,.35)*.25);c=mix(c,mix(c3,vec3(1),.5),ss(.06,.054,d)*P.z);c+=stars(p,17.,.28)*P.w*ss(.4,.9,u.y);for(int k=0;k<3;k++){float fk=float(k);float y=.62-.24*fk;vec2 q=vec2(p.x*(1.1+.25*fk)+T*(.012+.01*fk)+fk*5.,(u.y-y)*(2.6-.3*fk));float n=fbm(q*2.1+fbm(q*2.6)*.4);float a=ss(.42,.78,n+.2-abs(q.y)*.32);float li=fbm(q*2.1+vec2(.1,.14));c=mix(c,mix(mix(c2,c0,.25),mix(c2,vec3(1),.34),ss(-.08,.14,n-li+.03)),a*.82);}return c;`,
  dunes: `vec3 c=sky(u.y);vec2 s=vec2(P.x*A,P.y);float d=length(vec2(p.x-s.x,u.y-s.y));c+=stars(p,17.,.3)*P.w*ss(.45,.9,u.y);c+=c3*(glow(d,.1)*.5+glow(d,.36)*.24);c=mix(c,mix(c3,vec3(1),.35),ss(P.z,P.z-.005,d));for(int k=0;k<5;k++){float fk=float(k);float y=.46-.095*fk+.07*sin(p.x*(1.5+.35*fk)+fk*2.3)+.035*sin(p.x*3.7+fk*5.);float e=u.y-y;float lit=.55+.45*sin(p.x*(1.5+.35*fk)+fk*2.3+1.1);vec3 dc=mix(mix(c1,c2,.3+.17*fk),c2*.42,fk*.17)*(.6+.5*lit);dc+=c3*.16*exp(e*22.)*lit;dc*=.94+.08*sin((u.y*130.+sin(p.x*9.+fk)*4.));c=mix(c,dc,ss(.003,-.003,e));}return c;`,
  grid: `float hz=.44;vec3 c;if(u.y>hz){float y=(u.y-hz)/(1.-hz);c=mix(c1,c0,ss(0.,.8,y))+stars(p,17.,.3)*.8;vec2 s=vec2(p.x-P.x*A,u.y-.63);float d=length(s);float m=ss(.2,.195,d)*step(0.,sin((u.y-.5)*110.)+.9-(.78-u.y)*5.+1.);c+=c2*glow(max(d-.17,0.),.09)*.35;c=mix(c,mix(c2,c3,ss(.45,.83,u.y)),m*P.y);float h=hz+.16*P.z*ns(vec2(p.x*5.+4.,1.))*ss(.02,.45,abs(p.x-P.x*A));c=mix(c,c0*.5,ss(.002,-.002,u.y-h));c+=c2*ss(.004,0.,abs(u.y-h))*P.z;}
else{float z=hz-u.y;vec2 q=vec2(p.x/z*.28,.1/z+T*.45*P.w);vec2 f=abs(fract(q)-.5);vec2 w=vec2(.02+.0035/z,.02+.004/z);float l=max(ss(w.x*1.8,0.,.5-f.x),ss(w.y*1.8,0.,.5-f.y));c=mix(c0*.45,c1*.35,ss(.4,0.,z));c+=mix(c2,c3,.25)*l*(ss(0.,.09,z)*.75+.12+.4*K);c+=c2*exp(-z*26.)*.7;}return c;`,
  code: `float n=P.x;vec2 g=vec2(p.x*n,u.y*n*.62);vec2 i=floor(g),f=fract(g);float r=h1(i.x+P.y);float sp=2.5+6.*r;float hd=fract(r*13.+T*sp/(n*1.3))*n*1.3*.62;float d=(n*.62-i.y)-hd;d=mod(-d,n*1.3*.62);float tr=exp(-d*(.09+.18*r));vec2 s=floor(f*vec2(4.,5.));float ch=step(.48,h2(s+i*7.+floor(T*(1.+3.*r)+r*9.)*3.))*step(.5,s.x)*step(.5,s.y);vec3 c=c0*(.7+.4*u.y);c+=mix(c1,c2,tr)*ch*tr;c+=c3*ch*ss(1.3,0.,d)*1.1;vec2 g2=vec2(p.x*n*2.1,u.y*n*1.3);float r2=h1(floor(g2.x)+40.);c+=c1*.16*step(.55,h2(floor(g2*vec2(3.,4.))+floor(T*2.)))*exp(-3.*fract(u.y+r2+T*.09*(1.+r2)));return c;`,
  silk: `vec2 q=p*P.x*rt(P.y);float a=0.;vec3 c=c0;for(int k=0;k<5;k++){float fk=float(k);float y=q.y+.28*sin(q.x*(1.1+fk*.28)+T*(.11+.03*fk)+fk*1.7)+.12*sin(q.x*2.7-T*.17+fk*2.9)-.34+fk*.17;float s=ss(-.02,.42,y)*ss(.62,.0,y);float hl=exp(-abs(y-.03)*26.);vec3 col=mix(c1,c2,fk*.25);c=mix(c,col*(.35+.8*s),ss(-.012,.012,y)*.72);c+=c3*hl*(.3+.25*K)*P.z;}return c;`,
  bokeh: `vec3 c=mix(c1,c0,ss(0.,1.2,length(p-vec2(-.2*A,-.3))));for(int k=0;k<4;k++){float fk=float(k),s=1.5+fk*.95;vec2 g=(p+vec2(T*.012*(fk-1.4),-T*.018*(1.+fk*.4)*P.y))*s+fk*5.3;vec2 i=floor(g),r=h22(i+fk*3.);float rd=(.17+.2*r.x)*P.x;float d=length(fract(g)-.5-(r-.5)*.4);float a=ss(rd,rd-.03-.05*fk*P.z,d)*(.35+.65*ss(rd*.4,rd,d));vec3 col=r.y<.4?c2:r.y<.8?c3:mix(c2,c3,.5);c+=col*a*(.12+.16*r.x)*(.7+.3*sin(T*(.4+r.y)+r.x*20.));}return c;`,
  petals: `vec3 c=sky(u.y);vec2 s=vec2(-.28*A,.24);c+=c3*(glow(length(p-s),.3)*.28);for(int k=0;k<3;k++){float fk=float(k);float y=hill(p.x+fk*4.,.8+.3*fk,.26-.09*fk,.2);c=mix(c,mix(c1,c2,.22+.2*fk)*(.85-.16*fk),ss(.004,-.004,u.y-y));}
for(int k=0;k<4;k++){float fk=float(k),sc=3.+fk*1.6;vec2 g=p*sc+vec2(T*.16*P.x+.35*sin(T*.5+p.y*2.4+fk),T*(.34+.07*fk));vec2 i=floor(g),r=h22(i+fk*11.);if(r.x<.62){vec2 f=(fract(g)-.5-(r-.5)*.45)*rt(T*(1.2*r.y-.6)*1.6+r.x*30.);f.x*=1.2+.9*sin(T*(1.+r.y)+r.x*20.)*.5;float z=.1+.07*r.y;float leaf=P.y<.5?length(f*vec2(1.,1.75))-z:P.y<1.5?max(length(f-vec2(0.,z*.8))-z*1.35,length(f+vec2(0.,z*.8))-z*1.35):length(f)-z*(.65+.35*cos(atan(f.y,f.x)*5.));vec3 col=mix(c2,c3,r.y*.9);c=mix(c,col*(.82+.3*f.x/z),ss(.02+.02*fk,-.01,leaf)*(1.-.17*fk));}}return c;`,
  spooky: `vec3 c=sky(u.y)+stars(p,16.,.18)*.5;vec2 m=vec2(P.x*A,.2);float d=length(p-m);c+=c3*(glow(d,.17)*.34);vec3 mc=mix(c3,vec3(1.,.95,.8),.35)*(.72+.38*fbm(p*9.));c=mix(c,mc,ss(.2,.194,d));float cl=fbm(vec2(p.x*1.6-T*.03,u.y*5.));c=mix(c,c1*.6,ss(.55,.85,cl)*.6);
for(int k=0;k<7;k++){float fk=float(k),r=h1(fk*3.+P.w);vec2 q=vec2(p.x-(fract(r+T*(.02+.03*r))-.5)*(A+.4),u.y-.5-.38*h1(fk*7.)-.03*sin(T*1.3+fk*2.));q/=.03+.035*h1(fk*2.2);float w=abs(q.x),fl=.45*sin(T*9.+fk*2.);float b=max(q.y-.18+w*fl*.4-.34*sin(w*3.4)*step(.1,w),-(q.y+.22-w*.18+w*fl*.4-.2*abs(sin(w*5.6))));b=max(b,w-1.15);b=min(b,length(q*vec2(1.6,1.))-.24);c=mix(c,vec3(.015,.01,.03),ss(.08,-.03,b)*P.y);}
float g=hill(p.x+5.,1.1,.13,.14);float hx=p.x+.34*A;float y0=u.y-.13;float house=max(abs(hx)-.085,abs(y0-.08)-.1);house=min(house,max(abs(hx-.06)-.03,abs(y0-.13)-.13));house=min(house,max(y0-.28+abs(hx)*1.2,-(y0-.17)));house=min(house,max(y0-.38+abs(hx-.06)*2.6,-(y0-.25)));vec3 dk=c0*.16;if(P.z>.5){c=mix(c,dk,ss(.003,-.003,house));vec2 wq=vec2(abs(hx+.018)-.036,abs(y0-.08)-.03);float wn=max(abs(wq.x)-.012,abs(wq.y)-.018);c=mix(c,c2*(1.1+.3*sin(T*5.)*ns(vec2(T*3.,1.))),ss(.003,-.002,wn));}
c=mix(c,dk,ss(.004,-.004,u.y-g));for(int k=0;k<5;k++){float fk=float(k);vec2 q=vec2(p.x-(fk/4.-.5)*A*.86-.05*h1(fk),u.y-.055-.015*h1(fk*3.));float s=.05+.02*h1(fk*5.);q/=s;float pk=length(q*vec2(.8,1.))-.72;float rib=.8+.2*cos(q.x*9.);vec3 pc=mix(c2*.75,c2,.5+.5*q.y)*rib;float ey=min(max(abs(abs(q.x)-.3)-.16+(q.y-.05)*.45,abs(q.y-.14)-.13),max(abs(q.x)-.46+max(0.,-q.y-.12)*.6,abs(q.y+.24+.07*sin(q.x*17.))-.075));pc=mix(pc,vec3(1.,.86,.36)*(.95+.2*sin(T*6.+fk*3.)),ss(.03,-.03,ey));c=mix(c,pc,ss(.03,-.02,pk));c=mix(c,vec3(.16,.25,.08),ss(.03,-.02,max(abs(q.x-.05)-.08,abs(q.y-.78)-.17)));c+=c2*glow(length(q),1.1)*.045;}
return c+c1*fbm(vec2(p.x*2.+T*.06,u.y*6.))*ss(.3,0.,u.y)*.35;`,
  firework: `vec3 c=sky(u.y)+stars(p,18.,.2)*.35;for(int k=0;k<6;k++){float fk=float(k);float t=T*.42+fk*.37,id=floor(t),f=fract(t);vec2 o=vec2((h1(id*3.+fk*17.)-.5)*A*.85,.02+.38*h1(id*5.+fk*9.));vec3 col=mix(h1(id+fk)<.5?c2:c3,h1(id*2.+fk)<.4?vec3(1.,.9,.7):c3,.35);if(f<.18){float y=mix(-.5,o.y,ss(0.,.18,f));c+=col*glow(length((p-vec2(o.x,y))*vec2(1.,.45)),.006);}else{float e=(f-.18)/.82,rr=.3*P.x*(1.-exp(-e*4.));vec2 q=p-o+vec2(0.,e*e*.1);float r=length(q),a=atan(q.y,q.x);float n=26.;float i=floor(a/6.28318*n);float jr=rr*(.6+.4*h1(i+id*7.+fk));float w=abs(fract(a/6.28318*n)-.5)*r*6.283/n;float s=glow(length(vec2(w,r-jr)),.0055)+.5*glow(w,.003)*ss(jr,jr*.55,r)*ss(jr*.15,jr*.6,r);c+=col*s*pow(1.-e,1.5)*1.6*(.8+.3*sin(T*24.+i))+col*glow(r,.17)*.1*(1.-e);}}
float x=p.x*8.,b=.05+.15*h1(floor(x)+4.)+.05*h1(floor(x*2.3));c=mix(c,c0*.3,ss(.002,-.002,u.y-b)*P.y);float w=step(.6,h2(floor(p*vec2(50.,40.))))*step(.4,fract(p.x*50.))*step(.4,fract(p.y*40.))*ss(0.,-.01,u.y-b+.01);return c+c3*w*.3*P.y;`,
  lantern: `vec3 c=sky(u.y)+stars(p,17.,.25)*.6;vec2 m=vec2(P.x*A,.27);float md=length(p-m);c+=c3*glow(md,.12)*.4*P.y;c=mix(c,vec3(1.,.95,.78)*(.84+.2*fbm(p*12.)),moon(p,m,.105)*P.y);float h=hill(p.x+2.,1.2,.1,.14);c=mix(c,c0*.35,ss(.004,-.004,u.y-h));
for(int k=0;k<20;k++){float fk=float(k),z=h1(fk*2.7+.3);float s=.02+.05*z*z;float y=P.z>.5?fract(h1(fk*5.1)+T*(.008+.02*z))*1.25-.12:.98-.32*h1(fk*4.4)*(.4+z);float x=((fk+h1(fk*9.3+.7))/20.-.5)*A*1.05+.02*sin(T*.5+fk*2.);vec2 q=vec2(p.x-x,u.y-y)*rt(.06*sin(T*.8+fk));if(P.z<.5)c=mix(c,c2*.35,ss(.0018,0.,abs(q.x))*step(0.,q.y));q/=s;float d=P.z>.5?max(abs(q.x)-.62-.16*q.y,abs(q.y)-.85):length(q*vec2(.86,1.12))-.82;float b=ss(.06,-.04,d);float fl=.85+.15*sin(T*3.+fk*5.);vec3 lc=mix(c2,c3,ss(.9,-.9,P.z>.5?q.y:length(q)*1.6-.9))*fl;if(P.z<.5){lc*=.78+.22*cos(q.x*11.);lc=mix(lc,c3,ss(.05,-.02,max(abs(q.x)-.36,abs(abs(q.y)-.76)-.07)));c=mix(c,c3*.9,ss(.05,0.,max(abs(q.x)-.1,abs(q.y+1.2)-.38)));}c+=c2*glow(max(d,0.),.7)*.13*(.4+z);c=mix(c,lc,b*(.5+.5*z));}return c;`,
  crystal: `vec2 q=p*P.x+T*.008;vec2 i=floor(q),f=fract(q);float d1=9.,d2=9.;vec2 id=vec2(0),v=vec2(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=h22(i+g);vec2 e=g+.5+.46*sin(o*6.28+T*.07)-f;float d=P.y>.5?abs(e.x)+abs(e.y):dot(e,e);if(d<d1){d2=d1;d1=d;id=i+g;v=e;}else if(d<d2)d2=d;}float r=h2(id),fa=dot(normalize(v+.001),vec2(cos(r*6.28),sin(r*6.28)));vec3 c=mix(c0,c1,r);c=mix(c,c2,ss(-.2,1.,fa)*.75);c+=c3*pow(max(0.,sin(r*40.+T*.5+fa*1.5)),14.)*(.55+.5*K);c+=c3*ss(.05,0.,d2-d1)*.32;return c*(.65+.5*u.y);`,
  kaleido: `vec2 q=p*rt(T*.03);float r=length(q),a=atan(q.y,q.x),n=P.x;a=abs(mod(a,6.28318/n)-3.14159/n);q=vec2(cos(a),sin(a))*r;q=q*P.y+vec2(T*.03,-T*.02);float x=fbm(q*2.),y=fbm(q*3.+x*2.);float l=abs(sin(x*9.+T*.2)),m=abs(sin(y*11.-T*.15));vec3 c=mix(c0,c1,ss(.2,.8,x));c=mix(c,c2,pow(1.-l,3.)*.85);c+=c3*pow(1.-m,7.)*(.75+.4*K);return c*ss(1.25,.1,r*.9);`,
  tunnel: `vec2 q=p+.06*vec2(sin(T*.3),cos(T*.23));float r=length(q)+.001,a=atan(q.y,q.x)/6.28318;if(P.w>.5){vec2 b=abs(q);r=max(b.x,b.y)+.001;}float z=.25/r+T*.35*P.z;float n=P.x;vec2 g=vec2(a*n+(P.y)*z,z*3.);vec2 i=floor(g),f=abs(fract(g)-.5);i.x=mod(i.x,n);float h=h2(i);float e=ss(.36,.5,max(f.x,f.y));vec3 c=mix(c0,c1,h);c=mix(c,c2,step(.7,h)*(.5+.5*sin(T*2.+h*30.)));c+=c3*e*(.4+.5*K);c*=ss(0.,.42,r)*1.15;return c+c3*glow(r,.05)*.5;`,
  city: `vec3 c=sky(u.y)+stars(p,17.,.25)*.6*P.w;vec2 m=vec2(.3*A,.3);c+=c3*glow(length(p-m),.12)*.3;c=mix(c,mix(c3,vec3(1),.4),moon(p,m,P.z));for(int k=0;k<4;k++){float fk=float(k),s=6.5-fk*1.1;float x=p.x*s+fk*7.3+T*(.004+.006*fk);float i=floor(x),r=h1(i+fk*31.);float h=(.62-.13*fk)*(.42+.58*r)*P.x+.04;float fx=fract(x);float in_=step(.03,fx)*step(fx,.97);float top=h+step(.7,r)*ss(.12,.1,abs(fx-.5))*.05;vec3 bc=mix(mix(c1,c0,.5),c0*.22,.3+fk*.23);float b=ss(.002,-.002,u.y-top)*in_;c=mix(c,bc,b);vec2 w=vec2(fx*(5.+floor(r*3.)),u.y*(36.-fk*5.));vec2 wi=floor(w),wf=fract(w);float l=step(.56,h2(wi+i*13.+fk))*step(.28,wf.x)*step(wf.x,.78)*step(.3,wf.y)*step(wf.y,.76)*ss(0.,-.012,u.y-h+.015);float tw=step(.985,h2(wi+floor(T*.4)+i))*.8;c=mix(c,mix(c2,c3,h2(wi+3.))*(.42+.16*fk),l*b*(.85-tw));}return c+c2*exp(-u.y*7.)*.22*P.y;`,
  forest: `vec3 c=mix(c1,c0,ss(0.,1.,u.y));c+=c3*glow(length(p-vec2(P.x*A,.2)),.3)*.35;for(int k=0;k<4;k++){float fk=float(k);vec3 tc=mix(mix(c1,c2,.35),c2*.22,fk/3.);float s=5.5-fk*1.15;float x=p.x*s+fk*3.7;for(int j=-1;j<=1;j++){float i=floor(x)+float(j),r=h1(i+fk*19.);float w=(.05+.05*r)*(1.+.5*pow(1.-u.y,4.));float dx=x-i-.5-(r-.5)*.6-.05*sin(u.y*4.+r*9.);c=mix(c,tc,ss(w+.01,w-.01,abs(dx))*step(P.z,.5));}
float lf=u.y-(.86+.03*fk)+.2*fbm(vec2(p.x*(4.+fk)+fk*9.,fk+T*.02));c=mix(c,tc,ss(-.02,.02,lf)*step(P.z,.5));float g=hill(p.x+fk*3.,1.5,.2-.055*fk,.1)+.018*ns(vec2(p.x*60.,fk));if(P.z>.5)c=mix(c,tc,pines(vec2(p.x+fk*.13,u.y),.2-.06*fk,7.-fk*1.3,.26+.07*fk,fk*7.+2.));c=mix(c,tc,ss(.004,-.004,u.y-g));c=mix(c,mix(c1,c3,.18),fbm(vec2(p.x*1.6+T*.02*(1.+fk),u.y*5.+fk*3.))*ss(.55,.1,u.y)*.22);}
for(int k=0;k<16;k++){float fk=float(k);vec2 o=vec2((h1(fk*3.3)-.5)*A+.09*sin(T*.4*(.5+h1(fk))+fk*4.),-.4+.62*h1(fk*6.1)+.05*sin(T*.6+fk*2.6));c+=c3*(glow(length(p-o),.007)*1.1+glow(length(p-o),.03)*.3)*(.5+.5*sin(T*(1.+h1(fk*8.))+fk*5.))*P.y;}return c;`,
  hearts: `vec3 c=mix(c1,c0,ss(-.1,1.1,length(p-vec2(0.,-.35))));for(int k=0;k<4;k++){float fk=float(k),s=2.1+fk*1.25;vec2 g=vec2(p.x+.05*sin(T*.5+p.y*3.+fk*2.),p.y-T*(.045+.012*fk))*s+fk*3.3;vec2 i=floor(g),r=h22(i+fk*7.);if(r.x<.66){vec2 q=(fract(g)-.5-(r-.5)*.35)*rt((r.y-.5)*.8);q/=(.2+.13*r.y)*(1.+.05*sin(T*3.+r.x*20.)+.12*K);float d;if(P.x<.5){q.y-=.12;q.x=abs(q.x);float a=atan(q.x,q.y+.35)/3.14159;d=length(q+vec2(0.,.35))-(1.35*sqrt(max(0.,1.-a*1.02))*(.42+.75*a)+.22*a);d=length(vec2(q.x,q.y*1.12-sqrt(q.x)*.62+.12))-.72;}else{float a=atan(q.y,q.x);d=length(q)-(.5+.28*cos(a*5.+1.57));}vec3 col=mix(c2,c3,r.y);c=mix(c,col*(.72+.35*q.y+.2),ss(.05+.05*fk,-.04,d)*(.88-.19*fk));}}return c+c3*stars(p,14.,.2)*.5;`,
  marble: `vec2 q=p*P.x+vec2(0.,T*.01);for(int k=0;k<4;k++){float fk=float(k)+1.;q+=vec2(sin(q.y*2.1*P.y+T*.09*fk+fk)*.36,cos(q.x*1.8*P.y-T*.07*fk+fk*2.)*.36)/fk*1.4;}float a=.5+.5*sin(q.x*3.+q.y*2.),b=.5+.5*sin(q.y*4.-q.x*1.5+2.);vec3 c=mix(c0,c1,a);c=mix(c,c2,b*b*.8);float v=abs(sin(q.x*5.+q.y*4.));c+=c3*pow(1.-v,P.z)*(.55+.3*K);return c;`,
  hexes: `vec2 g=p*P.x,s=vec2(1.,1.732);vec2 a=mod(g,s)-s*.5,b=mod(g-s*.5,s)-s*.5;vec2 q=dot(a,a)<dot(b,b)?a:b;vec2 id=g-q;q=abs(q);float d=max(dot(q,vec2(.5,.866)),q.x);float r=h2(floor(id*3.+.5));float w=sin(length(id)*(.55)-T*1.1+r*1.5);vec3 c=mix(c0,c1,.3+.4*r);c=mix(c,c2,ss(.45,1.,w)*.7*ss(.5,.1,d));c+=c3*ss(.44,.485,d)*(.14+.75*ss(.3,1.,w)+.5*K)*P.y;c+=c3*ss(.93,1.,sin(T*.7*(.4+r)+r*60.))*.35*ss(.48,.3,d);return c*(.7+.45*u.y);`,
  strings: `vec3 c=mix(c1*.6,c0,ss(0.,.8,abs(p.y)*1.3));for(int k=0;k<9;k++){float fk=float(k);float e=sin(u.x*3.14159);float y=(fk-4.)*.035*P.x+e*(.11*P.y*sin(p.x*(2.2+fk*.33)+T*(.7+.09*fk)+fk*.5)+.05*(.4+1.4*K)*sin(p.x*(7.+fk)-T*(2.1+.2*fk)));float d=abs(p.y-y);vec3 col=mix(c2,c3,fk/8.);c+=col*(glow(d,.0032)*.95+glow(d,.022)*.2);}return c+c3*stars(p,15.,.18)*.4;`,
  party: `vec3 c=mix(c1,c0,ss(-.1,1.1,u.y));float ry=abs(fract(atan(p.x,p.y+.62)/6.28318*20.+T*.01)-.5);c+=c1*ss(.2,.3,ry)*.13;for(int k=0;k<4;k++){float fk=float(k),s=4.5+fk*2.;vec2 g=vec2(p.x+.04*sin(T+p.y*4.+fk),p.y+T*(.11+.025*fk))*s+fk*2.7;vec2 i=floor(g),r=h22(i+fk*5.);if(r.x<.55){vec2 q=(fract(g)-.5-(r-.5)*.5)*rt(T*(2.*r.y-1.)*2.+r.x*20.);q.y*=1.+1.6*abs(sin(T*2.*(.5+r.y)+r.x*30.));float d=max(abs(q.x)-.1,abs(q.y)-.055);vec3 col=r.y<.25?c2:r.y<.5?c3:r.y<.75?vec3(.35,.8,1.):vec3(1.,.45,.6);c=mix(c,col,ss(.012,-.008,d)*(.95-.15*fk));}}
if(P.x>.5)for(int k=0;k<7;k++){float fk=float(k),z=.5+.5*h1(fk*3.);vec2 q=vec2(p.x-((fk+h1(fk*7.7))/7.-.5)*A-.02*sin(T*.6+fk),u.y-fract(h1(fk*2.9)+T*.022*(.6+z))*1.5+.22);float s=.055*z+.02;c=mix(c,vec3(.9),ss(.0016,0.,abs(q.x-.006*sin(q.y*60.+T*2.)))*step(q.y,-s*.9)*step(-s*4.5,q.y)*.5);q/=s;float d=length(q*vec2(1.12,1.-.08*q.y))-1.;vec3 col=h1(fk)<.35?c2:h1(fk)<.65?c3:mix(c2,vec3(1.,.4,.6),.6);col*=.72+.34*ss(-1.,.8,q.y-q.x*.4);col+=.55*ss(.32,.05,length(q-vec2(-.38,.42)));c=mix(c,col,ss(.03,-.02,d)*.93);}return c;`,
  meadow: `vec3 c=mix(c1,c0,ss(.1,1.,u.y));vec2 s=vec2(P.x*A,.24);float d=length(p-s);c+=c3*(glow(d,.09)*.5+glow(d,.36)*.2);c=mix(c,vec3(1.,.97,.85),ss(.06,.055,d));float cl=fbm(vec2(p.x*1.7+T*.015,u.y*4.5));c=mix(c,mix(vec3(1),c1,.2),ss(.52,.75,cl)*ss(.35,.6,u.y)*.8*P.w);if(P.z>.5){float r=length(vec2(p.x,u.y-.1));float w=(r-.62)/.1;if(w>0.&&w<1.)c=mix(c,.5+.5*cos(6.283*(w*.8+vec3(0.,.33,.67))),.4*ss(0.,.15,w)*ss(1.,.85,w));}
for(int k=0;k<3;k++){float fk=float(k);float y=hill(p.x+fk*5.+1.,.7,.3-.1*fk,.2);vec3 gc=mix(c2,c1,.4-.2*fk)*(.75+.35*ns(vec2(p.x*30.,u.y*70.+fk)));c=mix(c,gc,ss(.004,-.004,u.y-y));if(k>0){vec2 g=vec2(p.x*(20.-5.*fk),u.y*(26.-6.*fk));vec2 i=floor(g),r=h22(i+fk);vec2 q=fract(g)-.5-(r-.5)*.5;q.x+=.05*sin(T*1.5+i.x);float a=atan(q.y,q.x),l=length(q);float f=ss(.02,-.02,l-.2*(.6+.4*cos(a*5.)));if(r.x<.34*P.y&&u.y<y-.03){c=mix(c,r.y<.4?c3:r.y<.7?vec3(1.,.55,.65):vec3(1.),f);c=mix(c,vec3(1.,.8,.25),ss(.07,.05,l));}}}return c;`,
};

const S = (id, name, group, scene, colors, p) => ({ id, name, group, scene, colors: colors.split(' '), p });
export const BACKGROUNDS = [
  S('snowy-pines', 'Snowy Pines', 'Winter', 'snow', '0b1a38 35558a 0d2036 e8f1ff', [1, 1, 1, 1]),
  S('first-snow', 'First Snow', 'Winter', 'snow', '4a5f86 aebfd8 2c4160 ffffff', [1, 0, 1, .7]),
  S('blizzard', 'Blizzard', 'Winter', 'snow', '26303f 6f8199 1a2432 f4f8ff', [1, 0, 1, 2.4]),
  S('violet-snow', 'Violet Snowfall', 'Winter', 'snow', '1c1038 7a4f9e 1b1036 f6e8ff', [1, 1, 1, .9]),
  S('rose-winter', 'Rose Winter', 'Winter', 'snow', '3a2450 e59aa8 3b2444 fff3f0', [1, 1, .9, .7]),
  S('ice-aurora', 'Ice Aurora', 'Winter', 'aurora', '05122a 0e3350 5ff2d0 7fb4ff', [1, 1, 1, 0]),
  S('frozen-lake', 'Frozen Lake', 'Winter', 'crystal', '0b2440 1f5f8a 8fd2ee f2fcff', [4.2, 0, 0, 0]),
  S('christmas-tree', 'Christmas Tree', 'Holidays', 'xmas', '0a1533 2a3f72 1d5a3a ffd76a', [1, 0, 1, 0]),
  S('christmas-lights', 'Christmas Lights', 'Holidays', 'xmas', '180d28 5a2a4d 164a35 ffcf5c', [4, 1, .9, 0]),
  S('silent-night', 'Silent Night', 'Holidays', 'snow', '050b20 1c2f5c 081226 fff1c4', [1, 1, .8, .5]),
  S('santa-red', 'Red Christmas', 'Holidays', 'xmas', '3a0710 9a1f2a 14462f ffe08a', [3, 1, 1, 0]),
  S('halloween-night', 'Halloween Night', 'Holidays', 'spooky', '120822 4a1f5c ff8a1f ffb74a', [.22, 1, 1, 1]),
  S('pumpkin-patch', 'Pumpkin Patch', 'Holidays', 'spooky', '1a0f0a 8a3c12 ff7a18 ffd27a', [-.2, .7, 0, 5]),
  S('witching-hour', 'Witching Hour', 'Holidays', 'spooky', '04140e 1c5a3c f28a1c b8ff8a', [.1, 1, 1, 9]),
  S('new-year', 'New Year Fireworks', 'Holidays', 'firework', '060a20 1f2a5c ffc94a ff5f8a', [1, 1, 0, 0]),
  S('gold-fireworks', 'Golden Fireworks', 'Holidays', 'firework', '0d0808 3a1d14 ffb92e fff0b0', [1.15, 1, 0, 0]),
  S('neon-fireworks', 'Neon Fireworks', 'Holidays', 'firework', '08041c 2a1258 45f0ff ff4fd8', [1.05, 0, 0, 0]),
  S('lunar-new-year', 'Lunar New Year', 'Holidays', 'lantern', '2a0508 8f1a1a e8281f ffd15a', [.26, 1, 0, 0]),
  S('peach-blossom', 'Peach Blossom', 'Holidays', 'petals', '7a2338 f0a3a0 e8587a ffd9d6', [1, 2, 0, 0]),
  S('apricot-blossom', 'Apricot Blossom', 'Holidays', 'petals', '8a4a12 f5c25a f2a516 fff0a8', [.8, 2, 0, 0]),
  S('mid-autumn', 'Mid-Autumn Moon', 'Holidays', 'lantern', '0c1236 3a3a78 f0702a ffe08a', [.24, 1, 0, 0]),
  S('sky-lanterns', 'Sky Lanterns', 'Holidays', 'lantern', '0c0a26 45285a f27a22 ffd98a', [-.25, .6, 1, 0]),
  S('valentine', 'Valentine', 'Holidays', 'hearts', '3a0a24 a32450 ff5f86 ffc4d2', [0, 0, 0, 0]),
  S('sweet-hearts', 'Sweet Hearts', 'Holidays', 'hearts', '6a2f6a e48ab0 ff86b0 fff0f4', [0, 0, 0, 0]),
  S('birthday', 'Birthday Party', 'Holidays', 'party', '2b1a5a 7a4ac0 ffcf4a ff7a5c', [1, 0, 0, 0]),
  S('confetti', 'Confetti Rain', 'Holidays', 'party', '0c2a4a 1f6a9a ffd84a ff6a8a', [0, 0, 0, 0]),
  S('independence', 'Red and Gold', 'Holidays', 'firework', '2a0306 8a0f16 ffd23a ffef9a', [1.1, 1, 0, 0]),
  S('milky-way', 'Milky Way', 'Space', 'nebula', '05060f 1d2350 7a5fc0 ffd9b0', [.9, 0, 1, 0]),
  S('orion', 'Orion Nebula', 'Space', 'nebula', '08040f 5a1f52 e0688a ffd2a0', [1, 4, 0, 0]),
  S('emerald-nebula', 'Emerald Nebula', 'Space', 'nebula', '02100f 0d4a45 3ec79a e6ffb8', [1.1, 9, 0, 0]),
  S('blue-galaxy', 'Blue Galaxy', 'Space', 'nebula', '020a1c 123a7a 4aa8f0 eaf6ff', [.8, 14, 1, 0]),
  S('saturn', 'Ringed Planet', 'Space', 'planet', '05060f 1f2247 b98a55 f3dca8', [.12, .08, .19, 1]),
  S('ice-giant', 'Ice Giant', 'Space', 'planet', '030b18 0f3350 2f7fb8 bff0ff', [-.14, .06, .23, 1]),
  S('red-planet', 'Red Planet', 'Space', 'planet', '0c0508 3a1420 a8402a f2a878', [.18, .02, .26, 0]),
  S('violet-world', 'Violet World', 'Space', 'planet', '080418 32185a 7a3fc0 ff9ae0', [-.16, .1, .2, 1]),
  S('hyperspace', 'Hyperspace', 'Space', 'warp', '04081e 4a7aff 9ad0ff ffffff', [1, 1, 1, 0]),
  S('warp-pink', 'Pink Warp', 'Space', 'warp', '14041e ff4aa0 a86aff ffe0fa', [.8, 1.3, 1, 0]),
  S('star-drift', 'Star Drift', 'Space', 'warp', '05070e c0a87a 8aa0c0 ffffff', [.35, .15, .3, 0]),
  S('northern-lights', 'Northern Lights', 'Sky', 'aurora', '040a1c 0c2a3c 3cf08a a05aff', [1.1, 1, 0, 0]),
  S('pink-aurora', 'Pink Aurora', 'Sky', 'aurora', '0c0620 331a4e ff5fa8 7a7aff', [.9, 1, 1, 0]),
  S('gold-aurora', 'Golden Aurora', 'Sky', 'aurora', '0c0a14 3a2a28 ffc04a 4ad0a0', [1, .9, 1, 0]),
  S('morning-clouds', 'Morning Clouds', 'Sky', 'clouds', '2f78c0 9fd0f0 f4f8ff ffe6a8', [.28, .28, 1, 0]),
  S('sunset-clouds', 'Sunset Clouds', 'Sky', 'clouds', '3c2a68 f08a5a e8828a ffd27a', [-.2, -.05, 1, 0]),
  S('moonlit-clouds', 'Moonlit Clouds', 'Sky', 'clouds', '070d22 223358 5a6f9a eaf0ff', [.26, .27, 1, 1]),
  S('cotton-candy', 'Cotton Candy', 'Sky', 'clouds', '6a7ad8 f0a8d0 ffc8e4 fff0c8', [.3, .25, 0, 0]),
  S('storm', 'Thunderstorm', 'Sky', 'rain', '0a101c 2c3a52 6a7fa8 dce8ff', [0, 1.2, 1, 1]),
  S('ocean-sunset', 'Ocean Sunset', 'Water', 'sea', '3a2a5e f0835a d4607a ffd07a', [.12, .52, .085, 0]),
  S('moonlit-sea', 'Moonlit Sea', 'Water', 'sea', '060d24 22406e 3f6a9a eef4ff', [.2, .78, .06, 1]),
  S('tropical-dawn', 'Tropical Dawn', 'Water', 'sea', '1a7a9a ffc9a0 46c0c0 fff0c0', [-.18, .56, .07, 0]),
  S('crimson-tide', 'Crimson Tide', 'Water', 'sea', '1a0612 a8243a c83a3a ffb06a', [0, .5, .13, 0]),
  S('coral-reef', 'Coral Reef', 'Water', 'deep', '04304f 1a9ab0 8af0e0 ffa06a', [1, 1, 1, 1]),
  S('deep-blue', 'Deep Blue', 'Water', 'deep', '020c24 0d4a86 4aa8e8 d0f0ff', [1, 1, .6, 4]),
  S('jade-lagoon', 'Jade Lagoon', 'Water', 'deep', '03281f 158a6a 8af0b0 ffe88a', [1, 1, 1, 7]),
  S('bubbles', 'Bubbles', 'Water', 'deep', '3a1f6a 8a5ac0 ffb0f0 ffffff', [0, 1.5, 0, 2]),
  S('rainy-city', 'Rainy City', 'Water', 'rain', '0a1222 2a3f5e ff9a5a 6ac8ff', [1, 1, 0, 1]),
  S('neon-rain', 'Neon Rain', 'Water', 'rain', '0e0620 3a1a5a ff4aa8 4af0ff', [1, 1, 0, .5]),
  S('soft-rain', 'Soft Rain', 'Water', 'rain', '22363a 5f7f80 a8d0c0 eefaf0', [0, .6, 0, .4]),
  S('campfire', 'Campfire', 'Fire', 'fire', '1a0806 b8280c ff8a1a ffe88a', [1, 1.5, 0, 0]),
  S('blue-fire', 'Blue Fire', 'Fire', 'fire', '040a20 1440c0 3aa8ff e0f8ff', [1, 1.4, 0, 0]),
  S('dragon-fire', 'Emerald Fire', 'Fire', 'fire', '03140a 0c7a3a 4af07a f0ffb0', [1.1, 1.4, 0, 0]),
  S('phoenix', 'Phoenix', 'Fire', 'fire', '1c0422 b01a7a ff5a4a ffd86a', [.9, 1.25, 0, 0]),
  S('lava-flow', 'Lava Flow', 'Fire', 'lava', '2a1512 e0340a ff8a1a fff0a0', [3, 0, 0, 0]),
  S('volcano', 'Volcano Core', 'Fire', 'lava', '160c10 a01408 ff5a10 ffd060', [4.6, 0, 0, 0]),
  S('blue-magma', 'Blue Magma', 'Fire', 'lava', '0c1226 1a4ae0 3ac0ff e8ffff', [3.4, 0, 0, 0]),
  S('toxic-magma', 'Toxic Magma', 'Fire', 'lava', '101a0e 3a9a10 a8f020 f8ffb0', [3.6, 0, 0, 0]),
  S('sakura', 'Cherry Blossom', 'Nature', 'petals', '5a4a86 f2b8c8 f08ab0 fff0f4', [1, 0, 0, 0]),
  S('autumn-leaves', 'Autumn Leaves', 'Nature', 'petals', '4a2a24 e09a4a d8541c ffc04a', [1.3, 1, 0, 0]),
  S('spring-leaves', 'Spring Leaves', 'Nature', 'petals', '1f5a50 a8d890 4ab05a e8f890', [1, 1, 0, 0]),
  S('lavender', 'Lavender Wind', 'Nature', 'petals', '2f2560 b0a0e0 8a6ad8 f0e4ff', [1.2, 0, 0, 0]),
  S('firefly-forest', 'Firefly Forest', 'Nature', 'forest', '04140f 14483a 0c2e22 e0ff8a', [.1, 1, 0, 0]),
  S('misty-forest', 'Misty Forest', 'Nature', 'forest', '2a4650 a0b8b4 24463e f0fff0', [.2, 0, 0, 0]),
  S('golden-woods', 'Golden Woods', 'Nature', 'forest', '4a2410 e8a040 5a2c10 fff0a0', [-.15, .6, 0, 0]),
  S('pine-valley', 'Pine Valley', 'Nature', 'forest', '1a3a5e 8ab8c8 164038 fff4d0', [.25, .2, 1, 0]),
  S('meadow', 'Spring Meadow', 'Nature', 'meadow', '3a8ad0 b8e4f8 4a9a48 ffe06a', [.28, 1, 0, 1]),
  S('rainbow', 'After the Rain', 'Nature', 'meadow', '4a86b8 c0dcec 3a8a5a fff0a0', [-.36, .8, 1, 1]),
  S('sunset-meadow', 'Sunset Meadow', 'Nature', 'meadow', '5a3a78 ffa870 6a6a3a ffd87a', [.2, .8, 0, .4]),
  S('desert-gold', 'Golden Dunes', 'Nature', 'dunes', '3a6a9a f8c88a d88a3a fff0b8', [.2, .72, .06, 0]),
  S('desert-night', 'Desert Night', 'Nature', 'dunes', '060a20 2f3a6a 5a5a8a f0f4ff', [-.22, .8, .05, 1]),
  S('mars-dunes', 'Rose Dunes', 'Nature', 'dunes', '4a1f4a f0806a b8405a ffd8a0', [.05, .6, .11, 0]),
  S('synthwave', 'Synthwave', 'Neon', 'grid', '14062e 6a1a7a ff3a9a ffd84a', [0, 1, 1, 1]),
  S('cyber-blue', 'Cyber Blue', 'Neon', 'grid', '030a22 0f3a7a 2ae0ff e0ffff', [0, 1, .7, 1.2]),
  S('acid-grid', 'Acid Grid', 'Neon', 'grid', '04140a 0e4a2a 6aff4a f8ff8a', [.2, .8, 1, .8]),
  S('matrix', 'Digital Rain', 'Neon', 'code', '010a05 0c8a3a 4aff7a e0ffe8', [46, 0, 0, 0]),
  S('matrix-gold', 'Golden Code', 'Neon', 'code', '0c0802 9a6410 ffc84a fff4d0', [40, 5, 0, 0]),
  S('matrix-violet', 'Violet Code', 'Neon', 'code', '0a0418 5a2ac0 b88aff f4eaff', [52, 9, 0, 0]),
  S('neon-city', 'Neon City', 'Neon', 'city', '0a0626 5a1f7a ff4ab0 4ae8ff', [1, 1.4, .05, 1]),
  S('midnight-city', 'Midnight City', 'Neon', 'city', '050b1c 1f3a5e ffc86a fff0c8', [1.05, .7, .055, 1]),
  S('dusk-city', 'City at Dusk', 'Neon', 'city', '3a2a6a f0846a ffb05a ffe8a8', [.9, .8, .075, 0]),
  S('hex-shield', 'Hex Shield', 'Neon', 'hexes', '031420 0c3a50 1a9ab8 8af4ff', [5.5, 1, 0, 0]),
  S('honeycomb', 'Honeycomb', 'Neon', 'hexes', '2a1604 8a4a0a f0a01a ffe48a', [4.6, .8, 0, 0]),
  S('light-tunnel', 'Light Tunnel', 'Neon', 'tunnel', '08041e 2a1a6a 6a4aff ff7ae0', [16, 0, 1, 0]),
  S('gold-vault', 'Square Tunnel', 'Neon', 'tunnel', '0f0a08 4a2a14 c8801e ffe09a', [12, 0, .7, 1]),
  S('spiral', 'Aqua Spiral', 'Neon', 'tunnel', '021418 0a4a52 14b0a0 c8fff0', [14, .8, .8, 0]),
  S('blue-silk', 'Blue Silk', 'Abstract', 'silk', '041030 0f3a8a 4a90e8 e0f0ff', [1.5, .25, 1, 0]),
  S('rose-silk', 'Rose Silk', 'Abstract', 'silk', '2a0a20 8a1f50 f0708a ffe0d0', [1.4, -.3, 1, 0]),
  S('gold-bokeh', 'Golden Bokeh', 'Abstract', 'bokeh', '120a08 4a2414 ffb040 ffe8a8', [1, 1, 1, 0]),
  S('ink-marble', 'Ink Marble', 'Abstract', 'marble', '08101c 1f4a6a c06a8a ffe4c0', [1.7, 1, 9, 0]),
  S('kaleidoscope', 'Kaleidoscope', 'Abstract', 'kaleido', '140a30 6a1f8a ff7a4a 6af0e0', [8, 2.2, 0, 0]),
  S('gemstones', 'Gemstones', 'Abstract', 'crystal', '2a0a3a 7a1f6a f06a9a ffe8f4', [3.6, 1, 0, 0]),
  S('harp-strings', 'Harp Strings', 'Abstract', 'strings', '0c0a1c 3a2450 ff9a5a 8ad0ff', [1.4, 1, 0, 0]),
];
