/* ---------- easter eggs engine v1.1 ----------
     Rules, not timers. An egg runs only as an answer to something this person just did: clicked a target, changed a field,
     created an item, finished the last open item of a group, typed a word, or pressed "run". There is no interval trigger on purpose.
     A rule = {id, on, where, scene, actors, ...style}. Every key is described in references/easter-eggs.md of the skill.
     Decorative only: pointer-events none, aria-hidden, one egg at a time, never while the tab is hidden,
     and skipped (or shown as a still) for people who asked their system for less motion. */
function makeEggs(rules, env) {
  env = env || {};
  var busy = null;
  var layer = null;
  var lastRun = {};
  var clickN = {};
  var typed = '';
  var BASE = {
    scene: 'chase',
    seconds: 8,
    size: 1,
    count: 26,
    lag: 0.45,
    hop: 14,
    tilt: 4,
    speed: 1,
    path: 'winding',
    from: 'any',
    at: 'screen',
    colors: ['#5baa3c', '#ffc23d', '#e4472e', '#4fa3a5', '#f08a24'],
    shapes: ['rect', 'circle'],
    text: '',
    opacity: 1,
    reduced: 'skip',
    minWidth: 0,
    phone: 0.62,
    chance: 1,
    every: 1,
    cooldown: 0,
    once: false,
    priority: 0,
    actors: [],
  };
  function log(s) {
    if (env.log) {
      env.log(s);
    }
  }
  function opt(r) {
    return Object.assign({}, BASE, r);
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function pick(a) {
    return a[Math.floor(Math.random() * a.length)];
  }
  function list(v) {
    if (v == null) {
      return [];
    }
    return Array.isArray(v) ? v : [v];
  }
  function enabled() {
    return env.enabled ? env.enabled() !== false : true;
  }
  function still() {
    try {
      return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }
  /* where:{field:value|[values]|function(value,item)} - every field must match; an array field (labels) matches when it shares a value */
  function fits(where, item) {
    return Object.keys(where || {}).every(function (k) {
      var w = where[k];
      var v = item ? item[k] : undefined;
      if (typeof w === 'function') {
        return !!w(v, item);
      }
      var vs = list(v).map(String);
      return list(w).some(function (x) {
        return vs.indexOf(String(x)) >= 0;
      });
    });
  }
  function hit(on, kind, c) {
    if (kind === 'change') {
      return (
        on.change === c.field &&
        (!on.to || list(on.to).map(String).indexOf(String(c.to)) >= 0) &&
        (!on.from || list(on.from).map(String).indexOf(String(c.from)) >= 0) &&
        (on.col || 'items') === (c.col || 'items')
      );
    }
    if (kind === 'complete') {
      return on.complete === c.group;
    }
    if (kind === 'create') {
      return on.create === (c.col || 'items');
    }
    return false;
  }
  function gate(r, manual) {
    if (busy) {
      return 'busy';
    }
    if (document.visibilityState === 'hidden') {
      return 'hidden tab';
    }
    if (manual) {
      return '';
    }
    if (!enabled()) {
      return 'turned off on this device';
    }
    if (still() && r.reduced === 'skip') {
      return 'reduced motion';
    }
    if (innerWidth < r.minWidth) {
      return 'narrow screen';
    }
    if (r.once) {
      try {
        if (localStorage.getItem('egg_once_' + r.id)) {
          return 'already shown once';
        }
      } catch (e) {}
    }
    if (r.cooldown && lastRun[r.id] && Date.now() - lastRun[r.id] < r.cooldown * 1000) {
      return 'cooldown';
    }
    if (r.chance < 1 && Math.random() > r.chance) {
      return 'chance';
    }
    return '';
  }
  /* every:10 = only each tenth matching event, counted on this device */
  function nth(r) {
    var n = 0;
    var k = 'egg_n_' + r.id;
    try {
      n = (+localStorage.getItem(k) || 0) + 1;
      localStorage.setItem(k, n);
    } catch (e) {
      n = 1;
    }
    return n % r.every === 0;
  }
  /* the most specific rule wins: higher priority first, then the one with more conditions, then the order in the list */
  function fire(kind, c) {
    c = c || {};
    var m = rules
      .map(function (r, n) {
        return { r: r, n: n };
      })
      .filter(function (x) {
        return (
          list(x.r.on).some(function (o) {
            return hit(o, kind, c);
          }) && fits(x.r.where, c.item)
        );
      })
      .sort(function (a, b) {
        return (
          (b.r.priority || 0) - (a.r.priority || 0) ||
          Object.keys(b.r.where || {}).length - Object.keys(a.r.where || {}).length ||
          a.n - b.n
        );
      });
    for (var k = 0; k < m.length; k++) {
      var r = opt(m[k].r);
      var no = gate(r, false);
      if (no) {
        log('egg ' + r.id + ' skipped: ' + no);
        if (no === 'busy') {
          return false;
        }
        continue;
      }
      if (r.every > 1 && !nth(r)) {
        continue;
      }
      return launch(r, c, kind);
    }
    return false;
  }
  function run(id, c) {
    var r =
      rules.filter(function (x) {
        return x.id === id;
      })[0] || (id && typeof id === 'object' ? id : rules[0]);
    if (!r) {
      return false;
    }
    r = opt(r);
    var no = gate(r, true);
    if (no) {
      log('egg ' + r.id + ' skipped: ' + no);
      return false;
    }
    return launch(r, c || {}, 'manual');
  }
  function launch(r, c, why) {
    lastRun[r.id] = Date.now();
    if (r.once) {
      try {
        localStorage.setItem('egg_once_' + r.id, '1');
      } catch (e) {}
    }
    layer = document.createElement('div');
    layer.className = 'egg-layer';
    layer.dataset.egg = r.id;
    layer.setAttribute('aria-hidden', 'true');
    layer.style.opacity = r.opacity;
    document.body.appendChild(layer);
    var token = (busy = { id: r.id });
    var done = function () {
      if (busy !== token) {
        return;
      }
      busy = null;
      if (layer) {
        layer.remove();
        layer = null;
      }
      log('egg ' + r.id + ' done');
    };
    log('egg ' + r.id + ' run (' + why + ')');
    var life = 0;
    try {
      var sc = still() && r.reduced === 'still' ? SCENES.stamp : SCENES[r.scene] || SCENES.chase;
      life = play(sc(r, c), done, token);
    } catch (e) {
      log('egg ' + r.id + ' failed: ' + (e && e.message));
      done();
      return false;
    }
    setTimeout(done, (life + 3) * 1000);
    return true;
  }
  function stop() {
    if (busy) {
      busy = null;
      if (layer) {
        layer.remove();
        layer = null;
      }
    }
  }
  /* a scene returns {seconds, draw(t)}; one animation frame loop plays it */
  function play(s, done, token) {
    var t0 = performance.now();
    s.draw(0);
    requestAnimationFrame(function f(time) {
      if (busy !== token) {
        return;
      }
      var t = Math.max(0, (time - t0) / 1000);
      if (t >= s.seconds) {
        return done();
      }
      s.draw(t);
      requestAnimationFrame(f);
    });
    return s.seconds;
  }
  function scale(r) {
    return r.size * (innerWidth < 700 ? r.phone : 1);
  }
  /* actor: {img:'<url or 32-hex asset id>'} | {emoji:'..'} | {text:'..'}; w = width in px; faces:'right' (default) or 'left' = the way the drawing looks */
  function actor(a, r) {
    if (typeof a === 'string') {
      a = /^(\/|https:|data:|[0-9a-f]{32}$)/.test(a) ? { img: a } : { emoji: a };
    }
    var w = (a.w || 110) * scale(r);
    var d = document.createElement('div');
    d.className = 'egg-actor';
    if (a.img) {
      var im = document.createElement('img');
      im.alt = '';
      im.src = /^[0-9a-f]{32}$/.test(a.img) && env.asset ? env.asset(a.img) : a.img;
      d.style.width = w + 'px';
      d.appendChild(im);
    } else {
      d.textContent = a.emoji || a.text || '';
      d.style.fontSize = (a.emoji ? w * 0.8 : w * 0.3) + 'px';
      if (a.text) {
        d.classList.add('egg-text');
      }
    }
    layer.appendChild(d);
    return { el: d, w: w, face: a.faces === 'left' ? -1 : 1 };
  }
  function cast(r) {
    var a = list(r.actors);
    return a.length ? a : [{ emoji: '🎉' }];
  }
  function put(o, x, y, dir, rot, sc, op) {
    o.el.style.transform =
      'translate(' +
      x.toFixed(1) +
      'px,' +
      y.toFixed(1) +
      'px) translate(-50%,-50%) scaleX(' +
      (dir || 1) * o.face +
      ') rotate(' +
      (rot || 0).toFixed(1) +
      'deg)' +
      (sc != null ? ' scale(' + sc.toFixed(3) + ')' : '');
    if (op != null) {
      o.el.style.opacity = op;
    }
  }
  /* where it starts from: 'screen' centre, 'card' (the item that changed), 'target' (what was clicked) or a CSS selector */
  function origin(r, c) {
    var e = null;
    if (r.at === 'card' && env.card) {
      e = env.card(c);
    } else if (r.at === 'target') {
      e = c.target;
    } else if (r.at !== 'screen' && r.at !== 'card') {
      try {
        e = document.querySelector(r.at);
      } catch (x) {}
    }
    if (e && e.getBoundingClientRect) {
      var b = e.getBoundingClientRect();
      if (b.width) {
        return {
          x: Math.max(20, Math.min(innerWidth - 20, b.left + b.width / 2)),
          y: Math.max(20, Math.min(innerHeight - 20, b.top + b.height / 2)),
        };
      }
    }
    return { x: innerWidth / 2, y: innerHeight / 2 };
  }
  function bit(r) {
    var o;
    if (list(r.actors).length) {
      o = actor(pick(r.actors), r);
    } else {
      var d = document.createElement('div');
      var s = rnd(7, 13) * scale(r);
      d.className = 'egg-bit' + (pick(r.shapes) === 'circle' ? ' egg-round' : '');
      d.style.width = s + 'px';
      d.style.height = s * rnd(0.5, 1) + 'px';
      d.style.background = pick(r.colors);
      layer.appendChild(d);
      o = { el: d, w: s, face: 1 };
    }
    return o;
  }
  var SCENES = {
    /* the first actor leads, the others follow the same path a moment later; everybody leaves through the nearest side edge */
    chase: function (r, c) {
      var W = innerWidth;
      var H = innerHeight;
      var seconds = r.seconds;
      var ENTER = 1.2;
      var ph = Math.random() * 6.28;
      var left = r.from === 'left' || (r.from !== 'right' && Math.random() < 0.5);
      var crew = cast(r).map(function (a) {
        return actor(a, r);
      });
      var big = crew[0].w;
      var mx = Math.min(W / 2 - 20, big);
      var my = Math.min(H / 2 - 20, big);
      function core(t) {
        t *= r.speed;
        if (r.path === 'zigzag') {
          var u = (t / 3.2 + ph) % 2;
          var k = u < 1 ? u : 2 - u;
          return { x: mx + (W - 2 * mx) * k, y: H * 0.2 + H * 0.6 * (((t / seconds) * r.speed) % 1) };
        }
        if (r.path === 'lap') {
          var a = (6.2832 * t) / 6 + ph;
          return { x: W / 2 + (W / 2 - mx * 0.7) * Math.cos(a), y: H / 2 + (H / 2 - my * 0.7) * Math.sin(a) };
        }
        return {
          x: W / 2 + (W / 2 - mx) * Math.sin((6.2832 * t) / 7 + ph),
          y: H / 2 + (H / 2 - my) * Math.sin((6.2832 * t) / 4.3 + ph / 2),
        };
      }
      var p0 = core(0);
      var pT = core(seconds);
      var pE = core(seconds - 0.01);
      var sx0 = left ? -big * 1.3 : W + big * 1.3;
      var vx = (pT.x - pE.x) / 0.01;
      var vy = (pT.y - pE.y) / 0.01;
      var s = vx < 0 ? -1 : 1;
      var V = Math.max(Math.abs(vx), W * 0.45);
      var TAU = 0.6;
      function out(q) {
        var u = Math.min(q, TAU);
        var x = pT.x + vx * u + ((s * V - vx) * u * u) / (2 * TAU) + (q > TAU ? s * V * (q - TAU) : 0);
        var y = pT.y + vy * (u - (u * u) / (2 * TAU));
        return { x: x, y: Math.max(70, Math.min(H - 70, y)) };
      }
      var EXIT = TAU + ((s < 0 ? pT.x : W - pT.x) + big * 2) / V + 0.2;
      var last = crew.map(function () {
        return { x: sx0, d: left ? 1 : -1 };
      });
      function at(t) {
        if (t < 0) {
          var k = Math.max(0, Math.min(1, (t + ENTER) / ENTER));
          return { x: sx0 + (p0.x - sx0) * k, y: p0.y };
        }
        return t <= seconds ? core(t) : out(t - seconds);
      }
      return {
        seconds: ENTER + seconds + EXIT + r.lag * (crew.length - 1),
        draw: function (t) {
          crew.forEach(function (o, n) {
            var q = t - ENTER - n * r.lag;
            var p = at(q);
            var l = last[n];
            if (Math.abs(p.x - l.x) > 0.6) {
              l.d = p.x < l.x ? -1 : 1;
            }
            l.x = p.x;
            put(o, p.x, p.y - Math.abs(Math.sin(q * 9)) * r.hop, l.d, Math.sin(q * 9) * r.tilt);
          });
        },
      };
    },
    /* everybody marches once across the screen, one after the other; at:'top' | 'bottom' | 'screen' (middle) */
    parade: function (r, c) {
      var W = innerWidth;
      var H = innerHeight;
      var crew = cast(r).map(function (a) {
        return actor(a, r);
      });
      var left = r.from !== 'right';
      var gap = crew[0].w * 1.25;
      var len = W + gap * (crew.length + 1);
      var y = H / 2;
      if (r.at === 'top') {
        y = crew[0].w * 0.8;
      } else if (r.at === 'bottom') {
        y = H - crew[0].w * 0.6;
      }
      return {
        seconds: r.seconds,
        draw: function (t) {
          var k = t / r.seconds;
          crew.forEach(function (o, n) {
            var x = -gap + len * k - n * gap;
            if (!left) {
              x = W - x;
            }
            put(o, x, y - Math.abs(Math.sin(t * 8 + n)) * r.hop, left ? 1 : -1, Math.sin(t * 8 + n) * r.tilt);
          });
        },
      };
    },
    /* one actor looks in from an edge, waits, goes back; from:'bottom' | 'top' | 'left' | 'right' */
    peek: function (r, c) {
      var W = innerWidth;
      var H = innerHeight;
      var o = actor(pick(cast(r)), r);
      var e = r.from === 'any' ? pick(['bottom', 'left', 'right']) : r.from;
      var p = rnd(0.2, 0.8);
      var seconds = r.seconds;
      return {
        seconds: seconds,
        draw: function (t) {
          var k = Math.min(1, t / 0.6, Math.max(0, (seconds - t) / 0.6));
          k = k * k * (3 - 2 * k);
          var h = o.w * 0.55 * (2 * k - 1);
          var w = Math.sin(t * 3) * r.tilt;
          if (e === 'bottom') {
            put(o, W * p, H - h, 1, w);
          } else if (e === 'top') {
            put(o, W * p, h, 1, w);
          } else if (e === 'left') {
            put(o, h, H * p, 1, w);
          } else {
            put(o, W - h, H * p, -1, w);
          }
        },
      };
    },
    /* pieces fly out of one point and fall: coloured confetti, or the actors when given */
    burst: function (r, c) {
      var g = 900;
      var p = origin(r, c);
      var b = [];
      for (var n = 0; n < Math.min(90, r.count); n++) {
        var a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
        var v = rnd(320, 820) * r.speed;
        b.push({ o: bit(r), vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(-400, 400) });
      }
      return {
        seconds: Math.min(r.seconds, 6),
        draw: function (t) {
          var seconds = Math.min(r.seconds, 6);
          b.forEach(function (q) {
            put(
              q.o,
              p.x + q.vx * t * 0.8,
              p.y + q.vy * t + (g * t * t) / 2,
              1,
              q.r * t,
              null,
              Math.max(0, Math.min(1, (seconds - t) / 0.8)),
            );
          });
        },
      };
    },
    rain: function (r, c) {
      return drift(r, 1);
    },
    rise: function (r, c) {
      return drift(r, -1);
    },
    /* a stamp (text, emoji or image) lands on the card, stays and fades */
    stamp: function (r, c) {
      var p = origin(r, c);
      var a = r.text ? { text: r.text, w: 200 } : cast(r)[0];
      var o = actor(a, r);
      var seconds = Math.min(r.seconds, 4);
      if (r.text) {
        o.el.style.color = o.el.style.borderColor = r.colors[0];
      }
      return {
        seconds: seconds,
        draw: function (t) {
          var k = still() ? 1 : Math.min(1, t / 0.22);
          put(o, p.x, p.y, 1, -9, still() ? 1 : 2.4 - 1.4 * k, Math.min(k, Math.max(0, (seconds - t) / 0.5)));
        },
      };
    },
  };
  function drift(r, dir) {
    var W = innerWidth;
    var H = innerHeight;
    var b = [];
    var seconds = r.seconds;
    for (var n = 0; n < Math.min(90, r.count); n++) {
      b.push({
        o: bit(r),
        x: rnd(0, W),
        d: rnd(0, seconds * 0.45),
        v: (H + 160) / (seconds * rnd(0.42, 0.55)),
        s: rnd(10, 40),
        w: rnd(1, 3),
        r: rnd(-60, 60),
      });
    }
    return {
      seconds: seconds,
      draw: function (t) {
        b.forEach(function (q) {
          var u = Math.max(0, t - q.d) * q.v * r.speed - 80;
          put(q.o, q.x + Math.sin(t * q.w) * q.s, dir > 0 ? u : H - u, 1, q.r * Math.sin(t));
        });
      },
    };
  }
  /* listeners: clicks on a target (times within a window) and a typed word outside fields */
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || !e.target.closest) {
      return;
    }
    rules.forEach(function (r) {
      list(r.on).forEach(function (o, n) {
        if (!o.click) {
          return;
        }
        var t = e.target.closest(o.click);
        if (!t) {
          return;
        }
        var k = r.id + n;
        var x = clickN[k] || { n: 0, at: 0 };
        var moment = Date.now();
        x.n = moment - x.at < (o.within || 600) ? x.n + 1 : 1;
        x.at = moment;
        clickN[k] = x;
        if (x.n >= (o.times || 1)) {
          x.n = 0;
          var q = opt(r);
          var no = gate(q, false);
          if (no) {
            log('egg ' + r.id + ' skipped: ' + no);
          } else {
            launch(q, { target: t }, 'click');
          }
        }
      });
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.key || e.key.length !== 1) {
      return;
    }
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
      return;
    }
    typed = (typed + e.key.toLowerCase()).slice(-24);
    rules.forEach(function (r) {
      list(r.on).forEach(function (o) {
        if (!o.type || typed.slice(-o.type.length) !== String(o.type).toLowerCase()) {
          return;
        }
        typed = '';
        var q = opt(r);
        var no = gate(q, false);
        if (no) {
          log('egg ' + r.id + ' skipped: ' + no);
        } else {
          launch(q, {}, 'typed');
        }
      });
    });
  });
  return {
    fire: fire,
    run: run,
    still: still,
    stop: stop,
    running: function () {
      return busy ? busy.id : '';
    },
    rules: rules,
    scenes: Object.keys(SCENES),
  };
}
/* this board's eggs come from the config (eggs.rules); no timers */
function eggOn() {
  return readSetting('egg') !== 'off';
}
var eggs = makeEggs(EGG_RULES, {
  asset: function (id) {
    return blobUrl(id);
  },
  enabled: eggOn,
  log: function (s) {
    logStep(s);
  },
  card: function (c) {
    return c.item && document.querySelector('#items [data-id="' + c.item.id + '"]');
  },
});
