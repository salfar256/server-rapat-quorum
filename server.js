// Quorum — server produksi: HTTP + WebSocket, ruang terpisah, penyimpanan, TLS opsional.
const http  = require('http');
const https = require('https');
const fs    = require('fs');
const path  = require('path');
const { WebSocketServer } = require('ws');
const { URL } = require('url');

const PORT        = process.env.PORT || 8080;
const HOST        = process.env.HOST || '0.0.0.0';
const DATA_FILE   = process.env.DATA_FILE   || path.join(__dirname, 'data', 'rooms.json');
const CLIENT_FILE = process.env.CLIENT_FILE || path.join(__dirname, 'quorum.html');
const CERT_PATH   = process.env.CERT_PATH;
const KEY_PATH    = process.env.KEY_PATH;

// ---------- ruang & penyimpanan ----------
const rooms = new Map(); // roomId -> {state, rev, editorId, editorName, clients:Set}
const roomObj = id => {
  if (!rooms.has(id)) rooms.set(id, { state:null, rev:0, editorId:null, editorName:null, clients:new Set() });
  return rooms.get(id);
};
function loadData(){
  try{
    const obj = JSON.parse(fs.readFileSync(DATA_FILE,'utf8'));
    for (const [id,r] of Object.entries(obj))
      rooms.set(id, { state:r.state||null, rev:r.rev||0, editorId:null, editorName:null, clients:new Set() });
    console.log(`Memuat ${rooms.size} ruang dari ${DATA_FILE}`);
  }catch(e){ console.log('Belum ada data tersimpan — mulai bersih.'); }
}
let saveTimer=null;
const scheduleSave = () => { if(!saveTimer) saveTimer=setTimeout(()=>{ saveTimer=null; saveNow(); },1500); };
function saveNow(){
  try{
    fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true});
    const obj={}; for(const [id,r] of rooms) obj[id]={state:r.state,rev:r.rev};
    fs.writeFileSync(DATA_FILE, JSON.stringify(obj));
  }catch(e){ console.error('Gagal menyimpan:', e.message); }
}

// ---------- HTTP: sajikan klien + health ----------
const serveClient = res => fs.readFile(CLIENT_FILE,(err,buf)=>{
  if(err){ res.writeHead(404); return res.end('quorum.html tidak ditemukan'); }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}); res.end(buf);
});
function httpHandler(req,res){
  const p = req.url.split('?')[0];
  if(p==='/health'){ res.writeHead(200,{'Content-Type':'application/json'}); return res.end(JSON.stringify({ok:true,rooms:rooms.size})); }
  if(p==='/' || p==='/quorum.html') return serveClient(res);
  res.writeHead(404); res.end('Not found');
}

const useTLS = CERT_PATH && KEY_PATH;
const server = useTLS
  ? https.createServer({ cert:fs.readFileSync(CERT_PATH), key:fs.readFileSync(KEY_PATH) }, httpHandler)
  : http.createServer(httpHandler);

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server });
const broadcast = (room,obj,except) => { const msg=JSON.stringify(obj); for(const ws of room.clients) if(ws.readyState===1 && ws!==except) ws.send(msg); };
const control  = r => ({ type:'control',  editorId:r.editorId, editorName:r.editorName });
const presence = r => ({ type:'presence', count:r.clients.size });

wss.on('connection',(ws,req)=>{
  let roomId='default';
  try{ roomId=(new URL(req.url,'http://x').searchParams.get('room')||'default').slice(0,60); }catch(e){}
  const room=roomObj(roomId);
  room.clients.add(ws); ws.meta=null; ws.isAlive=true;
  ws.on('pong',()=>{ ws.isAlive=true; });
  ws.on('message',raw=>{
    let m; try{ m=JSON.parse(raw); }catch{ return; }
    if(m.type==='hello'){
      ws.meta={id:m.id,name:m.name};
      ws.send(JSON.stringify({type:'welcome',control:{editorId:room.editorId,editorName:room.editorName},rev:room.rev,state:room.state,room:roomId}));
      broadcast(room,presence(room));
    }else if(m.type==='claim'){
      if(!ws.meta) return;
      if(!room.editorId){ room.editorId=ws.meta.id; room.editorName=ws.meta.name; broadcast(room,control(room)); }
      else ws.send(JSON.stringify(control(room)));
    }else if(m.type==='release'){
      if(ws.meta && room.editorId===ws.meta.id){ room.editorId=null; room.editorName=null; broadcast(room,control(room)); }
    }else if(m.type==='state'){
      if(ws.meta && room.editorId===ws.meta.id){ room.state=m.state; room.rev=m.rev; broadcast(room,{type:'state',rev:room.rev,state:room.state},ws); scheduleSave(); }
    }
  });
  ws.on('close',()=>{
    room.clients.delete(ws);
    if(ws.meta && room.editorId===ws.meta.id){ room.editorId=null; room.editorName=null; broadcast(room,control(room)); }
    broadcast(room,presence(room));
  });
});

// bersihkan koneksi mati
const pinger=setInterval(()=>{ for(const ws of wss.clients){ if(ws.isAlive===false){ ws.terminate(); continue; } ws.isAlive=false; try{ws.ping();}catch(e){} } },30000);

loadData();
server.listen(PORT,HOST,()=>{
  const proto=useTLS?'https':'http', wsp=useTLS?'wss':'ws';
  console.log(`Quorum server: ${proto}://${HOST}:${PORT}  ·  WebSocket: ${wsp}://${HOST}:${PORT}`);
});

function shutdown(){ console.log('\nMenyimpan & menutup...'); clearInterval(pinger); saveNow(); server.close(()=>process.exit(0)); setTimeout(()=>process.exit(0),2000); }
process.on('SIGINT',shutdown); process.on('SIGTERM',shutdown);
