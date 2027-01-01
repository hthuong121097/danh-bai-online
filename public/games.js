/* Luật chơi, tính điểm và máy chơi cho 5 game bài. Dùng chung cho máy chủ (Node) và trình duyệt. */
(function(root){

const RL=['3','4','5','6','7','8','9','10','J','Q','K','A','2'],SU=['♠','♣','♦','♥'];
const rk=c=>c>>2,su=c=>c&3,nat=c=>{const r=c>>2;return r<=10?r+3:r-10},hv=c=>{const n=nat(c);return n===1?14:n};
const cname=c=>RL[rk(c)]+SU[su(c)];
const deck=()=>{const d=[...Array(52).keys()];for(let i=51;i>0;i--){const j=Math.random()*(i+1)|0;[d[i],d[j]]=[d[j],d[i]]}return d};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const card=(c,o='')=>{c=c|0;return`<div class="cd ${su(c)>1?'r':''} ${o}" data-c="${c}"><span class="k">${RL[rk(c)]}<br>${SU[su(c)]}</span><span class="m">${SU[su(c)]}</span></div>`};
const back=(o='')=>`<div class="cd bk ${o}"></div>`;
// Bài úp của đối thủ: vài lá xếp chồng + số lá
const backs=(n,o='sm')=>{n=n|0;if(!n)return'';return`<div class="stk">${Array.from({length:Math.min(n,3)},()=>back(o)).join('')}<b class="cnt">${n}</b></div>`};
const cards=(cs,o='sm')=>`<div class="hf">${cs.map(c=>card(c,o)).join('')}</div>`;
const combs=(a,k)=>{const out=[],cur=[];const rec=s=>{if(cur.length===k){out.push(cur.slice());return}for(let i=s;i<a.length;i++){cur.push(a[i]);rec(i+1);cur.pop()}};rec(0);return out};
const seats=n=>[...Array(n).keys()];
const sg=v=>(v>0?'+':'')+v;

/* ================= TIẾN LÊN MIỀN NAM ================= */
function tlCombo(cs){const n=cs.length,r=cs.map(rk);if(!n)return null;if(n===1)return{t:'1',n:1,h:cs[0]};
 if(r.every(x=>x===r[0])&&n<=4)return{t:String(n),n:1,h:cs[n-1]};
 if(n>=3&&!r.includes(12)&&r.every((x,i)=>!i||x===r[i-1]+1))return{t:'s',n,h:cs[n-1]};
 if(n>=6&&n%2===0&&!r.includes(12)){let ok=true;for(let i=0;i<n;i+=2)if(r[i]!==r[i+1]||(i&&r[i]!==r[i-2]+1))ok=false;if(ok)return{t:'p',n:n/2,h:cs[n-1]}}
 return null}
function tlBeats(a,b){if(a.t===b.t&&a.n===b.n)return a.h>b.h;
 const two=rk(b.h)===12;
 if(b.t==='1'&&two)return a.t==='4'||(a.t==='p'&&a.n>=3);
 if(b.t==='2'&&two)return a.t==='4'||(a.t==='p'&&a.n>=4);
 if(b.t==='4')return a.t==='p'&&a.n>=4;
 if(b.t==='p'&&b.n===3)return a.t==='4'||(a.t==='p'&&a.n>=4);
 return false}
const tlLabel=k=>({'1':rk(k.h)===12?'Heo':'Lá lẻ','2':rk(k.h)===12?'Đôi heo':'Đôi','3':'Sám','4':'Tứ quý','s':'Sảnh '+k.n+' lá','p':k.n+' đôi thông'})[k.t];
// Giá trị khi bị chặt: heo đen 1, heo đỏ 2, 3 đôi thông 3, tứ quý 4, 4 đôi thông 4
function tlVal(k,cs){if((k.t==='1'||k.t==='2')&&rk(k.h)===12)return cs.reduce((s,c)=>s+(su(c)>1?2:1),0);if(k.t==='4')return 4;if(k.t==='p'&&k.n>=3)return k.n;return 0}
function tlGen(h,t,n,m){const g=Array.from({length:13},()=>[]);h.forEach(c=>g[rk(c)].push(c));const out=[];
 if(t==='1')return h.filter(c=>c>m).map(c=>[c]);
 if('234'.includes(t)){const k=+t;g.forEach(x=>{if(x.length>=k)combs(x,k).forEach(y=>{if(y[k-1]>m)out.push(y)})});return out}
 if(t==='s'){for(let s=0;s+n-1<=11;s++){let ok=true;const cs=[];for(let r=s;r<s+n-1;r++){if(!g[r].length){ok=false;break}cs.push(g[r][0])}if(!ok)continue;const top=g[s+n-1].find(c=>c>m);if(top===undefined)continue;out.push([...cs,top])}return out}
 if(t==='p'){for(let s=0;s+n-1<=11;s++){let ok=true;const cs=[];for(let r=s;r<s+n-1;r++){if(g[r].length<2){ok=false;break}cs.push(g[r][0],g[r][1])}if(!ok)continue;const tp=combs(g[s+n-1],2).filter(y=>y[1]>m).sort((a,b)=>a[1]-b[1])[0];if(!tp)continue;out.push([...cs,...tp])}return out}
 return out}
// Thối: hàng còn trên tay khi về bét
function tlThoi(h){let v=0;const w=[];const cnt=Array(13).fill(0);h.forEach(c=>cnt[rk(c)]++);
 const hd=h.filter(c=>rk(c)===12&&su(c)<2).length,hr=h.filter(c=>rk(c)===12&&su(c)>1).length;
 if(hd){v+=hd;w.push(hd+' heo đen')}if(hr){v+=2*hr;w.push(hr+' heo đỏ')}
 for(let r=0;r<12;r++)if(cnt[r]===4){v+=4;w.push('tứ quý '+RL[r])}
 for(let r=0;r+2<12;r++)if(cnt[r]>=2&&cnt[r+1]>=2&&cnt[r+2]>=2){v+=3;w.push('3 đôi thông');break}
 return{v,w:w.join(', ')}}
// Tới trắng ngay khi chia bài
function tlToi(h,first){const cnt=Array(13).fill(0);h.forEach(c=>cnt[rk(c)]++);
 if(cnt[12]===4)return'Tứ quý heo';
 if(first&&cnt[0]===4)return'Tứ quý 3 (ván đầu)';
 if(cnt.slice(0,12).every(x=>x>0))return'Sảnh rồng';
 for(let s=0;s+4<12;s++)if([0,1,2,3,4].every(k=>cnt[s+k]>=2))return'5 đôi thông';
 if(cnt.reduce((a,x)=>a+(x>>1),0)>=6)return'6 đôi';
 if(h.every(c=>su(c)>1)||h.every(c=>su(c)<2))return'Đồng màu';
 return null}
const TLRANK={2:[3,-3],3:[3,0,-3],4:[3,1,-1,-3]};
const tlRankName=(k,n)=>k===n-1?'Bét':['Nhất','Nhì','Ba'][k];
function tlNew(st,i){st.cur=null;st.passed=st.passed.map(()=>false);st.turn=i;st.lead=i}
function tlAdv(st){const n=st.hands.length;for(let k=1;k<=n;k++){const i=(st.turn+k)%n;if(i===st.lead){if(!st.fin.includes(i)){tlNew(st,i);return}continue}if(st.fin.includes(i)||st.passed[i])continue;st.turn=i;return}let i=st.lead;do{i=(i+1)%n}while(st.fin.includes(i));tlNew(st,i)}
function tlFinish(st){const n=st.hands.length,R=TLRANK[n];st.fin.forEach((i,k)=>{st.pt[i]+=R[k]});
 const w=st.fin[0];
 (st.cong||[]).forEach(i=>{st.pt[i]-=3;st.pt[w]+=3});
 const last=st.fin[n-1],th=tlThoi(st.hands[last]);if(th.v){st.thoi={s:last,v:th.v,w:th.w};st.pt[last]-=th.v;st.pt[w]+=th.v}
 st.over=true}
const TL={id:'tl',name:'Tiến lên miền Nam',min:2,max:4,def:4,blurb:'Đánh hết bài trước là thắng. Có tới trắng, chặt heo, chặt chồng, thối, cóng.',art:[51,50,49],
 rules:'<p><b>Bài:</b> mỗi người 13 lá. Nhỏ nhất là 3, lớn nhất là 2 (heo). Cùng số thì so chất ♠ &lt; ♣ &lt; ♦ &lt; ♥.</p><p><b>Đánh:</b> lá lẻ, đôi, sám, sảnh (từ 3 lá liền, không có heo), đôi thông (từ 3 đôi liền) hoặc tứ quý. Người sau đánh cùng kiểu, cùng số lá và lớn hơn, hoặc bỏ lượt; đã bỏ thì chờ vòng mới. Ván đầu ai có lá nhỏ nhất (thường là 3♠) đánh trước và phải đánh kèm lá đó; ván sau người về nhất đánh trước.</p><p><b>Chặt:</b> 3 đôi thông hoặc tứ quý chặt 1 heo; tứ quý hoặc 4 đôi thông chặt đôi heo và 3 đôi thông; 4 đôi thông chặt tứ quý. Được chặt chồng. Người bị chặt mất điểm cho người chặt: heo đen 1, heo đỏ 2, 3 đôi thông 3, tứ quý 4; chặt chồng thì cộng dồn.</p><p><b>Tới trắng</b> (thắng ngay khi chia): tứ quý heo, sảnh rồng (3 đến A), 5 đôi thông, 6 đôi, 13 lá đồng màu, tứ quý 3 ở ván đầu. Người tới trắng ăn 4 điểm của mỗi người.</p><p><b>Điểm cuối ván:</b> 4 người: nhất +3, nhì +1, ba −1, bét −3 (3 người: +3, 0, −3; 2 người: +3, −3). <b>Cóng</b> (chưa đánh được lá nào khi có người về nhất) mất thêm 3 cho người nhất. <b>Thối</b>: người về bét còn heo hoặc hàng trên tay thì mất thêm điểm theo giá trị chặt cho người nhất.</p>',
 init(n,prev){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*13,i*13+13).sort((a,b)=>a-b));
  const first=!(prev&&prev.fin&&prev.fin.length===n);let s=0,low=99;
  if(!first)s=prev.fin[0];else h.forEach((x,i)=>{if(x[0]<low){low=x[0];s=i}});
  const st={hands:h,turn:s,lead:s,cur:null,passed:Array(n).fill(false),fin:[],over:false,must:first?low:null,played:Array(n).fill(false),pt:Array(n).fill(0),chops:[],cong:null,thoi:null,toi:null};
  for(let i=0;i<n;i++){const t=tlToi(h[i],first);if(t){st.toi={s:i,name:t};st.fin=[i,...seats(n).filter(j=>j!==i)];seats(n).forEach(j=>{if(j!==i){st.pt[j]-=4;st.pt[i]+=4}});st.over=true;st.must=null;break}}
  return st},
 wait:st=>st.over?[]:[st.turn],
 points:st=>st.pt,
 apply(st,p,a){if(st.over)return'Ván đã kết thúc';if(p!==st.turn)return'Chưa tới lượt bạn';const n=st.hands.length;
  if(a.t==='pass'){if(!st.cur)return'Bạn đang được đánh tự do, không bỏ lượt được';st.passed[p]=true;tlAdv(st);return null}
  if(a.t!=='play')return'Thao tác không hợp lệ';
  const cs=[...new Set((a.c||[]).map(Number))].sort((x,y)=>x-y);if(!cs.length)return'Chọn bài để đánh';
  if(!cs.every(c=>st.hands[p].includes(c)))return'Bài không có trong tay';
  if(st.must!=null&&!cs.includes(st.must))return'Ván đầu phải đánh kèm lá '+cname(st.must);
  const k=tlCombo(cs);if(!k)return'Bộ bài này không hợp lệ';
  if(st.cur&&!tlBeats(k,st.cur.k))return'Bài này không chặn được';
  const prev=st.cur;let chop=0;
  if(prev&&(k.t==='4'||k.t==='p')){const v=tlVal(prev.k,prev.c);if(v){chop=v+(prev.chain||0);st.pt[p]+=chop;st.pt[prev.by]-=chop;st.chops.push({by:p,from:prev.by,v:chop})}}
  st.must=null;st.played[p]=true;
  st.hands[p]=st.hands[p].filter(c=>!cs.includes(c));st.cur={k,c:cs,by:p,chop:chop?{from:prev.by,v:chop}:null,chain:chop||0};st.lead=p;
  if(!st.hands[p].length){st.fin.push(p);if(st.fin.length===1)st.cong=seats(n).filter(i=>i!==p&&!st.played[i]);
   if(n-st.fin.length===1){st.fin.push(seats(n).find(i=>!st.fin.includes(i)));tlFinish(st);return null}}
  tlAdv(st);return null},
 bot(st,p){const h=st.hands[p],all=tlCombo(h);
  if(st.cur){const k=st.cur.k;if(all&&tlBeats(all,k))return{t:'play',c:h};
   let o=tlGen(h,k.t,k.n,k.h);
   if(!o.length){for(const[t,n]of[['p',3],['4',1],['p',4],['p',5]])for(const x of tlGen(h,t,n,-1))if(tlBeats(tlCombo(x),k))o.push(x)}
   if(!o.length)return{t:'pass'};
   o.sort((a,b)=>a[a.length-1]-b[b.length-1]);const x=o[0];
   if(x.some(c=>rk(c)===12)&&h.length>7&&Math.random()<.5)return{t:'pass'};
   return{t:'play',c:x}}
  if(all)return{t:'play',c:h};
  const c=h[0],r=rk(c);
  for(let L=12;L>=3;L--){const s=tlGen(h,'s',L,-1).find(x=>rk(x[0])===r);if(s)return{t:'play',c:s}}
  const g=h.filter(x=>rk(x)===r);if(r!==12&&g.length<=3)return{t:'play',c:g};
  return{t:'play',c:[c]}},
 view(st,me,N){const n=st.hands.length,rn=i=>{const k=st.fin.indexOf(i);return k<0?'':tlRankName(k,n)};
  const ch=st.cur&&st.cur.chop;
  return{seat:i=>({on:!st.over&&st.turn===i,tag:rn(i)?rn(i)+(st.over&&st.cong&&st.cong.includes(i)?' · cóng':''):(st.passed[i]?'Bỏ lượt':st.turn===i&&!st.over?'Đang đánh':''),cs:st.over?(st.hands[i].length?cards(st.hands[i]):''):backs(st.hands[i].length)}),
   center:st.toi?`<div class="lbl big">${esc(N[st.toi.s])} tới trắng: ${st.toi.name}!</div>`:st.cur?`<div class="lbl">${esc(N[st.cur.by])}: ${tlLabel(st.cur.k)}</div>${ch?`<div class="chop">Chặt! ${esc(N[st.cur.by])} ăn ${ch.v} điểm của ${esc(N[ch.from])}</div>`:''}<div class="row">${st.cur.c.map(c=>card(c,'')).join('')}</div>`:(st.over?'':`<div class="lbl">${esc(N[st.turn])} được đánh vòng mới${st.must!=null?` · phải đánh kèm ${cname(st.must)}`:''}</div>`),
   hand:me>=0?st.hands[me]:null,pick:me>=0&&st.turn===me&&!st.over,
   ctrls:me>=0&&!st.over&&st.turn===me?[['play','Đánh',1],...(st.cur?[['pass','Bỏ lượt']]:[]),['hint','Gợi ý'],['clear','Bỏ chọn']]:[],
   status:st.over?'':st.turn===me?(st.must!=null?'Ván đầu: bạn đánh trước, phải có lá '+cname(st.must):st.cur?'Tới lượt bạn: chặn hoặc bỏ lượt':'Tới lượt bạn: đánh tự do'):`Chờ ${N[st.turn]}…`}},
 result(st,N){const n=st.hands.length;let h='';
  if(st.toi)h+=`<p class="w">${esc(N[st.toi.s])} tới trắng (${st.toi.name}), ăn 4 điểm của mỗi người.</p>`;
  h+='<table class="rt"><tr><th>Hạng</th><th>Người chơi</th><th>Điểm ván</th></tr>'+st.fin.map((i,k)=>`<tr><td class="${k?'':'w'}">${tlRankName(k,n)}</td><td>${esc(N[i])}</td><td class="${st.pt[i]>0?'w':''}">${sg(st.pt[i])}</td></tr>`).join('')+'</table>';
  const notes=[];
  st.chops.forEach(c=>notes.push(`${esc(N[c.by])} chặt ${esc(N[c.from])}: ${sg(c.v)}`));
  (st.cong||[]).forEach(i=>notes.push(`${esc(N[i])} bị cóng: −3`));
  if(st.thoi)notes.push(`${esc(N[st.thoi.s])} thối ${st.thoi.w}: −${st.thoi.v}`);
  if(notes.length)h+=`<ul class="notes">${notes.map(x=>`<li>${x}</li>`).join('')}</ul>`;
  return h}};

