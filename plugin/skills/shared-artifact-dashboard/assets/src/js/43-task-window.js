  /* ---------- the task window ----------
     The one place to read a task and to change it. Every text stands once, as text, with "Edit" beside it; a field that is empty is a line that adds it, and says what it is for.
     Fields keep the id "e-<field>-<id>" also while they are folded away. */
  var floatId=null,pendingFloat=false,floatNow=false,floatUi={on:{},more:false,hist:false},floatInert=[],floatDown=false;
  function openFloat(i){floatId=i.id;floatUi={on:{},more:false,hist:false};renderFloat(true)}
  function closeFloat(){var b=$('fl-back'),a=document.activeElement;if(b&&a&&b.contains(a)&&/^(INPUT|TEXTAREA)$/.test(a.tagName))a.blur();
    var id=floatId;floatId=null;pendingFloat=false;if(b)b.remove();document.body.classList.remove('fl-lock');floatInert.forEach(function(n){n.inert=false});floatInert=[];
    var btn=id&&document.querySelector('#items .card.item[data-id="'+id+'"] .fl-open,#inbox [data-id="'+id+'"] .ask-open');if(btn)btn.focus({preventScroll:true})}
  function floatEditing(){var b=$('fl-back'),a=document.activeElement;return !!(b&&a&&b.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||b&&a&&b.contains(a)&&a.closest('.rows-f'))}
  function renderFloat(first){if(!floatId)return;var it=allItems.filter(function(x){return x.id===floatId})[0];if(!it){closeFloat();return}
    /* somebody is typing or has a menu open: wait. After a choice from a menu the window is drawn at once, and the focus stays on that menu */
    if(!first&&floatEditing()&&!floatNow){pendingFloat=true;return}pendingFloat=floatNow=false;
    var back=$('fl-back'),old=back&&back.querySelector('.fl-dlg'),st=old?old.scrollTop:0,a=document.activeElement,fid=back&&a&&back.contains(a)?a.id:'';
    if(!back){back=el('div','fl-back');back.id='fl-back';back.addEventListener('pointerdown',function(e){floatDown=(e.target===back)});
      tap(back,function(e){if(e.target===back&&floatDown)closeFloat();floatDown=false});document.body.appendChild(back);document.body.classList.add('fl-lock');
      [].forEach.call(document.body.children,function(n){if(n!==back&&n.id!=='toast'&&n.id!=='ask-after'&&!n.inert){n.inert=true;floatInert.push(n)}})}
    back.textContent='';var dlg=el('div','fl-dlg'),hd=el('div','fl-head'),x=el('button','fl-x','✕');dlg.setAttribute('role','dialog');dlg.setAttribute('aria-modal','true');dlg.setAttribute('aria-labelledby','fl-title');
    hd.append(el('span','key',keyOf(it)),el('span','pill t-'+it.type,TYPE[it.type]||it.type));if(it.archived)hd.appendChild(el('span','pill',T('card.archived')));var ret=linesOf(it.back).length;if(ret)hd.appendChild(el('span','pill ret',T('card.returned',{n:ret})));
    x.setAttribute('aria-label',T('card.close_window'));tap(x,closeFloat);hd.appendChild(x);dlg.append(hd,taskBody(it));back.appendChild(dlg);dlg.scrollTop=st;
    var f=first?$('fl-title'):fid&&$(fid);if(f)f.focus({preventScroll:true})}
  document.addEventListener('focusout',function(){if(pendingFloat)setTimeout(function(){if(pendingFloat&&!floatEditing())renderFloat()},0)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('fl-back')&&!document.querySelector('.cf-back')&&!inAsk()){e.preventDefault();e.stopPropagation();/* the question lies on top, so it goes first */if(askShut)askShut();else closeFloat()}},true);

  function taskBody(i){
    var d=el('div','tw'),req=i.type==='request',id=function(k){return 'e-'+k+'-'+i.id};d.dataset.id=i.id;
    /* a text of the task. o: name (heading), add (the words of the empty line), why (what it is for), ask and extra for textField() */
    function part(k,o){var s=el('section','tw-part'),f=o.field||textField(i,k,id(o.id||k),o.name,o.action,o.extra),log=k==='back'||k==='proof',v=o.text!=null?o.text:String(i[k]||''),b=el('button',v.trim()?'link':'link tw-add',v.trim()?log?'+ '+T('rows.add'):T('common.edit'):'+ '+(o.add||o.name)),t;s.dataset.k=k;if(ROWS[k])f=rowsOf(f,i,k,o.name);f.classList.add('tw-edit');
      function open(focus){s.classList.add('on');floatUi.on[k]=1;t=f.querySelectorAll('textarea:not([hidden])');[].forEach.call(t,fit);if(focus){var a=t[log?t.length-1:0];a.focus();a.setSelectionRange(a.value.length,a.value.length)}}
      if(v.trim()){var h=el(k==='title'?'h3':'h4',k==='title'?'fl-title':'tw-h',k==='title'?v:o.name);if(k==='title'){h.id='fl-title';h.tabIndex=-1;h.dir='auto'}b.setAttribute('aria-label',(log?T('rows.add'):T('common.edit'))+': '+o.name);var top=el('div','tw-top');top.append(h,b);s.append(top);if(k!=='title')s.append(o.show?o.show(v):bidiP('tw-text',v.trim()))}
      else{var e=el('p','tw-empty');e.append(b);if(o.why)e.append(el('span','small muted',' '+o.why));s.append(e)}
      if(o.why&&k!=='title'){var w=el('p','small muted tw-why',o.why);w.id=id(k)+'-why';[].forEach.call(f.querySelectorAll('textarea'),function(t){t.setAttribute('aria-describedby',(w.id+' '+(t.getAttribute('aria-describedby')||'')).trim())});f.append(w)}
      tap(b,function(){open(true)});s.append(f);s.addEventListener('focusout',function(e){if(s.contains(e.relatedTarget)||s.contains(document.activeElement)||f.querySelector('.draft-note,.err'))return;floatUi.on[k]=0;s.classList.remove('on')});
      if(f.querySelector('.draft-note')||floatUi.on[k])open();return s}
    function lines(cls){return function(v){var u=el('ul',cls);linesOf(v).forEach(function(x){var l=el('li',null,x.replace(/^\s*-\s+/,''));if(x.trim()==='-')l.textContent=T('back.none');l.dir='auto';u.append(l)});return u}}
    /* what the task is now: always there, one line of menus */
    var pr=el('div','tw-props'),more=el('details','tw-more'),mg=el('div','grid'),names=[];
    function put(k,name,map,val,go){var l=el('label','tw-prop'),se=el('select');se.id=l.htmlFor=id(k);l.append(el('span',null,name),se);fillSelect(se,map,val);
      se.addEventListener('change',function(){floatNow=true;if(go&&go(se))return;var o={};o[k]=k==='sev'?Number(se.value):k==='release'&&se.value===NOREL?'':se.value;patch('items',i.id,o)});pr.append(l);return se}
    put('status',T('field.status'),ST,i.status);
    /* Claude is chosen where a person is chosen. The person stays the owner: Claude works in their name */
    var own=Object.assign({},OWN);if(i.agent&&i.owner&&i.owner!=='none')own[i.owner]=ownerText(i);own['+claude']=i.agent?T('agent.again'):T('agent.give');if(i.agent)own['-claude']=T('agent.stop');
    put('owner',T('field.owner'),own,i.owner||'none',function(se){if(se.value==='+claude'){se.value=i.owner||'none';giveClaude(i);return true}if(se.value==='-claude'){se.value=i.owner||'none';patch('items',i.id,{agent:false});return true}});
    put('release',T('field.release'),relMap(i.release),relOf(i));if(!req)put('sev',T('field.sev'),SEV,i.sev);put('type',T('field.type'),TYPE,i.type);
    /* what few tasks have: beside the others when it is there, else behind one line that names it */
    function rare(name,l,has){l.classList.add('tw-prop');if(has)pr.append(l);else{names.push(name);mg.append(l)}}
    function field(k,name,n,go){var l=el('label');l.htmlFor=n.id=id(k);l.append(el('span',null,name),n);if(go)n.addEventListener('change',go);return l}
    rare(T('field.due'),field('due',T('field.due'),dateField(id('due'),i.due,function(v){patch('items',i.id,{due:v});toast(T('card.due_set',{key:keyOf(i),date:v?fmtDate(v):T('common.removed')}))})),i.due);
    var li=el('input');li.type='text';li.value=labelsOf(i).join(', ');rare(T('field.labels'),field('lbl',T('field.labels'),li,function(){saveLabels(i,li.value.split(',').map(function(s){return s.trim()}).filter(Boolean))}),li.value);
    rare(T('field.blockedBy'),blockField(i),(i.blockedBy||[]).length);
    var bi=el('input');bi.type='text';bi.dir='ltr';bi.placeholder='{{j:BRANCH_EX}}';bi.value=i.branch||'';rare(T('field.branch'),field('br',T('field.branch'),bi,function(){var v=bi.value.trim().replace(/\s+/g,' ');if(v!==(i.branch||''))patch('items',i.id,{branch:v})}),i.branch);
    var ri=el('input');ri.type='number';ri.min='1';ri.value=i.reporters||1;rare(T('field.reporters'),field('rep',T('field.reporters'),ri,function(){patch('items',i.id,{reporters:Math.max(1,Number(ri.value)||1)})}),(i.reporters||1)>1);
    d.append(part('title',{name:T('field.title')}),pr);
    if(names.length){more.append(el('summary','small','+ '+names.join(', ')),mg);more.open=floatUi.more;more.addEventListener('toggle',function(){floatUi.more=more.open});d.append(more)}
    d.append(part('desc',{name:T('field.need')}));
    if(req){var ol=optsOf(i);d.append(part('options',{name:T('field.options'),why:T('field.options_hint'),field:optsField(i),text:ol.map(function(o){return o.label+(o.means?': '+o.means:'')}).join('\n'),show:lines('tw-list')}),part('rec',{name:T('field.rec'),why:T('field.rec_hint')}),
      part('answer',{id:'ans',name:T('field.answer'),action:T('action.answer_edited'),extra:function(){return {answeredAt:now(),answeredBy:meName()}}}))}
    else d.append(part('accept',{name:T('field.accept'),why:T('field.accept_hint'),show:lines('tw-list')}),part('next',{name:T('field.next'),why:T('field.next_hint')}));
    /* what happened: what was checked, why it came back, notes, files and the log */
    var hp=el('div','tw-past');hp.append(el('h4','tw-h tw-big',T('card.past')));
    if(!req&&(i.proof||i.status==='fixed'))hp.append(part('proof',{name:T('field.proof'),why:T('gate.proof_about'),show:lines('tw-list')}));
    if(linesOf(i.back).length)hp.append(part('back',{name:T('field.back'),show:lines('tw-list')}));
    hp.append(part('note',{name:T('field.notes'),add:T('field.note'),action:T('action.note_added')}));
    var fs=el('div','ci-files');if((i.files||[]).length)fs.append(renderFiles(i.files));hp.append(fs);
    var pairs=[[T('field.screen'),i.screen],[T('field.device'),i.device],[T('files.kind'),i.where,'ltr'],[T('field.pkg'),i.pkg&&i.pkg!=='general'?PKG[i.pkg]:''],[T('field.source'),(i.source&&i.source!=='other'&&SRC[i.source])||'']].filter(function(p){return p[1]&&String(p[1]).trim()});
    if(pairs.length){var g=el('dl','ci-grid');pairs.forEach(function(p){var dd=el('dd','ci-v',String(p[1]).trim());if(p[2])dd.dir=p[2];g.append(el('dt','ci-h',p[0]),dd)});hp.append(g)}
    var by=openerOf(i);hp.append(el('p','small muted',[i.createdAt&&T('card.opened',{at:fmt(i.createdAt),by:by?' '+T('common.by',{name:by}):''}),i.updatedAt&&T('card.updated',{at:fmt(i.updatedAt)}),named(i.answeredBy)&&T('card.answered_by',{name:named(i.answeredBy)})].filter(Boolean).join(' · ')));
    var hist=logs.filter(function(e){return e.itemId===i.id}).sort(function(a,b){return String(b.at).localeCompare(String(a.at))}).slice(0,40);
    if(hist.length){var hb=el('details','hist');hb.append(el('summary','small',T('card.history')+' ('+hist.length+')'));hist.forEach(function(e){hb.append(el('p','small muted',fmt(e.at)+' · '+whoOf(e)+' · '+e.action+(e.details?' · '+e.details:'')))});hb.open=floatUi.hist;hb.addEventListener('toggle',function(){floatUi.hist=hb.open});hp.append(hb)}
    d.append(hp);
    var r=el('div','row acts');
    if(req&&i.answer){var cv=el('button','primary',T('card.task_from_answer'));tap(cv,async function(){if(!canWrite||!db){toast(T('msg.no_permission'));return}var n=await createItem({type:'task',title:T('card.from',{key:keyOf(i),title:i.title||''}),desc:i.answer,release:i.release||'',owner:'{{j:DEFAULT_OWNER}}'},T('action.from_answer'));refresh();scheduleMirror();toast(T('card.created',{key:keyOf(n)}))});r.append(cv)}
    var cls=el('button','card-close',T('card.close'));tap(cls,closeFloat);r.append(cls,uploadButton(T('form.attach'),function(up){addFiles(i,up)}));
    var ab=el('button',null,i.archived?T('card.restore'):T('card.archive'));tap(ab,async function(){if(!i.archived&&!(await confirmBox({title:T('card.archive_title',{key:keyOf(i)}),text:T('card.archive_text',{title:i.title||''}),ok:T('common.archive_yes'),danger:true})))return;patch('items',i.id,{archived:!i.archived},i.archived?T('action.restored'):T('action.archived'))});r.append(ab);
    var del=el('button','danger',T('common.delete')),conf=el('span','row confirm'),yes=el('button','danger solid',T('common.delete_yes')),no=el('button',null,T('common.cancel'));conf.hidden=true;conf.append(el('span','small',T('card.delete_title',{key:keyOf(i)})),yes,no);
    tap(yes,function(){removeItem(i)});tap(no,function(){conf.hidden=true;del.hidden=false;del.focus()});tap(del,function(){del.hidden=true;conf.hidden=false;no.focus()});r.append(del,conf);d.append(r);return d}
