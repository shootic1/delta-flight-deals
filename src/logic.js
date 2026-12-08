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
