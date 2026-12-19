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

/* Page logic: search form, calendar, travelers, deals and call links. Settings live in site.config.json. */
class Component extends DCLogic {
  // The form opens with dates already filled in: leaving in two weeks, back ten nights later.
  state = (() => {
    const t = new Date(), d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 14), r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 10);
    const k = (x) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    return {
      trip: 'RT', from: null, to: null, fromQ: '', toQ: '', open: null, step: 'depart',
      depart: k(d), ret: k(r), vy: d.getFullYear(), vm: d.getMonth(),
      adults: 1, children: 0, infants: 0, cabin: 'economy', err: {}, loading: false, resultUrl: null, spin: 0, recent: [], dealFrom: '', callMsg: false
    };
  })();

  // Results site. The URL pattern in buildUrl() is the one the live site's own search form produces.
  resultsOrigin() { return String(this.props.resultsSite || '').replace(/\/+$/, ''); }

  // Business identity shown on the page. It must match the business name used in the ads and said on calls.
  brand() { return String(this.props.brand ?? '').trim(); }
  legal() { return String(this.props.legal ?? '').trim(); }
  hours() { return String(this.props.hours ?? '').trim(); }

  // One phone number for every call option. Change it in the Tweaks panel or here.
  phone() { const p = String(this.props.phone ?? '').trim(); return p.replace(/\D/g, '').length >= 7 ? p : '(888) 910-0597'; }
  tel() { const d = this.phone().replace(/\D/g, ''); return 'tel:+' + (d.length === 10 ? '1' + d : d); }

  airports() {
    if (!this._ap) {
      this._ap = [
        ['JFK', 'New York', 'NY', 'John F. Kennedy International'], ['EWR', 'Newark', 'NJ', 'Newark Liberty International'],
        ['DFW', 'Dallas', 'TX', 'Dallas Fort Worth International'], ['IAH', 'Houston', 'TX', 'George Bush Intercontinental'],
        ['ABQ', 'Albuquerque', 'NM', 'Albuquerque International Sunport'], ['ALB', 'Albany', 'NY', 'Albany International'],
        ['ANC', 'Anchorage', 'AK', 'Ted Stevens Anchorage International'], ['ATL', 'Atlanta', 'GA', 'Hartsfield-Jackson Atlanta International'],
        ['AUS', 'Austin', 'TX', 'Austin-Bergstrom International'], ['BDL', 'Hartford', 'CT', 'Bradley International'],
        ['BHM', 'Birmingham', 'AL', 'Birmingham-Shuttlesworth International'], ['BNA', 'Nashville', 'TN', 'Nashville International'],
        ['BOI', 'Boise', 'ID', 'Boise Airport'], ['BOS', 'Boston', 'MA', 'Boston Logan International'],
        ['BUF', 'Buffalo', 'NY', 'Buffalo Niagara International'], ['BUR', 'Burbank', 'CA', 'Hollywood Burbank Airport'],
        ['BWI', 'Baltimore', 'MD', 'Baltimore/Washington International'], ['CHS', 'Charleston', 'SC', 'Charleston International'],
        ['CLE', 'Cleveland', 'OH', 'Cleveland Hopkins International'], ['CLT', 'Charlotte', 'NC', 'Charlotte Douglas International'],
        ['CMH', 'Columbus', 'OH', 'John Glenn Columbus International'], ['CUN', 'Cancun', 'Mexico', 'Cancun International'],
        ['CVG', 'Cincinnati', 'OH', 'Cincinnati/Northern Kentucky International'], ['DAL', 'Dallas', 'TX', 'Dallas Love Field'],
        ['DCA', 'Washington', 'DC', 'Ronald Reagan Washington National'], ['DEN', 'Denver', 'CO', 'Denver International'],
        ['DTW', 'Detroit', 'MI', 'Detroit Metropolitan Wayne County'], ['ECP', 'Panama City Beach', 'FL', 'Northwest Florida Beaches International'],
        ['ELP', 'El Paso', 'TX', 'El Paso International'], ['FLL', 'Fort Lauderdale', 'FL', 'Fort Lauderdale-Hollywood International'],
        ['GEG', 'Spokane', 'WA', 'Spokane International'], ['HNL', 'Honolulu', 'HI', 'Daniel K. Inouye International'],
        ['HOU', 'Houston', 'TX', 'William P. Hobby Airport'], ['IAD', 'Washington', 'DC', 'Washington Dulles International'],
        ['IND', 'Indianapolis', 'IN', 'Indianapolis International'], ['JAX', 'Jacksonville', 'FL', 'Jacksonville International'],
        ['KOA', 'Kona', 'HI', 'Ellison Onizuka Kona International'], ['LAS', 'Las Vegas', 'NV', 'Harry Reid International'],
        ['LAX', 'Los Angeles', 'CA', 'Los Angeles International'], ['LGA', 'New York', 'NY', 'LaGuardia Airport'],
        ['LGB', 'Long Beach', 'CA', 'Long Beach Airport'], ['LIH', 'Lihue', 'HI', 'Lihue Airport'],
        ['LIT', 'Little Rock', 'AR', 'Bill and Hillary Clinton National'], ['MCI', 'Kansas City', 'MO', 'Kansas City International'],
        ['MCO', 'Orlando', 'FL', 'Orlando International'], ['MDW', 'Chicago', 'IL', 'Chicago Midway International'],
        ['MEM', 'Memphis', 'TN', 'Memphis International'], ['MHT', 'Manchester', 'NH', 'Manchester-Boston Regional'],
        ['MIA', 'Miami', 'FL', 'Miami International'], ['MKE', 'Milwaukee', 'WI', 'Milwaukee Mitchell International'],
        ['MSP', 'Minneapolis', 'MN', 'Minneapolis-Saint Paul International'], ['MSY', 'New Orleans', 'LA', 'Louis Armstrong New Orleans International'],
        ['MYR', 'Myrtle Beach', 'SC', 'Myrtle Beach International'], ['OAK', 'Oakland', 'CA', 'Oakland San Francisco Bay Airport'],
        ['OGG', 'Maui', 'HI', 'Kahului Airport'], ['OKC', 'Oklahoma City', 'OK', 'OKC Will Rogers International'],
        ['OMA', 'Omaha', 'NE', 'Eppley Airfield'], ['ONT', 'Ontario', 'CA', 'Ontario International'],
        ['ORD', 'Chicago', 'IL', "Chicago O'Hare International"], ['ORF', 'Norfolk', 'VA', 'Norfolk International'],
        ['PBI', 'West Palm Beach', 'FL', 'Palm Beach International'], ['PDX', 'Portland', 'OR', 'Portland International'],
        ['PHL', 'Philadelphia', 'PA', 'Philadelphia International'], ['PHX', 'Phoenix', 'AZ', 'Phoenix Sky Harbor International'],
        ['PIT', 'Pittsburgh', 'PA', 'Pittsburgh International'], ['PNS', 'Pensacola', 'FL', 'Pensacola International'],
        ['PVD', 'Providence', 'RI', 'Rhode Island T.F. Green International'], ['RDU', 'Raleigh-Durham', 'NC', 'Raleigh-Durham International'],
        ['RIC', 'Richmond', 'VA', 'Richmond International'], ['RNO', 'Reno', 'NV', 'Reno-Tahoe International'],
        ['RSW', 'Fort Myers', 'FL', 'Southwest Florida International'], ['SAN', 'San Diego', 'CA', 'San Diego International'],
        ['SAT', 'San Antonio', 'TX', 'San Antonio International'], ['SAV', 'Savannah', 'GA', 'Savannah/Hilton Head International'],
        ['SDF', 'Louisville', 'KY', 'Louisville Muhammad Ali International'], ['SEA', 'Seattle', 'WA', 'Seattle-Tacoma International'],
        ['SFO', 'San Francisco', 'CA', 'San Francisco International'], ['SJC', 'San Jose', 'CA', 'San Jose Mineta International'],
        ['SJU', 'San Juan', 'PR', 'Luis Munoz Marin International'], ['SLC', 'Salt Lake City', 'UT', 'Salt Lake City International'],
        ['SMF', 'Sacramento', 'CA', 'Sacramento International'], ['SNA', 'Orange County', 'CA', 'John Wayne Airport'],
        ['STL', 'St. Louis', 'MO', 'St. Louis Lambert International'], ['TPA', 'Tampa', 'FL', 'Tampa International'],
        ['TUL', 'Tulsa', 'OK', 'Tulsa International'], ['TUS', 'Tucson', 'AZ', 'Tucson International'],
        ['HND', 'Tokyo', 'Japan', 'Haneda Airport'], ['NRT', 'Tokyo', 'Japan', 'Narita International'],
        ['KIX', 'Osaka', 'Japan', 'Kansai International'], ['ITM', 'Osaka', 'Japan', 'Osaka Itami'],
        ['NGO', 'Nagoya', 'Japan', 'Chubu Centrair International'], ['FUK', 'Fukuoka', 'Japan', 'Fukuoka Airport'],
        ['CTS', 'Sapporo', 'Japan', 'New Chitose Airport'], ['OKA', 'Okinawa', 'Japan', 'Naha Airport'],
        ['HIJ', 'Hiroshima', 'Japan', 'Hiroshima Airport']
      ].map((a) => ({ code: a[0], city: a[1], st: a[2], name: a[3], hay: a.join(' ').toLowerCase() }));
    }
    return this._ap;
  }
  ap(code) { return this.airports().find((a) => a.code === code) || null; }
  // Code first, so the airport code stays visible when a long city name is cut short in a narrow box.
  label(code) { const a = this.ap(code); return a ? a.code + ' \u00B7 ' + a.city : ''; }

  pad(n) { return String(n).padStart(2, '0'); }
  iso(y, m, d) { return y + '-' + this.pad(m + 1) + '-' + this.pad(d); }
  parts(k) { const p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  today() { const t = new Date(); return this.iso(t.getFullYear(), t.getMonth(), t.getDate()); }
  maxDate() { const t = new Date(); t.setDate(t.getDate() + 330); return this.iso(t.getFullYear(), t.getMonth(), t.getDate()); }
  short(k) { return this.parts(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  dmy(k, year) { const d = this.parts(k); return d.getDate() + ' ' + d.toLocaleDateString('en-US', { month: 'short' }) + (year ? ' ' + d.getFullYear() : ''); }
  // Cabin values are the ones the results site reads from "?cabin=". Economy needs no value.
  cabinList() { return [['economy', 'Economy', 'Economy'], ['premiumeconomy', 'Premium Economy', 'Premium'], ['business', 'Business', 'Business'], ['first', 'First', 'First']]; }
  cabinInfo() { return this.cabinList().find((c) => c[0] === this.state.cabin) || this.cabinList()[0]; }

  componentDidMount() {
    try {
      const raw = JSON.parse(window.localStorage.getItem('ff_recent_airports') || '[]');
      const list = (Array.isArray(raw) ? raw : []).filter((c) => this.ap(c)).slice(0, 5);
      if (list.length) this.setState({ recent: list });
    } catch (x) {}
  }
  componentWillUnmount() { clearTimeout(this._t); }
  remember(code) {
    const list = [code].concat((this.state.recent || []).filter((c) => c !== code)).slice(0, 5);
    try { window.localStorage.setItem('ff_recent_airports', JSON.stringify(list)); } catch (x) {}
    return list;
  }

  matches(q, sel, other) {
    const s = (q || '').trim().toLowerCase();
    if (!s || (sel && q === this.label(sel))) {
      const rec = (this.state.recent || []).filter((c) => c !== other);
      const pop = (this.props.popularAirports || []).filter((c) => this.ap(c) && c !== other && rec.indexOf(c) < 0);
      return { title: rec.length ? 'Recent and popular airports' : 'Popular airports', list: rec.concat(pop).slice(0, 6).map((c) => this.ap(c)).filter(Boolean) };
    }
    const hits = [];
    this.airports().forEach((a) => {
      const code = a.code.toLowerCase(), city = a.city.toLowerCase();
      let sc = -1;
      if (code === s) sc = 0; else if (code.startsWith(s)) sc = 1; else if (city.startsWith(s)) sc = 2; else if (a.hay.includes(s)) sc = 3;
      if (sc >= 0) hits.push([sc, a]);
    });
    hits.sort((x, y) => x[0] - y[0] || x[1].city.localeCompare(y[1].city));
    return { title: 'Airports', list: hits.slice(0, 7).map((h) => h[1]) };
  }

  // Fares come from site.config.json ("deals"). Each fare is shown with the date it was found.
  dealData() {
    const d = this.props.deals || {};
    return {
      found: d.found || '', depart: d.depart || '', ret: d['return'] || '',
      list: (d.fares || []).filter((f) => this.ap(f.from) && this.ap(f.to)).map((f) => [f.from, f.to, f.price])
    };
  }
  dealUrl(a, b, dep, ret) { return this.resultsOrigin() + '/flights/' + a + '-' + b + '/' + dep + '/' + ret + this.tracking(); }

  // Same shape the live results page parses: /flights/ORG-DST/depart[/return][/NaNcNi]
  buildUrl() {
    const s = this.state;
    let path = '/flights/' + s.from + '-' + s.to + '/' + s.depart;
    if (s.trip === 'RT' && s.ret) path += '/' + s.ret;
    if (s.adults !== 1 || s.children > 0 || s.infants > 0) {
      path += '/' + s.adults + 'a';
      if (s.children > 0 || s.infants > 0) path += s.children + 'c';
      if (s.infants > 0) path += s.infants + 'i';
    }
    const track = this.tracking(), cabin = s.cabin && s.cabin !== 'economy' ? 'cabin=' + s.cabin : '';
    return this.resultsOrigin() + path + (cabin ? '?' + cabin + (track ? '&' + track.slice(1) : '') : track);
  }
  // Carries ad click IDs and UTM tags from the landing URL through to the results page.
  tracking() {
    try {
      const src = new URLSearchParams(window.location.search), out = new URLSearchParams();
      ['gclid', 'gbraid', 'wbraid', 'msclkid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach((k) => { const v = src.get(k); if (v) out.set(k, v); });
      const q = out.toString();
      return q ? '?' + q : '';
    } catch (x) { return ''; }
  }

  // Phones and tablets: the page marks itself "call-only" before it shows (the check is written into the page by build.js,
  // setting "callToBookOnPhonesAndTablets"). There, Search shows a "Call to get this deal" message instead of opening the results site.
  callOnly() { try { return typeof document !== 'undefined' && document.documentElement.classList.contains('call-only'); } catch (x) { return false; } }
  showCallMsg() {
    this.setState({ loading: false, open: null, err: {}, resultUrl: null, callMsg: true });
    try { document.documentElement.classList.add('msg-open'); } catch (x) {}
    this.focusLater('call-msg-btn');
  }
  closeCallMsg() {
    this.setState({ callMsg: false });
    try { document.documentElement.classList.remove('msg-open'); } catch (x) {}
    this.focusLater('ff-search');
  }
  // Escape closes the message. Tab stays inside it while it is open.
  msgKey(e) {
    if (!e) return;
    if (e.key === 'Escape') { this.closeCallMsg(); return; }
    if (e.key !== 'Tab') return;
    const id = e.target && e.target.id, to = e.shiftKey && id === 'call-msg-x' ? 'call-msg-edit' : (!e.shiftKey && id === 'call-msg-edit' ? 'call-msg-x' : '');
    if (!to) return;
    if (e.preventDefault) e.preventDefault();
    try { document.getElementById(to).focus(); } catch (x) {}
  }

  validate() {
    const s = this.state, e = {};
    if (!s.from) e.from = s.fromQ.trim() ? 'Choose an airport from the list' : 'Add a departure airport';
    if (!s.to) e.to = s.toQ.trim() ? 'Choose an airport from the list' : 'Add a destination airport';
    if (s.from && s.to && s.from === s.to) e.to = 'Choose a different destination';
    if (!s.depart) e.depart = 'Add a departure date';
    else if (s.depart < this.today()) e.depart = 'Choose today or a later date';
    if (s.trip === 'RT') {
      if (!s.ret) e.ret = 'Add a return date';
      else if (s.depart && s.ret < s.depart) e.ret = 'Return must be on or after departure';
    }
    return e;
  }

  focusLater(id) { setTimeout(() => { try { const el = document.getElementById(id); if (el) el.focus({ preventScroll: true }); } catch (x) {} }, 40); }
  toSearch() { try { const el = document.getElementById('search'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (x) {} }
  calView(k) { const d = k ? this.parts(k) : new Date(); return { vy: d.getFullYear(), vm: d.getMonth() }; }

  pick(which, code) {
    const s = this.state, err = Object.assign({}, s.err), n = { open: null, resultUrl: null, recent: this.remember(code) };
    delete err[which];
    n[which] = code; n[which + 'Q'] = this.label(code); n.err = err;
    if (which === 'from' && !s.to) { n.open = 'to'; this.focusLater('ff-to'); }
    else if (which === 'to' && !s.from) { n.open = 'from'; this.focusLater('ff-from'); }
    else if (!s.depart && (which === 'to' ? s.from : s.to)) { n.open = 'dates'; n.step = 'depart'; Object.assign(n, this.calView(null)); }
    this.setState(n);
  }
  onQ(which, e) {
    const n = { open: which, resultUrl: null };
    n[which + 'Q'] = e && e.target ? e.target.value : '';
    n[which] = null;
    this.setState(n);
  }
  onFocus(which, e) {
    try { if (e && e.target && e.target.select) e.target.select(); } catch (x) {}
    if (this.state.open !== which) this.setState({ open: which });
  }
  onKey(e) {
    if (!e) return;
    if (e.key === 'Enter') { if (e.preventDefault) e.preventDefault(); this.submit(); }
    else if (e.key === 'Escape') this.setState({ open: null });
  }
  swap() {
    const s = this.state, err = Object.assign({}, s.err);
    delete err.from; delete err.to;
    this.setState({ from: s.to, to: s.from, fromQ: s.toQ, toQ: s.fromQ, spin: s.spin + 1, open: null, resultUrl: null, err: err });
  }
  setTrip(t) {
    const s = this.state, err = Object.assign({}, s.err);
    delete err.ret;
    this.setState({ trip: t, err: err, resultUrl: null, step: 'depart', open: s.open === 'dates' ? null : s.open });
  }
  openCal(step) {
    const s = this.state, n = { open: 'dates', resultUrl: null };
    if (step === 'return') { n.trip = 'RT'; n.step = s.depart ? 'return' : 'depart'; } else n.step = 'depart';
    Object.assign(n, this.calView(n.step === 'return' ? (s.ret || s.depart) : s.depart));
    this.setState(n);
  }
  pickDate(k) {
    const s = this.state, err = Object.assign({}, s.err), n = { resultUrl: null };
    if (s.trip === 'OW') { n.depart = k; n.ret = null; n.open = null; delete err.depart; }
    else if (s.step === 'depart') { n.depart = k; n.ret = s.ret && s.ret >= k ? s.ret : null; n.step = 'return'; delete err.depart; }
    else { n.ret = k; n.open = null; n.step = 'depart'; delete err.ret; }
    n.err = err;
    this.setState(n);
  }
  setNights(n) {
    const s = this.state, err = Object.assign({}, s.err);
    if (!s.depart) return;
    const d = this.parts(s.depart); d.setDate(d.getDate() + n);
    let k = this.iso(d.getFullYear(), d.getMonth(), d.getDate());
    if (k > this.maxDate()) k = this.maxDate();
    delete err.ret;
    this.setState({ trip: 'RT', ret: k, open: null, step: 'depart', err: err, resultUrl: null });
  }
  moveMonth(d) {
    const dt = new Date(this.state.vy, this.state.vm + d, 1);
    this.setState({ vy: dt.getFullYear(), vm: dt.getMonth() });
  }
  pax(kind, d) {
    const s = this.state;
    let a = s.adults, c = s.children, i = s.infants;
    if (kind === 'a') a += d; else if (kind === 'c') c += d; else i += d;
    if (a < 1 || a > 9 || c < 0 || c > 8 || a + c > 9 || i < 0 || i > 4) return;
    if (i > a) { if (kind === 'a') i = a; else return; }
    this.setState({ adults: a, children: c, infants: i, resultUrl: null });
  }
  go(to, from) {
    const s = this.state, err = Object.assign({}, s.err), n = { resultUrl: null, to: to, toQ: this.label(to) };
    delete err.to;
    if (from) { n.from = from; n.fromQ = this.label(from); delete err.from; }
    n.err = err;
    const hasFrom = from || s.from;
    if (!hasFrom) { n.open = 'from'; this.focusLater('ff-from'); }
    else if (!s.depart) { n.open = 'dates'; n.step = 'depart'; Object.assign(n, this.calView(null)); }
    else n.open = null;
    this.setState(n);
    this.toSearch();
  }
  submit() {
    const s = this.state;
    if (s.loading) return;
    if ((s.open === 'from' || s.open === 'to') && !s[s.open] && s[s.open + 'Q'].trim()) {
      const m = this.matches(s[s.open + 'Q'], null, null).list;
      if (m.length) { this.pick(s.open, m[0].code); return; }
    }
    const e = this.validate();
    if (Object.keys(e).length) {
      const n = { err: e, open: null, resultUrl: null };
      if (e.from) { n.open = 'from'; this.focusLater('ff-from'); }
      else if (e.to) { n.open = 'to'; this.focusLater('ff-to'); }
      else if (e.depart) { n.open = 'dates'; n.step = 'depart'; Object.assign(n, this.calView(s.depart)); }
      else if (e.ret) { n.open = 'dates'; n.step = 'return'; Object.assign(n, this.calView(s.ret || s.depart)); }
      this.setState(n);
      return;
    }
    if (this.callOnly()) { this.showCallMsg(); return; }
    const url = this.buildUrl();
    this.setState({ loading: true, open: null, err: {}, resultUrl: null });
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      this.setState({ loading: false, resultUrl: url });
      try { window.location.assign(url); } catch (x) {}
    }, 700);
  }

  month(y, m) {
    const s = this.state, today = this.today(), max = this.maxDate();
    const first = new Date(y, m, 1), count = new Date(y, m + 1, 0).getDate(), days = [];
    for (let b = 0; b < first.getDay(); b++) days.push({ blank: true, day: false });
    for (let d = 1; d <= count; d++) {
      const k = this.iso(y, m, d), rt = s.trip === 'RT';
      let cls = 'day';
      if (k === today) cls += ' today';
      if (s.depart === k) cls += ' start';
      if (rt && s.ret === k) cls += ' end';
      if (rt && s.depart && s.ret && k > s.depart && k < s.ret) cls += ' mid';
      days.push({
        blank: false, day: true, n: d, cls: cls,
        off: k < today || k > max || (rt && s.step === 'return' && !!s.depart && k < s.depart),
        aria: new Date(y, m, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
        pick: () => this.pickDate(k)
      });
    }
    return { title: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), days: days };
  }
  items(which) {
    const s = this.state, sel = s[which], m = this.matches(s[which + 'Q'], sel, which === 'from' ? s.to : s.from);
    return {
      title: m.title, none: m.list.length === 0,
      list: m.list.map((a) => ({ code: a.code, city: a.city + ', ' + a.st, name: a.name, sel: a.code === sel, cls: 'opt' + (a.code === sel ? ' sel' : ''), pick: () => this.pick(which, a.code) }))
    };
  }

  renderVals() {
    const s = this.state, e = s.err || {}, rt = s.trip === 'RT';
    const fa = s.from ? this.ap(s.from) : null, ta = s.to ? this.ap(s.to) : null;
    const fi = this.items('from'), ti = this.items('to');
    const now = new Date(), maxD = this.parts(this.maxDate());
    const next = new Date(s.vy, s.vm + 1, 1);
    const total = s.adults + s.children + s.infants;
    const bits = [s.adults + (s.adults === 1 ? ' adult' : ' adults')];
    if (s.children) bits.push(s.children + (s.children === 1 ? ' child' : ' children'));
    if (s.infants) bits.push(s.infants + (s.infants === 1 ? ' infant' : ' infants'));
    const errs = ['from', 'to', 'depart', 'ret'].filter((k) => e[k]);
    const field = (base, open, bad) => 'sw-fd ' + base + (open ? ' is-open' : '') + (bad ? ' has-err' : '');
    const cab = this.cabinInfo(), weekday = (k) => this.parts(k).toLocaleDateString('en-US', { weekday: 'long' });
    const calOpen = s.open === 'dates';
    let calSummary = 'No dates selected yet';
    if (s.depart && rt && s.ret) calSummary = this.short(s.depart) + ' to ' + this.short(s.ret);
    else if (s.depart) calSummary = this.short(s.depart) + (rt ? ', add a return date' : ', one way');
    const dd = this.dealData(), dealsLive = !!dd.found && !!dd.depart && !!dd.ret && dd.depart >= this.today();
    const longDay = (k) => this.parts(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const air = this.props.airline || {};
    const phone = this.phone(), telHref = this.tel(), accent = this.props.accent ?? '#FFB020', accentL = this.props.accentL || accent, accentLInk = this.props.accentLInk || '#0A1730', accentInk = this.props.accentInk || '#0A1730', accentText = this.props.accentText || accent, brand = this.brand(), site = this.resultsOrigin();
    const allDeals = (dealsLive ? dd.list : []).map((r) => {
      const name = this.ap(r[0]).city + ' to ' + this.ap(r[1]).city;
      return {
        a: r[0], b: r[1], from: this.ap(r[0]).city, name: name, price: '$' + Number(r[2]).toLocaleString('en-US'), dates: this.short(dd.depart) + ' to ' + this.short(dd.ret),
        url: this.dealUrl(r[0], r[1], dd.depart, dd.ret), aria: 'View deal: ' + name + ', round trip from $' + r[2],
        tel: telHref, accent: accentL, ink: accentLInk, callAria: 'Call a travel expert about the ' + name + ' deal',
        other: () => this.go(r[1], r[0])
      };
    });
    const feat = allDeals[0] || {};
    const cities = allDeals.map((d) => d.from).filter((c, i, arr) => arr.indexOf(c) === i).sort();
    const pickFrom = cities.indexOf(s.dealFrom) >= 0 ? s.dealFrom : '';
    const deals = pickFrom ? allDeals.filter((d) => d.from === pickFrom) : allDeals;
    const dealFilters = [''].concat(cities).map((c) => ({ label: c || 'All cities', on: c === pickFrom, cls: 'chip' + (c === pickFrom ? ' on' : ''), pick: () => this.setState({ dealFrom: c }) }));
    const age = Math.max(0, Math.round((this.parts(this.today()) - this.parts(dd.found)) / 86400000));
    const foundLabel = this.parts(dd.found).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const datesDone = !!s.depart && (!rt || !!s.ret);
    const ready = !!s.from && !!s.to && s.from !== s.to && datesDone;

    return {
      accent: accent, accentL: accentL, accentLInk: accentLInk, accentInk: accentInk, accentText: accentText, brand: brand, brandHome: brand + ' home', legal: this.legal(), hours: this.hours(), hasHours: !!this.hours(),
      email: String(this.props.supportEmail || ''), mailHref: 'mailto:' + String(this.props.supportEmail || ''), hasEmail: !!String(this.props.supportEmail || '').trim(),
      privacyUrl: this.props.privacyUrl || site + '/privacy-policy', termsUrl: this.props.termsUrl || site + '/terms-and-conditions',
      airline: air.name || '', airlineShort: air.shortName || air.name || '', airlineSite: air.website || '', loyalty: air.loyaltyProgram || 'frequent flyer', airlineLegal: air.legalName || air.name || '',
      routesText: air.routesText || 'on popular U.S. routes', areaText: air.areaText || 'across the United States',
      dests: (this.props.destinations || []).filter((d) => this.ap(d.code)).map((d) => ({ code: d.code, city: d.city, text: d.text || '', img: 'images/' + d.image, cta: 'Search flights to ' + d.city, pick: () => this.go(d.code) })),
      openMenu: s.open === 'menu', toggleMenu: () => this.setState({ open: s.open === 'menu' ? null : 'menu' }),
      closeAll: () => this.setState({ open: null }),
      anyOpen: s.open === 'from' || s.open === 'to' || s.open === 'dates' || s.open === 'pax',
      isRT: rt, isOW: !rt, rtCls: rt ? 'on' : '', owCls: rt ? '' : 'on',
      setRT: () => this.setTrip('RT'), setOW: () => this.setTrip('OW'),

      fieldsCls: 'sw-fields' + (s.spin ? (s.spin % 2 ? ' s1' : ' s2') : ''),
      swapCls: 'sw-swap' + (s.spin % 2 ? ' spun' : ''), swap: () => this.swap(),
      fromCls: field('f-from', s.open === 'from', e.from), toCls: field('f-to', s.open === 'to', e.to),
      fromText: s.fromQ, toText: s.toQ, hasFrom: !!fa, hasTo: !!ta, fromCode: s.from || '', toCode: s.to || '',
      fromSub: e.from || (fa ? fa.name : 'Search by city, airport or code'), toSub: e.to || (ta ? ta.name : 'Search by city, airport or code'),
      fromPh: s.open === 'from' ? 'City or airport code' : 'Select airport', toPh: s.open === 'to' ? 'City or airport code' : 'Select airport',
      fromErr: e.from || '', hasFromErr: !!e.from, toErr: e.to || '', hasToErr: !!e.to,
      openFrom: s.open === 'from', openTo: s.open === 'to',
      fromTitle: fi.title, fromItems: fi.list, fromNone: fi.none, toTitle: ti.title, toItems: ti.list, toNone: ti.none,
      onFromInput: (ev) => this.onQ('from', ev), onToInput: (ev) => this.onQ('to', ev),
      focusFrom: (ev) => this.onFocus('from', ev), focusTo: (ev) => this.onFocus('to', ev), onKey: (ev) => this.onKey(ev),

      openDates: calOpen,
      departCls: field('f-dep', calOpen && s.step === 'depart', e.depart), returnCls: field('f-ret', calOpen && rt && s.step === 'return', e.ret),
      departLong: s.depart ? this.dmy(s.depart, true) : 'Add date', departShort: s.depart ? this.dmy(s.depart, false) : 'Add date', departValCls: 'sw-val' + (s.depart ? '' : ' ph'),
      departAria: 'Depart, ' + (s.depart ? this.dmy(s.depart, true) + ', ' + weekday(s.depart) : 'add a date'),
      returnLong: !rt ? 'One way' : (s.ret ? this.dmy(s.ret, true) : 'Add date'), returnShort: !rt ? 'One way' : (s.ret ? this.dmy(s.ret, false) : 'Add date'), returnValCls: 'sw-val' + (rt && s.ret ? '' : ' ph'),
      returnAria: 'Return, ' + (!rt ? 'one way, select to add a return date' : (s.ret ? this.dmy(s.ret, true) + ', ' + weekday(s.ret) : 'add a date')),
      openDepart: () => this.openCal('depart'), openReturn: () => this.openCal('return'),
      calHint: (calOpen && (e.depart || e.ret)) || (!rt ? 'Select your departure date' : (s.step === 'return' ? 'Select your return date' : 'Select your departure date')),
      calSummary: calSummary,
      months: calOpen ? [this.month(s.vy, s.vm), this.month(next.getFullYear(), next.getMonth())] : [],
      prevOff: s.vy === now.getFullYear() && s.vm === now.getMonth(),
      nextOff: next.getFullYear() > maxD.getFullYear() || (next.getFullYear() === maxD.getFullYear() && next.getMonth() >= maxD.getMonth()),
      prevMonth: () => this.moveMonth(-1), nextMonth: () => this.moveMonth(1),

      paxCls: 'sw-paxw' + (s.open === 'pax' ? ' is-open' : ''), paxFdCls: field('f-pax', s.open === 'pax', false), openPax: s.open === 'pax',
      togglePax: () => this.setState({ open: s.open === 'pax' ? null : 'pax' }),
      paxLabel: cab[0] === 'economy' ? total + (total === 1 ? ' Traveler' : ' Travelers') : total + ' \u00B7 ' + cab[2],
      paxLabelM: (total === 1 ? '1 adult' : total + ' travelers') + ' \u00B7 ' + cab[1], paxLabM: 'Travelers & Cabin',
      paxAria: 'Travelers and cabin, ' + bits.join(', ') + ', ' + cab[1],
      cabins: this.cabinList().map((c) => ({ label: c[1], on: c[0] === cab[0], cls: 'chip' + (c[0] === cab[0] ? ' on' : ''), pick: () => this.setState({ cabin: c[0], resultUrl: null }) })),
      adults: s.adults, children: s.children, infants: s.infants,
      decAOff: s.adults <= 1, incAOff: s.adults >= 9 || s.adults + s.children >= 9,
      decCOff: s.children <= 0, incCOff: s.children >= 8 || s.adults + s.children >= 9,
      decIOff: s.infants <= 0, incIOff: s.infants >= 4 || s.infants >= s.adults,
      decA: () => this.pax('a', -1), incA: () => this.pax('a', 1), decC: () => this.pax('c', -1), incC: () => this.pax('c', 1),
      decI: () => this.pax('i', -1), incI: () => this.pax('i', 1),

      submit: () => this.submit(), loading: s.loading, idle: !s.loading, searchCls: 'sw-search' + (ready || s.loading ? '' : ' wait'),
      hasErr: errs.length > 0,
      errSummary: errs.length === 1 ? e[errs[0]] + '.' : 'Check the highlighted fields, then search again.',
      hasResult: !!s.resultUrl, resultUrl: s.resultUrl || '',
      callMsg: !!s.callMsg, closeMsg: () => this.closeCallMsg(), msgKey: (ev) => this.msgKey(ev), noop: () => {},
      msgRoute: fa && ta ? fa.city + ' to ' + ta.city : '',
      msgDates: !s.depart ? '' : (rt && s.ret ? this.short(s.depart) + ' to ' + this.short(s.ret) : this.short(s.depart) + ', one way'),
      msgPax: bits.join(', ') + ', ' + cab[1],

      phone: phone, telHref: telHref, callAria: 'Call a travel expert at ' + phone,
      showNights: calOpen && rt && !!s.depart && s.step === 'return',
      nights3: () => this.setNights(3), nights7: () => this.setNights(7), nights14: () => this.setNights(14),
      deals: deals, dealFilters: dealFilters, hasDeals: allDeals.length > 0, noDeals: allDeals.length === 0,
      foundStamp: 'Fares found ' + (age === 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago') + ', ' + foundLabel,
      featA: feat.a || '', featB: feat.b || '', featName: feat.name || '', featDates: feat.dates || '', featPrice: feat.price || '', lowFare: feat.price || '',
      featUrl: feat.url || '#search',
      foundLabel: foundLabel,
      dealDates: longDay(dd.depart) + ' to ' + longDay(dd.ret) + ', ' + this.parts(dd.ret).getFullYear()
    };
  }
}

;(function () {
  var TEMPLATE = "<div id=\"top\" class=\"ff\">\n\n<div style=\"background: #001C38; color: #D0D4D9; font-size: 13px; line-height: 1.5; text-align: center; padding: 9px 20px\">{{ brand }} is an independent travel agency. We are not {{ airline }}, and this is not the official {{ airline }} website. You can also book directly with {{ airlineShort }} at {{ airlineSite }}.</div>\n\n<header class=\"hdr\">\n<div class=\"hdr-in\">\n<a href=\"#top\" class=\"brand\" aria-label=\"{{ brandHome }}\">\n<span style=\"display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; background: #1567B5\"><svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 11.5L21 3l-7.5 18-2-7.800z\" fill=\"#fff\"></path></svg></span>\n<span class=\"dsp\" style=\"font-size: 18px; font-weight: 800; letter-spacing: -0.02em\">{{ brand }}</span>\n</a>\n<nav class=\"nav\" aria-label=\"Main\">\n<a href=\"#search\">Explore Flights</a>\n<a href=\"#deals\">Flight Deals</a>\n<a href=\"#destinations\">Destinations</a>\n<a href=\"#help\">Help Center</a>\n</nav>\n<a href=\"{{ telHref }}\" class=\"call-btn hdr-call\" aria-label=\"{{ callAria }}\" style=\"background: {{accent}}; border-color: transparent; color: {{ accentInk }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg><span class=\"hdr-num\">{{ phone }}</span></a>\n<a href=\"#search\" class=\"btn-blue hdr-cta\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg>Search Flights</a>\n<button type=\"button\" class=\"menu-btn\" aria-label=\"Open menu\" aria-expanded=\"{{ openMenu }}\" onClick=\"{{ toggleMenu }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 7h16M4 12h16M4 17h16\"></path></svg></button>\n</div>\n<sc-if value=\"{{ openMenu }}\" hint-placeholder-val=\"{{ false }}\">\n<nav class=\"mnav\" aria-label=\"Mobile\">\n<a href=\"#search\" onClick=\"{{ closeAll }}\">Explore Flights</a>\n<a href=\"#deals\" onClick=\"{{ closeAll }}\">Flight Deals</a>\n<a href=\"#destinations\" onClick=\"{{ closeAll }}\">Destinations</a>\n<a href=\"#help\" onClick=\"{{ closeAll }}\">Help Center</a>\n</nav>\n</sc-if>\n</header>\n\n<section class=\"hero\">\n<div class=\"wrap hero-in\">\n<div class=\"hero-copy\">\n<h1 class=\"dsp\" style=\"margin: 0; max-width: 640px; font-size: clamp(40px, 4.6vw, 62px); line-height: 1.04; letter-spacing: -0.035em; font-weight: 800; color: #FFFFFF\">Book Delta flights online or by phone</h1>\n<sc-if value=\"{{ hasDeals }}\" hint-placeholder-val=\"{{ true }}\"><p style=\"margin: 22px 0 0; max-width: 560px; font-size: 20px; line-height: 1.4; font-weight: 600; color: #FFFFFF\">{{ airline }} flights from {{ lowFare }} {{ routesText }}</p></sc-if>\n<sc-if value=\"{{ noDeals }}\" hint-placeholder-val=\"{{ false }}\"><p style=\"margin: 22px 0 0; max-width: 560px; font-size: 20px; line-height: 1.4; font-weight: 600; color: #FFFFFF\">{{ airline }} flights {{ areaText }}</p></sc-if>\n<p style=\"margin: 10px 0 0; max-width: 560px; font-size: 17px; line-height: 1.55; color: #D5DFE9\"><span class=\"on-web\">Talk to a {{ brand }} travel expert or search online. We book your trip and email your e-ticket.</span><span class=\"on-call\">Search your trip, then call a {{ brand }} travel expert to get the deal. We book your trip by phone and email your e-ticket.</span></p>\n<p class=\"agency-note\" style=\"display: flex; gap: 10px; margin: 20px 0 0; max-width: 560px; padding: 12px 14px; border-radius: 12px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.22); font-size: 15px; line-height: 1.5; font-weight: 500; color: #FFFFFF\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" style=\"width: 18px; height: 18px; flex: none; margin-top: 2px\"><path d=\"M12 3l7 3v5c0 4.500-3 8.200-7 10-4-1.800-7-5.500-7-10V6z\"></path><path d=\"M9 12l2 2 4-4\"></path></svg><span><strong>We are an independent travel company.</strong> {{ brand }} is not {{ airline }}. You can also book directly at {{ airlineSite }}.</span></p>\n<div style=\"display: flex; flex-wrap: wrap; align-items: stretch; gap: 12px; margin-top: 24px\">\n<a href=\"{{ telHref }}\" class=\"hero-call\" style=\"background: {{accent}}; color: {{ accentInk }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" style=\"width: 26px; height: 26px\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg><span><span style=\"display: block; font-size: 12.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase\">Call {{ brand }}</span><span class=\"dsp\" style=\"display: block; font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em\">{{ phone }}</span></span></a>\n<a href=\"#search\" class=\"hero-alt\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg><span>Search flights<span class=\"on-web\"> online</span></span></a>\n</div>\n<sc-if value=\"{{ hasHours }}\" hint-placeholder-val=\"{{ false }}\"><p style=\"margin: 4px 0 0; font-size: 13.5px; font-weight: 600; color: #FFFFFF\">Phone lines open {{ hours }}.</p></sc-if>\n</div>\n<sc-if value=\"{{ hasDeals }}\" hint-placeholder-val=\"{{ true }}\">\n<div class=\"hero-art\">\n<div class=\"tix\">\n<div style=\"display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px\"><span style=\"font-size: 12px; font-weight: 700; letter-spacing: 0.14em; color: {{ accentText }}\">FEATURED DEAL</span><span style=\"font-size: 12.5px; color: #D5DFE9\">Found {{ foundLabel }}</span></div>\n<div class=\"tix-codes dsp\"><span>{{ featA }}</span><span class=\"fp\" aria-hidden=\"true\"><svg viewBox=\"0 0 120 40\" width=\"120\" height=\"40\"><path d=\"M 4 32 C 36 2, 84 2, 116 32\" fill=\"none\" stroke=\"rgba(255,255,255,.75)\" stroke-width=\"1.6\" stroke-dasharray=\"3 6\" stroke-linecap=\"round\"></path><circle cx=\"4\" cy=\"32\" r=\"3.500\" fill=\"#fff\"></circle><circle cx=\"116\" cy=\"32\" r=\"3.500\" fill=\"#fff\"></circle></svg><span class=\"fp-plane\"><svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\"><path d=\"M22 12l-6.500-1.800-5-6.700H8.600L11 10l-5.400.4-1.800-2.200H2.400L3.600 12l-1.200 3.800h1.400l1.800-2.200 5.400.4-2.400 6.500h1.900l5-6.700z\" fill=\"currentColor\"></path></svg></span></span><span>{{ featB }}</span></div>\n<p style=\"margin: 12px 0 0; font-size: 17px; font-weight: 600; color: #FFFFFF\">{{ featName }}</p>\n<p style=\"margin: 6px 0 0; font-size: 14px; color: #D5DFE9\">{{ airline }}, round trip</p>\n<p style=\"margin: 2px 0 0; font-size: 14px; color: #D5DFE9\">{{ featDates }}</p>\n<div class=\"tix-perf\"></div>\n<div style=\"display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; flex-wrap: wrap\">\n<div><span style=\"display: block; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: #D5DFE9\">FROM</span><span class=\"dsp\" style=\"display: block; font-size: 52px; line-height: 1.05; font-weight: 800; letter-spacing: -0.03em; color: #FFFFFF\">{{ featPrice }}</span><span style=\"display: block; font-size: 12.5px; color: #D5DFE9\">per person, taxes and fees included</span></div>\n<div style=\"display: flex; flex-direction: column; align-items: stretch; gap: 4px\">\n<a href=\"{{ telHref }}\" style=\"display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 0 20px; border-radius: 14px; background: {{accent}}; color: {{ accentInk }}; font-size: 15px; font-weight: 700; text-decoration: none; white-space: nowrap\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Call about this deal</a>\n<a href=\"{{ featUrl }}\" class=\"on-web\" style=\"display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; color: #FFFFFF; font-size: 13.5px; font-weight: 600; text-decoration: none\">View this deal online<svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14M13 6l6 6-6 6\"></path></svg></a>\n</div>\n</div>\n</div>\n</div>\n</sc-if>\n</div>\n</section>\n\n<section id=\"search\" class=\"sw-wrap\" style=\"position: relative; z-index: 20; scroll-margin-top: 110px\">\n<div class=\"sw\" role=\"search\" aria-label=\"Flight search\">\n<div class=\"sw-top\">\n<span class=\"sw-pill\" style=\"color: {{ accentText }}\"><svg width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"M2 12l19-8-5 19-4-7-7-4z\"></path></svg><span class=\"sw-pill-t\">{{ airline }}</span></span>\n<div class=\"sw-trip\" role=\"group\" aria-label=\"Trip type\">\n<button type=\"button\" class=\"{{ rtCls }}\" aria-pressed=\"{{ isRT }}\" onClick=\"{{ setRT }}\">Round-trip</button>\n<button type=\"button\" class=\"{{ owCls }}\" aria-pressed=\"{{ isOW }}\" onClick=\"{{ setOW }}\">One-way</button>\n</div>\n</div>\n\n<div class=\"{{ fieldsCls }}\">\n<div class=\"{{ fromCls }}\">\n<label for=\"ff-from\" class=\"sw-lab\">From</label>\n<input id=\"ff-from\" class=\"sw-inp\" type=\"text\" value=\"{{ fromText }}\" placeholder=\"{{ fromPh }}\" autocomplete=\"off\" spellcheck=\"false\" aria-describedby=\"ff-from-sub\" onChange=\"{{ onFromInput }}\" onFocus=\"{{ focusFrom }}\" onKeyDown=\"{{ onKey }}\">\n<span id=\"ff-from-sub\" class=\"sr-only\">{{ fromSub }}</span>\n<button type=\"button\" class=\"{{ swapCls }}\" aria-label=\"Swap From and To airports\" onClick=\"{{ swap }}\"><svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" aria-hidden=\"true\"><path d=\"M7 4L3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8\"></path></svg></button>\n<sc-if value=\"{{ openFrom }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"pop ac\" role=\"group\" aria-label=\"Departure airports\">\n<sc-if value=\"{{ hasFromErr }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"pop-err\">{{ fromErr }}</p></sc-if>\n<p class=\"pop-h\">{{ fromTitle }}</p>\n<sc-for list=\"{{ fromItems }}\" as=\"a\" hint-placeholder-count=\"5\">\n<button type=\"button\" class=\"{{ a.cls }}\" onClick=\"{{ a.pick }}\"><span class=\"code\">{{ a.code }}</span><span class=\"opt-t\"><span class=\"opt-c\">{{ a.city }}</span><span class=\"opt-n\">{{ a.name }}</span></span><sc-if value=\"{{ a.sel }}\" hint-placeholder-val=\"{{ false }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-label=\"Selected\" role=\"img\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg></sc-if></button>\n</sc-for>\n<sc-if value=\"{{ fromNone }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"pop-empty\">No airport matches that search. Try a city name or a 3-letter airport code, or <a href=\"{{ telHref }}\" style=\"font-weight: 600\">call a travel expert</a>.</p></sc-if>\n</div>\n</sc-if>\n</div>\n<div class=\"{{ toCls }}\">\n<label for=\"ff-to\" class=\"sw-lab\">To</label>\n<input id=\"ff-to\" class=\"sw-inp\" type=\"text\" value=\"{{ toText }}\" placeholder=\"{{ toPh }}\" autocomplete=\"off\" spellcheck=\"false\" aria-describedby=\"ff-to-sub\" onChange=\"{{ onToInput }}\" onFocus=\"{{ focusTo }}\" onKeyDown=\"{{ onKey }}\">\n<span id=\"ff-to-sub\" class=\"sr-only\">{{ toSub }}</span>\n<sc-if value=\"{{ openTo }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"pop ac\" role=\"group\" aria-label=\"Destination airports\">\n<sc-if value=\"{{ hasToErr }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"pop-err\">{{ toErr }}</p></sc-if>\n<p class=\"pop-h\">{{ toTitle }}</p>\n<sc-for list=\"{{ toItems }}\" as=\"a\" hint-placeholder-count=\"5\">\n<button type=\"button\" class=\"{{ a.cls }}\" onClick=\"{{ a.pick }}\"><span class=\"code\">{{ a.code }}</span><span class=\"opt-t\"><span class=\"opt-c\">{{ a.city }}</span><span class=\"opt-n\">{{ a.name }}</span></span><sc-if value=\"{{ a.sel }}\" hint-placeholder-val=\"{{ false }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-label=\"Selected\" role=\"img\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg></sc-if></button>\n</sc-for>\n<sc-if value=\"{{ toNone }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"pop-empty\">No airport matches that search. Try a city name or a 3-letter airport code, or <a href=\"{{ telHref }}\" style=\"font-weight: 600\">call a travel expert</a>.</p></sc-if>\n</div>\n</sc-if>\n</div>\n\n<div class=\"sw-dates\">\n<button type=\"button\" class=\"{{ departCls }}\" aria-haspopup=\"dialog\" aria-expanded=\"{{ openDates }}\" aria-label=\"{{ departAria }}\" onClick=\"{{ openDepart }}\"><span class=\"sw-lab\"><svg class=\"sw-cal-ico\" width=\"10\" height=\"10\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\" ry=\"2\"></rect><line x1=\"16\" y1=\"2\" x2=\"16\" y2=\"6\"></line><line x1=\"8\" y1=\"2\" x2=\"8\" y2=\"6\"></line><line x1=\"3\" y1=\"10\" x2=\"21\" y2=\"10\"></line></svg>Depart</span><span class=\"{{ departValCls }}\"><span class=\"sw-long\">{{ departLong }}</span><span class=\"sw-short\">{{ departShort }}</span></span></button>\n<button type=\"button\" class=\"{{ returnCls }}\" aria-haspopup=\"dialog\" aria-expanded=\"{{ openDates }}\" aria-label=\"{{ returnAria }}\" onClick=\"{{ openReturn }}\"><span class=\"sw-lab\"><svg class=\"sw-cal-ico\" width=\"10\" height=\"10\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\" ry=\"2\"></rect><line x1=\"16\" y1=\"2\" x2=\"16\" y2=\"6\"></line><line x1=\"8\" y1=\"2\" x2=\"8\" y2=\"6\"></line><line x1=\"3\" y1=\"10\" x2=\"21\" y2=\"10\"></line></svg>Return</span><span class=\"{{ returnValCls }}\"><span class=\"sw-long\">{{ returnLong }}</span><span class=\"sw-short\">{{ returnShort }}</span></span></button>\n<sc-if value=\"{{ openDates }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"pop cal\" role=\"dialog\" aria-label=\"Choose travel dates\">\n<div class=\"cal-top\">\n<p class=\"cal-hint\">{{ calHint }}</p>\n<div style=\"display: flex; gap: 6px\">\n<button type=\"button\" class=\"ico-btn\" aria-label=\"Previous month\" disabled=\"{{ prevOff }}\" onClick=\"{{ prevMonth }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M15 6l-6 6 6 6\"></path></svg></button>\n<button type=\"button\" class=\"ico-btn\" aria-label=\"Next month\" disabled=\"{{ nextOff }}\" onClick=\"{{ nextMonth }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M9 6l6 6-6 6\"></path></svg></button>\n</div>\n</div>\n<div class=\"cal-months\">\n<sc-for list=\"{{ months }}\" as=\"m\" hint-placeholder-count=\"2\">\n<div class=\"cal-m\">\n<p class=\"cal-title\">{{ m.title }}</p>\n<div class=\"cal-grid cal-dow\" aria-hidden=\"true\"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>\n<div class=\"cal-grid\">\n<sc-for list=\"{{ m.days }}\" as=\"d\" hint-placeholder-count=\"30\">\n<sc-if value=\"{{ d.blank }}\" hint-placeholder-val=\"{{ false }}\"><span></span></sc-if>\n<sc-if value=\"{{ d.day }}\" hint-placeholder-val=\"{{ true }}\"><button type=\"button\" class=\"{{ d.cls }}\" disabled=\"{{ d.off }}\" aria-label=\"{{ d.aria }}\" onClick=\"{{ d.pick }}\">{{ d.n }}</button></sc-if>\n</sc-for>\n</div>\n</div>\n</sc-for>\n</div>\n<div class=\"cal-foot\"><span class=\"cal-sum\">{{ calSummary }}</span><sc-if value=\"{{ showNights }}\" hint-placeholder-val=\"{{ false }}\"><span class=\"nights\" role=\"group\" aria-label=\"Trip length shortcuts\"><button type=\"button\" class=\"chip\" onClick=\"{{ nights3 }}\">3 nights</button><button type=\"button\" class=\"chip\" onClick=\"{{ nights7 }}\">1 week</button><button type=\"button\" class=\"chip\" onClick=\"{{ nights14 }}\">2 weeks</button></span></sc-if><button type=\"button\" class=\"dark-btn\" onClick=\"{{ closeAll }}\">Done</button></div>\n</div>\n</sc-if>\n</div>\n\n<div class=\"{{ paxCls }}\">\n<button type=\"button\" class=\"{{ paxFdCls }}\" aria-haspopup=\"dialog\" aria-expanded=\"{{ openPax }}\" aria-label=\"{{ paxAria }}\" onClick=\"{{ togglePax }}\"><span class=\"sw-lab\"><span class=\"sw-d\">Travelers</span><span class=\"sw-m\">{{ paxLabM }}</span></span><span class=\"sw-val\"><span class=\"sw-d\">{{ paxLabel }}</span><span class=\"sw-m\">{{ paxLabelM }}</span></span></button>\n<sc-if value=\"{{ openPax }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"pop pax\" role=\"dialog\" aria-label=\"Travelers\">\n<div class=\"pax-row\"><div><p class=\"pax-t\">Adults</p><p class=\"pax-s\">Age 12 and over</p></div><div class=\"stepper\"><button type=\"button\" class=\"ico-btn\" aria-label=\"Remove an adult\" disabled=\"{{ decAOff }}\" onClick=\"{{ decA }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path></svg></button><span class=\"pax-n\" aria-live=\"polite\">{{ adults }}</span><button type=\"button\" class=\"ico-btn\" aria-label=\"Add an adult\" disabled=\"{{ incAOff }}\" onClick=\"{{ incA }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></button></div></div>\n<div class=\"pax-row\"><div><p class=\"pax-t\">Children</p><p class=\"pax-s\">Ages 2 to 11</p></div><div class=\"stepper\"><button type=\"button\" class=\"ico-btn\" aria-label=\"Remove a child\" disabled=\"{{ decCOff }}\" onClick=\"{{ decC }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path></svg></button><span class=\"pax-n\" aria-live=\"polite\">{{ children }}</span><button type=\"button\" class=\"ico-btn\" aria-label=\"Add a child\" disabled=\"{{ incCOff }}\" onClick=\"{{ incC }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></button></div></div>\n<div class=\"pax-row\"><div><p class=\"pax-t\">Infants</p><p class=\"pax-s\">Under 2</p></div><div class=\"stepper\"><button type=\"button\" class=\"ico-btn\" aria-label=\"Remove an infant\" disabled=\"{{ decIOff }}\" onClick=\"{{ decI }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path></svg></button><span class=\"pax-n\" aria-live=\"polite\">{{ infants }}</span><button type=\"button\" class=\"ico-btn\" aria-label=\"Add an infant\" disabled=\"{{ incIOff }}\" onClick=\"{{ incI }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></button></div></div>\n<div class=\"pax-cabin\"><p class=\"pax-t\">Cabin</p><div class=\"cabins\" role=\"group\" aria-label=\"Cabin\"><sc-for list=\"{{ cabins }}\" as=\"c\" hint-placeholder-count=\"4\"><button type=\"button\" class=\"{{ c.cls }}\" aria-pressed=\"{{ c.on }}\" onClick=\"{{ c.pick }}\">{{ c.label }}</button></sc-for></div></div>\n<p style=\"margin: 12px 0; font-size: 12.5px; color: #5A6066\">Up to 9 travelers per search. One infant per adult, up to 4 infants. Traveling with 10 or more? <a href=\"{{ telHref }}\" style=\"font-weight: 600\">Call a travel expert</a>.</p>\n<button type=\"button\" class=\"dark-btn\" style=\"width: 100%\" onClick=\"{{ closeAll }}\">Done</button>\n</div>\n</sc-if>\n</div>\n\n<button type=\"button\" id=\"ff-search\" class=\"{{ searchCls }}\" style=\"background: {{accentL}}; color: {{accentLInk}}\" disabled=\"{{ loading }}\" onClick=\"{{ submit }}\">\n<sc-if value=\"{{ idle }}\" hint-placeholder-val=\"{{ true }}\"><svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.5-3.5\"></path></svg></sc-if>\n<sc-if value=\"{{ loading }}\" hint-placeholder-val=\"{{ false }}\"><span class=\"spin\" aria-hidden=\"true\"></span></sc-if>\n<span class=\"sw-d\">Search</span><span class=\"sw-m\">Search Flights</span>\n</button>\n</div>\n\n<sc-if value=\"{{ anyOpen }}\" hint-placeholder-val=\"{{ false }}\"><button type=\"button\" class=\"scrim\" tabindex=\"-1\" aria-label=\"Close\" onClick=\"{{ closeAll }}\"></button></sc-if>\n<sc-if value=\"{{ hasErr }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"sr-only\" role=\"alert\">{{ errSummary }}</p></sc-if>\n</div>\n\n<sc-if value=\"{{ hasResult }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"result\" role=\"status\">\n<span style=\"display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #1E7A46; color: #FFFFFF\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg></span>\n<div style=\"flex: 1 1 260px; min-width: 0\"><p style=\"margin: 0; font-size: 15px; font-weight: 700; color: #123D25\">Your search is ready.</p><p class=\"mono\">{{ resultUrl }}</p></div>\n<a class=\"btn-blue\" href=\"{{ resultUrl }}\">View flights<svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14M13 6l6 6-6 6\"></path></svg></a>\n</div>\n</sc-if>\n\n<div class=\"trust\" role=\"group\" aria-label=\"Popular destinations\"><span style=\"margin-right: 4px; font-weight: 600\">Popular destinations</span><sc-for list=\"{{ dests }}\" as=\"t\" hint-placeholder-count=\"4\"><button type=\"button\" class=\"chip\" onClick=\"{{ t.pick }}\">{{ t.city }}</button></sc-for></div>\n</section>\n\n<sc-if value=\"{{ hasDeals }}\" hint-placeholder-val=\"{{ true }}\">\n<section id=\"deals\" class=\"sec\" style=\"scroll-margin-top: 60px\">\n<div class=\"wrap\">\n<div style=\"display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px 32px\">\n<div style=\"flex: 1 1 520px; min-width: 0\">\n<p class=\"eyb\">Flight Deals</p>\n<h2 class=\"h2 dsp\">{{ airlineShort }} flight deals on popular routes</h2>\n<p class=\"lead\" style=\"max-width: 640px\">Round-trip fares we found for {{ dealDates }}. <span class=\"on-web\">Call about a deal, view it online, or choose other dates for the same route.</span><span class=\"on-call\">Call about a deal, or choose other dates for the same route.</span></p>\n</div>\n<span class=\"stamp\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"></rect><path d=\"M3 10h18M8 3v4M16 3v4\"></path></svg>{{ foundStamp }}</span>\n</div>\n<div class=\"filters\" role=\"group\" aria-label=\"Filter deals by departure city\"><span style=\"margin-right: 4px; font-size: 14px; font-weight: 600; color: #4B5157\">Leaving from</span><sc-for list=\"{{ dealFilters }}\" as=\"f\" hint-placeholder-count=\"6\"><button type=\"button\" class=\"{{ f.cls }}\" aria-pressed=\"{{ f.on }}\" onClick=\"{{ f.pick }}\">{{ f.label }}</button></sc-for></div>\n<div class=\"deals\">\n<sc-for list=\"{{ deals }}\" as=\"d\" hint-placeholder-count=\"6\">\n<article class=\"deal\">\n<div class=\"deal-codes dsp\"><span>{{ d.a }}</span><span class=\"deal-line\" aria-hidden=\"true\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\"><path d=\"M22 12l-6.500-1.800-5-6.700H8.600L11 10l-5.400.4-1.800-2.200H2.400L3.600 12l-1.200 3.800h1.400l1.800-2.200 5.400.4-2.400 6.500h1.900l5-6.700z\" fill=\"currentColor\"></path></svg></span><span>{{ d.b }}</span></div>\n<p class=\"deal-name\">{{ d.name }}</p>\n<p class=\"deal-meta\">{{ airline }}, round trip</p>\n<p class=\"deal-dates\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"></rect><path d=\"M3 10h18M8 3v4M16 3v4\"></path></svg>{{ d.dates }}</p>\n<div class=\"perf\"></div>\n<div><span class=\"deal-from\">From</span><span class=\"deal-price dsp\">{{ d.price }}</span><span class=\"deal-per\">per person, round trip</span></div>\n<div class=\"deal-btns\"><a class=\"deal-call\" href=\"{{ d.tel }}\" aria-label=\"{{ d.callAria }}\" style=\"background: {{ d.accent }}; color: {{ d.ink }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Call for this deal</a><a class=\"deal-go on-web\" href=\"{{ d.url }}\" aria-label=\"{{ d.aria }}\">View online<svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14M13 6l6 6-6 6\"></path></svg></a></div>\n<div class=\"deal-links\"><button type=\"button\" class=\"deal-alt\" onClick=\"{{ d.other }}\">Other dates for this route</button></div>\n</article>\n</sc-for>\n</div>\n<p style=\"margin: 24px 0 0; max-width: 880px; font-size: 14px; line-height: 1.6; color: #5A6066\">Fares are per person for one adult in economy, round trip, with taxes and fees included. We found them on {{ foundLabel }} for the travel dates shown. Fares and seats change often and aren't guaranteed until you book, so the price <span class=\"on-web\">you see when you search</span><span class=\"on-call\">we quote when you call</span> may be higher or lower.</p>\n<div class=\"callband\">\n<div style=\"flex: 1 1 420px; min-width: 0\">\n<p class=\"eyb\">Travel Experts</p>\n<h3 class=\"dsp\" style=\"margin: 0; font-size: clamp(24px, 2.4vw, 32px); line-height: 1.15; letter-spacing: -0.02em; font-weight: 800; color: #0E1824\">Call a travel expert to check for a better deal</h3>\n<p style=\"margin: 12px 0 0; max-width: 560px; font-size: 16px; line-height: 1.6; color: #4B5157\">Tell us your route and dates. A {{ brand }} travel expert can look for a better fare for you, answer your questions before you book, and book your trip by phone.</p>\n<p style=\"margin: 10px 0 0; max-width: 560px; font-size: 14px; line-height: 1.55; color: #5A6066\">For a ticket you bought directly from {{ airlineShort }}, such as check-in, changes or {{ loyalty }}, please contact {{ airline }}.</p>\n<ul class=\"why\"><li><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg>Groups of 10 or more</li><li><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg>Trips to more than one city</li><li><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.500l4.500 4.500L19 7.500\"></path></svg>Questions about fare rules, bags or changes</li></ul>\n</div>\n<div style=\"flex: 0 1 340px; display: flex; flex-direction: column; gap: 10px\">\n<a href=\"{{ telHref }}\" class=\"call-big\" style=\"background: {{accentL}}; color: {{accentLInk}}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" style=\"width: 26px; height: 26px\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg><span><span style=\"display: block; font-size: 12.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase\">Call {{ brand }}</span><span class=\"dsp\" style=\"display: block; font-size: 28px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em\">{{ phone }}</span></span></a>\n<p style=\"margin: 0; font-size: 13px; line-height: 1.5; color: #5A6066\">You'll reach {{ brand }}, an independent travel agency. We are not {{ airline }}.</p>\n<sc-if value=\"{{ hasHours }}\" hint-placeholder-val=\"{{ false }}\"><p style=\"margin: 0; font-size: 13.5px; font-weight: 600; color: #0E1824\">Phone lines open {{ hours }}.</p></sc-if>\n</div>\n</div>\n</div>\n</section>\n</sc-if>\n\n<section id=\"destinations\" style=\"padding: 24px 0 88px; scroll-margin-top: 70px\">\n<div class=\"wrap\">\n<p class=\"eyb\">Destinations</p>\n<h2 class=\"h2 dsp\">Popular destinations</h2>\n<p class=\"lead\">Choose a city to set it as your destination, then add where you're flying from.</p>\n<div class=\"dests\">\n<sc-for list=\"{{ dests }}\" as=\"t\" hint-placeholder-count=\"4\">\n<button type=\"button\" class=\"dest\" onClick=\"{{ t.pick }}\"><img src=\"{{ t.img }}\" alt=\"\" loading=\"lazy\"><span style=\"font-size: 12px; font-weight: 700; letter-spacing: 0.14em; color: #DCE7F1\">{{ t.code }}</span><span class=\"dsp\" style=\"font-size: 30px; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em\">{{ t.city }}</span><span style=\"font-size: 14px; line-height: 1.5; color: #E3EBF2\">{{ t.text }}</span><span style=\"display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 14px; font-weight: 600\">{{ t.cta }}<svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12h14M13 6l6 6-6 6\"></path></svg></span></button>\n</sc-for>\n</div>\n</div>\n</section>\n\n<section id=\"how\" style=\"background: #002244; color: #FFFFFF; padding: 88px 0; scroll-margin-top: 60px\">\n<div class=\"wrap\">\n<p class=\"eyb\" style=\"color: #7DB7EC\">How It Works</p>\n<h2 class=\"h2 dsp\" style=\"color: #FFFFFF\">How booking with {{ brand }} works</h2>\n<p class=\"lead\" style=\"color: #D0D4D9; max-width: 720px\">{{ brand }} is an independent travel agency. We sell {{ airline }} flights, but we are not {{ airline }} and we are not affiliated with or endorsed by the airline. You can also book directly with {{ airlineShort }} at {{ airlineSite }}.</p>\n<div class=\"ways\">\n<div class=\"way\">\n<h3 class=\"dsp\" style=\"margin: 0; display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 800; letter-spacing: -0.01em\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Book by phone</h3>\n<ol class=\"way-steps\">\n<li><span class=\"num\">1</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Call {{ phone }}</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">A {{ brand }} travel expert answers your call.</p></div></li>\n<li><span class=\"num\">2</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Tell us your trip</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">We check current {{ airlineShort }} fares and tell you the total price, including taxes and our fees, before you pay.</p></div></li>\n<li><span class=\"num\">3</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Get your confirmation</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">We book your flights and email your e-ticket confirmation.</p></div></li>\n</ol>\n<a href=\"{{ telHref }}\" class=\"way-btn\" style=\"background: {{accent}}; color: {{ accentInk }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Call {{ phone }}</a>\n</div>\n<div class=\"way on-web\">\n<h3 class=\"dsp\" style=\"margin: 0; display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 800; letter-spacing: -0.01em\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg>Book online</h3>\n<ol class=\"way-steps\">\n<li><span class=\"num\">1</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Search your trip</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">Enter your airports, dates and travelers in the search panel.</p></div></li>\n<li><span class=\"num\">2</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Compare your options</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">Your results show the flights and fares available for your dates, with the airline named on each one.</p></div></li>\n<li><span class=\"num\">3</span><div><p style=\"margin: 0; font-size: 17px; font-weight: 700; color: #FFFFFF\">Book your flight</p><p style=\"margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: #D0D4D9\">Choose a flight, pay online and get your e-ticket confirmation by email.</p></div></li>\n</ol>\n<a href=\"#search\" class=\"way-btn\" style=\"background: #1567B5; color: #FFFFFF\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg>Search flights</a>\n</div>\n</div>\n</div>\n</section>\n\n<section id=\"help\" class=\"sec\" style=\"scroll-margin-top: 60px\">\n<div class=\"wrap help-grid\">\n<div>\n<p class=\"eyb\">Help Center</p>\n<h2 class=\"h2 dsp\">Common questions</h2>\n<p class=\"lead\">Answers about this site, your search and who you're booking with.</p>\n<p style=\"margin: 22px 0 0; font-size: 15px; color: #4B5157\">Need help with a booking you made with us? Call <a href=\"{{ telHref }}\" style=\"font-weight: 700; white-space: nowrap\">{{ phone }}</a><sc-if value=\"{{ hasEmail }}\" hint-placeholder-val=\"{{ false }}\"> or email <a href=\"{{ mailHref }}\" style=\"font-weight: 700\">{{ email }}</a></sc-if>.</p>\n</div>\n<div class=\"faq\">\n<details open=\"{{ true }}\"><summary>Is this the official {{ airline }} website?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a\">No. {{ brand }} is an independent travel agency. We are not {{ airline }}, and we are not affiliated with, endorsed by or sponsored by the airline. To use a {{ loyalty }} account or manage a booking you made directly with {{ airlineShort }}, go to {{ airlineSite }}.</p></details>\n<details><summary>Who answers when I call?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a\">A {{ brand }} travel expert. We're an independent travel agency, so we can help you find and book flights with us, and help with bookings you made through us. For a booking you made directly with {{ airline }}, contact {{ airlineShort }}.</p></details>\n<details><summary>Can I book directly with {{ airline }}?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a\">Yes. {{ airlineShort }} sells its own flights at {{ airlineSite }}. {{ brand }} is a separate travel agency that also sells {{ airlineShort }} flights, so you're free to compare before you book.</p></details>\n<details><summary>What happens when I select Search Flights?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a on-web\">We take you to our results page with your airports, dates and travelers already filled in. That's where you see the flights and fares available right now, and where you book.</p><p class=\"faq-a on-call\">We show you our phone number so you can call about the trip you searched. A {{ brand }} travel expert checks current fares for your airports and dates, tells you the total price before you pay, and books your trip.</p></details>\n<details class=\"on-web\"><summary>Will my results show only {{ airlineShort }} flights?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a\">Not always. Your results show the flights available for your route and dates, and that can include other airlines alongside {{ airlineShort }}. Check the airline name on each option before you book.</p></details>\n<details><summary>How current are the fares on this page?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a on-web\">Each fare shows the date we found it and the travel dates it was for. Fares and seat availability change through the day, so the price can be higher or lower when you search. The price shown on the results page before you book is the one that applies.</p><p class=\"faq-a on-call\">Each fare shows the date we found it and the travel dates it was for. Fares and seat availability change through the day, so the price can be higher or lower when you call. The total price your travel expert tells you before you pay is the one that applies.</p></details>\n<details><summary>How many travelers can I search for?<span class=\"faq-ico\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 5v14M5 12h14\"></path></svg></span></summary><p class=\"faq-a\">You can search for up to 9 travelers at once, including adults and children. You can also add one infant under 2 for each adult, up to 4 infants.</p></details>\n</div>\n</div>\n</section>\n\n<section id=\"about\" style=\"padding: 0 0 88px; scroll-margin-top: 90px\">\n<div class=\"wrap\">\n<div class=\"about\">\n<div style=\"flex: 1 1 400px; min-width: 0\">\n<p class=\"eyb\">About Us</p>\n<h2 class=\"dsp\" style=\"margin: 0; font-size: clamp(24px, 2.4vw, 32px); line-height: 1.15; letter-spacing: -0.02em; font-weight: 800\">Who you're booking with</h2>\n<p style=\"margin: 12px 0 0; max-width: 540px; font-size: 16px; line-height: 1.6; color: #4B5157\">{{ brand }} is an independent travel agency operated by {{ legal }}. We sell flights on {{ airline }} and other airlines, by phone and online. We are not {{ airline }}.</p>\n</div>\n<dl class=\"about-list\">\n<div><dt>Phone</dt><dd><a href=\"{{ telHref }}\">{{ phone }}</a></dd></div>\n<sc-if value=\"{{ hasEmail }}\" hint-placeholder-val=\"{{ false }}\"><div><dt>Email</dt><dd><a href=\"{{ mailHref }}\">{{ email }}</a></dd></div></sc-if>\n<div><dt>Operated by</dt><dd>{{ legal }}</dd></div>\n<div><dt>Policies</dt><dd><a href=\"{{ privacyUrl }}\" target=\"_blank\" rel=\"noopener\">Privacy Policy</a>, <a href=\"{{ termsUrl }}\" target=\"_blank\" rel=\"noopener\">Terms and Conditions</a></dd></div>\n</dl>\n</div>\n</div>\n</section>\n\n<section style=\"padding: 0 0 88px\">\n<div class=\"wrap\">\n<div style=\"display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px 40px; padding: 44px 40px; border-radius: 28px; background: #003366; color: #FFFFFF\">\n<div style=\"flex: 1 1 380px; min-width: 0\"><h2 class=\"h2 dsp\" style=\"color: #FFFFFF; font-size: clamp(28px, 3vw, 38px)\">Call or search for your {{ airlineShort }} flights</h2><p style=\"margin: 12px 0 0; font-size: 17px; line-height: 1.6; color: #D0D4D9\">Talk to a {{ brand }} travel expert<span class=\"on-web\">, or add your airports and dates to see what's available</span><span class=\"on-call\">, or search your trip first and then call</span>.</p></div>\n<div style=\"display: flex; flex-wrap: wrap; gap: 12px\">\n<a href=\"{{ telHref }}\" style=\"display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 60px; padding: 0 28px; border-radius: 16px; background: {{accent}}; color: {{ accentInk }}; font-size: 16px; font-weight: 700; text-decoration: none; white-space: nowrap\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Call {{ phone }}</a>\n<a href=\"#search\" style=\"display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 60px; padding: 0 26px; border-radius: 16px; border: 1.5px solid rgba(255,255,255,.4); color: #FFFFFF; font-size: 16px; font-weight: 700; text-decoration: none; white-space: nowrap\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg>Search Flights</a>\n</div>\n</div>\n</div>\n</section>\n\n<footer class=\"foot\" style=\"background: #001C38; color: #BEC3C7; padding: 56px 0 40px\">\n<div class=\"wrap\">\n<div style=\"display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px 40px\">\n<div style=\"display: flex; align-items: center; gap: 10px; color: #FFFFFF\"><span style=\"display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; background: #1567B5\"><svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 11.5L21 3l-7.5 18-2-7.800z\" fill=\"#fff\"></path></svg></span><span class=\"dsp\" style=\"font-size: 18px; font-weight: 800; letter-spacing: -0.02em\">{{ brand }}</span></div>\n<nav aria-label=\"Footer\" style=\"display: flex; flex-wrap: wrap; gap: 8px 28px; font-size: 14px\">\n<a href=\"#search\" style=\"padding: 12px 0\">Explore Flights</a>\n<a href=\"#deals\" style=\"padding: 12px 0\">Flight Deals</a>\n<a href=\"#how\" style=\"padding: 12px 0\">How It Works</a>\n<a href=\"#help\" style=\"padding: 12px 0\">Help Center</a>\n<a href=\"{{ privacyUrl }}\" target=\"_blank\" rel=\"noopener\" style=\"padding: 12px 0\">Privacy Policy</a>\n<a href=\"{{ termsUrl }}\" target=\"_blank\" rel=\"noopener\" style=\"padding: 12px 0\">Terms and Conditions</a>\n</nav>\n</div>\n<p style=\"margin: 22px 0 0; font-size: 15px; color: #FFFFFF\">Call a travel expert: <a href=\"{{ telHref }}\" style=\"color: #FFFFFF; font-weight: 700\">{{ phone }}</a></p>\n<sc-if value=\"{{ hasHours }}\" hint-placeholder-val=\"{{ false }}\"><p style=\"margin: 4px 0 0; font-size: 14px\">Phone lines open {{ hours }}.</p></sc-if>\n<p style=\"margin: 22px 0 0; padding-top: 28px; border-top: 1px solid rgba(255,255,255,.12); max-width: 880px; font-size: 13.5px; line-height: 1.7\">{{ brand }} is an independent travel agency operated by {{ legal }}. We are not {{ airline }} and we are not affiliated with, endorsed by or sponsored by {{ airlineLegal }} You can also book {{ airlineShort }} flights directly at {{ airlineSite }}. The {{ airline }} name belongs to its owner and is used here only to describe the flights we sell.</p>\n<p style=\"margin: 14px 0 0; font-size: 13px; color: #959BA2\">Copyright 2026 {{ brand }}. All rights reserved.</p>\n</div>\n</footer>\n\n<sc-if value=\"{{ callMsg }}\" hint-placeholder-val=\"{{ false }}\">\n<div class=\"cmsg-bg\" onClick=\"{{ closeMsg }}\" onKeyDown=\"{{ msgKey }}\">\n<div class=\"cmsg\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"call-msg-title\" onClick=\"{{ noop }}\">\n<button type=\"button\" id=\"call-msg-x\" class=\"cmsg-x\" aria-label=\"Close\" onClick=\"{{ closeMsg }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 6l12 12M18 6L6 18\"></path></svg></button>\n<div class=\"cmsg-a\">\n<span class=\"cmsg-ico\" style=\"background: {{accentL}}; color: {{accentLInk}}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg></span>\n<h2 id=\"call-msg-title\" class=\"dsp cmsg-h\">Call to get this deal</h2>\n<div class=\"cmsg-trip\">\n<p class=\"cmsg-route\">{{ msgRoute }}</p>\n<p class=\"cmsg-meta\">{{ msgDates }}</p>\n<p class=\"cmsg-meta\">{{ msgPax }}</p>\n</div>\n<p class=\"cmsg-p\">We book this trip by phone. Call now and a {{ brand }} travel expert will check today's fares for your trip and tell you the total price before you pay.</p>\n</div>\n<div class=\"cmsg-b\">\n<a id=\"call-msg-btn\" href=\"{{ telHref }}\" class=\"call-big\" style=\"background: {{accentL}}; color: {{accentLInk}}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" style=\"width: 26px; height: 26px\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg><span><span class=\"cmsg-cl\" style=\"display: block; font-size: 12.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase\">Call {{ brand }}</span><span class=\"dsp cmsg-cn\" style=\"display: block; font-size: 28px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em\">{{ phone }}</span></span></a>\n<sc-if value=\"{{ hasHours }}\" hint-placeholder-val=\"{{ false }}\"><p class=\"cmsg-note\" style=\"font-weight: 600; color: #0E1824\">Phone lines open {{ hours }}.</p></sc-if>\n<p class=\"cmsg-note\">You'll reach {{ brand }}, an independent travel agency. We are not {{ airline }}.</p>\n<button type=\"button\" id=\"call-msg-edit\" class=\"cmsg-edit\" onClick=\"{{ closeMsg }}\">Change my search</button>\n</div>\n</div>\n</div>\n</sc-if>\n\n<div class=\"mbar\"><a href=\"{{ telHref }}\" class=\"mbar-btn\" style=\"background: {{accent}}; color: {{ accentInk }}\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"></path></svg>Call {{ brand }}</a><a href=\"#search\" class=\"mbar-btn\" style=\"background: #1567B5; color: #FFFFFF\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><path d=\"M20 20l-3.600-3.600\"></path></svg>Search flights</a></div>\n\n</div>\n";
  var SETTINGS = {"brand":"CheapTicketsDeal","legal":"Aerodrome Flyers Technology LTD","phone":"(888) 910-0597","hours":"","accent":"#C01933","accentInk":"#FFFFFF","accentText":"#D0D4D9","accentL":"#003366","accentLInk":"#FFFFFF","supportEmail":"","resultsSite":"https://www.cheapticketsdeal.com","privacyUrl":"https://www.cheapticketsdeal.com/privacy-policy","termsUrl":"https://www.cheapticketsdeal.com/terms-and-conditions","airline":{"name":"Delta Air Lines","shortName":"Delta","website":"delta.com","loyaltyProgram":"SkyMiles","legalName":"Delta Air Lines, Inc."},"popularAirports":["ATL","JFK","DTW","MSP","SLC","LAX","SEA","BOS"],"destinations":[{"code":"ATL","city":"Atlanta","text":"Hartsfield-Jackson Atlanta International, a short train ride from downtown.","image":"dest-atlanta.jpg"},{"code":"JFK","city":"New York","text":"John F. Kennedy International, in Queens, with AirTrain links to the subway.","image":"dest-new-york.jpg"},{"code":"SLC","city":"Salt Lake City","text":"Salt Lake City International, close to downtown and the Wasatch ski resorts.","image":"dest-salt-lake-city.jpg"},{"code":"LAX","city":"Los Angeles","text":"Los Angeles International, on the coast near the beach cities.","image":"dest-los-angeles.jpg"}],"deals":{"found":"2026-12-06","depart":"2027-01-19","return":"2027-01-26","fares":[{"from":"ATL","to":"FLL","price":167},{"from":"ATL","to":"MCO","price":169},{"from":"DTW","to":"ATL","price":209},{"from":"ATL","to":"LGA","price":229},{"from":"MSP","to":"ATL","price":229},{"from":"SEA","to":"SLC","price":307}]}};
  function start() { SiteRuntime.mount(document.getElementById("app"), Component, SETTINGS, SiteRuntime.parse(TEMPLATE)); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
