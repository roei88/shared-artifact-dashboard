  /* eslint-disable one-var, curly */
  /* ---------- tour ----------
     A few words beside the real controls. Opens by itself once per browser, on the first visit, and again from the "?" button.
     It writes nothing to the database, and closing it gives back the scroll and the focus of before.
     Everything but the control pointed at is dimmed, and the bubble says that this is a tour, where it stands and how to leave.
     S: the stops, [selector, text, level, tab of the tasks pane it stands on]. A stop without a fitting control on the screen is
     passed over. V: the stops of this run. LEVEL: raise it when a release adds or changes something a person should be
     shown, and give those stops the new level: who saw the tour before gets only them, once; the "?" gives the whole tour.
     The last button of the whole tour plays the board's first egg. tests/test_size.py limits what all this adds to a page, so
     the names are short: b bubble, h its title, p its text, m the dimming around the control, n the next button, v the previous
     one, c the control pointed at, k its place in V, t timer (set while the tour is open), f focus, y scroll and w0 tab of before. */
  (function(){
    var D=document,LEVEL=3,S=[
      ['#btn-create',T('tour.new')],['#items summary',T('tour.card'),2],['#view',T('tour.view')],['#fbar,#flt-btn',T('tour.filter')],['#tt-inbox',T('tour.inbox')],
      ['#relpanel .verbar,#tab-side',T('tour.release')],['#tt-log',T('tour.log')],['#tt-tools',T('tour.tools')],['#agent-text',T('tour.agent'),1,'tools'],
      ['#lang-btn',T('tour.lang'),2],['#users-btn',T('tour.people'),2],['#tt-set',T('tour.set')],['#set-lang',T('tour.display'),1,'set'],['#me',T('tour.mine'),1,'set'],['#set-proj',T('tour.project'),1,'set'],['#set-share',T('tour.hosting'),3,'set']];
    var pane=$('pane-tasks'),b=el('div','vb-menu tour-b'),h=el('b'),p=el('p'),row=el('div','row'),m=el('div','tour-dim'),c=b,dogs=[],V,k,f,y,t,w0,old;
    function add(to,text,fn,cls){var x=el('button',cls,text);x.onclick=fn;to.append(x);return x}
    var v,n=add(row,'',function(){go(1)},'primary'),o=add(pane,'?',function(){open(0)},'tour');v=add(row,T('viewer.prev'),function(){go(-1)});add(row,T('tour.skip'),end,'tour-skip');
    o.title=o.ariaLabel=b.ariaLabel=T('tour.start');b.role='dialog';p.ariaLive='polite';b.append(h,p,row);
    /* the two dogs of the easter egg, where the board has them and they were not turned off: beside the control, or above
       and below it where a side has no room; they run only from one stop to the next */
    function kennel(){var rules=typeof EGG_RULES==='undefined'||!eggOn()?[]:EGG_RULES,pics=[];
      rules.forEach(function(rule){(rule.actors||[]).forEach(function(a){if(a.img&&pics.indexOf(a.img)<0)pics.push(a.img)})});
      return pics.length<2?[]:pics.slice(0,2).map(function(src){var d=el('img','tour-dog');d.src=src;d.alt='';return d})}
    function beside(r,below){if(!dogs.length)return;var w=Math.max(36,Math.min(84,innerWidth/8,Math.max(r.height*1.4,52))),cy=r.top+r.height/2-w/2,mid=r.left+r.width/2,q=b.getBoundingClientRect(),at=[];
      if(r.left>=w+8)at.push([r.left-w-6,cy,1]);if(innerWidth-r.right>=w+8)at.push([r.right+6,cy,-1]);
      /* no room beside it: across the control from the bubble, or on the other side of the bubble; never on the control */
      [below?r.top-w-4:r.bottom+4,below?q.bottom+4:q.top-w-4].forEach(function(y0){if(at.length<2&&y0>=0&&y0+w<=innerHeight)[[Math.min(r.left,mid-w-2),y0,1],[Math.max(r.right-w,mid+2),y0,-1]].forEach(function(spot){if(at.length<2)at.push(spot)})});
      dogs.forEach(function(d,i){var to=at[i];d.style.cssText=to?'width:'+w+'px;height:'+w+'px;left:'+Math.max(2,Math.min(innerWidth-w-2,to[0]))+'px;top:'+Math.max(2,to[1])+'px;scale:'+to[2]+' 1':'display:none'})}
    function tab(i){var to=V[i][3]||'items';if(pane.dataset.tt!==to)setTasksTab(to)}
    function find(x){return [].filter.call(D.querySelectorAll(x[0]),function(e){return e.offsetWidth})[0]}
    /* runs again and again while the tour is open: the board may be drawn anew, or change its size, under it */
    function place(){var e=find(V[k]),g=b.offsetHeight+12,r,u,x,q;if(!e)return go(1);c.style.outline='';c=e;e.style.outline='3px solid var(--tomato)';r=e.getBoundingClientRect();u=r.bottom+g<innerHeight;
      x=Math.max(8,Math.min(distanceFromSide(r),innerWidth-b.offsetWidth-8));b.style.top=(u?r.bottom+12:Math.max(8,r.top-g))+'px';b.style.insetInlineStart=x+'px';b.classList.toggle('up',u);
      q=b.getBoundingClientRect();b.style.setProperty('--a',Math.max(14,Math.min(r.left+r.width/2-q.left,q.width-14))+'px');
      m.style.borderWidth=[r.top-4,innerWidth-r.right-4,innerHeight-r.bottom-4,r.left-4].map(function(w){return Math.max(0,w)+'px'}).join(' ');beside(r,u)}
    function go(d){var i=k;do{i+=d;if(V[i])tab(i)}while(V[i]&&!find(V[i]));if(!V[i])return d>0&&(end(),!old&&eggOn()&&!eggs.still()&&eggs.run());
      k=i;h.textContent=(old?T('tour.whatsnew'):T('tour.title'))+' \u00b7 '+(k+1)+'/'+V.length;h.style.setProperty('--p',100*(k+1)/V.length+'%');p.textContent=V[k][1];n.textContent=V[k+1]?T('viewer.next'):T('tour.end');v.disabled=!k;
      find(V[k]).scrollIntoView({block:'nearest'});b.classList.remove('pop');dogs.forEach(function(g){g.classList.remove('run')});place();b.offsetWidth&&b.classList.add('pop');dogs.forEach(function(g){g.classList.add('run')})}
    function end(){t=clearInterval(t);c.style.outline='';b.remove();m.remove();dogs.forEach(function(d){d.remove()});setTasksTab(w0);pane.scrollTop=y;f.focus()}
    function open(seen){if(t)return;old=seen;f=D.activeElement;y=pane.scrollTop;w0=pane.dataset.tt||'items';dogs=kennel();D.body.append(m,b);dogs.forEach(function(d){D.body.append(d)});
      V=S.filter(function(x){return (x[2]||1)>seen});V=V.filter(function(x,i){tab(i);return find(x)});if(!V.length)return end();k=-1;t=setInterval(place,200);go(1);place();n.focus()}
    D.addEventListener('keydown',function(e){if(t&&e.key==='Escape'){e.stopImmediatePropagation();end()}},true);
    /* one try, when the first tasks are here: not over an open window, and not once the person has started on something */
    var w=setInterval(function(){if(!isConfirmed.items)return;clearInterval(w);
      try{var L=localStorage,key=CONFIG.storagePrefix+'_tour',seen=+(L[key]||0);if(seen<LEVEL&&D.activeElement===D.body&&!D.querySelector('[aria-modal]')){L[key]=LEVEL;open(seen)}}catch(e){}},500);
  })();
