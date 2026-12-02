const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const MODEL=process.env.GEMINI_MODEL||'gemini-2.5-flash';
const ROLES=[['Analyse du marché','Résume le contexte de marché visible dans les données.'],['Analyse technique','Analyse tendance, supports/résistances, volatilité sur les bougies.'],['Stratégie','Propose une idée (achat/vente/attente) avec stop-loss obligatoire.'],['Gestion du risque','Évalue le risque. Termine par une ligne JSON: {"block":true|false,"reason":"..."}'],['Vérification critique','Conteste les analyses précédentes, signale les désaccords.'],['Décision','Prépare une proposition finale (jamais exécutée automatiquement).']];
function createServer(o={}){
 const DATA=o.dataDir||process.env.DATA_DIR||path.join(__dirname,'data');
 const SECRET=o.secret??process.env.APP_SECRET??'',PASS=o.pass??process.env.APP_PASSWORD??'',BRIDGE=o.bridge??process.env.BRIDGE_TOKEN??'';
 fs.mkdirSync(DATA,{recursive:true});const KF=path.join(DATA,'gemini.key.enc');
 const S={status:fs.existsSync(KF)?'saved':'not_configured',killed:false,logs:[],data:null,ref:null,risk:{maxDailyLossPct:2,maxRiskPerTradePct:1}};
 const log=(m)=>{S.logs.push({t:new Date().toISOString(),m:String(m).slice(0,300)});if(S.logs.length>200)S.logs.shift()};
 const ck=()=>crypto.scryptSync(SECRET,'trading-ia',32);
 const save=k=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',ck(),iv),e=Buffer.concat([c.update(k,'utf8'),c.final()]);fs.writeFileSync(KF,Buffer.concat([iv,c.getAuthTag(),e]),{mode:0o600})};
 const load=()=>{const b=fs.readFileSync(KF),d=crypto.createDecipheriv('aes-256-gcm',ck(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')};
 async function call(prompt,img){const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':load()},body:JSON.stringify({contents:[{parts:[{text:prompt},...(img?[{inlineData:{mimeType:img.mime,data:img.data}}]:[])]}]})});
  if(!r.ok)throw new Error('Gemini HTTP '+r.status);const j=await r.json();return j.candidates?.[0]?.content?.parts?.map(p=>p.text).join('')||''}
 const gem=(p,i)=>{if(S.status!=='connected')throw new Error('Gemini non connecté');return call(p,i)};
 const body=req=>new Promise((res,rej)=>{let s='',big=false;req.on('error',rej);req.on('data',c=>{if(big)return;s+=c;if(s.length>8e6){big=true;s='';rej(Object.assign(new Error('Requête trop volumineuse'),{status:413}));req.resume()}});req.on('end',()=>{if(big)return;try{res(s?JSON.parse(s):{})}catch{rej(new Error('JSON invalide'))}})});
 const age=()=>S.data?Math.round((Date.now()-S.data.ts)/1000):null;
 return http.createServer(async(req,res)=>{
  res.on('error',()=>{});
  const send=(c,j)=>{if(res.headersSent||res.writableEnded||res.destroyed)return;res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(j))};
  const u=req.url.split('?')[0];
  try{
   if(req.method==='GET'&&(u==='/'||u==='/index.html')){const page=fs.readFileSync(path.join(__dirname,'public','index.html'));res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(page)}
   if(u==='/api/mt5/candles'&&req.method==='POST'){ // pont MT5 : jeton dédié
    if(!BRIDGE||req.headers['x-bridge-token']!==BRIDGE)return send(401,{error:'jeton pont invalide'});
    const b=await body(req);if(!b.symbol||!b.timeframe||!Array.isArray(b.candles)||!b.candles.length)return send(400,{error:'données invalides'});
    S.data={symbol:b.symbol,timeframe:b.timeframe,candles:b.candles.slice(-200),ts:Date.now()};log('Bougies reçues du pont MT5: '+b.symbol+' '+b.timeframe);return send(200,{ok:true})}
   if(!u.startsWith('/api/'))return send(404,{error:'introuvable'});
   if(!PASS||req.headers['x-app-password']!==PASS)return send(401,{error:'mot de passe requis'});
   if(u==='/api/state'&&req.method==='GET')return send(200,{gemini:S.status,hasKey:fs.existsSync(KF),killed:S.killed,mt5:S.data?(age()<120?'connected':'data_unavailable'):'not_connected',ref:S.ref,symbol:S.data?.symbol||null,timeframe:S.data?.timeframe||null,dataAgeSec:age(),risk:S.risk,mode:'DEMO',logs:S.logs.slice(-50)});
   if(u==='/api/gemini/key'&&req.method==='POST'){const{key}=await body(req);if(!SECRET)return send(500,{error:'APP_SECRET manquant côté serveur'});
    if(typeof key!=='string'||key.trim().length<20)return send(400,{error:'clé invalide'});save(key.trim());S.status='saved';log('Clé Gemini enregistrée (non testée)');return send(200,{status:S.status})}
   if(u==='/api/gemini/key'&&req.method==='DELETE'){if(fs.existsSync(KF))fs.unlinkSync(KF);S.status='not_configured';log('Clé Gemini retirée');return send(200,{status:S.status})}
   if(u==='/api/gemini/test'&&req.method==='POST'){if(!fs.existsSync(KF))return send(400,{error:'Aucune clé enregistrée',status:'not_configured'});
    S.status='testing';try{const t=await call('Réponds uniquement: OK');if(!t.trim())throw new Error('réponse vide');S.status='connected';log('Test Gemini réussi')}catch(e){S.status='failed';log('Échec test Gemini: '+e.message)}return send(200,{status:S.status})}
   if(u==='/api/kill'&&req.method==='POST'){const{on}=await body(req);S.killed=!!on;log('Arrêt d\'urgence '+(S.killed?'ACTIVÉ':'levé'));return send(200,{killed:S.killed})}
   if(u==='/api/screenshot'&&req.method==='POST'){
    if(S.status!=='connected')return send(409,{error:'Clé Gemini non testée avec succès'});
    const{image,mime}=await body(req);if(typeof image!=='string'||image.length<100||!/^image\/(jpeg|png|webp)$/.test(mime||''))return send(400,{error:'image invalide'});
    const t=await gem('Cette image est une capture d\'un graphique MetaTrader 5. Identifie l\'instrument et l\'unité de temps affichés. Réponds uniquement par un JSON: {"symbol":"EURUSD","timeframe":"M5"}. Si tu ne les vois pas clairement, mets des chaînes vides.',{mime,data:image});
    let j={};try{j=JSON.parse(t.match(/\{[\s\S]*\}/)[0])}catch{}
    const sym=String(j.symbol||'').trim().toUpperCase(),tf=String(j.timeframe||'').trim().toUpperCase();
    if(!/^[A-Z0-9._#-]{3,20}$/.test(sym)||!/^[A-Z0-9]{2,4}$/.test(tf)){log('Capture: instrument non reconnu');return send(422,{error:'Instrument ou unité de temps non reconnus. Envoie une capture plus nette (nom du marché visible en haut à gauche).'})}
    S.ref={symbol:sym,timeframe:tf};log('Capture reconnue: '+sym+' '+tf);return send(200,{ref:S.ref})}
   if(u==='/api/analyze'&&req.method==='POST'){
    if(S.status!=='connected')return send(409,{error:'Clé Gemini non testée avec succès'});
    if(S.killed)return send(423,{error:'Arrêt d\'urgence actif'});
    if(!S.ref)return send(409,{error:'Envoie d\'abord une capture du graphique MT5'});
    if(!S.data||age()>120)return send(503,{error:'Données de marché indisponibles (pont MT5 absent ou périmé)'});
    if(S.data.symbol.toUpperCase()!==S.ref.symbol)return send(503,{error:'Les données reçues de MT5 ('+S.data.symbol+') ne correspondent pas à la capture ('+S.ref.symbol+')'});
    const ctx=`Instrument ${S.data.symbol} ${S.data.timeframe}. Bougies récentes (JSON): ${JSON.stringify(S.data.candles.slice(-60))}. Compte DÉMO. Aucune certitude, aucun gain garanti. Réponds en français, court.`;
    const out=[];let blocked=false,reason='';
    for(const[role,ins]of ROLES){const prev=out.map(a=>`[${a.role}] ${a.text}`).join('\n');const text=await gem(`Tu es l'agent "${role}". ${ins}\n${ctx}\nAnalyses précédentes:\n${prev}`);out.push({role,text});
     if(role==='Gestion du risque'){const m=text.match(/\{[^{}]*"block"[^{}]*\}/);try{const j=JSON.parse(m[0]);blocked=j.block!==false;reason=j.reason||''}catch{blocked=true;reason='Réponse du risque illisible: blocage par sécurité'}}}
    log('Analyse terminée'+(blocked?' — BLOQUÉE par le risque':''));return send(200,{agents:out,blocked,reason,executed:false})}
   send(404,{error:'introuvable'});
  }catch(e){const msg=e.code==='ENOENT'?'Fichier introuvable : vérifie que public/index.html existe':e.message;log('Erreur: '+msg);send(e.status||500,{error:msg})}
 })}
module.exports={createServer};
if(require.main===module){if(!process.env.APP_PASSWORD||!process.env.APP_SECRET){console.error('APP_PASSWORD et APP_SECRET sont obligatoires');process.exit(1)}
 createServer().listen(process.env.PORT||3000,()=>console.log('OK'))}
