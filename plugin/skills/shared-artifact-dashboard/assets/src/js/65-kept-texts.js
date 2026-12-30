/* Texts that were typed and overtaken by someone else: kept, and shown above the list. */
/* texts that could not be saved because their task was deleted: a line each, until the task comes back or the person throws the text away */
var keptTextSignature = '';
var keptTextBox = el('div', 'aside-box');
keptTextBox.id = 'aside';
keptTextBox.hidden = true;
$('items').before(keptTextBox);
function renderAside() {
  var L = keptTextList();
  var sig = JSON.stringify(L);
  if (sig === keptTextSignature) {
    return;
  }
  keptTextSignature = sig;
  keptTextBox.hidden = !L.length;
  keptTextBox.textContent = '';
  L.forEach(function (a) {
    var r = el('div', 'aside-row');
    var c = el('button', 'aside-copy', T('aside.copy'));
    var d = el('button', 'aside-del danger', T('common.delete'));
    var all = a.texts
      .map(function (x) {
        return x[0] + ': ' + x[1];
      })
      .join('\n');
    function byHand() {
      var x = r.querySelector('textarea');
      if (!x) {
        x = el('textarea');
        x.readOnly = true;
        x.value = all;
        r.appendChild(x);
      }
      x.select();
      toast(T('common.copy_manually'));
    }
    r.appendChild(el('span', null, T('aside.gone', { name: a.title })));
    r.appendChild(c);
    r.appendChild(d);
    onClick(c, function () {
      try {
        navigator.clipboard.writeText(all).then(function () {
          toast(T('common.copied'));
        }, byHand);
      } catch (e) {
        byHand();
      }
    });
    onClick(d, async function () {
      keptTextAsked[a.key] = 1;
      var yes = await confirmBox({
        title: T('aside.delete_title'),
        text: T('aside.delete_text'),
        ok: T('common.delete_yes'),
        danger: true,
      });
      delete keptTextAsked[a.key];
      if (yes) {
        keptTextDrop(a.key);
      }
      refresh();
    });
    keptTextBox.appendChild(r);
  });
}
