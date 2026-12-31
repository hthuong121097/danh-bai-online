/* Luật chơi và máy chơi cho 5 game bài. Dùng chung cho máy chủ (Node) và trình duyệt. */
(function(root){

const RL=['3','4','5','6','7','8','9','10','J','Q','K','A','2'],SU=['♠','♣','♦','♥'];
const rk=c=>c>>2,su=c=>c&3,nat=c=>{const r=c>>2;return r<=10?r+3:r-10},hv=c=>{const n=nat(c);return n===1?14:n};
const deck=()=>{const d=[...Array(52).keys()];for(let i=51;i>0;i--){const j=Math.random()*(i+1)|0;[d[i],d[j]]=[d[j],d[i]]}return d};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const card=(c,o='')=>{c=c|0;return`<div class="cd ${su(c)>1?'r':''} ${o}" data-c="${c}"><span class="k">${RL[rk(c)]}<br>${SU[su(c)]}</span><span class="m">${SU[su(c)]}</span></div>`};
const back=(o='')=>`<div class="cd bk ${o}"></div>`;
const backs=(n,o='sm')=>Array.from({length:Math.min(n|0,13)},()=>back(o)).join('');
const cards=(cs,o='sm')=>cs.map(c=>card(c,o)).join('');
const combs=(a,k)=>{const out=[],cur=[];const rec=s=>{if(cur.length===k){out.push(cur.slice());return}for(let i=s;i<a.length;i++){cur.push(a[i]);rec(i+1);cur.pop()}};rec(0);return out};
const seats=n=>[...Array(n).keys()];

/* ---------- Tiến lên ---------- */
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
function tlGen(h,t,n,m){const g=Array.from({length:13},()=>[]);h.forEach(c=>g[rk(c)].push(c));const out=[];
 if(t==='1')return h.filter(c=>c>m).map(c=>[c]);
 if('234'.includes(t)){const k=+t;g.forEach(x=>{if(x.length>=k)combs(x,k).forEach(y=>{if(y[k-1]>m)out.push(y)})});return out}
 if(t==='s'){for(let s=0;s+n-1<=11;s++){let ok=true;const cs=[];for(let r=s;r<s+n-1;r++){if(!g[r].length){ok=false;break}cs.push(g[r][0])}if(!ok)continue;const top=g[s+n-1].find(c=>c>m);if(top===undefined)continue;out.push([...cs,top])}return out}
 if(t==='p'){for(let s=0;s+n-1<=11;s++){let ok=true;const cs=[];for(let r=s;r<s+n-1;r++){if(g[r].length<2){ok=false;break}cs.push(g[r][0],g[r][1])}if(!ok)continue;const tp=combs(g[s+n-1],2).filter(y=>y[1]>m).sort((a,b)=>a[1]-b[1])[0];if(!tp)continue;out.push([...cs,...tp])}return out}
 return out}
function tlNew(st,i){st.cur=null;st.passed=st.passed.map(()=>false);st.turn=i;st.lead=i}
function tlAdv(st){const n=st.hands.length;for(let k=1;k<=n;k++){const i=(st.turn+k)%n;if(i===st.lead){if(!st.fin.includes(i)){tlNew(st,i);return}continue}if(st.fin.includes(i)||st.passed[i])continue;st.turn=i;return}let i=st.lead;do{i=(i+1)%n}while(st.fin.includes(i));tlNew(st,i)}
const TL={id:'tl',name:'Tiến lên miền Nam',min:2,max:4,def:4,blurb:'Đánh hết bài trước là thắng. Có chặt heo, tứ quý, đôi thông.',art:[51,50,49],
 rules:'<p>Mỗi người 13 lá. Lá nhỏ nhất là 3, rồi 4, 5… K, A, lớn nhất là 2 (heo). Cùng số thì so chất: ♠ &lt; ♣ &lt; ♦ &lt; ♥.</p><p>Được đánh lá lẻ, đôi, sám (3 lá cùng số), sảnh (từ 3 lá liền nhau, không có heo), đôi thông (từ 3 đôi liền nhau) hoặc tứ quý. Người sau phải đánh cùng kiểu, cùng số lá và lớn hơn, hoặc bỏ lượt. Đã bỏ lượt thì chờ vòng mới.</p><p>Chặt: 3 đôi thông hoặc tứ quý chặt được 1 heo; tứ quý hoặc 4 đôi thông chặt được đôi heo và 3 đôi thông; 4 đôi thông chặt được tứ quý.</p><p>Ai hết bài trước về nhất, rồi nhì, ba, bét. Ván sau người về nhất đánh trước.</p>',
 init(n,prev){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*13,i*13+13).sort((a,b)=>a-b));let s=0;if(prev&&prev.fin&&prev.fin.length===n)s=prev.fin[0];else{let m=99;h.forEach((x,i)=>{if(x[0]<m){m=x[0];s=i}})}
  return{hands:h,turn:s,lead:s,cur:null,passed:Array(n).fill(false),fin:[],over:false}},
 wait:st=>st.over?[]:[st.turn],
 apply(st,p,a){if(st.over)return'Ván đã kết thúc';if(p!==st.turn)return'Chưa tới lượt bạn';const n=st.hands.length;
  if(a.t==='pass'){if(!st.cur)return'Bạn đang được đánh tự do, không bỏ lượt được';st.passed[p]=true;tlAdv(st);return null}
  if(a.t!=='play')return'Thao tác không hợp lệ';
  const cs=[...new Set((a.c||[]).map(Number))].sort((x,y)=>x-y);if(!cs.length)return'Chọn bài để đánh';
  if(!cs.every(c=>st.hands[p].includes(c)))return'Bài không có trong tay';
  const k=tlCombo(cs);if(!k)return'Bộ bài này không hợp lệ';
  if(st.cur&&!tlBeats(k,st.cur.k))return'Bài này không chặn được';
  const prev=st.cur;st.hands[p]=st.hands[p].filter(c=>!cs.includes(c));st.cur={k,c:cs,by:p,ch:!!(prev&&prev.k.t!==k.t)};st.lead=p;
  if(!st.hands[p].length){st.fin.push(p);if(n-st.fin.length===1){st.fin.push(seats(n).find(i=>!st.fin.includes(i)));st.over=true;return null}}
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
 view(st,me,N){const n=st.hands.length,rn=i=>{const k=st.fin.indexOf(i);return k<0?'':k===n-1?'Bét':['Nhất','Nhì','Ba'][k]};
  return{seat:i=>({on:!st.over&&st.turn===i,tag:rn(i)||[st.passed[i]?'Bỏ lượt':st.turn===i?'Đang đánh':'',st.hands[i].length+' lá'].filter(Boolean).join(' · '),cs:st.over?cards(st.hands[i]):backs(st.hands[i].length)}),
   center:st.cur?`<div class="lbl">${st.cur.ch?'Chặt! ':''}${esc(N[st.cur.by])}: ${tlLabel(st.cur.k)}</div><div class="row">${cards(st.cur.c,'')}</div>`:(st.over?'':`<div class="lbl">${esc(N[st.turn])} được đánh vòng mới</div>`),
   hand:me>=0?st.hands[me]:null,pick:me>=0&&st.turn===me&&!st.over,
   ctrls:me>=0&&!st.over&&st.turn===me?[['play','Đánh',1],...(st.cur?[['pass','Bỏ lượt']]:[]),['hint','Gợi ý'],['clear','Bỏ chọn']]:[],
   status:st.over?'':st.turn===me?(st.cur?'Tới lượt bạn: chặn hoặc bỏ lượt':'Tới lượt bạn: đánh tự do'):`Chờ ${N[st.turn]}…`}},
 result(st,N){const n=st.hands.length;return'<ol>'+st.fin.map((i,k)=>`<li><span class="${k?'':'w'}">${k===n-1?'Bét':['Nhất','Nhì','Ba'][k]}</span>: ${esc(N[i])}</li>`).join('')+'</ol>'}};

/* ---------- Xì dách ---------- */
const xdVal=c=>Math.min(nat(c),10);
function xdPts(cs){let s=0,a=0;cs.forEach(c=>nat(c)===1?a++:s+=xdVal(c));const op=cs.length<=2?[1,10,11]:[1,10];let best=-1,min=99;const rec=(k,t)=>{if(k===a){if(t<=21&&t>best)best=t;if(t<min)min=t;return}op.forEach(o=>rec(k+1,t+o))};rec(0,s);return best>=0?best:min}
function xdKind(cs){if(cs.length===2){const a=cs.filter(c=>nat(c)===1).length;if(a===2)return 5;if(a===1&&cs.some(c=>nat(c)>=10))return 4}const v=xdPts(cs);if(v>21)return 0;if(cs.length===5)return 3;return 2}
function xdCmp(p,d){const a=xdKind(p),b=xdKind(d);if(!a&&!b)return 0;if(a!==b)return a>b?1:-1;const x=xdPts(p),y=xdPts(d);if(x===y)return 0;if(a===2)return x>y?1:-1;if(a===3)return x<y?1:-1;return 0}
const xdName=cs=>{const k=xdKind(cs);return k===5?'Xì bàn':k===4?'Xì dách':k===3?'Ngũ linh':k===0?'Quắc':xdPts(cs)+' điểm'};
function xdNext(st){for(let i=st.turn+1;i<st.hands.length;i++)if(!st.stood[i]){st.turn=i;return}st.turn=-1;while(xdPts(st.dl)<16&&st.dl.length<5)st.dl.push(st.d.pop());st.over=true}
const XD={id:'xd',name:'Xì dách',min:1,max:6,def:4,blurb:'Rút bài cho gần 21 điểm nhất, so với nhà cái.',art:[44,43],
 rules:'<p>Mỗi người 2 lá, so với nhà cái (máy làm cái). 10, J, Q, K tính 10 điểm. A tính 1, 10 hoặc 11; khi đã có từ 3 lá thì A chỉ tính 1 hoặc 10.</p><p>Xì bàn (2 lá A) &gt; Xì dách (A với 10, J, Q hoặc K) &gt; Ngũ linh (5 lá không quá 21) &gt; điểm cao hơn. Quá 21 là quắc.</p><p>Dưới 16 điểm (non) phải rút thêm, tối đa 5 lá. Nhà cái rút tới khi đủ 16. Cùng quắc thì hòa.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push([d.pop(),d.pop()]);const st={hands:h,dl:[d.pop(),d.pop()],d,stood:Array(n).fill(false),turn:-1,over:false};
  if(xdKind(st.dl)>=4){st.stood.fill(true);st.over=true;return st}
  h.forEach((x,i)=>{if(xdKind(x)>=4)st.stood[i]=true});xdNext(st);return st},
 wait:st=>st.over?[]:[st.turn],
 apply(st,p,a){if(st.over)return'Ván đã xong';if(p!==st.turn)return'Chưa tới lượt bạn';const h=st.hands[p];
  if(a.t==='hit'){if(h.length>=5)return'Đã đủ 5 lá';h.push(st.d.pop());if(xdPts(h)>21||h.length===5){st.stood[p]=true;xdNext(st)}return null}
  if(a.t==='stand'){if(xdPts(h)<16)return'Chưa đủ 16 điểm (non), phải rút thêm';st.stood[p]=true;xdNext(st);return null}
  return'Thao tác không hợp lệ'},
 bot(st,p){const h=st.hands[p],v=xdPts(h);return{t:v<16||(v<18&&h.length<4&&Math.random()<.35)?'hit':'stand'}},
 view(st,me,N){const res=i=>['Thua','Hòa','Thắng'][xdCmp(st.hands[i],st.dl)+1];
  return{seat:i=>({on:st.turn===i,tag:st.over?res(i)+' · '+xdName(st.hands[i]):st.stood[i]?'Đã dằn':st.turn===i?'Đang rút':'',cs:st.over?cards(st.hands[i]):backs(st.hands[i].length)}),
   center:`<div class="lbl">Nhà cái${st.over?': '+xdName(st.dl):''}</div><div class="row">${st.over?cards(st.dl,''):backs(st.dl.length,'')}</div>`,
   hand:me>=0?st.hands[me]:null,tag:me>=0?xdName(st.hands[me])+(st.over?' · '+res(me):''):'',
   ctrls:me>=0&&!st.over&&st.turn===me?[['hit','Rút bài',1],['stand','Dằn']]:[],
   status:st.over?'':st.turn===me?'Tới lượt bạn (từ 16 điểm mới được dằn)':`Chờ ${N[st.turn]}…`}},
 result(st,N){return'<ol>'+st.hands.map((h,i)=>{const r=xdCmp(h,st.dl);return`<li><b>${esc(N[i])}</b>: ${xdName(h)} · <span class="${r>0?'w':''}">${['Thua','Hòa','Thắng'][r+1]}</span></li>`}).join('')+'</ol>'}};

