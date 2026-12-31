// Suivi du trajet : géométrie, recalage GPS sur l'itinéraire. Sans affichage, pour pouvoir être testé seul.
const COS=Math.cos(50.605*Math.PI/180);
const XY=(a,b)=>[b*COS*1.1132,-a*1.1132];                     // unités du fichier -> mètres (x est, y sud)
const LLXY=(lat,lon)=>XY((lat-50.58)*1e5,(lon-4.09)*1e5);
const XYLL=(x,y)=>[50.58-y/1.1132/1e5,4.09+x/COS/1.1132/1e5];
const cap=(x,y)=>(Math.atan2(x,-y)*180/Math.PI+360)%360;       // 0 = nord
const ecart=(a,b)=>Math.abs((a-b+540)%360-180);
function Trajet(c){
  const P=c.p.map(p=>XY(p[0],p[1])),D=[0];
  for(let i=1;i<P.length;i++)D.push(D[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  const L=D[D.length-1];
  const idx=s=>{let a=0,b=D.length-2;while(a<b){const m=(a+b+1)>>1;D[m]<=s?a=m:b=m-1}return a};
  const at=s=>{s=Math.max(0,Math.min(L,s));const i=idx(s),d=D[i+1]-D[i]||1,t=(s-D[i])/d,A=P[i],B=P[i+1];return{x:A[0]+(B[0]-A[0])*t,y:A[1]+(B[1]-A[1])*t,i,h:cap(B[0]-A[0],B[1]-A[1])}};
  // cap lissé, pour que la carte ne saute pas à chaque virage
  const capA=s=>{const a=at(s-6),b=at(s+10);return cap(b.x-a.x,b.y-a.y)};
  const proj=(i,x,y)=>{const A=P[i],B=P[i+1],dx=B[0]-A[0],dy=B[1]-A[1],l=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((x-A[0])*dx+(y-A[1])*dy)/l)),px=A[0]+dx*t,py=A[1]+dy*t;return{d:Math.hypot(x-px,y-py),s:D[i]+t*(D[i+1]-D[i]),h:cap(dx,dy)}};
  return{P,D,L,at,capA,proj,idx};
}
function Suivi(T){
  const S={s:0,ok:false,perdu:9,dist:null};
  // x,y en mètres ; h = cap GPS ou null ; v = vitesse m/s ; dt = secondes depuis la mesure précédente
  S.maj=(x,y,h,v,dt=1)=>{
    const sens=h!=null&&v>2,n=T.P.length-1;let best=null;
    if(S.ok||S.perdu<3){
      const a=S.s-30,b=S.s+Math.max(90,v*dt*2.5+60);
      for(let i=T.idx(Math.max(0,a));i<n&&T.D[i]<=b;i++){const p=T.proj(i,x,y);if(p.s<a||p.s>b)continue;
        const att=S.s+v*dt,c=p.d+(sens?ecart(h,p.h)/180*50:0)+Math.abs(p.s-att)*.12;if(!best||c<best.c)best={...p,c}}
      if(best&&best.d<40){S.s=best.s;S.ok=true;S.perdu=0;S.dist=best.d;return S}
      S.perdu++;if(S.perdu<3)return S;
    }
    best=null;
    for(let i=0;i<n;i++){const p=T.proj(i,x,y),e=sens?ecart(h,p.h):0,c=p.d+(e>70?200:e/180*60)+(p.s<S.s-30?40:0)+Math.abs(p.s-S.s)*.004;if(!best||c<best.c)best={...p,c,e}}
    S.dist=best.d;S.ok=best.d<35&&best.e<=70;if(S.ok){S.s=best.s;S.perdu=0}
    return S};
  return S;
}
// Reporte les limites d'une réponse TomTom (points + sections) sur les segments a..b de notre trajet. Renvoie {segment: km/h}.
function reporter(T,a,b,pts,sections){
  const q=pts.map(p=>LLXY(p.latitude,p.longitude)).filter((p,i,l)=>!i||p[0]!=l[i-1][0]||p[1]!=l[i-1][1]);
  // on garde le lien avec les numéros de points d'origine
  const lien=[];{let k=-1,d=null;pts.forEach((p,i)=>{const z=LLXY(p.latitude,p.longitude);if(!d||z[0]!=d[0]||z[1]!=d[1]){k++;lien[k]=i;d=z}})}
  if(q.length<2)return{};
  const D=[0];for(let i=1;i<q.length;i++)D.push(D[i-1]+Math.hypot(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]));
  const lim=sections.filter(s=>s.sectionType=='SPEED_LIMIT'&&s.maxSpeedLimitInKmh>0),out={};let s=0;
  for(let i=a;i<b;i++){const A=T.P[i],B=T.P[i+1],x=(A[0]+B[0])/2,y=(A[1]+B[1])/2,h=cap(B[0]-A[0],B[1]-A[1]);let best=null;
    for(let j=0;j<q.length-1;j++){if(D[j+1]<s-40||D[j]>s+400)continue;const dx=q[j+1][0]-q[j][0],dy=q[j+1][1]-q[j][1],l=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((x-q[j][0])*dx+(y-q[j][1])*dy)/l)),d=Math.hypot(x-q[j][0]-dx*t,y-q[j][1]-dy*t),e=ecart(h,cap(dx,dy)),al=D[j]+t*(D[j+1]-D[j]),c=d+(e>60?60:e/6)+Math.abs(al-s)*.03;if(d<30&&e<=75&&(!best||c<best.c))best={c,j,al}}
    if(!best)continue;s=Math.max(s,best.al);const n=lien[best.j],z=lim.find(z=>n>=z.startPointIndex&&n<z.endPointIndex);if(z)out[i]=Math.round(z.maxSpeedLimitInKmh)}
  return out}
