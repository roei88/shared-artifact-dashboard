/* Texts that were typed and overtaken by someone else: kept, and shown above the list. */
/* texts that could not be saved because their task was deleted: a line each, until the task comes back or the person throws the text away */
var keptTextSignature = '';
var keptTextBox = el('div', 'aside-box');
keptTextBox.id = 'aside';
keptTextBox.hidden = true;
$('items').before(keptTextBox);
function renderAside() {
  var list = keptTextList();
  var sig = JSON.stringify(list);
  if (sig === keptTextSignature) {
    return;
  }
  keptTextSignature = sig;
  keptTextBox.hidden = !list.length;
  keptTextBox.textContent = '';
  list.forEach(function (kept) {
    var row = el('div', 'aside-row');
    var copyButton = el('button', 'aside-copy', T('aside.copy'));
    var deleteButton = el('button', 'aside-del danger', T('common.delete'));
    var all = kept.texts
      .map(function (text) {
        return text[0] + ': ' + text[1];
      })
      .join('\n');
    function byHand() {
      var area = row.querySelector('textarea');
      if (!area) {
        area = el('textarea');
        area.readOnly = true;
        area.value = all;
        row.appendChild(area);
      }
      area.select();
      toast(T('common.copy_manually'));
    }
    row.appendChild(el('span', null, T('aside.gone', { name: kept.title })));
    row.appendChild(copyButton);
    row.appendChild(deleteButton);
    onClick(copyButton, function () {
      try {
        navigator.clipboard.writeText(all).then(function () {
          toast(T('common.copied'));
        }, byHand);
      } catch (error) {
        byHand();
      }
    });
    onClick(deleteButton, async function () {
      keptTextAsked[kept.key] = 1;
      var yes = await confirmBox({
        title: T('aside.delete_title'),
        text: T('aside.delete_text'),
        ok: T('common.delete_yes'),
        danger: true,
      });
      delete keptTextAsked[kept.key];
      if (yes) {
        keptTextDrop(kept.key);
      }
      refresh();
    });
    keptTextBox.appendChild(row);
  });
}
