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
// both changed the same lines of a text while nobody was asked: both versions of them stay, and the person is told
function tellBothKept(edit, field, theirs) {
  var right = (edit.b[field] || [])[0];
  if (
    MERGED_TEXT_FIELDS[field] &&
    !isBuiltOn(right, edit.d[field], theirs) &&
    mergeThreeWays(String(right || ''), String(edit.d[field] || ''), String(theirs || '')).conflict
  ) {
    toast(T('merge.done', { field: LOGGED_FIELDS[field][0], key: String(edit.name || '').split(' ')[0] }), 9000);
  }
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
  return { conflict: true, lines: lines };
}
// two changes that do not overlap both go in, in the order of the text
function joinApart(baseLines, mine, theirs) {
  var isTheirsFirst =
    theirs.from < mine.from ||
    (theirs.from === mine.from && theirs.to <= mine.from && (mine.to > mine.from || sortsBefore(theirs.put, mine.put)));
  var left = isTheirsFirst ? theirs : mine;
  var right = isTheirsFirst ? mine : theirs;
  var lines = baseLines.slice(0, left.from);
  return { lines: lines.concat(left.put, baseLines.slice(left.to, right.from), right.put, baseLines.slice(right.to)) };
}
// every place where a text was changed: [{ from, to, put }], by the longest common lines. A text too long for that is
// one place, from its first change to its last
var MAX_COMPARED = 4e6;
function changedPlaces(baseLines, lines) {
  var whole = changedRange(baseLines, lines);
  var left = baseLines.slice(whole.from, whole.to);
  var right = whole.put;
  if (!left.length || !right.length || left.length * right.length > MAX_COMPARED) {
    return left.length || right.length ? [whole] : [];
  }
  // common[i][k]: how many lines left from i on and right from k on have in common
  var common = left.concat('').map(function () {
    return new Uint32Array(right.length + 1);
  });
  for (var row = left.length - 1; row >= 0; row--) {
    for (var col = right.length - 1; col >= 0; col--) {
      common[row][col] =
        left[row] === right[col] ? common[row + 1][col + 1] + 1 : Math.max(common[row + 1][col], common[row][col + 1]);
    }
  }
  var places = [];
  var open = null;
  var i = 0;
  var k = 0;
  while (i < left.length || k < right.length) {
    if (i < left.length && k < right.length && left[i] === right[k]) {
      open = null;
      i++;
      k++;
      continue;
    }
    if (!open) {
      open = { from: whole.from + i, to: whole.from + i, put: [] };
      places.push(open);
    }
    if (k >= right.length || (i < left.length && common[i + 1][k] >= common[i][k + 1])) {
      i++;
      open.to++;
    } else {
      open.put.push(right[k]);
      k++;
    }
  }
  return places;
}
// the other side has these added lines in this group, or this place has the lines that the other side added there
function isAlreadyIn(group, entry) {
  var added = entry.place.put;
  return group[entry.side === 'mine' ? 'theirs' : 'mine'].some(function (other) {
    return holdsAdded(other.put, added, []) || holdsAdded(added, other.put, []);
  });
}
// the places of both sides, put together where they touch the same lines: [{ from, to, mine: [], theirs: [] }]
function placesTogether(mine, theirs) {
  var all = mine
    .map(function (place) {
      return { side: 'mine', place: place };
    })
    .concat(
      theirs.map(function (place) {
        return { side: 'theirs', place: place };
      }),
    )
    .sort(function (first, second) {
      return first.place.from - second.place.from || first.place.to - second.place.to;
    });
  var groups = [];
  all.forEach(function (entry) {
    var last = groups[groups.length - 1];
    var place = entry.place;
    // two that only add at one point belong together too, so that their order does not depend on whose they are; and a
    // place beside one that already holds the same words, as after both versions of a line were kept
    var isTogether =
      last &&
      (place.from < last.to ||
        (place.from === last.from && place.to === last.to) ||
        (place.from <= last.to && isAlreadyIn(last, entry)));
    if (!isTogether) {
      last = { from: place.from, to: place.to, mine: [], theirs: [] };
      groups.push(last);
    }
    last.to = Math.max(last.to, place.to);
    last[entry.side].push(place);
  });
  return groups;
}
function linesWith(baseLines, group, places) {
  var at = group.from;
  var lines = [];
  places.forEach(function (place) {
    lines = lines.concat(baseLines.slice(at, place.from), place.put);
    at = place.to;
  });
  return lines.concat(baseLines.slice(at, group.to));
}
function mergeGroup(baseLines, group) {
  var mine = linesWith(baseLines, group, group.mine);
  var theirs = linesWith(baseLines, group, group.theirs);
  // all that one side wrote here is already in the other: it was written on top of it
  function isAllIn(places, lines) {
    return (
      places.length > 0 &&
      places.every(function (place) {
        return holdsAdded(lines, place.put, baseLines);
      })
    );
  }
  if (isAllIn(group.mine, theirs)) {
    return { lines: theirs };
  }
  if (isAllIn(group.theirs, mine)) {
    return { lines: mine };
  }
  return mergeOnePlace(baseLines.slice(group.from, group.to), mine, theirs);
}
// two pages that combine the same two texts must come to the same order, or each takes the other's for something new:
// by the words, not by whose they are
function mergeThreeWays(base, mine, theirs) {
  var baseLines = splitLines(base);
  var myLines = splitLines(mine);
  var theirLines = splitLines(theirs);
  var myPlaces = changedPlaces(baseLines, myLines);
  var theirPlaces = changedPlaces(baseLines, theirLines);
  var merged;
  if (myPlaces.length < 2 && theirPlaces.length < 2) {
    merged = mergeOnePlace(baseLines, myLines, theirLines);
    return { conflict: !!merged.conflict, text: merged.lines.join('\n') };
  }
  // each place by itself: a line that only one of them changed is never doubled
  var conflict = false;
  var at = 0;
  var lines = [];
  placesTogether(myPlaces, theirPlaces).forEach(function (group) {
    merged = mergeGroup(baseLines, group);
    conflict = conflict || !!merged.conflict;
    lines = lines.concat(baseLines.slice(at, group.from), merged.lines);
    at = group.to;
  });
  return { conflict: conflict, text: lines.concat(baseLines.slice(at)).join('\n') };
}
// each side changed these lines at one place at most
function mergeOnePlace(baseLines, mine, theirs) {
  var myChange = changedRange(baseLines, mine);
  var theirChange = changedRange(baseLines, theirs);
  if (isSame(mine, theirs) || isSame(theirs, baseLines)) {
    return { lines: mine };
  }
  if (isSame(mine, baseLines)) {
    return { lines: theirs };
  }
  if (!rangesAreApart(myChange, theirChange)) {
    if (holdsAdded(theirs, myChange.put, baseLines)) {
      return { lines: theirs };
    }
    if (holdsAdded(mine, theirChange.put, baseLines)) {
      return { lines: mine };
    }
  }
  if (!(myChange.to <= theirChange.from || theirChange.to <= myChange.from)) {
    return joinConflict(baseLines, myChange, theirChange);
  }
  return joinApart(baseLines, myChange, theirChange);
}
