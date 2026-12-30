/* image viewer (lightbox): modal dialog over everything, Escape / close button / click outside the image close it,
     arrow keys and buttons move between the card's images, focus returns to the tile that opened it */
var viewerState = null;
function openViewer(imgs, idx, opener) {
  if (!imgs.length) {
    return;
  }
  closeViewer(true);
  var back = el('div', 'lb-back');
  back.id = 'lb-back';
  var dlg = el('div', 'lb-dlg');
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  var x = el('button', 'lb-x', '✕');
  x.setAttribute('aria-label', T('viewer.close'));
  x.title = T('viewer.close_tip');
  onClick(x, function () {
    closeViewer();
  });
  var fig = el('figure', 'lb-fig');
  var im = document.createElement('img');
  im.className = 'lb-img';
  var cap = el('figcaption', 'lb-cap');
  fig.appendChild(im);
  fig.appendChild(cap);
  var bar = el('div', 'lb-bar');
  var prev = el('button', 'lb-nav lb-prev', T('viewer.prev'));
  var cnt = el('span', 'lb-cnt');
  var next = el('button', 'lb-nav lb-next', T('viewer.next'));
  var dl = el('button', 'lb-dl', T('viewer.download'));
  [prev, next, dl].forEach(function (b) {
    b.type = 'button';
  });
  onClick(prev, function () {
    show(viewerState.i - 1);
  });
  onClick(next, function () {
    show(viewerState.i + 1);
  });
  onClick(dl, function () {
    downloadFile(viewerState.imgs[viewerState.i]);
  });
  bar.appendChild(prev);
  bar.appendChild(cnt);
  bar.appendChild(next);
  bar.appendChild(dl);
  dlg.appendChild(x);
  dlg.appendChild(fig);
  dlg.appendChild(bar);
  back.appendChild(dlg);
  var down = false;
  var outside = function (t) {
    return t === back || t === dlg || t === fig;
  };
  back.addEventListener('pointerdown', function (e) {
    down = outside(e.target);
  });
  onClick(back, function (e) {
    if (down && outside(e.target)) {
      closeViewer();
    }
    down = false;
  });
  var inert = [];
  Array.prototype.forEach.call(document.body.children, function (n) {
    if (n !== back && n.id !== 'toast' && !n.inert) {
      n.inert = true;
      inert.push(n);
    }
  });
  function show(i) {
    var n = viewerState.imgs.length;
    i = ((i % n) + n) % n;
    viewerState.i = i;
    var f = viewerState.imgs[i];
    var t = fileTitle(f) || T('viewer.image');
    im.onerror = function () {
      cap.textContent = T('viewer.failed', { title: t });
      blobProbed[f.id] || mediaFailed(document.createElement('i'), f, 'image');
    };
    im.src = blobUrl(f.id);
    im.alt = t;
    cap.textContent = t;
    dlg.setAttribute('aria-label', t);
    cnt.textContent = n > 1 ? T('viewer.count', { i: i + 1, n: n }) : '';
    prev.hidden = next.hidden = cnt.hidden = n < 2;
  }
  viewerState = {
    imgs: imgs,
    i: idx < 0 ? 0 : idx,
    fid: opener && opener.dataset ? opener.dataset.fid : '',
    opener: opener,
    inert: inert,
    back: back,
    show: show,
  };
  document.body.appendChild(back);
  document.body.classList.add('fl-lock');
  show(viewerState.i);
  x.focus({ preventScroll: true });
}
function closeViewer(silent) {
  var s = viewerState;
  if (!s) {
    return;
  }
  viewerState = null;
  s.back.remove();
  s.inert.forEach(function (n) {
    n.inert = false;
  });
  if (!$('fl-back')) {
    document.body.classList.remove('fl-lock');
  }
  if (silent) {
    return;
  }
  var o = s.opener;
  if (!o || !document.contains(o)) {
    o =
      document.querySelector('#fl-back .fimg[data-fid="' + s.fid + '"]') ||
      document.querySelector('#items .fimg[data-fid="' + s.fid + '"]');
  }
  if (o) {
    o.focus({ preventScroll: true });
  }
}
window.addEventListener(
  'keydown',
  function (e) {
    if (!viewerState) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeViewer();
      return;
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && viewerState.imgs.length > 1) {
      e.preventDefault();
      e.stopPropagation();
      viewerState.show(viewerState.i + (e.key.slice(5).toLowerCase() === (RTL ? 'left' : 'right') ? 1 : -1));
    }
  },
  true,
);
function uploadButton(label, onFiles) {
  var w = el('span', 'btn upl', label);
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.setAttribute('aria-label', label);
  inp.multiple = true;
  inp.accept = 'image/*,video/*,.txt,.pdf';
  inp.addEventListener('change', async function () {
    if (!inp.files.length) {
      return;
    }
    w.firstChild.textContent = T('files.uploading');
    var up = await uploadAll(inp.files);
    inp.value = '';
    w.firstChild.textContent = label;
    if (up.length) {
      onFiles(up);
    }
  });
  w.appendChild(inp);
  return w;
}
