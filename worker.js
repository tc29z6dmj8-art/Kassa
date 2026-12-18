// Сервер «Свободной кассы» для Cloudflare Workers.
// Нужны: KV-хранилище KASSA, секреты BOT_TOKEN и CHAT_ID, необязательная переменная ORIGIN (адрес сайта).
const M=[['Борщ',80],['Котлета с пюре',140],['Макароны с сыром',110],['Сырники',95],['Компот',35],['Булочка',40],['Куриный суп',75],['Гречка с гуляшом',150],['Плов с курицей',145],['Рыбные котлеты с рисом',135],['Блины со сметаной',90],['Овощной салат',60],['Творожная запеканка',100],['Пицца',120],['Чай с лимоном',25],['Яблочный сок',45]];
const T=['1-я перемена','3-я перемена','5-я перемена'];
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hash(pw,salt){const k=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},k,256))}
const today=()=>new Date().toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
const str=(v,n)=>String(v||'').trim().slice(0,n);

export default{async fetch(req,env){
const cors={'Access-Control-Allow-Origin':env.ORIGIN||'*','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const out=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,'Content-Type':'application/json'}});
const err=(m,s=400)=>out({error:m},s);
if(req.method==='OPTIONS')return new Response(null,{headers:cors});
const get=async k=>JSON.parse(await env.KASSA.get(k)||'null'),put=(k,v,o)=>env.KASSA.put(k,JSON.stringify(v),o);
const byCode=async c=>{const n=c&&await get('code:'+c);return n?await get('user:'+n):null};
const session=async u=>{const t=crypto.randomUUID();await put('sess:'+t,u.name.toLowerCase(),{expirationTtl:2592000});return t};
const gate=(u,k)=>{
 if(u.role==='s')return u.h.some(o=>o.d===today()&&o.by==='p')?{ok:0,m:'Родитель уже заказал вам обед на сегодня.'}:{ok:1};
 if(!k)return{ok:0,m:'Привяжите ребёнка в кабинете, чтобы заказывать за него.'};
 return k.h.some(o=>o.d===today())?{ok:0,m:'Ребёнок уже заказал обед сегодня. Родитель может заказать, только если ученик не заказал сам.'}:{ok:1}};
const view=async u=>{const k=u.role==='p'?await byCode(u.kid):null;
 return{role:u.role,name:u.name,school:u.school,cl:u.cl,code:u.code,lim:u.lim,h:(u.h||[]).map(o=>o.x),can:gate(u,k),
 kid:k&&{name:k.name,school:k.school,cl:k.cl,lim:k.lim,total:k.h.reduce((a,o)=>a+o.s,0),h:k.h.map(o=>o.x)}}};
try{
 const p=new URL(req.url).pathname,b=req.method==='POST'?await req.json().catch(()=>({})):{};
 if(p==='/api/register'){
  const name=str(b.name,40),pw=String(b.password||''),role=b.role==='p'?'p':'s',school=str(b.school,60),cl=str(b.cl,20);
  if(name.length<2||pw.length<6)return err('Имя от 2 символов, пароль от 6.');
  if(role==='s'&&(!school||!cl))return err('Ученику нужно указать школу и класс.');
  if(await get('user:'+name.toLowerCase()))return err('Такое имя уже занято.',409);
  const salt=crypto.randomUUID(),u={name,role,salt,ph:await hash(pw,salt),h:[],lim:0};
  if(role==='s'){u.school=school;u.cl=cl;let c;do{c=String(100000+Math.floor(Math.random()*900000))}while(await get('code:'+c));u.code=c;await put('code:'+c,name.toLowerCase())}
  await put('user:'+name.toLowerCase(),u);return out({token:await session(u)})}
 if(p==='/api/login'){
  const u=await get('user:'+str(b.name,40).toLowerCase());
  if(!u||u.ph!==await hash(String(b.password||''),u.salt))return err('Неверное имя или пароль.',401);
  return out({token:await session(u)})}
 const tok=(req.headers.get('Authorization')||'').replace('Bearer ','');
 const nm=tok&&await get('sess:'+tok),u=nm&&await get('user:'+nm);
 if(!u)return err('Войдите в аккаунт.',401);
 if(p==='/api/me')return out(await view(u));
 if(p==='/api/link'){
  const k=await byCode(str(b.code,10));
  if(u.role!=='p'||!k||k.role!=='s')return err('Код не найден. Возьмите его в кабинете ученика.');
  u.kid=k.code;await put('user:'+nm,u);return out({ok:1})}
 if(p==='/api/limit'){
  const k=u.role==='p'&&await byCode(u.kid);if(!k)return err('Сначала привяжите ребёнка.');
  k.lim=Math.max(0,Math.min(10000,Math.floor(+b.lim||0)));await put('user:'+k.name.toLowerCase(),k);return out({ok:1})}
 if(p==='/api/order'){
  const k=u.role==='p'?await byCode(u.kid):null,g=gate(u,k);if(!g.ok)return err(g.m,403);
  const t=u.role==='s'?u:k,items=[...new Set(Array.isArray(b.items)?b.items:[])].filter(i=>Number.isInteger(i)&&M[i]);
  const table=Math.floor(+b.table);
  if(!items.length||items.length>16||!T.includes(b.time)||!(table>=1&&table<=12))return err('Выберите блюда, перемену и стол.');
  const sum=items.reduce((a,i)=>a+M[i][1],0),spent=t.h.filter(o=>o.d===today()).reduce((a,o)=>a+o.s,0);
  if(t.lim&&spent+sum>t.lim)return err('Превышен дневной лимит '+t.lim+' ₽.');
  const by=u.role==='p'?'p':'s',names=items.map(i=>M[i][0]).join(', ');
  const text=`🍽 Новый заказ\nУченик: ${t.name}, ${t.cl} класс, ${t.school}\nБлюда: ${names}\nСумма: ${sum} ₽\nСтол № ${table}, ${b.time}`+(by==='p'?`\nЗаказал родитель: ${u.name}`:'');
  const tg=await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.CHAT_ID,text})});
  if(!tg.ok)return err('Не удалось передать заказ в столовую. Попробуйте ещё раз.',502);
  t.h.unshift({d:today(),s:sum,by,x:`${today()}: ${names}, ${sum} ₽, стол № ${table}, ${b.time}`+(by==='p'?' · заказал родитель':'')});
  t.h=t.h.slice(0,50);await put('user:'+t.name.toLowerCase(),t);return out({ok:1})}
 return err('Не найдено',404);
}catch(e){return err('Ошибка сервера',500)}}};
