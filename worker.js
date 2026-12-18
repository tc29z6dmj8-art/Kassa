// Сервер «Свободной кассы» для Cloudflare Workers.
// Нужны: KV-хранилище KASSA, секреты BOT_TOKEN и CHAT_ID, необязательная переменная ORIGIN (адрес сайта).
// Блюдо: [эмодзи, название, цена, напиток(1/0), состав]. Ингредиент: [название, ккал, Б, Ж, У, тип, доплата, аллергены].
// Тип: r — обязательный, o — входит по умолчанию (можно убрать), x — добавка за доплату.
// Аллергены: m молоко, g глютен, e яйца, f рыба, t мясо. Значения КБЖУ примерные, на одну порцию.
const M=[
['🍲','Борщ',80,0,[['Овощной бульон со свёклой',70,2,2,11,'r'],['Говядина',60,6,4,0,'o',0,'t'],['Сметана',45,1,4,1,'o',0,'m'],['Зелень',3,0,0,0,'o'],['Ржаной хлеб',60,2,0,12,'x',8,'g']]],
['🍽️','Котлета с пюре',140,0,[['Говяжья котлета',230,14,15,10,'r',0,'tg'],['Картофельное пюре',150,3,6,20,'o',0,'m'],['Томатный соус',25,0,0,6,'o'],['Овощная нарезка',20,1,0,4,'x',15]]],
['🍝','Макароны с сыром',110,0,[['Макароны',190,7,1,38,'r',0,'g'],['Сыр',110,7,9,0,'o',0,'m'],['Сливочное масло',50,0,6,0,'o',0,'m'],['Ветчина',60,5,4,0,'x',20,'t']]],
['🥞','Сырники',95,0,[['Творожные сырники',260,18,10,26,'r',0,'mge'],['Сметана',45,1,4,1,'o',0,'m'],['Варенье',60,0,0,15,'o'],['Сгущёнка',65,2,2,10,'x',10,'m']]],
['🥤','Компот',35,1,[['Компот из сухофруктов',80,0,0,20,'r'],['Сахар',40,0,0,10,'o'],['Лимон',3,0,0,1,'x',5]]],
['🥐','Булочка',40,0,[['Булочка',180,5,4,32,'r',0,'g'],['Сахарная посыпка',25,0,0,6,'o'],['Сливочное масло',50,0,6,0,'x',8,'m']]],
['🍜','Куриный суп',75,0,[['Бульон с лапшой',60,3,2,8,'r',0,'g'],['Курица',70,10,3,0,'o',0,'t'],['Морковь и картофель',35,1,0,8,'o'],['Варёное яйцо',70,6,5,1,'x',15,'e']]],
['🍛','Гречка с гуляшом',150,0,[['Гречка',165,6,2,30,'r'],['Говяжий гуляш',210,15,15,4,'o',0,'t'],['Подлива',40,1,2,5,'o',0,'g'],['Свежие овощи',20,1,0,4,'x',15]]],
['🍚','Плов с курицей',145,0,[['Рис',200,4,1,43,'r'],['Курица',160,20,8,0,'o',0,'t'],['Морковь и лук',30,1,0,7,'o'],['Доп. курица',160,20,8,0,'x',40,'t']]],
['🐟','Рыбные котлеты с рисом',135,0,[['Рыбная котлета',150,13,6,10,'r',0,'fg'],['Отварной рис',170,3,0,37,'o'],['Сметанный соус',50,1,5,1,'o',0,'m'],['Овощной салат',30,1,2,4,'x',20]]],
['🥞','Блины со сметаной',90,0,[['Блины',230,7,8,32,'r',0,'gme'],['Сметана',45,1,4,1,'o',0,'m'],['Джем',60,0,0,15,'x',10]]],
['🥗','Овощной салат',60,0,[['Огурцы и помидоры',30,1,0,6,'r'],['Растительное масло',45,0,5,0,'o'],['Зелень',3,0,0,0,'o'],['Кукуруза',30,1,0,6,'x',10],['Варёное яйцо',70,6,5,1,'x',15,'e']]],
['🍮','Творожная запеканка',100,0,[['Творожная запеканка',220,15,8,22,'r',0,'mge'],['Сметана',45,1,4,1,'o',0,'m'],['Варенье',60,0,0,15,'o'],['Изюм',30,0,0,7,'x',10]]],
['🍕','Пицца',120,0,[['Тесто и соус',170,5,3,30,'r',0,'g'],['Сыр',90,6,7,0,'o',0,'m'],['Колбаса',85,4,8,0,'o',0,'t'],['Грибы',10,1,0,1,'x',15]]],
['🍵','Чай с лимоном',25,1,[['Чай',2,0,0,0,'r'],['Лимон',3,0,0,1,'o'],['Сахар',40,0,0,10,'o'],['Мёд',30,0,0,8,'x',10]]],
['🧃','Яблочный сок',45,1,[['Яблочный сок 200 мл',90,0,0,22,'r']]]];
const L={tot:6,each:3,drinks:2}; // не больше 6 порций за заказ, одинаковых до 3, напитков до 2
const T=['1-я перемена','3-я перемена','5-я перемена'];
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hash(pw,salt){const k=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},k,256))}
const today=()=>new Date().toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
const str=(v,n)=>String(v||'').trim().slice(0,n);
const ids=a=>[...new Set((Array.isArray(a)?a:[]).filter(Number.isInteger))];
const r1=x=>Math.round(x*10)/10;
const calc=(m,rm,ad)=>{const l=m[4].filter((g,j)=>g[5]==='r'||(g[5]==='o'?!rm.includes(j):ad.includes(j))),s=k=>l.reduce((a,g)=>a+g[k],0);return{k:s(1),b:s(2),j:s(3),u:s(4),p:m[2]+l.reduce((a,g)=>a+(g[5]==='x'?g[6]:0),0)}};
const prof=(role,b)=>{const age=Math.floor(+b.age),sex=b.sex==='f'?'f':b.sex==='m'?'m':'',s=role==='s';
 if(!sex)return{e:'Укажите пол.'};
 if(s?!(age>=6&&age<=19):!(age>=18&&age<=99))return{e:s?'Возраст ученика — от 6 до 19 лет.':'Возраст родителя — от 18 до 99 лет.'};
 return{age,sex}};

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
 return{role:u.role,name:u.name,school:u.school,cl:u.cl,code:u.code,lim:u.lim,age:u.age,sex:u.sex,par:u.par||{},h:(u.h||[]).map(o=>o.x),can:gate(u,k),
 kid:k&&{name:k.name,school:k.school,cl:k.cl,age:k.age,sex:k.sex,par:k.par||{},lim:k.lim,total:k.h.reduce((a,o)=>a+o.s,0),h:k.h.map(o=>o.x)}}};
