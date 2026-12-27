  /* ---------- tour ----------
     A few words beside the real controls. Opens by itself once per browser, on the first visit (and once more after the page was arranged anew: the 2 in its key), and again from the "?" button.
     It writes nothing to the database, and closing it gives back the scroll and the focus of before.
     S: the stops, [selector, text]. Each points at the first fitting control on the screen; a stop without one is passed over.
     The last button plays the board's first egg. tests/test_size.py limits what all this adds to a page, so the names are short:
     b bubble, p its text, n the next button, c the control pointed at, k its place in S, t timer (set while the tour is open), f focus and y scroll of before. */
  (function(){
    var D=document,S=[['#btn-create',T('tour.new')],['#items .ttl',T('tour.card')],['#fbar,#flt-btn',T('tour.filter')],['#relpanel .vb-pick,#tab-side',T('tour.release')],['#tt-inbox',T('tour.inbox')],['#tt-kb',T('tour.kb')]];
    var pane=$('pane-tasks'),b=el('div','vb-menu'),p=el('p'),row=el('div','row'),c=b,k,f,y,t;
    function add(to,text,fn,cls){var x=el('button',cls,text);x.onclick=fn;to.append(x);return x}
    var n=add(row,'',function(){go(1)},'primary'),o=add(pane,'?',start,'tour');add(row,T('viewer.prev'),function(){go(-1)});add(row,T('common.close'),end);
    o.title=o.ariaLabel=b.ariaLabel=T('tour.start');b.role='dialog';p.ariaLive='polite';b.append(p,row);
    function find(k){return S[k]&&[].filter.call(D.querySelectorAll(S[k][0]),function(e){return e.offsetWidth})[0]}
    /* runs again and again while the tour is open: the board may be drawn anew, or change its size, under it */
    function place(){var e=find(k),h=b.offsetHeight+8,r;if(!e)return go(1);c.style.outline='';c=e;e.style.outline='3px solid var(--tomato)';r=e.getBoundingClientRect();
      b.style.cssText='width:min(312px,80vw);top:'+(r.bottom+h<innerHeight?r.bottom+8:Math.max(8,r.top-h))+'px;inset-inline-start:'+Math.max(8,Math.min(sideOf(r),innerWidth-b.offsetWidth-8))+'px'}
    function go(d){var i=k;do{i+=d}while(S[i]&&!find(i));if(!S[i])return d>0&&(end(),eggOn()&&!eggs.still()&&eggs.run());
      k=i;p.textContent=k+1+'/'+S.length+' '+S[k][1];n.textContent=S[k+1]?T('viewer.next'):T('tour.end');find(k).scrollIntoView({block:'nearest'});place()}
    function end(){t=clearInterval(t);c.style.outline='';b.remove();pane.scrollTop=y;f.focus()}
    function start(){if(t)return;f=D.activeElement;y=pane.scrollTop;k=-1;D.body.append(b);t=setInterval(place,200);go(1);place();n.focus()}
    D.addEventListener('keydown',function(e){if(t&&e.key==='Escape'){e.stopImmediatePropagation();end()}},true);
    /* one try, when the first tasks are here: not over an open window, and not once the person has started on something */
    var w=setInterval(function(){if(!liveFresh.items)return;clearInterval(w);
      try{var L=localStorage;if(!L.{{LS}}_tour2&&D.activeElement===D.body&&!D.querySelector('[aria-modal]')){L.{{LS}}_tour2=1;start()}}catch(e){}},500);
  })();