// ---- recalcul : plus court chemin dans les rues de la ville, calculé dans le téléphone
function Reseau(G,circuits){
  const P=[],E=[],sort=[],entre=[],par=new Map(),SR='ozdpmcs';
  for(let i=0;i<G.n.length;i+=2){P.push(XY(G.n[i],G.n[i+1]));sort.push([]);entre.push(new Set())}
  for(let i=0;i<G.e.length;i+=8){const[a,b,n,v,s,f,sg,q]=G.e.slice(i,i+8),A=P[a],B=P[b],l=Math.hypot(B[0]-A[0],B[1]-A[1]);
    const e={k:E.length,a,b,n:G.noms[n],v,s:SR[s],rp:!!(f&1),serv:!!(f&4),sg,l,h:cap(B[0]-A[0],B[1]-A[1]),c:l/((v||20)/3.6*.85)*q/100*(f&2?6:1)};E.push(e);sort[a].push(e);entre[b].add(a);par.set(a+'_'+b,e)}
  const voisins=sort.map((l,i)=>new Set([...l.map(e=>e.b),...entre[i]]).size),interdit=new Set(G.x.map(x=>x.join('_')));
  // signalisation déjà vérifiée sur les circuits, réutilisée quand un détour prend la même rue dans le même sens
  const connu=new Map();for(const c of circuits)for(const e of c.ev){const k=c.g[e.i-1]+'_'+c.g[e.i];if(!connu.has(k))connu.set(k,[]);const l=connu.get(k);if(!l.some(z=>z.t==e.t&&z.s==e.s))l.push(e)}
  const sur=(x,y,h)=>{let best=null;for(const e of E){const A=P[e.a],B=P[e.b];if(Math.min(A[0],B[0])-70>x||Math.max(A[0],B[0])+70<x||Math.min(A[1],B[1])-70>y||Math.max(A[1],B[1])+70<y)continue;
    const dx=B[0]-A[0],dy=B[1]-A[1],t=Math.max(0,Math.min(1,((x-A[0])*dx+(y-A[1])*dy)/(e.l*e.l||1))),px=A[0]+dx*t,py=A[1]+dy*t,d=Math.hypot(x-px,y-py),c=d+(h!=null?ecart(h,e.h)/180*60:0);if(d<60&&(!best||c<best.c))best={e,t,x:px,y:py,d,c}}return best};
  // c : circuit suivi ; s : dernière position connue sur ce circuit ; x,y,h : la voiture
  function recalcul(c,T,s,x,y,h){
    const o=sur(x,y,h);if(!o)return null;const n=c.g.length-1;
    const wi=(c.wp.find(w=>T.D[Math.min(w.i,n)]>s+25)||{i:n}).i,but=new Map();
    let r=0;for(let i=Math.min(wi,n)-1;i>=0&&T.D[i+1]>=s-5;i--){const k=c.g[i]+'_'+c.g[i+1],e=par.get(k);if(!e)break;if(!but.has(k)||r<but.get(k).r)but.set(k,{i,r});r+=e.c*.6}
    const D=new Map(),pv=new Map(),tas=[];const met=(d,k)=>{tas.push([d,k]);let i=tas.length-1;while(i){const p=(i-1)>>1;if(tas[p][0]<=tas[i][0])break;[tas[p],tas[i]]=[tas[i],tas[p]];i=p}},ote=()=>{const m=tas[0],z=tas.pop();if(tas.length){tas[0]=z;let i=0;for(;;){let j=2*i+1;if(j>=tas.length)break;if(j+1<tas.length&&tas[j+1][0]<tas[j][0])j++;if(tas[i][0]<=tas[j][0])break;[tas[i],tas[j]]=[tas[j],tas[i]];i=j}}return m};
    D.set(o.e.k,o.e.c*(1-o.t));met(D.get(o.e.k),o.e.k);
    const inv=par.get(o.e.b+'_'+o.e.a);if(inv){const d=inv.c*o.t+(h==null?0:150);D.set(inv.k,d);met(d,inv.k)}
    let fin=null;
    while(tas.length){const[d,k]=ote();if(d>D.get(k))continue;if(fin&&d>=fin.d)break;const e=E[k],b=but.get(e.a+'_'+e.b);if(b&&(!fin||d+b.r<fin.d))fin={d:d+b.r,k,i:b.i};
      for(const f of sort[e.b]){let q=0;const t=ecart(f.h,e.h);if(f.b==e.a){if(voisins[e.b]>1)continue;q=30}else if(t>165)continue;else if(t>55&&voisins[e.b]>2)q=6;if(interdit.has(e.a+'_'+e.b+'_'+f.b))continue;
        const z=d+f.c+q;if(z<(D.get(f.k)??1e9)){D.set(f.k,z);pv.set(f.k,k);met(z,f.k)}}}
    if(!fin)return null;
    const ch=[];for(let k=fin.k;k!=null;k=pv.get(k))ch.unshift(E[k]);
    const i=fin.i,m=ch.length-1,dep=m-i,demi=h!=null&&!!inv&&ch[0]===inv,unit=[-o.y/1.1132,o.x/COS/1.1132];
    const p=[unit,...ch.slice(0,m).map(e=>[G.n[2*e.b],G.n[2*e.b+1]]),...c.p.slice(i+1)],g=[ch[0].a,...ch.slice(0,m).map(e=>e.b),...c.g.slice(i+1)];
    const orig=[...Array(m).fill(-1),...(c.orig||c.g.slice(1).map((_,k)=>k)).slice(i)];
    const seg=ch.slice(0,m).map((e,k)=>[k,k+1,e.serv?0:e.v,e.s]);for(const[a,b,v,q]of c.seg)if(b>i)seg.push([Math.max(a,i)+dep,b+dep,v,q]);
    // événements du détour
    const ev=[];for(let k=0;k<m;k++){const e=ch[k],f=ch[k+1],l=(connu.get(e.a+'_'+e.b)||[]).filter(z=>z.b==null||ecart(z.b,f.h)>25);
      if(l.length)for(const z of l)ev.push({...z,i:k+1});else if(e.sg&&!f.rp)ev.push({t:['','cede','stop','feu'][e.sg],i:k+1})}
    for(const e of c.ev)if(e.i>i)ev.push({...e,i:e.i+dep});
    // feuille de route : détour + fin de la rue rejointe, puis la suite d'origine
    const js=c.st.findIndex(z=>i>=z.i&&i<z.j),fj=c.st[js].j,A=ch.slice(0,m);for(let k=i;k<fj;k++){const e=par.get(c.g[k]+'_'+c.g[k+1]);A.push({...e,n:c.st[js].k=='rp'?'RP':c.st[js].n,rp:c.st[js].k=='rp'})}
    const st=[],ang=(a,b)=>(b.h-a.h+540)%360-180;for(let k=0;k<A.length;){let j=k+1;while(j<A.length&&A[j].n==A[k].n&&(A[k].rp||!(Math.abs(ang(A[j-1],A[j]))>38&&voisins[A[j].a]>2)&&Math.abs(ang(A[j-1],A[j]))<170))j++;
      if(A[k].rp){let ex=0;for(let q=k;q<j;q++)if(q==A.length-1||q==j-1||sort[A[q].b].some(f=>!f.rp&&!f.serv))ex++;st.push({k:'rp',i:k,j,ex})}
      else{const a=k?ang(A[k-1],A[k]):0;st.push({k:'st',n:A[k].n||'rue sans nom',i:k,j,tn:!k?'go':st.length&&st[st.length-1].k=='rp'?'rp':Math.abs(a)>165?'u':Math.abs(a)<32?'s':a>0?'r':'l'})}k=j}
    for(const z of c.st.slice(js+1))st.push({...z,i:z.i+dep,j:z.j+dep});
    return{demi,detour:m,rejoint:i,c:{id:c.id,km:c.km,p,g,orig,seg,ev,st,wk:[],wp:c.wp.map((w,k)=>({...w,k:w.k||k+1})).filter(w=>w.i>i).map(w=>({...w,i:w.i+dep}))}}}
  // pour la démonstration : une fausse route à partir du prochain carrefour
  function erreur(c,T,s){for(let i=T.idx(s)+1;i<c.g.length-1;i++){if(T.D[i]<s+25)continue;const e=par.get(c.g[i-1]+'_'+c.g[i]);if(!e||e.rp)continue;const f=sort[e.b].find(f=>f.b!=c.g[i+1]&&f.b!=e.a&&!f.rp&&!f.serv&&f.l>0&&ecart(f.h,e.h)<120&&ecart(f.h,cap(T.P[i+1][0]-T.P[i][0],T.P[i+1][1]-T.P[i][1]))>35);if(!f)continue;
      const pts=[T.P[i]];let u=f,L=0;while(u&&L<400){pts.push(P[u.b]);L+=u.l;const v=u;u=sort[v.b].filter(z=>z.b!=v.a&&!z.serv).sort((a,b)=>ecart(a.h,v.h)-ecart(b.h,v.h))[0]}return{s:T.D[i],pts}}return null}
  return{recalcul,erreur,sur,E,P,sort,par};
}
if(typeof module!=='undefined')module.exports={Reseau,reporter,Trajet,Suivi,LLXY,XYLL,XY,cap,ecart};
