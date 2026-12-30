// image viewer (lightbox): modal dialog over everything, Escape / close button / click outside the image close it,
// arrow keys and buttons move between the card's images, focus returns to the tile that opened it
var viewerState = null;
// the elements of the viewer, not yet on the page
function viewerDialog() {
  var back = el('div', 'lb-back');
  back.id = 'lb-back';
  var dialog = el('div', 'lb-dlg');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  var close = el('button', 'lb-x', '✕');
  close.setAttribute('aria-label', T('viewer.close'));
  close.title = T('viewer.close_tip');
  onClick(close, function () {
    closeViewer();
  });
  var figure = el('figure', 'lb-fig');
  var image = document.createElement('img');
  image.className = 'lb-img';
  var caption = el('figcaption', 'lb-cap');
  figure.appendChild(image);
  figure.appendChild(caption);
  var bar = el('div', 'lb-bar');
  var prev = el('button', 'lb-nav lb-prev', T('viewer.prev'));
  var count = el('span', 'lb-cnt');
  var next = el('button', 'lb-nav lb-next', T('viewer.next'));
  var download = el('button', 'lb-dl', T('viewer.download'));
  [prev, next, download].forEach(function (button) {
    button.type = 'button';
  });
  onClick(prev, function () {
    showImage(viewerState.i - 1);
  });
  onClick(next, function () {
    showImage(viewerState.i + 1);
  });
  onClick(download, function () {
    downloadFile(viewerState.imgs[viewerState.i]);
  });
  bar.appendChild(prev);
  bar.appendChild(count);
  bar.appendChild(next);
  bar.appendChild(download);
  dialog.appendChild(close);
  dialog.appendChild(figure);
  dialog.appendChild(bar);
  back.appendChild(dialog);
  return {
    back: back,
    dialog: dialog,
    figure: figure,
    image: image,
    caption: caption,
    prev: prev,
    next: next,
    count: count,
    close: close,
  };
}
// shows the image with this number; past an end it goes on at the other one
function showImage(number) {
  var parts = viewerState.parts;
  var total = viewerState.imgs.length;
  var index = ((number % total) + total) % total;
  viewerState.i = index;
  var file = viewerState.imgs[index];
  var title = fileTitle(file) || T('viewer.image');
  parts.image.onerror = function () {
    parts.caption.textContent = T('viewer.failed', { title: title });
    blobProbed[file.id] || mediaFailed(document.createElement('i'), file, 'image');
  };
  parts.image.src = blobUrl(file.id);
  parts.image.alt = title;
  parts.caption.textContent = title;
  parts.dialog.setAttribute('aria-label', title);
  parts.count.textContent = total > 1 ? T('viewer.count', { i: index + 1, n: total }) : '';
  parts.prev.hidden = parts.next.hidden = parts.count.hidden = total < 2;
}
// a click that starts and ends beside the image closes the viewer
function closeOnOutsideClick(parts) {
  var down = false;
  function outside(target) {
    return target === parts.back || target === parts.dialog || target === parts.figure;
  }
  parts.back.addEventListener('pointerdown', function (event) {
    down = outside(event.target);
  });
  onClick(parts.back, function (event) {
    if (down && outside(event.target)) {
      closeViewer();
    }
    down = false;
  });
}
function openViewer(imgs, idx, opener) {
  if (!imgs.length) {
    return;
  }
  closeViewer(true);
  var parts = viewerDialog();
  closeOnOutsideClick(parts);
  var inert = [];
  Array.prototype.forEach.call(document.body.children, function (node) {
    if (node !== parts.back && node.id !== 'toast' && !node.inert) {
      node.inert = true;
      inert.push(node);
    }
  });
  viewerState = {
    imgs: imgs,
    i: idx < 0 ? 0 : idx,
    fid: opener && opener.dataset ? opener.dataset.fid : '',
    opener: opener,
    inert: inert,
    back: parts.back,
    parts: parts,
    show: showImage,
  };
  document.body.appendChild(parts.back);
  document.body.classList.add('fl-lock');
  showImage(viewerState.i);
  parts.close.focus({ preventScroll: true });
}
function closeViewer(silent) {
  var state = viewerState;
  if (!state) {
    return;
  }
  viewerState = null;
  state.back.remove();
  state.inert.forEach(function (node) {
    node.inert = false;
  });
  if (!$('fl-back')) {
    document.body.classList.remove('fl-lock');
  }
  if (silent) {
    return;
  }
  var opener = state.opener;
  if (!opener || !document.contains(opener)) {
    opener =
      document.querySelector('#fl-back .fimg[data-fid="' + state.fid + '"]') ||
      document.querySelector('#items .fimg[data-fid="' + state.fid + '"]');
  }
  if (opener) {
    opener.focus({ preventScroll: true });
  }
}
window.addEventListener(
  'keydown',
  function (event) {
    if (!viewerState) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeViewer();
      return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && viewerState.imgs.length > 1) {
      event.preventDefault();
      event.stopPropagation();
      viewerState.show(viewerState.i + (event.key.slice(5).toLowerCase() === (RTL ? 'left' : 'right') ? 1 : -1));
    }
  },
  true,
);
function uploadButton(label, onFiles) {
  var wrapper = el('span', 'btn upl', label);
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.setAttribute('aria-label', label);
  inp.multiple = true;
  inp.accept = 'image/*,video/*,.txt,.pdf';
  inp.addEventListener('change', async function () {
    if (!inp.files.length) {
      return;
    }
    wrapper.firstChild.textContent = T('files.uploading');
    var up = await uploadAll(inp.files);
    inp.value = '';
    wrapper.firstChild.textContent = label;
    if (up.length) {
      onFiles(up);
    }
  });
  wrapper.appendChild(inp);
  return wrapper;
}
