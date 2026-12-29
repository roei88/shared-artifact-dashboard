  /* This file is code only. The data lives in the shared database and reaches every open page live; the page never republishes itself. */
  /* the languages of this page, [code, name, direction]: first the board's own, then the others. LG is the number of the one this viewer reads.
     The build writes every text of the code in all of them; the markup of the other languages waits in PAGES */
  var LANGS={{js:LANGS}},LG=0,CAME=null;
  /* a change of language loads the page again. A busy browser can load it before it has stored the last changes, so the choice, drafts and unsent edits come along in history.state: only this page can write it, the name of the window could be set by any site before it opened the board */
  try{var hs=history.state;if(hs&&hs.board){CAME=hs.board;history.replaceState(CAME.was===undefined?null:CAME.was,'');for(var k0 in CAME.keep)if(k0.indexOf('{{LS}}_')===0)localStorage.setItem(k0,CAME.keep[k0])}}catch(e){}
  try{var lang0=CAME?CAME.lang:localStorage.getItem('{{LS}}_lang');LANGS.forEach(function(l,i){if(l[0]===lang0)LG=i})}catch(e){}
  var RTL=LANGS[LG][2]==='rtl';
  if(LG)document.querySelector('.page').outerHTML={{js:PAGES}}[LG-1];
  document.documentElement.lang=LANGS[LG][0];document.documentElement.dir=LANGS[LG][2];
  var TYPE={bug:T('type.bug'),feedback:T('type.feedback'),task:T('type.task'),improvement:T('type.improvement'),request:T('type.request')};
  var SEV={1:T('sev.1'),2:T('sev.2'),3:T('sev.3'),4:T('sev.4')};
  var PKG={{js:PKG}};
  var SRC={{js:SRC}};
  var ST={new:T('status.new'),approved:T('status.approved'),doing:T('status.doing'),fixed:T('status.fixed'),closed:T('status.closed'),wont:T('status.wont')};
  /* classes on the root: dk = dark (what the viewer chose here, else in claude.ai, else what the computer says), ed = the look of a code editor, gr = the green look.
     The config names the look of the board, and each viewer may choose another one in this browser */
  var LOOK='{{j:THEME}}',MODE='{{j:MODE}}';try{LOOK=localStorage.getItem('{{LS}}_look')||LOOK;MODE=localStorage.getItem('{{LS}}_mode')||MODE}catch(e){}var lookNow;
  (function(){var r=document.documentElement,q=matchMedia('(prefers-color-scheme:dark)');function f(){var t=MODE==='auto'?r.dataset.theme:MODE==='device'?'':MODE,d=t==='dark'||t!=='light'&&q.matches;r.classList.toggle('dk',d);r.classList.toggle('gr',LOOK==='green');r.classList.toggle('ed',LOOK==='editor'||LOOK!=='fields'&&LOOK!=='green'&&d)}lookNow=f;f();q.addEventListener('change',f);new MutationObserver(f).observe(r,{attributes:true,attributeFilter:['data-theme']})})();
  var COLS=[['todo',T('col.todo'),['new','approved']],['doing',T('col.doing'),['doing']],['review',T('col.review'),['fixed']],['done',T('col.done'),['closed','wont']]];
  var OWN={{js:OWN}};
  var RST={planned:T('release_status.planned'),active:T('release_status.active'),released:T('release_status.released'),archived:T('release_status.archived')};
  var ME={{js:ME}};
  var OPEN={new:1,approved:1,doing:1,fixed:1};
  var NOREL='none';