/* ================= XÌ DÁCH ================= */
const xdVal=c=>Math.min(nat(c),10);
function xdPts(cs){let s=0,a=0;cs.forEach(c=>nat(c)===1?a++:s+=xdVal(c));const op=cs.length<=2?[1,10,11]:[1,10];let best=-1,min=99;const rec=(k,t)=>{if(k===a){if(t<=21&&t>best)best=t;if(t<min)min=t;return}op.forEach(o=>rec(k+1,t+o))};rec(0,s);return best>=0?best:min}
function xdKind(cs){if(cs.length===2){const a=cs.filter(c=>nat(c)===1).length;if(a===2)return 5;if(a===1&&cs.some(c=>nat(c)>=10))return 4}const v=xdPts(cs);if(v>21)return 0;if(cs.length===5)return 3;return 2}
function xdCmp(p,d){const a=xdKind(p),b=xdKind(d);if(!a&&!b)return 0;if(a!==b)return a>b?1:-1;const x=xdPts(p),y=xdPts(d);if(x===y)return 0;if(a===2)return x>y?1:-1;if(a===3)return x<y?1:-1;return 0}
const xdName=cs=>{const k=xdKind(cs);return k===5?'Xì bàn':k===4?'Xì dách':k===3?'Ngũ linh':k===0?'Quắc':xdPts(cs)+' điểm'};
const xdMul=cs=>({5:3,4:2,3:2})[xdKind(cs)]||1;
const xdScore=(p,d)=>{const r=xdCmp(p,d);return r>0?xdMul(p):r<0?-xdMul(d):0};
function xdNext(st){for(let i=st.turn+1;i<st.hands.length;i++)if(!st.stood[i]){st.turn=i;return}st.turn=-1;while(xdPts(st.dl)<16&&st.dl.length<5)st.dl.push(st.d.pop());st.over=true}
const XD={id:'xd',name:'Xì dách',min:1,max:6,def:4,blurb:'Rút bài cho gần 21 nhất, so với nhà cái. Xì bàn, xì dách, ngũ linh ăn đậm.',art:[44,43],
 rules:'<p>Mỗi người 2 lá, so với nhà cái (máy làm cái). 10, J, Q, K tính 10. A tính 1, 10 hoặc 11; khi đã có từ 3 lá thì A chỉ tính 1 hoặc 10.</p><p>Xì bàn (2 lá A) &gt; Xì dách (A với 10, J, Q hoặc K) &gt; Ngũ linh (5 lá không quá 21) &gt; điểm cao hơn. Quá 21 là quắc. Hai ngũ linh thì ai ít điểm hơn thắng.</p><p>Dưới 16 điểm (non) không được dằn, phải rút thêm, tối đa 5 lá. Nhà cái rút tới khi đủ 16. Nhà cái có xì bàn hoặc xì dách thì lật ngay. Cùng quắc thì hòa.</p><p><b>Điểm:</b> thắng thường +1, thua −1. Thắng hoặc thua bằng xì dách, ngũ linh tính 2; bằng xì bàn tính 3.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push([d.pop(),d.pop()]);const st={hands:h,dl:[d.pop(),d.pop()],d,stood:Array(n).fill(false),turn:-1,over:false};
  if(xdKind(st.dl)>=4){st.stood.fill(true);st.over=true;return st}
  h.forEach((x,i)=>{if(xdKind(x)>=4)st.stood[i]=true});xdNext(st);return st},
 wait:st=>st.over?[]:[st.turn],
 points:st=>st.hands.map(h=>xdScore(h,st.dl)),
 apply(st,p,a){if(st.over)return'Ván đã xong';if(p!==st.turn)return'Chưa tới lượt bạn';const h=st.hands[p];
  if(a.t==='hit'){if(h.length>=5)return'Đã đủ 5 lá';h.push(st.d.pop());if(xdPts(h)>21||h.length===5){st.stood[p]=true;xdNext(st)}return null}
  if(a.t==='stand'){if(xdPts(h)<16)return'Chưa đủ 16 điểm (non), phải rút thêm';st.stood[p]=true;xdNext(st);return null}
  return'Thao tác không hợp lệ'},
 bot(st,p){const h=st.hands[p],v=xdPts(h);return{t:v<16||(v<18&&h.length<4&&Math.random()<.35)?'hit':'stand'}},
 view(st,me,N){const res=i=>['Thua','Hòa','Thắng'][xdCmp(st.hands[i],st.dl)+1];
  return{seat:i=>({on:st.turn===i,tag:st.over?res(i)+' · '+xdName(st.hands[i]):st.stood[i]?'Đã dằn':st.turn===i?'Đang rút':'',cs:st.over?cards(st.hands[i]):backs(st.hands[i].length)}),
   center:`<div class="lbl">Nhà cái${st.over?': '+xdName(st.dl):''}</div><div class="row">${st.over?st.dl.map(c=>card(c,'')).join(''):st.dl.map(()=>back()).join('')}</div>`,
   hand:me>=0?st.hands[me]:null,tag:me>=0?xdName(st.hands[me])+(st.over?' · '+res(me):''):'',
   ctrls:me>=0&&!st.over&&st.turn===me?[['hit','Rút bài',1],['stand','Dằn']]:[],
   status:st.over?'':st.turn===me?'Tới lượt bạn (từ 16 điểm mới được dằn)':`Chờ ${N[st.turn]}…`}},
 result(st,N){return`<p>Nhà cái: <b>${xdName(st.dl)}</b></p><table class="rt"><tr><th>Người chơi</th><th>Bài</th><th>Kết quả</th><th>Điểm</th></tr>`+st.hands.map((h,i)=>{const r=xdCmp(h,st.dl),v=xdScore(h,st.dl);return`<tr><td>${esc(N[i])}</td><td>${xdName(h)}</td><td class="${r>0?'w':''}">${['Thua','Hòa','Thắng'][r+1]}</td><td>${sg(v)}</td></tr>`}).join('')+'</table>'}};

