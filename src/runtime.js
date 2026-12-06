/*
 * Small page runtime, no dependencies.
 * - At build time (Node) it turns src/template.html into finished HTML.
 * - In the browser it keeps the page in sync when someone uses the search form, calendar, filters and so on.
 * You should not need to edit this file.
 */
(function (root) {
  'use strict';

  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
  var EVENTS = { onClick: 'click', onChange: 'input', onFocus: 'focusin', onKeyDown: 'keydown' };
  var SVGNS = 'http://www.w3.org/2000/svg';
  var HOLE = /\{\{\s*([\w.$]+)\s*\}\}/g;
  var WHOLE = /^\{\{\s*([\w.$]+)\s*\}\}$/;

  function decode(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }

  // ---- template text -> tree -------------------------------------------------
  function parse(html) {
    var top = { c: [] }, stack = [top], m;
    var re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g;
    while ((m = re.exec(html))) {
      var parent = stack[stack.length - 1];
      if (m[1]) {
        for (var i = stack.length - 1; i > 0; i--) { if (stack[i].t === m[1]) { stack.length = i; break; } }
      } else if (m[2]) {
        var node = { t: m[2], a: {}, c: [] }, am, are = /([^\s=]+)(?:="([^"]*)")?/g;
        while ((am = are.exec(m[3] || ''))) node.a[am[1]] = am[2] == null ? '' : decode(am[2]);
        parent.c.push(node);
        if (!VOID[node.t]) stack.push(node);
      } else if (m[4] != null) {
        if (/^\s*$/.test(m[4]) && m[4].indexOf('\n') >= 0) continue; // layout whitespace between tags
        parent.c.push({ x: decode(m[4]) });
      }
    }
    return top.c;
  }

  // ---- tree + values -> plain nodes ready to print or put on the page ----------
  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    var v = scope, parts = path.split('.');
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function value(raw, scope) {
    var w = WHOLE.exec(raw);
    if (w) return lookup(scope, w[1]);
    return raw.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
  }
  function render(nodes, scope, out) {
    out = out || [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.x != null) {
        var t = value(n.x, scope);
        t = t == null || t === false ? '' : String(t);
        if (!t) continue;
        var last = out[out.length - 1];
        if (last && last.x != null) last.x += t; else out.push({ x: t });
        continue;
      }
      if (n.t === 'sc-if') { if (value(n.a.value || '', scope)) render(n.c, scope, out); continue; }
      if (n.t === 'sc-for') {
        var list = value(n.a.list || '', scope) || [];
        for (var j = 0; j < list.length; j++) {
          var inner = Object.create(scope);
          inner[n.a.as || 'item'] = list[j];
          inner.$index = j;
          render(n.c, inner, out);
        }
        continue;
      }
      var v = { t: n.t, a: {}, on: {}, c: [] };
      for (var k in n.a) {
        if (k.indexOf('hint-') === 0) continue;
        var val = value(n.a[k], scope);
        if (/^on[A-Z]/.test(k)) { if (typeof val === 'function') v.on[EVENTS[k] || k.slice(2).toLowerCase()] = val; continue; }
        var aria = k.indexOf('aria-') === 0;
        if (val === false || val == null) { if (aria && val === false) v.a[k] = 'false'; continue; }
        v.a[k] = val === true ? (aria ? 'true' : '') : String(val);
      }
      render(n.c, scope, v.c);
      out.push(v);
    }
    return out;
  }

  // ---- plain nodes -> HTML text (used by the build) ----------------------------
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function toHTML(vs) {
    var s = '';
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (v.x != null) { s += esc(v.x); continue; }
      s += '<' + v.t;
      for (var k in v.a) s += ' ' + k + '="' + esc(v.a[k]).replace(/"/g, '&quot;') + '"';
      s += '>';
      if (!VOID[v.t]) s += toHTML(v.c) + '</' + v.t + '>';
    }
    return s;
  }

  // ---- plain nodes -> the live page (browser) ----------------------------------
  function create(v, ns) {
    if (v.x != null) return document.createTextNode(v.x);
    var useNs = v.t === 'svg' ? SVGNS : ns;
    var el = useNs ? document.createElementNS(useNs, v.t) : document.createElement(v.t);
    patchEl(el, v, useNs, true);
    return el;
  }
  function patchEl(el, v, ns, fresh) {
    var isDetails = el.nodeName === 'DETAILS';
    var have = el.getAttributeNames();
    for (var i = 0; i < have.length; i++) {
      if (!(have[i] in v.a) && !(isDetails && have[i] === 'open')) el.removeAttribute(have[i]);
    }
    for (var k in v.a) {
      if (isDetails && k === 'open' && !fresh) continue; // the visitor opens and closes these
      if (k === 'value' && 'value' in el) {
        if (el.value !== v.a[k]) el.value = v.a[k];
        if (fresh) el.setAttribute(k, v.a[k]);
        continue;
      }
      if (el.getAttribute(k) !== v.a[k]) el.setAttribute(k, v.a[k]);
    }
    el.__on = v.on;
    patchChildren(el, v.c, v.t === 'svg' ? SVGNS : ns);
  }
  function patchChildren(el, vs, ns) {
    var cur = el.firstChild;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i], match = null, id = v.a && v.a.id;
      if (id) {
        for (var s = cur; s; s = s.nextSibling) { if (s.nodeType === 1 && s.id === id) { match = s; break; } }
      } else if (cur) {
        if (v.x != null) { if (cur.nodeType === 3) match = cur; }
        else if (cur.nodeType === 1 && !cur.id && cur.nodeName.toLowerCase() === v.t.toLowerCase()) match = cur;
      }
      if (match) {
        while (cur !== match) { var skip = cur.nextSibling; el.removeChild(cur); cur = skip; } // never move the matched node, so a focused field keeps focus
        cur = match.nextSibling;
        if (v.x != null) { if (match.nodeValue !== v.x) match.nodeValue = v.x; }
        else patchEl(match, v, ns, false);
      } else {
        el.insertBefore(create(v, ns), cur);
      }
    }
    while (cur) { var next = cur.nextSibling; el.removeChild(cur); cur = next; }
  }

  // ---- base class for the page logic ------------------------------------------
  function DCLogic(props) { this.props = props || {}; }
  DCLogic.prototype.setState = function (patch) {
    this.state = Object.assign({}, this.state, typeof patch === 'function' ? patch(this.state) : patch);
    if (this.__schedule) this.__schedule();
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__schedule) this.__schedule(); };

  function mount(el, Component, props, tree) {
    var comp = new Component(props), queued = false;
    function draw() { queued = false; patchChildren(el, render(tree, comp.renderVals(), []), null); }
    comp.__schedule = function () { if (!queued) { queued = true; Promise.resolve().then(draw); } };
    ['click', 'input', 'focusin', 'keydown'].forEach(function (type) {
      el.addEventListener(type, function (e) {
        for (var n = e.target; n && n !== el; n = n.parentNode) {
          var h = n.__on && n.__on[type];
          if (h) { h(e); return; }
        }
      });
    });
    draw();
    if (comp.componentDidMount) comp.componentDidMount();
    return comp;
  }

  root.DCLogic = DCLogic;
  root.SiteRuntime = { parse: parse, render: render, toHTML: toHTML, mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