/* ---------- Bài cào ---------- */
const bcPts=cs=>cs.every(c=>nat(c)>=11)?10:cs.reduce((s,c)=>s+Math.min(nat(c),10),0)%10;
const bcTop=cs=>Math.max(...cs.map(c=>[1,0,3,2][su(c)]*20+hv(c)));
const bcName=cs=>{const p=bcPts(cs);return p===10?'Ba tây':p===0?'Bù':p+' nút'};
const bcRank=st=>seats(st.hands.length).sort((a,b)=>bcPts(st.hands[b])-bcPts(st.hands[a])||bcTop(st.hands[b])-bcTop(st.hands[a]));
const BC={id:'bc',name:'Bài cào (ba cây)',min:2,max:6,def:4,blurb:'Mỗi người 3 lá, ai nhiều nút nhất thắng. Ba tây là to nhất.',art:[34,39,40],
 rules:'<p>Mỗi người 3 lá. A tính 1, 2 đến 9 tính theo số, 10, J, Q, K tính 10. Nút là chữ số hàng đơn vị của tổng điểm, ví dụ 7 + 8 + 5 = 20 là bù (0 nút).</p><p>Ba tây (cả 3 lá là J, Q, K) lớn nhất, sau đó tới 9 nút, 8 nút… Bằng nút thì so chất của lá cao nhất: ♦ &gt; ♥ &gt; ♠ &gt; ♣.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*3,i*3+3));return{hands:h,open:Array(n).fill(false),over:false}},
 wait:st=>st.over?[]:seats(st.hands.length).filter(i=>!st.open[i]),
 apply(st,p,a){if(st.over)return'Ván đã xong';if(a.t!=='flip')return'Thao tác không hợp lệ';if(st.open[p])return'Bạn đã lật rồi';st.open[p]=true;if(st.open.every(Boolean))st.over=true;return null},
 bot:()=>({t:'flip'}),
 view(st,me,N){return{seat:i=>({on:!st.open[i],tag:st.open[i]?bcName(st.hands[i]):'Chưa lật',cs:st.open[i]?cards(st.hands[i]):backs(3)}),
  center:st.over?'':'<div class="lbl">Mọi người lật bài để so nút</div>',
  hand:me>=0?st.hands[me]:null,down:me>=0&&!st.open[me],tag:me>=0&&st.open[me]?bcName(st.hands[me]):'',
  ctrls:me>=0&&!st.open[me]?[['flip','Lật bài',1]]:[],status:st.over?'':me>=0&&st.open[me]?'Chờ mọi người lật…':''}},
 result(st,N){return'<ol>'+bcRank(st).map((i,k)=>`<li><b>${esc(N[i])}</b>: ${bcName(st.hands[i])}${k?'':' · <span class="w">Thắng</span>'}</li>`).join('')+'</ol>'}};