try{
 const p=new URL(req.url).pathname,b=req.method==='POST'?await req.json().catch(()=>({})):{};
 if(p==='/api/menu')return out({m:M,lim:L});
 if(p==='/api/register'){
  const name=str(b.name,40),pw=String(b.password||''),role=b.role==='p'?'p':'s',school=str(b.school,60),cl=str(b.cl,20);
  if(name.length<2||pw.length<6)return err('Имя от 2 символов, пароль от 6.');
  const pf=prof(role,b);if(pf.e)return err(pf.e);
  if(role==='s'&&(!school||!cl))return err('Ученику нужно указать школу и класс.');
  if(await get('user:'+name.toLowerCase()))return err('Такое имя уже занято.',409);
  const salt=crypto.randomUUID(),u={name,role,salt,ph:await hash(pw,salt),h:[],lim:0,age:pf.age,sex:pf.sex};
  if(role==='s'){u.school=school;u.cl=cl;u.par={};let c;do{c=String(100000+Math.floor(Math.random()*900000))}while(await get('code:'+c));u.code=c;await put('code:'+c,name.toLowerCase())}
  await put('user:'+name.toLowerCase(),u);return out({token:await session(u)})}
 if(p==='/api/login'){
  const u=await get('user:'+str(b.name,40).toLowerCase());
  if(!u||u.ph!==await hash(String(b.password||''),u.salt))return err('Неверное имя или пароль.',401);
  return out({token:await session(u)})}
 const tok=(req.headers.get('Authorization')||'').replace('Bearer ','');
 const nm=tok&&await get('sess:'+tok),u=nm&&await get('user:'+nm);
 if(!u)return err('Войдите в аккаунт.',401);
 if(p==='/api/me')return out(await view(u));
 if(p==='/api/profile'){ // для старых аккаунтов без возраста и пола
  if(u.age&&u.sex)return err('Возраст и пол уже указаны.');
  const pf=prof(u.role,b);if(pf.e)return err(pf.e);
  u.age=pf.age;u.sex=pf.sex;await put('user:'+nm,u);return out({ok:1})}
 if(p==='/api/link'){
  if(u.role!=='p')return err('Привязывать ребёнка может только родитель.');
  if(!u.age||!u.sex)return err('Сначала укажите свои возраст и пол.');
  const k=await byCode(str(b.code,10));
  if(!k||k.role!=='s')return err('Код не найден. Возьмите его в кабинете ученика.');
  if(k.age&&u.age<k.age+14)return err('Родитель должен быть старше ребёнка минимум на 14 лет. Проверьте возраст.');
  const par=k.par||{};
  if(par[u.sex]&&par[u.sex]!==u.name)return err('У ученика уже привязан родитель '+(u.sex==='m'?'мужского':'женского')+' пола. Можно привязать только двух родителей: одного мужского и одного женского пола.');
  if(u.kid&&u.kid!==k.code){const o=await byCode(u.kid);if(o&&o.par&&o.par[u.sex]===u.name){delete o.par[u.sex];await put('user:'+o.name.toLowerCase(),o)}}
  k.par={...par,[u.sex]:u.name};await put('user:'+k.name.toLowerCase(),k);
  u.kid=k.code;await put('user:'+nm,u);return out({ok:1})}
 if(p==='/api/limit'){
  const k=u.role==='p'&&await byCode(u.kid);if(!k)return err('Сначала привяжите ребёнка.');
  k.lim=Math.max(0,Math.min(10000,Math.floor(+b.lim||0)));await put('user:'+k.name.toLowerCase(),k);return out({ok:1})}
 if(p==='/api/order'){
  const k=u.role==='p'?await byCode(u.kid):null,g=gate(u,k);if(!g.ok)return err(g.m,403);
  const t=u.role==='s'?u:k,table=Math.floor(+b.table),raw=Array.isArray(b.items)?b.items:[],it2=[];let bad=raw.length>M.length;
  for(const it of raw){const m=it&&M[it.d],q=it&&it.q,rm=ids(it&&it.rm),ad=ids(it&&it.ad);
   if(!m||!Number.isInteger(q)||q<1||q>L.each||it2.some(x=>x.d===it.d)||rm.some(j=>!m[4][j]||m[4][j][5]!=='o')||ad.some(j=>!m[4][j]||m[4][j][5]!=='x')){bad=true;break}
   it2.push({d:it.d,m,q,rm,ad,c:calc(m,rm,ad)})}
  if(bad||!it2.length||!T.includes(b.time)||!(table>=1&&table<=12))return err('Выберите блюда, перемену и стол.');
  const cnt=it2.reduce((a,x)=>a+x.q,0),dr=it2.reduce((a,x)=>a+(x.m[3]?x.q:0),0);
  if(cnt>L.tot||dr>L.drinks)return err(`Слишком много: не больше ${L.tot} порций, из них напитков — до ${L.drinks}.`);
  const sum=it2.reduce((a,x)=>a+x.c.p*x.q,0),spent=t.h.filter(o=>o.d===today()).reduce((a,o)=>a+o.s,0);
  if(t.lim&&spent+sum>t.lim)return err('Превышен дневной лимит '+t.lim+' ₽.');
  const K=['k','b','j','u'].map(f=>it2.reduce((a,x)=>a+x.c[f]*x.q,0)),kb=`${Math.round(K[0])} ккал, Б ${r1(K[1])} / Ж ${r1(K[2])} / У ${r1(K[3])}`;
  const nmz=(x,a)=>a.map(j=>x.m[4][j][0].toLowerCase()).join(', ');
  const mod=x=>[x.rm.length&&'убрать: '+nmz(x,x.rm),x.ad.length&&'добавить: '+nmz(x,x.ad)].filter(Boolean).join('; ');
  const lines=it2.map(x=>`• ${x.m[1]} ×${x.q}`+(mod(x)?` (${mod(x)})`:'')).join('\n'),names=it2.map(x=>`${x.m[1]} ×${x.q}`).join(', ');
  const by=u.role==='p'?'p':'s';
  const text=`🍽 Новый заказ\nУченик: ${t.name}, ${t.cl} класс, ${t.school}`+(t.age?`, ${t.age} лет`:'')+`\nБлюда:\n${lines}\nСумма: ${sum} ₽\nКБЖУ: ${kb}\nСтол № ${table}, ${b.time}`+(by==='p'?`\nЗаказал родитель: ${u.name}`:'');
  const tg=await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.CHAT_ID,text})});
  if(!tg.ok)return err('Не удалось передать заказ в столовую. Попробуйте ещё раз.',502);
  t.h.unshift({d:today(),s:sum,by,x:`${today()}: ${names}, ${sum} ₽, ${Math.round(K[0])} ккал, стол № ${table}, ${b.time}`+(by==='p'?' · заказал родитель':'')});
  t.h=t.h.slice(0,50);await put('user:'+t.name.toLowerCase(),t);return out({ok:1})}
 return err('Не найдено',404);
}catch(e){return err('Ошибка сервера',500)}}};