/* ================= BÀI CÀO ================= */
const bcPts=cs=>{if(rk(cs[0])===rk(cs[1])&&rk(cs[1])===rk(cs[2]))return 11;if(cs.every(c=>nat(c)>=11))return 10;return cs.reduce((s,c)=>s+Math.min(nat(c),10),0)%10};
const bcTop=cs=>Math.max(...cs.map(c=>[1,0,3,2][su(c)]*20+hv(c)));
const bcName=cs=>{const p=bcPts(cs);return p===11?'Sáp '+RL[rk(cs[0])]:p===10?'Ba tây':p===0?'Bù':p+' nút'};
const bcRank=st=>seats(st.hands.length).sort((a,b)=>bcPts(st.hands[b])-bcPts(st.hands[a])||bcTop(st.hands[b])-bcTop(st.hands[a]));
const BC={id:'bc',name:'Bài cào (ba cây)',min:2,max:6,def:4,blurb:'Mỗi người 3 lá. Sáp lớn nhất, rồi Ba tây, rồi 9 nút xuống bù.',art:[34,39,40],
 rules:'<p>Mỗi người 3 lá. A tính 1, 2 đến 9 tính theo số, 10, J, Q, K tính 10. Nút là chữ số hàng đơn vị của tổng, ví dụ 7 + 8 + 5 = 20 là bù (0 nút).</p><p>Thứ tự: <b>Sáp</b> (3 lá cùng số, sáp lớn hơn thắng) &gt; <b>Ba tây</b> (3 lá J, Q, K) &gt; 9 nút &gt; … &gt; bù. Bằng nhau thì so chất của lá cao nhất: ♦ &gt; ♥ &gt; ♠ &gt; ♣, rồi so số.</p><p><b>Điểm:</b> người thắng ăn 1 điểm của mỗi người.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*3,i*3+3));return{hands:h,open:Array(n).fill(false),over:false}},
 wait:st=>st.over?[]:seats(st.hands.length).filter(i=>!st.open[i]),
 points:st=>{const n=st.hands.length,w=bcRank(st)[0];return seats(n).map(i=>i===w?n-1:-1)},
 apply(st,p,a){if(st.over)return'Ván đã xong';if(a.t!=='flip')return'Thao tác không hợp lệ';if(st.open[p])return'Bạn đã lật rồi';st.open[p]=true;if(st.open.every(Boolean))st.over=true;return null},
 bot:()=>({t:'flip'}),
 view(st,me,N){return{seat:i=>({on:!st.open[i],tag:st.open[i]?bcName(st.hands[i]):'Chưa lật',cs:st.open[i]?cards(st.hands[i]):backs(3)}),
  center:st.over?'':'<div class="lbl">Mọi người lật bài để so nút</div>',
  hand:me>=0?st.hands[me]:null,down:me>=0&&!st.open[me],tag:me>=0&&st.open[me]?bcName(st.hands[me]):'',
  ctrls:me>=0&&!st.open[me]?[['flip','Lật bài',1]]:[],status:st.over?'':me>=0&&st.open[me]?'Chờ mọi người lật…':''}},
 result(st,N){const n=st.hands.length;return'<table class="rt"><tr><th>Hạng</th><th>Người chơi</th><th>Bài</th><th>Điểm</th></tr>'+bcRank(st).map((i,k)=>`<tr><td class="${k?'':'w'}">${k+1}</td><td>${esc(N[i])}</td><td>${bcName(st.hands[i])}</td><td>${k?'−1':'+'+(n-1)}</td></tr>`).join('')+'</table>'}};

