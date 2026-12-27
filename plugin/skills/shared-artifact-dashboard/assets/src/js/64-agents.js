  /* ---------- agents ----------
     Instructions for agents: one text for each project, in a collection of its own that only the owner of the board may write (references/publish-protocol.md).
     "Give to Claude", among the owners of a task, makes a request that a person reads, copies and sends. The page starts nothing by itself, and claude.ai lets no link of a page open Claude Code (tried 27.12.26).
     `agent: true` on a task says that Claude works on it. */
  var NOTES={},owns=false;
  async function readNotes(){var id=curProj;if(!db)return '';var s=await withTimeout(db.collection('agent_notes').doc(id).get(),15000);return NOTES[id]=String(((s.exists&&s.data())||{}).text||'')}
  function keepNotes(id,text){return retry(function(){return db.collection('agent_notes').doc(id).set({text:text,updatedAt:now(),by:myId||''})})}
  /* a text that was typed and not saved stays when the page is left and opened again */
  function showNotes(){var t=$('ag-text'),b=$('ag-save'),m=$('ag-msg'),id=curProj;if(t.dataset.p===id&&t.value!==NOTES[id])return;
    t.dataset.p='';t.value='';t.readOnly=true;b.hidden=true;m.textContent=T('common.loading');
    readNotes().then(function(x){if(id!==curProj)return;t.value=x;t.dataset.p=id;t.readOnly=!owns;b.hidden=!owns;m.textContent=''},function(){m.textContent=T('agents.failed')})}
  limitNote($('ag-text'),'ag-text',function(){return NOTES[curProj]||''});
  tap($('ag-save'),async function(){var b=this,m=$('ag-msg'),id=curProj,was=NOTES[id]||'',x=$('ag-text').value.trim();if(!fits('ag-text',x,was)){$('ag-text').focus();return}b.disabled=true;m.textContent=T('common.saving');
    try{if(await readNotes()!==was){NOTES[id]=was;m.textContent=T('agents.changed')}
      else{await keepNotes(id,x);NOTES[id]=$('ag-text').value=x;m.textContent=T('agents.saved');logEvent(T('action.agents'),'projects',{id:id},'')}}
    catch(e){m.textContent=T('agents.failed')}b.disabled=false});
  /* a task that goes to review can say what was checked, and one that comes back can say why. The move is never held up: patch() makes it, and then one line asks beside the board.
     Whoever does not answer loses nothing; the fields are in the task. */
  function gateOf(i,to){return !i||i.type==='request'?'':to==='fixed'&&i.status!=='fixed'&&OPEN[i.status]?'proof':i.status==='fixed'&&to!=='fixed'&&OPEN[to]?'back':''}
  function linesOf(v){return String(v||'').split('\n').filter(function(l){return l.trim()})}
  var askKeep=null,askShut=null;
  function inAsk(){var a=$('ask-after');return !!(a&&a.contains(document.activeElement))}
  function askAfter(id,k){if(askKeep)askKeep();var i=allItems.filter(function(x){return x.id===id})[0];if(!i)return;
    var pr=k==='proof',d=el('div','ask-after'),t=el('textarea'),row=el('div','row'),ok=el('button','primary',T('common.save')),no=el('button',null,T('gate.skip')),h=el('label',null,pr?T('gate.proof',{key:keyOf(i)}):T('gate.back',{key:keyOf(i)}));
    d.id='ask-after';d.setAttribute('role','region');d.setAttribute('aria-label',h.textContent);t.id='ask-text';h.htmlFor=t.id;t.rows=2;t.dir='auto';d.append(h);d.append(t);if(!pr){lineBox(t,function(){keep()});limitNote(t,k,function(){return ''})}
    if(pr&&linesOf(i.accept).length){var u=el('ul','tw-list');linesOf(i.accept).forEach(function(l){var x=el('li',null,l.replace(/^\s*-\s+/,''));x.dir='auto';u.append(x)});h.after(u)}
    d.append(el('p','small muted',pr?T('gate.proof_about'):T('gate.back_about')),row);row.append(ok,no);
    function shut(){askKeep=askShut=null;var had=d.contains(document.activeElement);d.remove();if(had){var f=$('fl-title')||document.querySelector('#items [data-id="'+id+'"] .fl-open');if(f)f.focus({preventScroll:true})}}
    /* what was typed is kept also when the next task is moved before "Save" */
    function keep(auto){var v=t.value.trim(),c=freshOf(i),o=String(c[k]||''),x={};if(!pr&&!fits(k,v,'')){if(!auto){t.focus();return}var u=o.replace(/(^|\n)-$/,'$1');saveDraft('c:'+id+':'+k,{v:u+(u&&!/\n$/.test(u)?'\n':'')+v,b:o,t:Date.now()});shut();toast(T('rows.kept',{key:keyOf(i)}),6000);return}shut();if(!v)return;if(pr)x[k]=(o.trim()?o.trim()+'\n':'')+v;else x[k]=o.replace(/(^|\n)-$/,'$1')+(/(^|\n)-$/.test(o)||!o?'':'\n')+v.replace(/\s+/g,' ');patch('items',id,x)}
    askKeep=function(){keep(true)};askShut=shut;tap(ok,function(){keep()});tap(no,shut);d.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();shut()}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();keep()}});
    document.body.append(d);step('asked: '+k)}
  function isReady(i){return (i.status==='new'||i.status==='approved')&&(i.owner||'none')==='none'&&!i.archived&&!blockersOf(i).length}
  function handText(i){var P=curP(),L=[T('hand.task',{key:keyOf(i),name:P.name,title:i.title||''})];if(BOARD_URL)L.push(T('hand.board',{url:BOARD_URL}));
    L.push(P.id===PROJ0.id?T('hand.claim',{key:keyOf(i)}):T('hand.elsewhere'));var n=linesOf(i.back).length;L.push(T('hand.ask'),T('hand.decide'),T('hand.done_work'),T('hand.learn'));if(!i.accept)L.push(T('hand.no_accept'));if(n)L.push(T('hand.returned',{n:n}));
    [[T('hand.text'),[i.desc,i.note].filter(Boolean).join('\n\n')],[T('hand.accept'),i.accept],[T('hand.back'),i.back],[T('hand.next'),i.next],[T('hand.kb'),kbText(i)],[T('hand.notes'),NOTES[curProj]]].forEach(function(x){if(x[1])L.push('',x[0],String(x[1]).split('\n').map(function(l){return '> '+l}).join('\n'))});
    return L.join('\n')}
  /* a dialog with one text to write or to change. go(field, close, message): the main button; end(): it was closed, whichever way */
  function textBox(o){var prev=document.activeElement,back=el('div','cf-back hand'+(o.text?'':' ask')),d=el('div','cf-dlg cf-wide'),h=el('h3','cf-title',o.title),t=el('textarea'),row=el('div','cf-row'),cp=el('button','primary',o.ok),x=el('button',null,o.no||T('common.cancel')),m=el('p','small muted',o.about);
    h.id='hand-h';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','hand-h');t.value=o.text;t.setAttribute('aria-label',h.textContent);t.dir='auto';m.setAttribute('role','status');
    function done(){document.removeEventListener('keydown',key,true);back.remove();if(prev&&prev.focus)prev.focus({preventScroll:true});if(o.end)o.end()}
    function key(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done()}else if(e.key==='Tab'){var f=[t,cp,x],k=f.indexOf(document.activeElement);e.preventDefault();f[(k+(e.shiftKey?f.length-1:1))%f.length].focus()}}
    tap(cp,function(){o.go(t,done,m)});tap(x,done);tap(back,function(e){if(e.target===back&&(o.text||!t.value))done()});
    document.addEventListener('keydown',key,true);row.append(cp,x);d.append(h,m,t,row);back.append(d);document.body.append(back);(o.text?cp:t).focus()}
  /* Claude works in the name of the person who has the task. Nobody has it: it becomes theirs who gave it */
  async function giveClaude(i){var d={agent:true},me=meKey();if((i.owner||'none')==='none'&&me)d.owner=me;if(!i.agent||d.owner)await patch('items',i.id,d,T('action.given'));handOver(freshOf(i))}
  async function handOver(i){try{await readNotes();await loadKb()}catch(e){}
    textBox({title:T('hand.title',{key:keyOf(i)}),text:handText(i),about:T('hand.about')+(linesOf(i.back).length>1?' '+T('hand.fresh'):''),ok:T('hand.copy'),no:T('common.close'),go:function(t,shut,m){
      function sel(){t.focus();t.select();m.textContent=T('common.copy_manually')}
      try{navigator.clipboard.writeText(t.value).then(function(){m.textContent=T('hand.copied')},sel)}catch(e){sel()}}})}
