  /* ---------- one line, and one line for each thing ----------
     A title and a next step are one line: a line break becomes a space. Checks and choices are rows with "add" and "remove"; "why it came back" and "what was checked" are a record, so a row is only added.
     The task keeps plain text with one thing in each line, as before: the rows only show it.
     Nothing is cut and nothing typed is lost: a line that is too long stays, says by how much, and is saved once it is shorter. A line that was too long before is left alone.
     The same numbers are in scripts/board_write.py (LIMITS). */
  var LIM={title:200,next:120,accept:200,back:200,label:60,means:200},ROWS={accept:1,back:1,proof:1};LIM['ag-text']=4000;
  function lenOf(s){return Array.from(String(s)).length}
  function oneLine(s){return String(s).replace(/[\r\n\u2028\u2029]+/g,' ')}
  /* may this line be saved? Yes when it fits, was there before, or takes the place of one that was at least as long. now: all the lines there will be */
  function fits(k,line,base,now){var n=lenOf(line),old=linesOf(base);return !LIM[k]||n<=LIM[k]||old.indexOf(line)>=0||old.some(function(l){return lenOf(l)>=n&&(!now||now.indexOf(l)<0)})}
  function allFit(k,v,base){return !LIM[k]||(ROWS[k]?linesOf(v):[v]).every(function(l,n,all){return fits(k,l,base,all)})}
  /* as high as its text */
  function fit(t){if(t.hidden||!t.offsetParent)return;var one=t.classList.contains('one');t.style.height='auto';t.style.height=Math.min(420,Math.max(one?0:74,t.scrollHeight+(one?2:4)))+'px'}
  /* how much is left, near the limit only */
  function limitNote(t,k,base,all){if(!LIM[k])return function(){};var n=el('span','lim small');n.id=t.id+'-lim';n.hidden=true;t.insertAdjacentElement('afterend',n);t.setAttribute('aria-describedby',((t.getAttribute('aria-describedby')||'')+' '+n.id).trim());
    function look(){var c=lenOf(t.value.trim()),bad=!fits(k,t.value.trim(),base(),all&&all());n.hidden=c<LIM[k]*0.8;n.textContent=bad?T('rows.over',{n:c-LIM[k],max:LIM[k]}):T('rows.count',{n:c,max:LIM[k]});n.classList.toggle('over',bad);if(bad)t.setAttribute('aria-invalid','true');else t.removeAttribute('aria-invalid')}
    t.addEventListener('input',look);look();return look}
  /* a text box that holds one line and wraps. enter(): what Enter does. beforeinput also covers phone keyboards, which send no key */
  function lineBox(t,enter){t.rows=1;t.classList.add('one');t.addEventListener('beforeinput',function(e){if(e.inputType==='insertLineBreak'||e.inputType==='insertParagraph'){e.preventDefault();enter()}});
    t.addEventListener('input',function(e){if(e.isComposing)return;if(/[\r\n\u2028\u2029]/.test(t.value)){var p=t.selectionStart;t.value=oneLine(t.value);t.setSelectionRange(p,p)}fit(t)});t.addEventListener('focus',function(){fit(t)});return t}
  /* what a pasted list brings along: bullets, numbers, "[12.5.2026, 10:31] Name:" of a chat */
  function pastedLines(s){return String(s).split(/[\r\n\u2028\u2029]+/).map(function(l){return l.replace(/^[\s\u200e\u200f]*\[\d{1,2}[./]\d{1,2}[./]\d{2,4},? [^\]]{4,14}\] [^:]{1,40}: /,'').replace(/^\s*(?:[-*\u2022\u25cf]|\d{1,3}[.)])\s+/,'').trim()}).filter(Boolean)}
  /* o: t (the text box that keeps the text, its drafts and its saving), name, keys (one box for each in a row: the limit of each), read(text) -> rows, write(rows) -> text, base(), max, past (lines that stay as they are) */
  function rowsField(l,o){var t=o.t,f=el('div','rows-f'),box=el('div','rows'),bar=el('div','row rows-bar'),add=el('button','link','+ '+T('rows.add')),say=el('span','small muted'),un=el('button','link',T('rows.undo')),undo=null,sent=t.value,busy=false;
    t.hidden=true;say.setAttribute('role','status');un.hidden=true;f.setAttribute('role','group');f.setAttribute('aria-label',o.name);l.removeAttribute('for');l.addEventListener('click',function(e){if(e.target===l)e.preventDefault()});
    function boxes(r){return [].slice.call(r.querySelectorAll('textarea'))}
    function all(){return [].map.call(box.children,function(r){return boxes(r).map(function(x){return x.value.trim()})})}
    function sync(){var v=o.write(all().filter(function(r){return r.some(Boolean)}));if(v===t.value)return;t.value=v;t.dispatchEvent(new Event('input'))}
    function names(){[].forEach.call(box.children,function(r,n){boxes(r).forEach(function(x,k){x.id=t.id+'-'+n+(k?'-m':'');x.setAttribute('aria-label',(o.keys.length>1?(k?T('rows.means',{n:n+1}):T('rows.label',{n:n+1})):o.name+' '+(n+1)))});r.querySelector('.rows-x').setAttribute('aria-label',T('rows.remove',{n:n+1}))})}
    function tell(m,back){say.textContent=m;undo=back||null;un.hidden=!back}
    function row(v,after){var r=el('div','rows-r'),c=el('div','rows-c'),x=el('button','rows-x','\u2715');o.keys.forEach(function(k,n){var a=el('textarea');a.dir='auto';a.value=v[n]||'';a.enterKeyHint=n<o.keys.length-1?'next':'enter';if(o.keys.length>1)a.placeholder=n?T('rows.means_ph'):T('rows.label_ph');c.append(a);a.id=t.id+'-n'+Math.random().toString(36).slice(2);limitNote(a,k,o.base,function(){return all().map(function(v){return v[n]})});lineBox(a,function(){enter(r,a,n)});a.addEventListener('input',function(){tell('');sync()});
        a.addEventListener('paste',function(e){var s=(e.clipboardData||{getData:function(){return ''}}).getData('text'),L=pastedLines(s);if(L.length<2)return;e.preventDefault();spread(r,a,L)});
        a.addEventListener('keydown',function(e){if(e.key==='Backspace'&&!e.repeat&&!e.isComposing&&box.children.length>1&&!boxes(r).some(function(y){return y.value})){e.preventDefault();var p=r.previousElementSibling||r.nextElementSibling;drop(r);end(p)}})});
      tap(x,function(){var was=all(),had=boxes(r).some(function(y){return y.value.trim()}),n=r.nextElementSibling||r.previousElementSibling;if(box.children.length>1){drop(r);end(n)}else{boxes(r).forEach(function(y){y.value='';y.dispatchEvent(new Event('input'))});end(r)}if(had)tell(T('rows.removed'),was);sync()});
      r.append(c,x);if(after)after.insertAdjacentElement('afterend',r);else box.append(r);return r}
    function drop(r){busy=true;r.remove();busy=false;names();sync()}
    function end(r){var a=boxes(r)[0];a.focus();a.setSelectionRange(a.value.length,a.value.length)}
    function full(){if(o.max&&box.children.length>=o.max){tell(T('rows.max',{n:o.max}));return true}}
    function enter(r,a,n){var b=boxes(r);if(n<b.length-1){b[n+1].focus();return}if(!b.some(function(x){return x.value.trim()})||full())return;var p=a.selectionStart,rest=b.length>1?'':a.value.slice(a.selectionEnd);if(rest){a.value=a.value.slice(0,p).trim();a.dispatchEvent(new Event('input'))}
      var x=row([rest.trim()],r);names();sync();var y=boxes(x)[0];y.focus();y.setSelectionRange(0,0);boxes(x).forEach(fit);fit(a)}
    function spread(r,a,L){var was=all(),room=o.max?o.max-box.children.length+1:L.length,p=a.selectionStart,rest=a.value.slice(a.selectionEnd),one=o.keys.length<2;function cut(s){return one?[s]:pair(s)}
      if(L.length>room){tell(T('rows.max',{n:o.max}));return}
      if(one)L[0]=a.value.slice(0,p)+L[0],L[L.length-1]+=rest;var b=boxes(r);cut(L[0]).forEach(function(s,k){b[k].value=s;b[k].dispatchEvent(new Event('input'))});var last=r;L.slice(1).forEach(function(s){last=row(cut(s),last)});names();sync();end(last);[].forEach.call(box.children,function(x){boxes(x).forEach(fit)});tell(T('rows.added',{n:L.length}),was)}
    function draw(L){busy=true;box.textContent='';busy=false;(L.length?L:[[]]).forEach(function(v){row(v)});names()}
    function back(){if(!undo)return;var u=undo;draw(u);tell('');sync();end(box.lastElementChild);[].forEach.call(box.children,function(x){boxes(x).forEach(fit)})}
    tap(un,back);tap(add,function(){var e=box.lastElementChild;if(boxes(e).some(function(x){return x.value.trim()})){if(full())return;e=row([]);names()}end(e)});
    f.addEventListener('keydown',function(e){if(undo&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.code==='KeyZ'){e.preventDefault();back()}});
    /* a press on a button leaves the keyboard open and the field in use */
    f.addEventListener('mousedown',function(e){if(e.target.closest('.rows-x,.rows-bar button'))e.preventDefault()});
    /* saved once, when the person leaves the field and not at each row. Another window in front is not leaving */
    f.addEventListener('focusout',function(e){/* a row that is taken away loses the focus, the person did not leave */if(busy){e.stopPropagation();return}if(f.contains(e.relatedTarget)||f.contains(document.activeElement))return;if(t.value!==sent){sent=t.value;t.dispatchEvent(new Event('change'))}});
    bar.append(add,say,un);f.append(l);if(o.past){var u=el('ul','tw-list rows-past');linesOf(o.past).forEach(function(s){var li=el('li',null,s);li.dir='auto';u.append(li)});if(u.children.length)f.append(u)}
    f.append(box,bar);draw(o.read(t.value));return f}
  function pair(s){var n=s.indexOf(': ');return n<0?[s]:[s.slice(0,n).trim(),s.slice(n+2).trim()]}
  /* the rows of a text of the task */
  function rowsOf(l,i,k,name){var t=l.querySelector('textarea'),cur=String(i[k]||''),log=k!=='accept',old=log?cur.replace(/(^|\n)\s*-\s*$/,'').replace(/\n+$/,''):'';
    return rowsField(l,{t:t,name:name,keys:[k],past:old,base:function(){return cur},
      read:function(v){return linesOf(log&&v.slice(0,old.length)===old?v===cur?'':v.slice(old.length):v).map(function(s){return [s]})},
      write:function(L){if(log&&!L.length)return cur;return (old?[old]:[]).concat(L.map(function(r){return r[0]})).join('\n')}})}
  /* the choices of a question: a name, and what it means */
  function optsField(i){var id='c:'+i.id+':options',l=el('label',null,T('field.options')),t=el('textarea'),cur=optsOf(i),was=JSON.stringify(cur),dr=drafts[id],m;l.append(t);t.id='e-opts-'+i.id;t.value=dr&&dr.v||was;
    function list(){try{return JSON.parse(t.value)}catch(e){return []}}
    function commit(){var L=list(),names=L.map(function(o){return o.label.toLowerCase()}),old=cur.map(function(o){return o.label}).join('\n'),oldM=cur.map(function(o){return o.means||''}).join('\n'),
        bad=L.length===1||L.length>6||L.some(function(o){return !o.label})||names.some(function(n,k){return names.indexOf(n)!==k})?T('msg.options'):L.every(function(o){return fits('label',o.label,old,L.map(function(x){return x.label}))&&fits('means',o.means,oldM,L.map(function(x){return x.means}))})?'':T('rows.shorten');
      notSaved(l,bad);if(bad)return;saveDraft(id,'');patch('items',i.id,{options:L})}
    t.addEventListener('input',function(){saveDraft(id,t.value===was?'':{v:t.value,b:was,t:Date.now()})});t.addEventListener('change',commit);
    if(t.value!==was)draftNote(l,commit,function(){saveDraft(id,'');renderFloat(true)});
    m=rowsField(l,{t:t,name:T('field.options'),keys:['label','means'],max:6,base:function(){return cur.map(function(o){return o.label+'\n'+(o.means||'')}).join('\n')},read:function(){return list().map(function(o){return [o.label,o.means]})},write:function(L){return JSON.stringify(L.map(function(r){return {label:r[0],means:r[1]||''}}))}});return m}
  /* why it was not saved, beside the field and read aloud once */
  function notSaved(l,why){var e=l.querySelector('.err');if(!why){if(e)e.remove();return}if(!e){e=el('span','err small');e.setAttribute('role','alert');l.append(e)}e.textContent=why}