/* ================= CÁT TÊ ================= */
const CT={id:'ct',name:'Cát tê',min:2,max:6,def:4,blurb:'6 lá, đánh 6 vòng. Giữ được vòng cuối là thắng, bị loại thì thua gấp đôi.',art:[46,14],
 rules:'<p>Mỗi người 6 lá, đánh 6 vòng. Lá lớn nhất là A, nhỏ nhất là 2.</p><p>Người đi đầu đánh 1 lá ngửa. Người sau đánh 1 lá cùng chất và lớn hơn để giành vòng, hoặc úp 1 lá bất kỳ. Cuối vòng, ai giữ lá lớn nhất thì ăn vòng và đi đầu vòng sau.</p><p>Hết 4 vòng đầu, ai chưa ăn vòng nào bị loại. Hai vòng cuối là chung kết; ai ăn vòng thứ 6 thắng ván.</p><p><b>Điểm:</b> người thắng ăn của mỗi người: người còn lại đến chung kết mất 1, người bị loại mất 2.</p>',
 init(n,prev){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*6,i*6+6).sort((a,b)=>su(a)-su(b)||hv(a)-hv(b)));const L=prev&&prev.win>=0&&prev.win<n?prev.win:0;
  return{hands:h,round:1,turn:L,trick:[],best:null,wins:Array(n).fill(0),out:Array(n).fill(false),over:false,win:-1,last:null}},
 wait:st=>st.over?[]:[st.turn],
 points:st=>{const p=st.out.map((o,i)=>i===st.win?0:o?-2:-1);p[st.win]=-p.reduce((a,b)=>a+b,0);return p},
 apply(st,p,a){if(st.over)return'Ván đã xong';if(p!==st.turn)return'Chưa tới lượt bạn';const c=Number((a.c||[])[0]);if((a.c||[]).length!==1||!st.hands[p].includes(c))return'Chọn đúng 1 lá';
  const lead=!st.trick.length;
  if(a.t==='play'){if(!lead&&!(su(c)===su(st.best.c)&&hv(c)>hv(st.best.c)))return'Phải cùng chất và lớn hơn lá đang thắng, nếu không thì úp bài';st.trick.push({s:p,c,u:1});st.best={s:p,c}}
  else if(a.t==='fold'){if(lead)return'Người đi đầu phải đánh ngửa';st.trick.push({s:p,c,u:0})}
  else return'Thao tác không hợp lệ';
  st.hands[p]=st.hands[p].filter(x=>x!==c);const n=st.hands.length;
  for(let k=1;k<n;k++){const i=(p+k)%n;if(!st.out[i]&&!st.trick.some(t=>t.s===i)){st.turn=i;return null}}
  const w=st.best.s;if(st.round<=4)st.wins[w]++;st.last={t:st.trick,w,r:st.round};st.round++;st.trick=[];st.best=null;st.turn=w;
  if(st.round===5){st.out=st.wins.map(x=>x===0);const al=seats(n).filter(i=>!st.out[i]);if(al.length===1){st.over=true;st.win=al[0]}}
  if(st.round===7){st.over=true;st.win=w}
  return null},
 bot(st,p){const h=st.hands[p],r=st.round,lo=[...h].sort((a,b)=>hv(a)-hv(b));
  if(!st.trick.length){if(r<=4&&st.wins[p]===0)return{t:'play',c:[lo[lo.length-1]]};return{t:'play',c:[lo[0]]}}
  const b=st.best.c,op=lo.filter(c=>su(c)===su(b)&&hv(c)>hv(b));
  if(op.length&&(r===6||(r<=4&&st.wins[p]===0)||(r===5&&h.length===2&&Math.random()<.3)))return{t:'play',c:[op[0]]};
  return{t:'fold',c:[lo[0]]}},
 view(st,me,N){const lead=!st.trick.length,show=lead&&st.last?st.last.t:st.trick;
  const tr=show.map(t=>`<figure>${t.u&&t.c>=0?card(t.c,(lead?st.last.w===t.s:st.best&&st.best.c===t.c)?'win':''):back()}<figcaption>${esc(N[t.s])}</figcaption></figure>`).join('');
  return{seat:i=>({on:!st.over&&st.turn===i,tag:st.out[i]?'Bị loại':`Ăn ${st.wins[i]} vòng`,cs:backs(st.hands[i].length)}),
   center:`<div class="lbl">${st.over?'Hết ván':`Vòng ${st.round}/6${st.round>=5?' · chung kết':''}`}</div><div class="row trick">${tr}</div>${lead&&st.last?`<p class="mut" style="margin:0">${esc(N[st.last.w])} ăn vòng ${st.last.r}</p>`:''}`,
   hand:me>=0?st.hands[me]:null,pick:me>=0&&st.turn===me&&!st.over,max:1,
   ctrls:me>=0&&!st.over&&st.turn===me?(lead?[['play','Đánh',1]]:[['play','Đánh lớn hơn',1],['fold','Úp bài']]):[],
   status:st.over?'':me>=0&&st.out[me]?'Bạn đã bị loại ván này':st.turn===me?(lead?'Bạn đi đầu: chọn 1 lá để đánh':'Chọn 1 lá: đánh cùng chất lớn hơn, hoặc úp'):`Chờ ${N[st.turn]}…`}},
 result(st,N){const p=CT.points(st);return`<p class="w">${esc(N[st.win])} thắng ván!</p><table class="rt"><tr><th>Người chơi</th><th>Tình trạng</th><th>Điểm</th></tr>`+seats(st.hands.length).map(i=>`<tr><td>${esc(N[i])}</td><td>${i===st.win?'Thắng':st.out[i]?'Bị loại':'Vào chung kết'}</td><td class="${p[i]>0?'w':''}">${sg(p[i])}</td></tr>`).join('')+'</table>'}};

