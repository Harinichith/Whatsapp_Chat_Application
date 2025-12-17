// Enhanced static chat frontend: message statuses (sent/delivered/read), reactions, typing, presence
const bcSupported = typeof BroadcastChannel !== 'undefined'
const channel = bcSupported ? new BroadcastChannel('whatsweb') : null
let username = ''
let currentRoom = 'global'

const $ = id => document.getElementById(id)
const messagesEl = $('messages')
const contactsEl = $('contactsList')
const searchEl = $('search')
const chatNameEl = $('chatName')
const chatStatusEl = $('chatStatus')
const messageInput = $('messageInput')

// helpers
const now = ts => new Date(ts)
const fmtTime = ts => { const d = now(ts); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
function uid(){ return Math.random().toString(36).slice(2,9) }
function storageKey(room){ return 'ww_messages_' + room }
function loadMessages(room){ try{ return JSON.parse(localStorage.getItem(storageKey(room))||'[]') }catch(e){return[]} }
function saveMessages(room, arr){ localStorage.setItem(storageKey(room), JSON.stringify(arr)) }

function upsertMessage(room, msg){ const arr = loadMessages(room); const idx = arr.findIndex(m=>m.id===msg.id); if(idx===-1){ arr.push(msg) } else { arr[idx] = Object.assign(arr[idx], msg) } saveMessages(room, arr) }
function updateMessageStatus(room, id, status){ const arr = loadMessages(room); let changed=false; for(let m of arr){ if(m.id===id && m.status!==status){ m.status=status; changed=true } } if(changed) saveMessages(room,arr) }

// contacts
function loadContacts(){ try{return JSON.parse(localStorage.getItem('ww_contacts')||'[]')}catch(e){return[]} }
function saveContacts(list){ localStorage.setItem('ww_contacts', JSON.stringify(list)) }
function ensureDefaultContacts(){ const c=loadContacts(); if(c.length===0) saveContacts(['Alice','Bob','Charlie']) }

function escapeHtml(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }

function renderContacts(filter=''){
  const list = loadContacts().filter(n=>n.toLowerCase().includes(filter.toLowerCase()))
  contactsEl.innerHTML = ''
  list.forEach(name=>{
    const el = document.createElement('div'); el.className='contact'
    el.innerHTML = `<div class="avatar">${name[0].toUpperCase()}</div><div class="meta"><div class="name">${name}</div><div class="sub">Tap to chat</div></div>`
    el.onclick = ()=>{ if(!username) return alert('Join first'); currentRoom = [username, name].sort().join('__'); chatNameEl.textContent = name; renderMessages(); sendReadAcks() }
    contactsEl.appendChild(el)
  })
}

function statusSymbol(status){ if(status==='pending') return '⏳'; if(status==='sent') return '✓'; if(status==='delivered') return '✓✓'; if(status==='read') return '✓✓'; return '' }

function renderMessages(){
  const msgs = loadMessages(currentRoom)
  messagesEl.innerHTML = ''
  if(msgs.length===0) chatStatusEl.textContent='No messages yet'
  let lastDay=null
  msgs.forEach(m=>{
    const d=new Date(m.ts); const day=d.toDateString()
    if(day!==lastDay){ const sep=document.createElement('div'); sep.className='day-sep'; sep.textContent = day===new Date().toDateString()? 'Today': day; messagesEl.appendChild(sep); lastDay=day }
    const b=document.createElement('div'); b.className='bubble'+(m.from===username? ' me':'')
    const reactionsHtml = m.reactions ? `<div class="reactions">${Object.entries(m.reactions).map(([k,v])=>`<span class="reaction">${k} ${v}</span>`).join('')}</div>` : ''
    const statusHtml = m.status ? `<span class="status-indicator" data-status="${m.status}">${statusSymbol(m.status)}</span>` : ''
    b.innerHTML = `<div class="meta">${escapeHtml(m.from)}</div><div class="txt">${escapeHtml(m.text)}</div>${reactionsHtml}<div class="row"><span class="ts">${fmtTime(m.ts)}</span>${m.from===username?statusHtml:''}</div>`
    // long press / right-click to react
    b.oncontextmenu = (e)=>{ e.preventDefault(); showReactionPicker(m) }
    b.onclick = ()=>{ if(m.from!==username) { markAsRead(m) } }
    messagesEl.appendChild(b)
  })
  messagesEl.scrollTop = messagesEl.scrollHeight
}

function showReactionPicker(msg){
  const emoji = prompt('Add reaction (e.g. 👍, ❤️, 😂)')
  if(!emoji) return
  // add locally and broadcast
  const msgs = loadMessages(currentRoom)
  for(let m of msgs){ if(m.id===msg.id){ m.reactions = m.reactions || {}; m.reactions[emoji] = (m.reactions[emoji]||0)+1 } }
  saveMessages(currentRoom, msgs); renderMessages(); postEvent({ type:'reaction', room: currentRoom, id: msg.id, reaction: emoji, by: username })
}

// events
function postEvent(obj){ try{ if(bcSupported) channel.postMessage(obj); else localStorage.setItem('ww_event', JSON.stringify(Object.assign({}, obj, {_ts: Date.now()}))) }catch(e){console.warn(e)} }

function onEvent(ev){ const d = ev && ev.data ? ev.data : null; if(!d || !d.type) return
  if(d.type==='message'){ // received a message
    upsertMessage(d.room, d.payload)
    if(d.room===currentRoom) renderMessages()
    // reply with delivered ack so sender sees delivery
    if(d.payload.from !== username) postEvent({ type:'delivered', room: d.room, id: d.payload.id, to: d.payload.from, by: username })
  }
  if(d.type==='delivered'){ // ack from someone
    // only sender cares: if to matches our username
    if(d.to === username) { updateMessageStatus(d.room, d.id, 'delivered'); renderMessages() }
  }
  if(d.type==='read'){
    // if read event targets our messages, update
    if(d.to === username || d.from === username){ updateMessageStatus(d.room, d.id, 'read'); renderMessages() }
  }
  if(d.type==='presence'){ const users = Object.keys(d.payload||{}); chatStatusEl.textContent = users.length ? users.join(', ') : 'No one here yet' }
  if(d.type==='typing'){ chatStatusEl.textContent = d.payload.typing ? `${d.payload.from} is typing...` : ''; if(!d.payload.typing) setTimeout(()=>{ chatStatusEl.textContent=''}, 1200) }
  if(d.type==='reaction'){ const msgs = loadMessages(d.room); let changed=false; for(let m of msgs){ if(m.id===d.id){ m.reactions = m.reactions || {}; m.reactions[d.reaction] = (m.reactions[d.reaction]||0)+1; changed=true } } if(changed) saveMessages(d.room, msgs); if(d.room===currentRoom) renderMessages() }
}

if(bcSupported) channel.addEventListener('message', onEvent)
else window.addEventListener('storage', (e)=>{ if(e.key==='ww_event' && e.newValue){ try{ onEvent({ data: JSON.parse(e.newValue) }) }catch{} } })

// UI actions
$('joinBtn').onclick = ()=>{
  const v = ($('username').value||'').trim(); if(!v) return alert('Enter your display name'); username=v; $('username').disabled=true; $('joinBtn').disabled=true; postEvent({ type:'presence', payload:{ [username]: true } }); ensureDefaultContacts(); renderContacts(); chatNameEl.textContent='Global Chat'; currentRoom='global'; renderMessages(); sendReadAcks()
}

searchEl.addEventListener('input', ()=>renderContacts(searchEl.value))

function sendMessage(){
  const text = (messageInput.value||'').trim(); if(!text) return
  const id = uid(); const msg = { id, from: username||'Me', text, ts: Date.now(), status: 'sent', reactions: {} }
  upsertMessage(currentRoom, msg)
  // mark as sent locally, then broadcast
  renderMessages(); messageInput.value=''
  postEvent({ type:'message', room: currentRoom, payload: msg })
  // after local broadcast, update to 'sent' (already set). wait for delivered ack from others
}

function markAsRead(msg){
  // when user views a message from someone else, broadcast read ack
  postEvent({ type:'read', room: currentRoom, id: msg.id, from: username, to: msg.from })
  updateMessageStatus(currentRoom, msg.id, 'read'); renderMessages()
}

function sendReadAcks(){ // mark all messages in currentRoom as read if they are not ours
  const msgs = loadMessages(currentRoom)
  msgs.forEach(m=>{ if(m.from !== username && (!m.status || m.status!=='read')){ postEvent({ type:'read', room: currentRoom, id: m.id, from: username, to: m.from }); updateMessageStatus(currentRoom, m.id, 'read') } })
  renderMessages()
}

$('sendBtn').onclick = sendMessage
messageInput.addEventListener('keydown', (e)=>{ if(e.key==='Enter') sendMessage(); else postEvent({ type:'typing', payload: { from: username, typing: true } }) })

// init
ensureDefaultContacts(); renderContacts(); renderMessages()
window.addEventListener('beforeunload', ()=>{ if(username) postEvent({ type:'presence', payload: { [username]: false } }) })
el('sendBtn').onclick = sendMessage
// Polished static chat frontend using BroadcastChannel and localStorage.
const channel = new BroadcastChannel('whatsweb')
let username = ''
let currentRoom = 'global'

const $ = id => document.getElementById(id)
const messagesEl = $('messages')
const contactsEl = $('contactsList')
const searchEl = $('search')
const chatNameEl = $('chatName')
const chatStatusEl = $('chatStatus')
const messageInput = $('messageInput')

// local helpers
const now = ts => new Date(ts)
const fmtTime = ts => {
  const d = now(ts)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function storageKey(room){ return `ww_messages_${room}` }
function loadMessages(room){ return JSON.parse(localStorage.getItem(storageKey(room))||'[]') }
function saveMessages(room, arr){ localStorage.setItem(storageKey(room), JSON.stringify(arr)) }
function appendMessage(room, msg){ const arr = loadMessages(room); arr.push(msg); saveMessages(room, arr) }

// contacts store (simple)
function loadContacts(){ return JSON.parse(localStorage.getItem('ww_contacts')||'[]') }
function saveContacts(list){ localStorage.setItem('ww_contacts', JSON.stringify(list)) }
function ensureDefaultContacts(){ const c = loadContacts(); if (c.length===0){ const demo=['Alice','Bob','Charlie']; saveContacts(demo) } }

// render contacts
function renderContacts(filter=''){
  const list = loadContacts().filter(n=>n.toLowerCase().includes(filter.toLowerCase()))
  contactsEl.innerHTML = ''
  list.forEach(name => {
    const el = document.createElement('div')
    el.className = 'contact'
    el.innerHTML = `<div class="avatar">${name[0].toUpperCase()}</div><div class="meta"><div class="name">${name}</div><div class="sub">Tap to chat</div></div>`
    el.onclick = ()=>{
      if (!username) return alert('Join first')
      currentRoom = [username, name].sort().join('__')
      chatNameEl.textContent = name
      renderMessages()
    }
    contactsEl.appendChild(el)
  })
}

// messages rendering with simple grouping
function renderMessages(){
  const msgs = loadMessages(currentRoom)
  messagesEl.innerHTML = ''
  if (msgs.length===0){ chatStatusEl.textContent = 'No messages yet' }
  let lastDay = null
  msgs.forEach(m => {
    const d = new Date(m.ts)
    const day = d.toDateString()
    if (day !== lastDay){
      const sep = document.createElement('div'); sep.className='day-sep'; sep.textContent = day === new Date().toDateString() ? 'Today' : day
      messagesEl.appendChild(sep)
      lastDay = day
    }
    const b = document.createElement('div'); b.className = 'bubble' + (m.from===username ? ' me' : '')
    b.innerHTML = `<div class="meta">${m.from}</div><div class="txt">${escapeHtml(m.text)}</div><span class="ts">${fmtTime(m.ts)}</span>`
    messagesEl.appendChild(b)
  })
  messagesEl.scrollTop = messagesEl.scrollHeight
}

function escapeHtml(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }

// BroadcastChannel handling
channel.onmessage = (ev)=>{
  const d = ev.data
  if (!d || !d.type) return
  if (d.type==='message'){
    appendMessage(d.room, d.payload)
    if (d.room === currentRoom) renderMessages()
  }
  if (d.type==='presence'){
    const users = Object.keys(d.payload||{})
    chatStatusEl.textContent = users.length ? users.join(', ') : 'No one here yet'
  }
}

// UI events
$('joinBtn').onclick = ()=>{
  const v = ($('username').value||'').trim()
  if (!v) return alert('Enter your display name')
  username = v
  $('username').disabled = true
  $('joinBtn').disabled = true
  announcePresence()
  ensureDefaultContacts()
  renderContacts()
  chatNameEl.textContent = 'Global Chat'
  currentRoom = 'global'
  renderMessages()
}

searchEl.addEventListener('input', ()=>renderContacts(searchEl.value))
$('sendBtn').onclick = sendMessage
messageInput.addEventListener('keydown', (e)=>{ if (e.key === 'Enter') sendMessage(); else announceTyping() })

function sendMessage(){
  const text = (messageInput.value||'').trim()
  if (!text) return
  const msg = { from: username || 'Me', text, ts: Date.now() }
  appendMessage(currentRoom, msg)
  channel.postMessage({ type: 'message', room: currentRoom, payload: msg })
  renderMessages()
  messageInput.value = ''
}

function announcePresence(){
  channel.postMessage({ type: 'presence', payload: { [username]: true } })
}

let typingTimeout = null
function announceTyping(){
  channel.postMessage({ type:'typing', payload: { from: username, typing: true } })
  clearTimeout(typingTimeout)
  typingTimeout = setTimeout(()=> channel.postMessage({ type:'typing', payload: { from: username, typing: false } }), 1500)
}

// typing indicator listener
channel.addEventListener('message', (ev)=>{
  const d = ev.data
  if (d.type==='typing' && d.payload){
    chatStatusEl.textContent = d.payload.typing ? `${d.payload.from} is typing...` : ''
    if (!d.payload.typing) setTimeout(()=>{ chatStatusEl.textContent = '' }, 1200)
  }
})

// init demo
ensureDefaultContacts()
renderContacts()
renderMessages()

// cleanup
window.addEventListener('beforeunload', ()=>{
  if (username) channel.postMessage({ type: 'presence', payload: { [username]: false } })
})
