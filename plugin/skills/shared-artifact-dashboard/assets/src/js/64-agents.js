  /* ---------- agents ----------
     Instructions for agents: one text for each project, in a collection of its own that only the owner of the board may write (references/publish-protocol.md).
     "Hand to Claude" on a task makes a request that a person reads, copies and sends. The page starts nothing by itself, and claude.ai lets no link of a page open Claude Code (tried 27.12.26). */
  var NOTES={},owns=false;
  async function readNotes(){var id=curProj;if(!db)return '';var s=await withTimeout(db.collection('agent_notes').doc(id).get(),15000);return NOTES[id]=String((s.exists&&s.data().text)||'')}
  /* a text that was typed and not saved stays when the settings are closed and opened again */
  function showNotes(){var t=$('ag-text'),b=$('ag-save'),m=$('ag-msg'),id=curProj;if(t.dataset.p===id&&t.value!==NOTES[id])return;
    t.dataset.p='';t.value='';t.readOnly=true;b.hidden=true;m.textContent=T('common.loading');
    readNotes().then(function(x){if(id!==curProj)return;t.value=x;t.dataset.p=id;t.readOnly=!owns;b.hidden=!owns;m.textContent=''},function(){m.textContent=T('agents.failed')})}
  tap($('ag-save'),async function(){var b=this,m=$('ag-msg'),id=curProj,was=NOTES[id]||'',x=$('ag-text').value.trim();b.disabled=true;m.textContent=T('common.saving');
    try{if(await readNotes()!==was){NOTES[id]=was;m.textContent=T('agents.changed')}
      else{await retry(function(){return db.collection('agent_notes').doc(id).set({text:x,updatedAt:now(),by:myId||''})});NOTES[id]=$('ag-text').value=x;m.textContent=T('agents.saved');logEvent(T('action.agents'),'projects',{id:id},'')}}
    catch(e){m.textContent=T('agents.failed')}b.disabled=false});
  function handText(i){var P=curP(),L=[T('hand.task',{key:keyOf(i),name:P.name,title:i.title||''})];if(BOARD_URL)L.push(T('hand.board',{url:BOARD_URL}));
    L.push(P.id===PROJ0.id?T('hand.claim',{key:keyOf(i)}):T('hand.elsewhere'),T('hand.done'));
    [[T('hand.text'),[i.desc,i.note].filter(Boolean).join('\n\n')],[T('hand.notes'),NOTES[curProj]]].forEach(function(x){if(x[1])L.push('',x[0],String(x[1]).split('\n').map(function(l){return '> '+l}).join('\n'))});
    return L.join('\n')}
  async function handOver(i){try{await readNotes()}catch(e){}
    var prev=document.activeElement,back=el('div','cf-back hand'),d=el('div','cf-dlg cf-wide'),h=el('h3','cf-title',T('hand.title',{key:keyOf(i)})),t=el('textarea'),row=el('div','cf-row'),cp=el('button','primary',T('hand.copy')),x=el('button',null,T('common.close')),m=el('p','small muted',T('hand.about'));
    h.id='hand-h';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','hand-h');t.value=handText(i);t.setAttribute('aria-label',h.textContent);t.dir='auto';m.setAttribute('role','status');
    function done(){document.removeEventListener('keydown',key,true);back.remove();if(prev&&prev.focus)prev.focus({preventScroll:true})}
    function key(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done()}else if(e.key==='Tab'){var f=[t,cp,x],k=f.indexOf(document.activeElement);e.preventDefault();f[(k+(e.shiftKey?f.length-1:1))%f.length].focus()}}
    function sel(){t.focus();t.select();m.textContent=T('common.copy_manually')}
    tap(cp,function(){try{navigator.clipboard.writeText(t.value).then(function(){m.textContent=T('hand.copied')},sel)}catch(e){sel()}});tap(x,done);tap(back,function(e){if(e.target===back)done()});
    document.addEventListener('keydown',key,true);row.append(cp,x);d.append(h,m,t,row);back.append(d);document.body.append(back);cp.focus()}