/* ================= BINH (XẬP XÁM) ================= */
function eval5(cs){const v=cs.map(hv).sort((a,b)=>b-a),fl=cs.every(c=>su(c)===su(cs[0])),cnt={};v.forEach(x=>cnt[x]=(cnt[x]||0)+1);
 const g=Object.entries(cnt).map(([x,n])=>[+x,n]).sort((a,b)=>b[1]-a[1]||b[0]-a[0]);let s=0;
 if(g.length===5){if(v[0]-v[4]===4)s=v[0];else if(v.join()==='14,5,4,3,2')s=5}
 if(s&&fl)return[8,s];if(g[0][1]===4)return[7,g[0][0],g[1][0]];if(g[0][1]===3&&g[1][1]===2)return[6,g[0][0],g[1][0]];
 if(fl)return[5,...v];if(s)return[4,s];if(g[0][1]===3)return[3,...g.map(x=>x[0])];if(g[0][1]===2&&g[1][1]===2)return[2,...g.map(x=>x[0])];if(g[0][1]===2)return[1,...g.map(x=>x[0])];return[0,...v]}
function eval3(cs){const v=cs.map(hv).sort((a,b)=>b-a);if(v[0]===v[2])return[3,v[0]];if(v[0]===v[1])return[1,v[0],v[2]];if(v[1]===v[2])return[1,v[1],v[0]];return[0,...v]}
const bnEval=cs=>cs.length===3?eval3(cs):eval5(cs);
function cmpv(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const x=a[i]??-1,y=b[i]??-1;if(x!==y)return x>y?1:-1}return 0}
const bnLung=A=>{const e=A.map(bnEval);return cmpv(e[0],e[1])<0||cmpv(e[1],e[2])<0};
const BNN=['Mậu thầu','Đôi','Thú','Sám cô','Sảnh','Thùng','Cù lũ','Tứ quý','Thùng phá sảnh'];
// Số chi ăn được khi thắng một chi bằng bài đặc biệt
function bnChi(k,e){if(k===0)return e[0]===8?5:e[0]===7?4:1;if(k===1)return e[0]===8?10:e[0]===7?8:e[0]===6?2:1;return e[0]===3?3:1}
let C13,C8;
const isStr3=cs=>{const v=cs.map(hv).sort((a,b)=>a-b);return(v[1]===v[0]+1&&v[2]===v[1]+1)||v.join()==='2,3,14'};
function bnThreeStraights(h){C13=C13||combs(seats(13),5);C8=C8||combs(seats(8),5);
 for(const a of C13){const ea=eval5(a.map(i=>h[i]));if(ea[0]!==4&&ea[0]!==8)continue;const rest=seats(13).filter(i=>!a.includes(i));
  for(const bi of C8){const b=bi.map(i=>rest[i]),eb=eval5(b.map(i=>h[i]));if(eb[0]!==4&&eb[0]!==8)continue;const c=rest.filter(i=>!b.includes(i));if(isStr3(c.map(i=>h[i])))return true}}
 return false}
