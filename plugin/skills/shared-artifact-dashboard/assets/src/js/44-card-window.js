  /* a card on the board: what one needs to choose it. A click anywhere on it opens the task; the title is the button for the keyboard */
  function ownerText(i){var o=i.owner&&i.owner!=='none'?OWN[i.owner]||i.owner:'';return i.agent?(o?T('agent.with',{name:o}):T('person.claude')):o}
  function itemCard(i){
    var c=el('div','card item'+(OPEN[i.status]?'':' is-done'));c.dataset.sev=i.sev||4;c.dataset.key=keyOf(i);c.dataset.id=i.id;if(i.id===lastNew)c.classList.add('flash');
    var tr=el('div','title-row'),t=el('div','t'),kl=el('div','row tight');if(NEWS[i.id]){var nw=el('span','news');nw.setAttribute('role','img');nw.title=T('since.dot');nw.setAttribute('aria-label',nw.title);kl.appendChild(nw)}kl.appendChild(el('span','key',keyOf(i)));kl.appendChild(el('span','pill t-'+i.type,TYPE[i.type]||i.type));
    if(query&&relOf(i)!==selRel)kl.appendChild(el('span','pill',relName(relOf(i))));
    var h3=el('h3','ttl'),fo=el('button','fl-open',i.title||'');h3.title=i.title||'';h3.dir=fo.dir=titleDir(i.title||'');tap(fo,function(){openFloat(i)});h3.appendChild(fo);t.append(kl,h3);tr.appendChild(t);
    tr.appendChild(el('span','pill st-'+i.status,i.archived?T('card.archived'):(i.type==='request'&&i.answer&&i.status==='new'?T('req.answered'):(ST[i.status]||i.status))));c.appendChild(tr);
    if(i.next&&OPEN[i.status]){var nx=el('p','nextl');nx.append(el('b',null,T('card.next')+' '),document.createTextNode(i.next));nx.title=i.next;nx.dir='auto';c.appendChild(nx)}
    var m=el('div','row tight small'),own=ownerText(i);
    if(i.type!=='request')m.appendChild(el('span','pill sev'+(i.sev||4),SEV[i.sev]||''));
    if(own){var op0=el('span','pill',own);op0.title=T('field.owner');m.appendChild(op0)}
    var opn=openerOf(i);if(opn){var op1=el('span','pill opener',T('card.opened_by',{name:opn}));op1.title=T('card.opened_tip');m.appendChild(op1)}
    var blk=keysText(blockersOf(i));if(blk)m.appendChild(el('span','pill blk',T('card.blocked',{keys:blk})));
    var ret=linesOf(i.back).length;if(ret)m.appendChild(el('span','pill ret',T('card.returned',{n:ret})));
    var brc=branchChip(i);if(brc)m.appendChild(brc);
    if(i.pkg&&i.pkg!=='general')m.appendChild(el('span','pill',PKG[i.pkg]));
    labelsOf(i).forEach(function(l){m.appendChild(el('span','pill lbl',l))});
    if((i.reporters||1)>1)m.appendChild(el('span','pill',T('count.reports',{n:i.reporters})));
    if(i.due)m.appendChild(el('span','pill'+(isOverdue(i)?' late':''),(isOverdue(i)?T('card.overdue')+' · ':T('card.due')+' ')+fmtDate(i.due)));
    if((i.files||[]).length)m.appendChild(el('span','pill',T('count.files',{n:i.files.length})));
    c.appendChild(m);
    if(i.type==='request'&&i.answer){var ans=el('div','answer');ans.textContent=i.answer;c.appendChild(ans)}
    c.addEventListener('click',function(e){if(!(e.target.closest&&e.target.closest('button,a'))&&!String(window.getSelection()))openFloat(i)});return c;
  }

  /* one choice on each line: "name: what it means" */
  var sortableLoaded=false;
  /* only the exact file that was checked may run: a changed one is refused by the browser */
  function loadScript(src,sum){return new Promise(function(res,rej){var s=document.createElement('script');s.integrity='sha512-'+sum;s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';s.src=src;s.onload=res;s.onerror=function(){rej(new Error('load '+src))};document.head.appendChild(s)})}
  var sorts=[],dragging=false,lastVK='',ST_OF={todo:'new',doing:'doing',review:'fixed',done:'closed'};
  function dropSorts(){sorts.forEach(function(s){try{s.destroy()}catch(e){}});sorts=[]}
  function renderCounts(){var tn=$('tab-tasks-n'),sn=$('tab-side-n'),ti=$('tt-items-n'),nIt=document.querySelectorAll('#items .item').length,nW=document.querySelectorAll('#inbox .ask').length;if(tn)tn.textContent='('+(nIt+nW)+')';if(ti)ti.textContent=nIt;if(sn)sn.textContent=''}
  /* a render replaces the cards; whoever is reading or tabbing through them stays where they were */
  function keepPlace(box){var k=[viewKey(),sortBy].join('|'),st={same:k===lastVK,cols:{},left:0,pane:0,f:null};lastVK=k;Array.prototype.forEach.call(box.querySelectorAll('.col-b'),function(b){st.cols[b.dataset.col]=b.scrollTop});
    var bd=box.querySelector('.board'),pn=$('pane-tasks'),a=document.activeElement;if(bd)st.left=bd.scrollLeft;if(pn)st.pane=pn.scrollTop;
    if(a&&box.contains(a)&&a.closest){var c=a.closest('[data-id]');if(c)st.f={id:c.dataset.id,sel:a.tagName==='SUMMARY'?'summary':(a.classList.length?'.'+a.classList[0]:'')}}return st}
  function backToPlace(box,st){if(st.same){Array.prototype.forEach.call(box.querySelectorAll('.col-b'),function(b){if(st.cols[b.dataset.col])b.scrollTop=st.cols[b.dataset.col]});var bd=box.querySelector('.board'),pn=$('pane-tasks');if(bd&&st.left)bd.scrollLeft=st.left;if(pn&&pn.scrollTop!==st.pane)pn.scrollTop=st.pane}
    if(st.f&&st.f.sel){var c=box.querySelector('[data-id="'+st.f.id+'"]'),t=c&&c.querySelector(st.f.sel);if(t)t.focus({preventScroll:true})}}
