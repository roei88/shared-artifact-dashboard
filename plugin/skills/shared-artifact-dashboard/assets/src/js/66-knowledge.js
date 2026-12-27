  /* ---------- project notes ----------
     What a later task needs and the code does not show: short, with when it applies and where to check it. The page "Project notes" also holds the standing instructions (64-agents.js).
     Collection `kb`: project, title, text, when, where, from (ids of tasks), state (proposed, current, old), replaces, doubt, checkedAt, who, by, at, updatedAt.
     Claude only proposes; a person approves. A note nobody confirmed for 90 days, or that Claude found wrong, is marked and is no longer handed on. */
  var KBALL=[],kbReady=false,KB_DAYS=90,KBF=[['title',T('kb.f.title'),120],['text',T('kb.f.text'),800],['when',T('kb.f.when'),200],['where',T('kb.f.where'),300]];
  function kbHere(){return KBALL.filter(function(x){return (x.project||PROJ0.id)===curProj})}
  function kbOld(x){return !!x.doubt||!(Date.now()-Date.parse(x.checkedAt||x.at)<KB_DAYS*864e5)}
  async function loadKb(shut){if(!db)return;var s=await withTimeout(db.collection('kb').get(),15000);KBALL=s.docs.map(function(d){return Object.assign({},d.data(),{id:d.id})}).sort(function(a,b){return String(b.at).localeCompare(String(a.at))});kbReady=true;renderKb(shut)}
  function kbStart(){loadKb().catch(function(){step('notes: not read');$('kb-msg').textContent=T('kb.not_read')})}
  async function kbSave(x,o,action){var ref=db.collection('kb').doc(x.id),t=now();if(!canWrite){toast(T('msg.no_permission'));return false}
    try{var s=await withTimeout(ref.get(),15000);
      /* somebody else changed it meanwhile: show what is there now, and write nothing */
      if(s.exists&&x.updatedAt&&s.data().updatedAt!==x.updatedAt){await loadKb(true);toast(T('kb.changed'),7000);return false}
      o=Object.assign({by:myId||'',updatedAt:t},o);await retry(function(){return s.exists?ref.update(o):ref.set(Object.assign({project:x.project||curProj,at:t,who:meName()},o))});logEvent(action,'kb',{id:x.id,project:x.project||curProj},o.title||x.title||'');await loadKb(true);return true}
    catch(e){toast(T('msg.not_saved',{why:(e&&e.code)||T('common.error')}),7000);return false}}
  async function kbApprove(x){var was=kbHere().filter(function(y){return y.id===x.replaces&&y.state==='current'})[0];
    if(await kbSave(x,{state:'current',checkedAt:now(),doubt:''},T('action.kb_approved'))&&was)await kbSave(was,{state:'old'},T('action.kb_retired'))}
  /* the form belongs to the project it was opened in, also when the person looks at another one before saving */
  function kbForm(x,box){box.textContent='';var home=x.project||curProj,f=el('form','kb-form'),ins=KBF.map(function(k){var l=el('label',null,k[1]),t=el('textarea');t.id='kb-'+k[0];t.dir='auto';LIM[t.id]=k[2];t.rows=k[0]==='text'?4:1;t.value=x[k[0]]||'';l.append(t);f.append(l);limitNote(t,t.id,function(){return x[k[0]]||''});return t}),r=el('div','row'),ok=el('button','primary',T('common.save')),no=el('button',null,T('common.close'));ok.type='submit';
    f.append(el('p','small muted',curP().name));tap(no,function(){renderKb(true)});r.append(ok,no);f.append(r);f.addEventListener('submit',async function(e){e.preventDefault();var o={};KBF.forEach(function(k,n){o[k[0]]=ins[n].value.trim()});if(!o.title||!o.text)return ins[o.title?1:0].focus();var long=ins.filter(function(t,n){return !fits(t.id,t.value.trim(),x[KBF[n][0]]||'')})[0];if(long)return long.focus();ok.disabled=true;
      if(!x.id){x={id:'k'+uid(),project:home}}Object.assign(o,{state:'current',checkedAt:now(),doubt:''});if(!(await kbSave(x,o,T('action.kb_edited'))))ok.disabled=false});box.append(f);ins[0].focus()}
  function kbCard(x){var c=el('div','card kb'+(x.state==='old'?' is-done':'')),h=el('div','row'),was=x.state==='proposed'&&kbHere().filter(function(y){return y.id===x.replaces})[0];h.append(el('b',null,x.title||''));c.dataset.id=x.id;
    if(x.state==='proposed')h.append(el('span','pill waiting',T('kb.proposed',{who:named(x.who)||T('person.claude')})));else if(x.state==='current'&&kbOld(x))h.append(el('span','pill late',T('kb.check')));c.append(h);
    if(was){var d=el('details'),q=el('p','desc small muted',was.text||'');d.open=true;d.append(el('summary',null,T('kb.instead',{title:was.title||''})),q);c.append(d)}
    c.append(el('p','desc',x.text||''));[['kb.when',x.when],['kb.where',x.where],['kb.doubt',x.doubt]].forEach(function(p){if(p[1])c.append(el('p','small',(p[0]==='kb.when'?T('kb.when'):p[0]==='kb.where'?T('kb.where'):T('kb.doubt'))+' '+p[1]))});
    var from=(Array.isArray(x.from)?x.from:[]).map(function(i){return allItems.filter(function(y){return y.id===i})[0]}).filter(Boolean).map(keyOf).join(', ');c.append(el('p','small muted',[from,x.checkedAt?T('kb.checked',{at:fmt(x.checkedAt)}):''].filter(Boolean).join(' · ')));
    var r=el('div','row'),add=function(t,fn,cls){var b=el('button',cls,t);tap(b,async function(){b.disabled=true;await fn();b.disabled=false});r.append(b)};
    if(canWrite){if(x.state==='proposed'){add(T('kb.approve'),function(){return kbApprove(x)},'primary');add(T('kb.edit'),function(){kbForm(x,c)});add(T('kb.dismiss'),function(){return kbSave(x,{state:'old'},T('action.kb_dismissed'))})}
      else if(x.state==='current'){add(T('kb.still'),function(){return kbSave(x,{checkedAt:now(),doubt:''},T('action.kb_checked'))},kbOld(x)?'primary':'');add(T('kb.edit'),function(){kbForm(x,c)});add(T('kb.retire'),function(){return kbSave(x,{state:'old'},T('action.kb_retired'))})}
      else add(T('kb.again'),function(){return kbApprove(x)})}
    c.append(r);return c}
  /* a form that is open stays, until the person closes it */
  function renderKb(shut){var box=$('kb-list');if(!shut&&box.querySelector('form'))return;box.textContent='';$('kb-msg').textContent='';$('kb-new').hidden=!canWrite;
    var L=kbHere(),by=function(s){return L.filter(function(x){return x.state===s})},p=by('proposed'),c=by('current').sort(function(a,b){return kbOld(b)-kbOld(a)}),o=by('old');renderInbox();
    if(!L.length)box.append(el('div','empty',T('kb.none')));p.concat(c).forEach(function(x){box.append(kbCard(x))});if(o.length){var d=el('details');d.append(el('summary',null,T('kb.retired',{n:o.length})));o.forEach(function(x){d.append(kbCard(x))});box.append(d)}}
  /* the notes that go with a task: confirmed, and from a task that it waits for or that shares a label or a package. Three at most: more text that does not fit does harm */
  function kbFor(i){var pre=blockDocs(i.blockedBy).map(function(x){return x.id}),lab=i.labels||[];return kbHere().filter(function(x){return x.state==='current'&&!kbOld(x)}).map(function(x){var n=0;(Array.isArray(x.from)?x.from:[]).forEach(function(id){var y=allItems.filter(function(z){return z.id===id})[0];if(!y)return;if(id===i.id||pre.indexOf(id)>=0)n+=4;n+=2*(y.labels||[]).filter(function(l){return lab.indexOf(l)>=0}).length;if(y.pkg&&y.pkg!=='general'&&y.pkg===i.pkg)n++});return [n,x]}).filter(function(p){return p[0]}).sort(function(a,b){return b[0]-a[0]}).slice(0,3).map(function(p){return p[1]})}
  function kbText(i){return kbFor(i).map(function(x){return '- '+x.title+': '+x.text+(x.when?'\n  '+T('kb.when')+' '+x.when:'')+(x.where?'\n  '+T('kb.where')+' '+x.where:'')}).join('\n')}
  tap($('tt-kb'),function(){setTasksTab('kb');showNotes();kbStart()});
  tap($('kb-new'),function(){var c=el('div','card kb');$('kb-list').prepend(c);kbForm({},c)});