function bnSpecial(h){const v=h.map(hv);if(new Set(v).size===13)return[24,'Sảnh rồng'];
 const sc=[0,0,0,0];h.forEach(c=>sc[su(c)]++);if(['3,5,5','5,8','3,10','13'].includes(sc.filter(Boolean).sort((a,b)=>a-b).join()))return[6,'Ba thùng'];
 const cnt={};v.forEach(x=>cnt[x]=(cnt[x]||0)+1);if(Object.values(cnt).reduce((s,n)=>s+(n>>1),0)>=6)return[6,'Lục phé bôn'];
 if(bnThreeStraights(h))return[6,'Ba sảnh'];
 return null}
// Kết quả binh: so từng cặp, từng chi
function bnRes(st){const n=st.hands.length;
 const I=st.hands.map((h,i)=>({sp:st.sp?st.sp[i]:bnSpecial(h),e:st.arr[i].map(bnEval),l:bnLung(st.arr[i])}));
 const P=[],net=Array(n).fill(0);
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const a=I[i],b=I[j];const r={i,j,chi:[],kind:'',s:0};
  if(a.sp||b.sp){const x=a.sp?a.sp[0]:0,y=b.sp?b.sp[0]:0;r.kind='sp';r.s=x===y?0:x>y?x:-y}
  else if(a.l||b.l){r.kind='lung';r.s=a.l&&b.l?0:a.l?-6:6}
  else{let wa=0,wb=0;for(let k=0;k<3;k++){const c=cmpv(a.e[k],b.e[k]);const v=c>0?bnChi(k,a.e[k]):c<0?-bnChi(k,b.e[k]):0;if(c>0)wa++;if(c<0)wb++;r.chi.push(v);r.s+=v}if(wa===3||wb===3){r.sap=wa===3?i:j;r.s*=2}}
  net[i]+=r.s;net[j]-=r.s;P.push(r)}
 return{I,P,net}}