/* ---------- Cát tê ---------- */
const CT={id:'ct',name:'Cát tê',min:2,max:6,def:4,blurb:'6 lá, đánh 6 vòng. Giữ được vòng cuối là thắng.',art:[46,14],
 rules:'<p>Mỗi người 6 lá, đánh 6 vòng. Lá lớn nhất là A, nhỏ nhất là 2.</p><p>Người đi đầu đánh 1 lá ngửa. Người sau đánh 1 lá cùng chất và lớn hơn để giành vòng, hoặc úp 1 lá bất kỳ. Cuối vòng, ai giữ lá lớn nhất thì ăn vòng và đi đầu vòng sau.</p><p>Hết 4 vòng đầu, ai chưa ăn vòng nào bị loại. Người ăn vòng thứ 6 thắng ván.</p>',
 init(n,prev){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*6,i*6+6).sort((a,b)=>su(a)-su(b)||hv(a)-hv(b)));const L=prev&&prev.win>=0&&prev.win<n?prev.win:0;
  return{hands:h,round:1,turn:L,trick:[],best:null,wins:Array(n).fill(0),out:Array(n).fill(false),over:false,win:-1,last:null}},
 wait:st=>st.over?[]:[st.turn],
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
  const tr=show.map(t=>`<figure>${t.u?card(t.c,(lead?st.last.w===t.s&&t.u:st.best&&st.best.c===t.c)?'win':''):back()}<figcaption>${esc(N[t.s])}</figcaption></figure>`).join('');
  return{seat:i=>({on:!st.over&&st.turn===i,tag:st.out[i]?'Bị loại':`Ăn ${st.wins[i]} vòng`,cs:backs(st.hands[i].length)}),
   center:`<div class="lbl">${st.over?'Hết ván':`Vòng ${st.round}/6${st.round>=5?' · chung kết':''}`}</div><div class="row trick">${tr}</div>${lead&&st.last?`<p class="mut" style="margin:0">${esc(N[st.last.w])} ăn vòng ${st.last.r}</p>`:''}`,
   hand:me>=0?st.hands[me]:null,pick:me>=0&&st.turn===me&&!st.over,max:1,
   ctrls:me>=0&&!st.over&&st.turn===me?(lead?[['play','Đánh',1]]:[['play','Đánh lớn hơn',1],['fold','Úp bài']]):[],
   status:st.over?'':me>=0&&st.out[me]?'Bạn đã bị loại ván này':st.turn===me?(lead?'Bạn đi đầu: chọn 1 lá để đánh':'Chọn 1 lá: đánh cùng chất lớn hơn, hoặc úp'):`Chờ ${N[st.turn]}…`}},
 result(st,N){return`<p class="w" style="margin:0">${esc(N[st.win])} thắng ván!</p>`}};

