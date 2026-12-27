  /* ---------- what changed since the last visit ----------
     A line above the tasks, and a dot on each task, for what others changed in the log since this browser last looked. Not a notification: the board has to be open.
     A visit begins when the page loads, or when the person comes back after ten minutes. What changes in front of their eyes is not news.
     Kept in this browser only: {{LS}}_seen = {project id: the moment up to which all was seen, ' due': the day the coming due dates were put away}. */
  var AWAY=600000,visitAt=now(),leftAt=0,sinceReady=false,sinceShown=false,sinceSig='',NEWS={},newsOf='',newsAny=false;
  function sinceOn(){try{return localStorage.getItem('{{LS}}_since')!=='off'}catch(e){return false}}
  function seenAll(){try{return JSON.parse(localStorage.getItem('{{LS}}_seen')||'{}')||{}}catch(e){return {}}}
  function seen(k,v){var o=seenAll();o[k]=v;try{localStorage.setItem('{{LS}}_seen',JSON.stringify(o))}catch(e){}}
  function myEntry(e){return !!(e.by&&e.by===myId)||!!(meKey()||idName(myId))&&whoOf(e)===meName()}
  /* one line for each task, the latest change first; a change of anything else (a version, a note) is a line of its own */
  function newsList(from){var by={},L=[];logs.filter(function(e){return e.at>from&&e.at<=visitAt&&!myEntry(e)}).sort(function(a,b){return String(b.at).localeCompare(String(a.at))}).forEach(function(e){
      var k=e.col+'/'+(e.itemId||e.id);if(by[k])by[k].n++;else L.push(by[k]={e:e,n:1,id:e.col==='items'?e.itemId:''})});return L}
  /* my open tasks that are late, or due today, tomorrow or the day after */
  function dueSoon(){var k=meKey(),d=new Date();if(!k)return [];d.setDate(d.getDate()+2);var last=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
    return items.filter(function(i){return i.owner===k&&i.due&&i.due<=last&&OPEN[i.status]&&!i.archived}).sort(SORTS.due)}
  function sinceRow(i,name,what){var b=el(i?'button':'div','since-row'),n=el('b',null,name);n.dir='auto';b.append(n,el('span','small muted',what));if(i)tap(b,function(){openFloat(i)});return b}
  function renderSince(){
    var box=$('since'),was=newsOf;NEWS={};
    if(!sinceReady||!liveFresh.log||!liveFresh.items||!sinceOn()){box.hidden=true;return}
    if(was&&was!==curProj&&!newsAny)seen(was,now());newsOf=curProj;
    var S=seenAll(),from=S[curProj];if(!from){from=visitAt;seen(curProj,from)}
    var L=newsList(from),D=S[' due']===today()?[]:dueSoon(),find=function(id){return items.filter(function(i){return i.id===id})[0]};newsAny=!!L.length;
    L.forEach(function(x){if(x.id)NEWS[x.id]=1});box.hidden=!L.length&&!D.length;
    /* drawn again only when its words changed, so that the focus and the scroll stay */
    var rows=D.map(function(i){return [i.id,keyOf(i)+' '+(i.title||''),(isOverdue(i)?T('card.overdue'):T('card.due'))+' '+fmtDate(i.due)]}).concat(L.map(function(x){var i=x.id&&find(x.id),e=x.e;
      return [i?i.id:'',i?keyOf(i)+' '+(i.title||''):[e.key,e.title].filter(Boolean).join(' ')||e.details||e.action,[whoOf(e),e.action,e.key||e.title?e.details:'',x.n>1?T('since.more',{n:x.n-1}):''].filter(Boolean).join(' · ')]}));
    var sig=JSON.stringify([from,rows,sinceShown]);if(sig===sinceSig)return;sinceSig=sig;box.textContent='';if(!rows.length)return;
    var h=el('div','since-h'),t=el('button','since-t',[L.length?T('since.changed',{n:L.length,at:fmt(from)}):'',D.length?T('since.due',{n:D.length}):''].filter(Boolean).join(' · ')),ok=el('button',null,T('since.ok'));
    t.setAttribute('aria-expanded',sinceShown);tap(t,function(){sinceShown=!sinceShown;renderSince();box.querySelector('.since-t').focus()});
    tap(ok,function(){sinceShown=false;seen(curProj,now());seen(' due',today());renderAll();$('items').focus()});h.append(t,ok);box.append(h);
    if(sinceShown){var l=el('div','since-l');rows.slice(0,30).forEach(function(r){l.append(sinceRow(r[0]&&find(r[0]),r[1],r[2]))});if(rows.length>30)l.append(el('p','small muted',T('since.rest',{n:rows.length-30})));box.append(l)}
  }
  /* who is looking is known now, so their own changes can be left out */
  function sinceStart(){sinceReady=true;renderAll()}
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='hidden'){leftAt=Date.now();if(sinceReady&&liveFresh.log&&newsOf===curProj&&!newsAny)seen(curProj,now())}
    else if(leftAt&&Date.now()-leftAt>AWAY){visitAt=now();if(sinceReady)renderAll()}});
  (function(){var c=$('set-since');c.checked=sinceOn();c.addEventListener('change',function(){try{localStorage.setItem('{{LS}}_since',c.checked?'on':'off')}catch(e){}if(c.checked)seen(curProj,now());renderAll()})})();