function bnBest(h){C13=C13||combs(seats(13),5);C8=C8||combs(seats(8),5);const cache=new Map(),ev=ix=>{const k=ix.join();let e=cache.get(k);if(!e){e=eval5(ix.map(i=>h[i]));cache.set(k,e)}return e};
 const sc=(e,k)=>e[0]+(e[1]||0)/15+(e[2]||0)/225+(bnChi(k,e)-1)*.4;let best=null,bs=-1;
 for(const a of C13){const ea=ev(a),rest=seats(13).filter(i=>!a.includes(i));
  for(const bi of C8){const b=bi.map(i=>rest[i]),eb=ev(b);if(cmpv(ea,eb)<0)continue;const c=rest.filter(i=>!b.includes(i)),ec=eval3(c.map(i=>h[i]));if(cmpv(eb,ec)<0)continue;
   const s=sc(ea,0)+sc(eb,1)*1.2+sc(ec,2)*1.5;if(s>bs){bs=s;best=[a,b,c]}}}
 return best.map(x=>x.map(i=>h[i]))}
// Vài cách xếp hay, khác nhau, để gợi ý
function bnSuggest(h,k){C13=C13||combs(seats(13),5);C8=C8||combs(seats(8),5);const cache=new Map(),ev=ix=>{const key=ix.join();let e=cache.get(key);if(!e){e=eval5(ix.map(i=>h[i]));cache.set(key,e)}return e};
 const sc=(e,q)=>e[0]+(e[1]||0)/15+(e[2]||0)/225+(bnChi(q,e)-1)*.4;const best=new Map();
 for(const a of C13){const ea=ev(a),rest=seats(13).filter(i=>!a.includes(i));
  for(const bi of C8){const b=bi.map(i=>rest[i]),eb=ev(b);if(cmpv(ea,eb)<0)continue;const c=rest.filter(i=>!b.includes(i)),ec=eval3(c.map(i=>h[i]));if(cmpv(eb,ec)<0)continue;
   const key=[ea[0],eb[0],ec[0]].join();const s=sc(ea,0)+sc(eb,1)*1.2+sc(ec,2)*1.5;const cur=best.get(key);if(!cur||s>cur.s)best.set(key,{s,x:[a,b,c]})}}
 const list=[...best.values()].sort((p,q)=>q.s-p.s).slice(0,k||4);
 return list.map(v=>v.x.map(x=>x.map(i=>h[i])))}