/* ---------- Binh ---------- */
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
function bnSpecial(h){const v=h.map(hv);if(new Set(v).size===13)return[3,'Sảnh rồng'];
 const sc=[0,0,0,0];h.forEach(c=>sc[su(c)]++);if(['3,5,5','5,8','3,10','13'].includes(sc.filter(Boolean).sort((a,b)=>a-b).join()))return[2,'Ba thùng'];
 const cnt={};v.forEach(x=>cnt[x]=(cnt[x]||0)+1);if(Object.values(cnt).reduce((s,n)=>s+(n>>1),0)>=6)return[1,'Lục phé bôn'];return null}
function bnRes(st){const n=st.hands.length,I=st.hands.map((h,i)=>({sp:bnSpecial(h),e:st.arr[i].map(bnEval),l:bnLung(st.arr[i])})),M=seats(n).map(()=>Array(n).fill(0));
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const a=I[i],b=I[j];let s=0;
  if(a.sp||b.sp){const x=a.sp?a.sp[0]:0,y=b.sp?b.sp[0]:0;s=x===y?0:x>y?6:-6}
  else if(a.l||b.l)s=a.l&&b.l?0:a.l?-6:6;
  else{for(let k=0;k<3;k++)s+=cmpv(a.e[k],b.e[k]);if(Math.abs(s)===3)s*=2}
  M[i][j]=s;M[j][i]=-s}
 return{I,M,net:M.map(r=>r.reduce((a,b)=>a+b,0))}}
