// Merging what two people, or two pages, wrote into the same field.
function withoutViewFields(doc) {
  var copy = Object.assign({}, doc);
  delete copy._n;
  delete copy._dup;
  delete copy._base;
  return copy;
}
// comparing values
function canonicalText(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalText).join(',') + ']';
  }
  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .filter(function (key) {
          return key !== '_n' && key !== '_base' && value[key] !== undefined;
        })
        .sort()
        .map(function (key) {
          return JSON.stringify(key) + ':' + canonicalText(value[key]);
        })
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value === undefined ? null : value);
}
function isSame(left, right) {
  return canonicalText(left) === canonicalText(right);
}
function isKnownValue(edit, field, value) {
  return (edit.b[field] || []).some(function (other) {
    return isSame(other, value);
  });
}
// free text and lists (files, labels) can hold the work of two people; in any other field the later change wins.
// b[k][0] is the last value the database was seen to have: what both sides started from
function canMerge(field, value) {
  return !!MERGED_TEXT_FIELDS[field] || Array.isArray(value);
}
function mergeList(base, mine, theirs) {
  function has(list, other) {
    return list.some(function (item) {
      return isSame(item, other);
    });
  }
  if (!Array.isArray(base)) {
    base = [];
  }
  if (!Array.isArray(theirs)) {
    theirs = [];
  }
  return theirs
    .filter(function (other) {
      return !has(base, other) || has(mine, other);
    })
    .concat(
      mine.filter(function (other) {
        return !has(base, other) && !has(theirs, other);
      }),
    );
}
// theirs already holds what this person changed (every line or entry added is there, every one taken out is not): it
// was written on top of it, and nothing is to be combined
function isBuiltOn(base, mine, theirs) {
  function parts(value) {
    return Array.isArray(value) ? value.map(canonicalText) : splitLines(value || '');
  }
  function n(list, other) {
    return list.filter(function (item) {
      return item === other;
    }).length;
  }
  var baseLines = parts(base);
  var myLines = parts(mine);
  var theirLines = parts(theirs);
  var moved = true;
  var at = 0;
  var other = changedRange(baseLines, myLines);
  var item = changedRange(baseLines, theirLines);
  // a text that is still the common start where this person changed it: they did not see the change, also when they
  // added the same words elsewhere
  if (!Array.isArray(mine) && rangesAreApart(other, item)) {
    return false;
  }
  if (
    !baseLines.concat(myLines).every(function (entry) {
      var inMine = n(myLines, entry);
      var added = inMine - n(baseLines, entry);
      if (added) {
        moved = false;
      }
      return !added || (added > 0 ? n(theirLines, entry) >= inMine : n(theirLines, entry) <= inMine);
    })
  ) {
    return false;
  }
  // only the order was changed: theirs has to follow it
  if (moved) {
    theirLines.forEach(function (entry) {
      if (entry === myLines[at]) {
        at++;
      }
    });
  }
  return !moved || at === myLines.length;
}
function mergeField(edit, field, theirs) {
  var right = (edit.b[field] || [])[0];
  if (isBuiltOn(right, edit.d[field], theirs)) {
    return theirs;
  }
  return MERGED_TEXT_FIELDS[field]
    ? mergeThreeWays(String(right || ''), String(edit.d[field] || ''), String(theirs || '')).text
    : mergeList(right, edit.d[field], theirs);
}
// a text is already kept for this document: the two are combined
function joinKeptTexts(was, next) {
  if (!was) {
    return next;
  }
  Object.keys(was.d).forEach(function (key) {
    if (!(key in next.d)) {
      next.d[key] = was.d[key];
      next.b[key] = was.b[key];
    } else if (canMerge(key, next.d[key])) {
      next.d[key] = mergeField(was, key, next.d[key]);
      next.b[key] = (was.b[key] || []).concat(next.b[key] || []);
    }
  });
  if (was.log) {
    next.log = was.log.concat(next.log || []);
  }
  next.name = next.name || was.name;
  return next;
}
// line merge of two edits of one text. Different places: both are kept. Same lines: conflict:true, and a person decides
function changedRange(left, right) {
  var head = 0;
  var tail = 0;
  while (head < left.length && head < right.length && left[head] === right[head]) {
    head++;
  }
  while (
    tail < left.length - head &&
    tail < right.length - head &&
    left[left.length - 1 - tail] === right[right.length - 1 - tail]
  ) {
    tail++;
  }
  return { from: head, to: left.length - tail, put: right.slice(head, right.length - tail) };
}
function splitLines(text) {
  text = String(text == null ? '' : text);
  return text === '' ? [] : text.split('\n');
}
function rangesAreApart(mine, theirs) {
  return mine.to < theirs.from || theirs.to < mine.from;
}
function sortsBefore(left, right) {
  return left.join('\n') < right.join('\n');
}
// whether a side was written on top of the other: it already holds the lines the other one added
function holdsAdded(lines, added, baseLines) {
  var block = '\n' + added.join('\n') + '\n';
  return (
    added.join('').trim() !== '' &&
    ('\n' + lines.join('\n') + '\n').indexOf(block) >= 0 &&
    ('\n' + baseLines.join('\n') + '\n').indexOf(block) < 0
  );
}
// both changed the same lines: one version of those lines, and the other under it
function joinConflict(baseLines, mine, theirs) {
  var from = Math.min(mine.from, theirs.from);
  var end = Math.max(mine.to, theirs.to);
  var versionOf = function (change) {
    return baseLines.slice(from, change.from).concat(change.put, baseLines.slice(change.to, end));
  };
  var one = versionOf(mine);
  var two = versionOf(theirs);
  var isOneFirst = sortsBefore(one, two);
  var lines = baseLines.slice(0, from).concat(isOneFirst ? one : two, isOneFirst ? two : one, baseLines.slice(end));
  return { conflict: true, text: lines.join('\n') };
}
// two changes that do not overlap both go in, in the order of the text
function joinApart(baseLines, mine, theirs) {
  var isTheirsFirst =
    theirs.from < mine.from ||
    (theirs.from === mine.from && theirs.to <= mine.from && (mine.to > mine.from || sortsBefore(theirs.put, mine.put)));
  var left = isTheirsFirst ? theirs : mine;
  var right = isTheirsFirst ? mine : theirs;
  var lines = baseLines.slice(0, left.from);
  return {
    text: lines.concat(left.put, baseLines.slice(left.to, right.from), right.put, baseLines.slice(right.to)).join('\n'),
  };
}
// two pages that combine the same two texts must come to the same order, or each takes the other's for something new:
// by the words, not by whose they are
function mergeThreeWays(base, mine, theirs) {
  var baseLines = splitLines(base);
  var myChange = changedRange(baseLines, splitLines(mine));
  var theirChange = changedRange(baseLines, splitLines(theirs));
  mine = String(mine);
  theirs = String(theirs);
  if (mine === theirs) {
    return { text: mine };
  }
  if (mine === String(base)) {
    return { text: theirs };
  }
  if (theirs === String(base)) {
    return { text: mine };
  }
  if (!rangesAreApart(myChange, theirChange)) {
    if (holdsAdded(splitLines(theirs), myChange.put, baseLines)) {
      return { text: theirs };
    }
    if (holdsAdded(splitLines(mine), theirChange.put, baseLines)) {
      return { text: mine };
    }
  }
  if (!(myChange.to <= theirChange.from || theirChange.to <= myChange.from)) {
    return joinConflict(baseLines, myChange, theirChange);
  }
  return joinApart(baseLines, myChange, theirChange);
}