const bnDesc=x=>x.sp?'Mậu binh: '+x.sp[1]:x.l?'Binh lủng':[2,1,0].map(k=>BNN[x.e[k][0]]).join(' · ');
const BN={id:'bn',name:'Binh (xập xám)',min:2,max:4,def:4,blurb:'Xếp 13 lá thành 3 chi, so từng chi với từng người. Tính chi rõ ràng.',art:[31,35,39,43,47],
 rules:'<p>Mỗi người 13 lá, xếp 3 chi: <b>chi 1</b> (dưới, 5 lá) ≥ <b>chi 2</b> (giữa, 5 lá) ≥ <b>chi 3</b> (trên, 3 lá). Xếp sai thứ tự là <b>binh lủng</b>.</p><p>Mạnh yếu: thùng phá sảnh &gt; tứ quý &gt; cù lũ &gt; thùng &gt; sảnh &gt; sám cô &gt; thú &gt; đôi &gt; mậu thầu.</p><p><b>Tính chi:</b> mỗi người so với từng người còn lại, từng chi một. Thắng chi được 1 chi, thua mất 1. Thưởng khi thắng chi bằng: chi 1 tứ quý 4, thùng phá sảnh 5; chi 2 cù lũ 2, tứ quý 8, thùng phá sảnh 10; chi 3 sám cô 3. Thắng cả 3 chi (<b>sập</b>) thì nhân đôi.</p><p><b>Binh lủng</b> thua 6 chi với mỗi người. <b>Mậu binh</b> thắng trắng mỗi người, không cần so: sảnh rồng 24 chi; ba thùng, ba sảnh, lục phé bôn 6 chi.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*13,i*13+13).sort((a,b)=>hv(a)-hv(b)||su(a)-su(b)));return{id:Math.random().toString(36).slice(2,8),hands:h,arr:Array(n).fill(null),over:false,sp:null}},
 wait:st=>st.over?[]:seats(st.hands.length).filter(i=>!st.arr[i]),
 points:st=>bnRes(st).net,
 apply(st,p,a){if(st.over)return'Ván đã xong';if(a.t!=='done')return'Thao tác không hợp lệ';if(st.arr[p])return'Bạn đã xếp xong rồi';const A=a.arr;
  if(!Array.isArray(A)||A.length!==3||!A.every(Array.isArray)||A[0].length!==5||A[1].length!==5||A[2].length!==3)return'Xếp chưa đúng số lá';
  const all=A.flat().map(Number).sort((x,y)=>x-y),hh=[...st.hands[p]].sort((x,y)=>x-y);if(all.join()!==hh.join())return'Bài không khớp';
  st.arr[p]=A.map(r=>r.map(Number));if(st.arr.every(Boolean)){st.sp=st.hands.map(bnSpecial);st.over=true}return null},
 bot(st,p){return{t:'done',arr:bnBest(st.hands[p])}},
 result(st,N,me){const R=bnRes(st);const ord=seats(st.hands.length).sort((a,b)=>R.net[b]-R.net[a]);
  let h='<table class="rt"><tr><th>Người chơi</th><th>Bài (chi 3 · chi 2 · chi 1)</th><th>Tổng chi</th></tr>'+ord.map((i,k)=>`<tr><td class="${k?'':'w'}">${esc(N[i])}</td><td>${bnDesc(R.I[i])}</td><td class="${R.net[i]>0?'w':''}">${sg(R.net[i])}</td></tr>`).join('')+'</table>';
  const pairs=[...R.P].sort((x,y)=>((y.i===me||y.j===me)?1:0)-((x.i===me||x.j===me)?1:0));
  h+='<div class="pairs"><div class="lbl">So từng cặp</div>'+pairs.map(r=>{let a=r.i,b=r.j,s=r.s,chi=r.chi;if(b===me){[a,b]=[b,a];s=-s;chi=chi.map(v=>-v)}
   const A=R.I[a],B=R.I[b];let body='';
   if(r.kind==='sp'){body=s===0?'Cùng mậu binh, hòa':s>0?`${esc(N[a])} mậu binh ${A.sp[1]}, thắng trắng`:`${esc(N[b])} mậu binh ${B.sp[1]}, thắng trắng`}
   else if(r.kind==='lung'){body=s===0?'Cả hai binh lủng, hòa':s>0?`${esc(N[b])} binh lủng, thua 6 chi`:`${esc(N[a])} binh lủng, thua 6 chi`}
   else body=[0,1,2].map(k=>{const v=chi[k],ea=A.e[k],eb=B.e[k];return`<span class="ck">Chi ${k+1}: ${BNN[ea[0]]} vs ${BNN[eb[0]]} → ${v>0?esc(N[a])+' +'+v:v<0?esc(N[b])+' +'+(-v):'hòa'}</span>`}).join('')+(r.sap!=null?`<span class="ck w">Sập 3 chi: nhân đôi</span>`:'');
   return`<div class="pair"><div><b>${esc(N[a])}</b> vs <b>${esc(N[b])}</b>: <b class="${s>0?'w':''}">${s===0?'hòa':(s>0?esc(N[a]):esc(N[b]))+' ăn '+Math.abs(s)+' chi'}</b></div><div class="cks">${body}</div></div>`}).join('')+'</div>';
  return h}};

const GAMES={tl:TL,xd:XD,bc:BC,ct:CT,bn:BN};

const API={GAMES,card,cards,back,backs,esc,seats,sg,bnBest,bnSuggest,bnEval,bnLung,bnSpecial,bnRes,BNN,cmpv};
if(typeof module!=="undefined"&&module.exports)module.exports=API;else root.BAI=API;
})(this);