let C13,C8;
function bnBest(h){C13=C13||combs(seats(13),5);C8=C8||combs(seats(8),5);const cache=new Map(),ev=ix=>{const k=ix.join();let e=cache.get(k);if(!e){e=eval5(ix.map(i=>h[i]));cache.set(k,e)}return e};
 const sc=e=>e[0]+(e[1]||0)/15+(e[2]||0)/225;let best=null,bs=-1;
 for(const a of C13){const ea=ev(a),rest=seats(13).filter(i=>!a.includes(i));
  for(const bi of C8){const b=bi.map(i=>rest[i]),eb=ev(b);if(cmpv(ea,eb)<0)continue;const c=rest.filter(i=>!b.includes(i)),ec=eval3(c.map(i=>h[i]));if(cmpv(eb,ec)<0)continue;
   const s=sc(ea)+sc(eb)*1.2+sc(ec)*1.5;if(s>bs){bs=s;best=[a,b,c]}}}
 return best.map(x=>x.map(i=>h[i]))}
const BN={id:'bn',name:'Binh (xập xám)',min:2,max:4,def:4,blurb:'Xếp 13 lá thành 3 chi rồi so từng chi với mọi người.',art:[31,35,39,43,47],
 rules:'<p>Mỗi người 13 lá, xếp thành 3 chi: chi 1 và chi 2 mỗi chi 5 lá, chi 3 có 3 lá. Chi 1 phải mạnh hơn hoặc bằng chi 2, chi 2 mạnh hơn hoặc bằng chi 3, nếu không là binh lủng.</p><p>Thứ tự mạnh: thùng phá sảnh &gt; tứ quý &gt; cù lũ &gt; thùng &gt; sảnh &gt; sám cô &gt; thú &gt; đôi &gt; mậu thầu.</p><p>So từng chi với từng người: thắng 1 chi được 1, thua mất 1; thắng cả 3 chi (sập) tính gấp đôi. Mậu binh (sảnh rồng, ba thùng, lục phé bôn) thắng trắng 6 chi, binh lủng thua trắng 6 chi.</p>',
 init(n){const d=deck(),h=[];for(let i=0;i<n;i++)h.push(d.slice(i*13,i*13+13).sort((a,b)=>hv(a)-hv(b)||su(a)-su(b)));return{id:Math.random().toString(36).slice(2,8),hands:h,arr:Array(n).fill(null),over:false}},
 wait:st=>st.over?[]:seats(st.hands.length).filter(i=>!st.arr[i]),
 apply(st,p,a){if(st.over)return'Ván đã xong';if(a.t!=='done')return'Thao tác không hợp lệ';if(st.arr[p])return'Bạn đã xếp xong rồi';const A=a.arr;
  if(!Array.isArray(A)||A.length!==3||!A.every(Array.isArray)||A[0].length!==5||A[1].length!==5||A[2].length!==3)return'Xếp chưa đúng số lá';
  const all=A.flat().map(Number).sort((x,y)=>x-y),hh=[...st.hands[p]].sort((x,y)=>x-y);if(all.join()!==hh.join())return'Bài không khớp';
  st.arr[p]=A.map(r=>r.map(Number));if(st.arr.every(Boolean))st.over=true;return null},
 bot(st,p){return{t:'done',arr:bnBest(st.hands[p])}},
 result(st,N){const R=bnRes(st);return'<ol>'+seats(st.hands.length).sort((a,b)=>R.net[b]-R.net[a]).map((i,k)=>{const x=R.I[i],d=x.sp?'Mậu binh: '+x.sp[1]:x.l?'Binh lủng':[2,1,0].map(j=>BNN[x.e[j][0]]).join(' · ');return`<li><b class="${k?'':'w'}">${esc(N[i])}</b>: ${R.net[i]>0?'+':''}${R.net[i]} chi <span class="mut">(${d})</span></li>`}).join('')+'</ol>'}};

const GAMES={tl:TL,xd:XD,bc:BC,ct:CT,bn:BN};

const API={GAMES,card,cards,back,backs,esc,seats,bnBest,bnEval,bnLung,bnSpecial,bnRes,BNN,cmpv};
if(typeof module!=="undefined"&&module.exports)module.exports=API;else root.BAI=API;
})(this);
