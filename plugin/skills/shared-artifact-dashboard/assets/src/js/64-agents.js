  /* ---------- agents ----------
     Instructions for agents: one text for each project, in a collection of its own that only the owner of the board may write (references/publish-protocol.md).
     "Hand to Claude" on a task makes a request that a person reads, copies and sends. The page starts nothing by itself, and claude.ai lets no link of a page open Claude Code (tried 27.12.26). */
  var NOTES={},WORK={},owns=false;
  /* work with agents: a switch for each project, in the same document. Off, or not known (no connection, no rule): the board is as it was */
  function working(){return !!WORK[curProj]}
  async function readNotes(){var id=curProj;if(!db)return '';var s=await withTimeout(db.collection('agent_notes').doc(id).get(),15000),d=(s.exists&&s.data())||{},on=d.mode===true;if(on!==!!WORK[id]){WORK[id]=on;if(id===curProj)renderAll()}return NOTES[id]=String(d.text||'')}
  function readMode(){readNotes().then(kbMode).catch(function(){step('agent notes: not read')})}
  function keepNotes(id,text,on){return retry(function(){return db.collection('agent_notes').doc(id).set({text:text,mode:on,updatedAt:now(),by:myId||''})})}
  /* a text that was typed and not saved stays when the settings are closed and opened again */
  function showNotes(){var t=$('ag-text'),b=$('ag-save'),m=$('ag-msg'),id=curProj;$('ag-mode').checked=working();if(t.dataset.p===id&&t.value!==NOTES[id])return;
    t.dataset.p='';t.value='';t.readOnly=true;b.hidden=true;$('ag-mode').disabled=true;m.textContent=T('common.loading');
    readNotes().then(function(x){if(id!==curProj)return;t.value=x;t.dataset.p=id;t.readOnly=!owns;b.hidden=!owns;$('ag-mode').disabled=!owns;$('ag-mode').checked=working();m.textContent=''},function(){m.textContent=T('agents.failed')})}
  tap($('ag-save'),async function(){var b=this,m=$('ag-msg'),id=curProj,was=NOTES[id]||'',x=$('ag-text').value.trim();b.disabled=true;m.textContent=T('common.saving');
    try{if(await readNotes()!==was){NOTES[id]=was;m.textContent=T('agents.changed')}
      else{await keepNotes(id,x,!!WORK[id]);NOTES[id]=$('ag-text').value=x;m.textContent=T('agents.saved');logEvent(T('action.agents'),'projects',{id:id},'')}}
    catch(e){m.textContent=T('agents.failed')}b.disabled=false});
  $('ag-mode').addEventListener('change',async function(){var c=this,m=$('ag-msg'),id=curProj,on=c.checked,was=NOTES[id];c.disabled=true;m.textContent=T('common.saving');
    try{var x=await readNotes();NOTES[id]=was;await keepNotes(id,x,on);WORK[id]=on;kbMode();m.textContent=T('agents.saved');logEvent(on?T('action.work_on'):T('action.work_off'),'projects',{id:id},'');if(id===curProj)renderAll()}
    catch(e){m.textContent=T('agents.failed')}if(id===curProj)c.checked=!!WORK[id];c.disabled=!owns});
  /* a task that goes to review says what was checked, and one that comes back says why. Every way to change a status on the page ends in patch(), which asks here.
     Gives the fields to write along, or null: the person changed their mind */
  function gateOf(i,to){return !working()||!i||i.type==='request'?'':to==='fixed'&&i.status!=='fixed'&&OPEN[i.status]?'proof':i.status==='fixed'&&to!=='fixed'&&OPEN[to]?'back':''}
  function linesOf(v){return String(v||'').split('\n').filter(function(l){return l.trim()})}
  function gate(i,k){return new Promise(function(res){var out=null;
    var pr=k==='proof';textBox({title:pr?T('gate.proof',{key:keyOf(i)}):T('gate.back',{key:keyOf(i)}),text:'',about:(pr?T('gate.proof_about'):T('gate.back_about'))+(pr&&i.accept?'\n'+linesOf(i.accept).map(function(l){return '- '+l}).join('\n'):''),ok:T('gate.move'),
      go:function(t,shut){var v=t.value.trim();if(!pr)v=v.replace(/\s+/g,' ')||'-';out={};if(v){var o=String(freshOf(i)[k]||'').trim();out[k]=(o?o+'\n':'')+v}shut()},
      end:function(){res(out)}})})}
  function isReady(i){return (i.status==='new'||i.status==='approved')&&(i.owner||'none')==='none'&&!i.archived&&!blockersOf(i).length}
  function handText(i){var P=curP(),L=[T('hand.task',{key:keyOf(i),name:P.name,title:i.title||''})];if(BOARD_URL)L.push(T('hand.board',{url:BOARD_URL}));
    L.push(P.id===PROJ0.id?T('hand.claim',{key:keyOf(i)}):T('hand.elsewhere'));var w=working(),n=linesOf(i.back).length;if(w)L.push(T('hand.ask'),T('hand.decide'),T('hand.done_work'),T('hand.learn'));else L.push(T('hand.done'));if(w&&!i.accept)L.push(T('hand.no_accept'));if(w&&n)L.push(T('hand.returned',{n:n}));
    [[T('hand.text'),[i.desc,i.note].filter(Boolean).join('\n\n')],[T('hand.accept'),w&&i.accept],[T('hand.back'),w&&i.back],[T('hand.next'),i.next],[T('hand.kb'),w&&kbText(i)],[T('hand.notes'),NOTES[curProj]]].forEach(function(x){if(x[1])L.push('',x[0],String(x[1]).split('\n').map(function(l){return '> '+l}).join('\n'))});
    return L.join('\n')}
  /* a dialog with one text to write or to change. go(field, close, message): the main button; end(): it was closed, whichever way */
  function textBox(o){var prev=document.activeElement,back=el('div','cf-back hand'+(o.text?'':' ask')),d=el('div','cf-dlg cf-wide'),h=el('h3','cf-title',o.title),t=el('textarea'),row=el('div','cf-row'),cp=el('button','primary',o.ok),x=el('button',null,o.no||T('common.cancel')),m=el('p','small muted',o.about);
    h.id='hand-h';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','hand-h');t.value=o.text;t.setAttribute('aria-label',h.textContent);t.dir='auto';m.setAttribute('role','status');
    function done(){document.removeEventListener('keydown',key,true);back.remove();if(prev&&prev.focus)prev.focus({preventScroll:true});if(o.end)o.end()}
    function key(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done()}else if(e.key==='Tab'){var f=[t,cp,x],k=f.indexOf(document.activeElement);e.preventDefault();f[(k+(e.shiftKey?f.length-1:1))%f.length].focus()}}
    tap(cp,function(){o.go(t,done,m)});tap(x,done);tap(back,function(e){if(e.target===back&&(o.text||!t.value))done()});
    document.addEventListener('keydown',key,true);row.append(cp,x);d.append(h,m,t,row);back.append(d);document.body.append(back);(o.text?cp:t).focus()}
  async function handOver(i){try{await readNotes();await loadKb()}catch(e){}
    textBox({title:T('hand.title',{key:keyOf(i)}),text:handText(i),about:T('hand.about')+(working()&&linesOf(i.back).length>1?' '+T('hand.fresh'):''),ok:T('hand.copy'),no:T('common.close'),go:function(t,shut,m){
      function sel(){t.focus();t.select();m.textContent=T('common.copy_manually')}
      try{navigator.clipboard.writeText(t.value).then(function(){m.textContent=T('hand.copied')},sel)}catch(e){sel()}}})}
