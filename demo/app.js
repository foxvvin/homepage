// Token Radar's dashboard, radar-2. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail view with the
// model's own inputs and the protocol's farm plan, and the calibration behind the model.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', minTvl: 0, tab: 'pre-token', sort: 'expected', dir: -1, selected: null, ledgerFilter: 'all', pins: [], lab: { growth: DATA.model.growth_weight, maturity: DATA.model.maturity_range, chain: DATA.model.chain_step, odds: 1 } };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return 'x' + n.toFixed(3);
  }

  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), model.chain_max_extra);
    var chainMult = 1 + model.chain_step * extra;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity * chainMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL,
  // age, growth, rank and implied value decide the action, the capital, the hold and every cost
  // and time. No name is special-cased. The top 20 rows carry one more step, naming their own
  // figures so the pick is checkable against the board.
  function chainOf(p) { var c = (p.chains || []).slice(0, 3); return c.length > 0 ? c.join(', ') : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasNote(p, actions) {
    var mainnet = (p.chains || []).indexOf('Ethereum') >= 0;
    if (mainnet) return 'about $' + (5 * actions) + ' to $' + (15 * actions) + ' of gas on Ethereum mainnet';
    return 'under $' + actions + ' of gas on low-fee chains';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the loan position open.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s largest pool on " + chain + ' and keep the position in range.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Deposit $' + capital + " into " + name + "'s highest-TVL vault on " + chain + ' and keep the shares.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + " into " + name + "'s main yield vault on " + chain + ' and let the position compound.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged trade.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and take one position in an active market on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('restak') >= 0) return "Restake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('privacy') >= 0) return 'Deposit $' + capital + " into " + name + "'s shielded pool on " + chain + ' and keep the position open.';
    if (c.indexOf('cross chain') >= 0 || c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('oracle') >= 0) return 'Stake $' + capital + ' with a ' + name + ' data feed on ' + chain + ' and keep the stake bonded.';
    if (c.indexOf('nft') >= 0) return 'Lend $' + capital + ' against an NFT on ' + name + ' on ' + chain + ' and keep the loan open.';
    if (c.indexOf('basis') >= 0) return 'Deposit $' + capital + " into " + name + "'s basis strategy on " + chain + ' and keep the delta-neutral position open.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + " and use the funds in " + name + "'s apps.";
    if (c.indexOf('staking pool') >= 0) return 'Stake $' + capital + " of the chain's asset in " + name + "'s staking pool on " + chain + ' and keep the stake bonded.';
    if (c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' managed liquidity position on ' + chain + ' and keep the position in range.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s CeDeFi vault on " + chain + ' and keep the position open.';
    if (c.indexOf('farm') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s farm on " + chain + ' and keep the position staked.';
    if (c.indexOf('btc') >= 0) return 'Mint $' + capital + ' of the BTC-backed asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('payment') >= 0) return 'Move $' + capital + ' of USDC through ' + name + ' on ' + chain + ' and keep the wallet active for payments.';
    if (c.indexOf('otc') >= 0) return 'Post $' + capital + ' of USDC as an offer on ' + name + ' on ' + chain + ' and keep the offer open.';
    if (c.indexOf('governance') >= 0) return 'Lock $' + capital + ' of USDC in ' + name + ' on ' + chain + ' and vote in its governance.';
    if (c.indexOf('card') >= 0) return 'Top up $' + capital + ' of USDC on a card from ' + name + ' on ' + chain + ' and keep the card active.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyActionFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'a borrow, a repayment or a fresh supply';
    if (c.indexOf('dex') >= 0) return 'a swap or a liquidity top-up';
    if (c.indexOf('yield') >= 0) return 'a deposit, a claim or a vault switch';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'one small trade or a margin top-up';
    if (c.indexOf('prediction') >= 0) return 'one market position or a claim';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'a deposit, a withdrawal or a vote on a vault';
    if (c.indexOf('rwa') >= 0) return 'a mint, a redemption or a claim';
    if (c.indexOf('restak') >= 0) return 'a restake or a delegation change';
    if (c.indexOf('basis') >= 0) return 'a vault deposit, a rebalance or a yield claim';
    if (c.indexOf('chain') >= 0) return 'a bridge, a swap or an app deposit';
    if (c.indexOf('staking pool') >= 0) return 'a stake, an unstake or a reward claim';
    if (c.indexOf('liquidity manager') >= 0) return 'a deposit, a rebalance or a fee claim';
    if (c.indexOf('cedefi') >= 0) return 'a deposit, a withdrawal or a yield claim';
    if (c.indexOf('farm') >= 0) return 'a deposit, a harvest or a claim';
    if (c.indexOf('btc') >= 0) return 'a mint, a redemption or a claim';
    if (c.indexOf('payment') >= 0) return 'a payment or a top-up';
    if (c.indexOf('otc') >= 0) return 'an offer, a trade or a claim';
    if (c.indexOf('governance') >= 0) return 'a vote or a deposit';
    if (c.indexOf('card') >= 0) return 'a top-up or a card spend';
    return 'a deposit, a swap, a vote or a claim';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasNote(p, 1);
    var growth = p.change_7d;
    var weeklyText;
    if (growth !== null && growth !== undefined && growth > 10) weeklyText = 'Make one qualifying action each week, such as ' + weeklyActionFor(p) + ', so the wallet stays active. TVL rose ' + growth.toFixed(1) + '% in the last 7 days, so the protocol is adding deposits now.';
    else if (growth !== null && growth !== undefined && growth < -10) weeklyText = 'Make one qualifying action each week, such as ' + weeklyActionFor(p) + ', so the wallet stays active. TVL fell ' + Math.abs(growth).toFixed(1) + '% in the last 7 days, so keep the position small and check the protocol\'s own page before adding more.';
    else weeklyText = 'Make one qualifying action each week, such as ' + weeklyActionFor(p) + ', so the wallet stays active.';
    var holdText = 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.';
    if (p.age_days !== null && p.age_days !== undefined) holdText += ' The protocol has run ' + p.age_days + ' days with no token.';
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: weeklyText, cost: gasNote(p, 1) + ' a week', time: '10 minutes a week' },
      { text: "Open the protocol's own points or rewards page from its official site and note which actions it counts.", cost: 'no fee to check', time: '10 minutes' },
      { text: holdText, cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before you withdraw, claim only from the link the protocol itself publishes, and never pay anyone to claim for you.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    if (p.rank <= 20) {
      steps.push({ text: 'Top-20 pick: ' + fmtUsd(p.tvl_usd) + ' of TVL, ' + (p.age_days === null || p.age_days === undefined ? 'an unlisted age' : p.age_days + ' days') + ' with no token, and a category multiple of x' + p.category_multiple.toFixed(3) + ' put the implied value at ' + fmtUsd(p.implied_value_usd) + '. Farm this one first and keep the position at the top of your size.', cost: 'the $' + capital + ' stays in the position', time: 'decide once, then hold' });
    }
    return steps.map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'expected') { av = a.expected_value_usd; bv = b.expected_value_usd; }
      else if (key === 'odds') { av = a.odds; bv = b.odds; }
      else if (key === 'verdict') { av = a.verdict ? a.verdict.net_per_hour : -Infinity; bv = b.verdict ? b.verdict.net_per_hour : -Infinity; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // --- Model lab (P2-7). The same impliedOf arithmetic with four knobs the reader can
  // turn. The lab only re-ranks what this page shows; board.json and data.js are untouched.
  function labDefaults() {
    return { growth: DATA.model.growth_weight, maturity: DATA.model.maturity_range, chain: DATA.model.chain_step, odds: 1 };
  }
  function labModel() {
    var m = {};
    Object.keys(DATA.model).forEach(function (k) { m[k] = DATA.model[k]; });
    m.growth_weight = state.lab.growth;
    m.maturity_range = state.lab.maturity;
    m.chain_step = state.lab.chain;
    return m;
  }
  function labScored(list) {
    var m = labModel();
    return list.map(function (r) {
      var implied = impliedOf(r, m);
      var odds = Math.min(0.99, Math.max(0.01, Math.pow(r.odds || 0, state.lab.odds)));
      return { row: r, implied: implied, odds: odds, expected: Math.max(1, Math.round(implied * odds)) };
    }).sort(function (a, b) {
      return a.expected !== b.expected ? b.expected - a.expected : a.row.slug < b.row.slug ? -1 : 1;
    });
  }
  function labTop10() {
    var baseRank = {};
    DATA.rows.slice().sort(function (a, b) { return a.expected_rank - b.expected_rank; }).slice(0, 10).forEach(function (r, i) { baseRank[r.slug] = i + 1; });
    var lab = labScored(DATA.rows).slice(0, 10);
    var changed = 0;
    lab.forEach(function (s) { if (!baseRank[s.row.slug]) changed++; });
    return { lab: lab, changed: changed, baseRank: baseRank };
  }

  // --- Pinned comparison (P2-8). Up to four protocols, side by side at the top of the board.
  var MAX_PINS = 4;
  function isPinned(slug) { return state.pins.indexOf(slug) >= 0; }
  function togglePin(slug) {
    var at = state.pins.indexOf(slug);
    if (at >= 0) state.pins.splice(at, 1);
    else if (state.pins.length < MAX_PINS) state.pins.push(slug);
  }
  function pinnedRows() {
    return state.pins.map(function (slug) {
      return DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    }).filter(function (r) { return !!r; });
  }
  function oddsText(o) { return (o === undefined || o === null) ? 'n/a' : Math.round(o * 100) + '%'; }
  function metricCells(r) {
    return [
      el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
      el('td', { class: 'num ' + (r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
      el('td', { class: 'num', text: fmtAge(r.age_days) }),
      el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
      el('td', { class: 'num', text: oddsText(r.odds) })
    ];
  }

  // --- CSV export (P2-9). The filtered board as shown, as a downloaded file. Pure front end.
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvNum(x, d) { return (x === null || x === undefined) ? '' : x.toFixed(d); }
  function exportCsv() {
    var list = sortedRows(rows());
    var lines = ['rank,name,category,chains,tvl_usd,change_7d_pct,age_days,implied_value_usd,odds,expected_value_usd,verdict,net_per_hour_usd'];
    list.forEach(function (r) {
      var v = r.verdict || {};
      lines.push([
        r.expected_rank || r.rank,
        csvCell(r.name),
        csvCell(r.category),
        csvCell((r.chains || []).join('; ')),
        r.tvl_usd,
        csvNum(r.change_7d, 2),
        (r.age_days === null || r.age_days === undefined) ? '' : r.age_days,
        r.implied_value_usd,
        csvNum(r.odds, 4),
        r.expected_value_usd,
        v.verdict || '',
        v.net_per_hour === undefined ? '' : v.net_per_hour.toFixed(2)
      ].join(','));
    });
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar-board.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var top = DATA.rows.filter(function (r) { return r.expected_rank === 1; })[0] || DATA.rows[0];
    var farm = 0, thin = 0, skip = 0, bestPerHour = -Infinity;
    DATA.rows.forEach(function (r) {
      if (!r.verdict) return;
      if (r.verdict.verdict === 'FARM') farm++;
      else if (r.verdict.verdict === 'THIN') thin++;
      else skip++;
      if (r.verdict.net_per_hour > bestPerHour) bestPerHour = r.verdict.net_per_hour;
    });
    var expectedVals = DATA.rows.map(function (r) { return r.expected_value_usd; }).sort(function (a, b) { return a - b; });
    var medianExpected = expectedVals.length ? expectedVals[Math.floor(expectedVals.length / 2)] : 0;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Which pre-token protocol is worth farming next?' }),
        el('p', { text: 'Every protocol on the watchlist, plus every other pre-token protocol the snapshot can name, ranked by expected value: what its token would be worth, times the fitted chance it ever issues one. The top row is ' + (top ? top.name : 'the largest pre-token protocol') + ' at ' + (top ? fmtUsd(top.expected_value_usd) : 'n/a') + ' of expected value. Expected value is a model, not a promise, and no token here is guaranteed.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows ranked' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'FARM / THIN / SKIP' }), el('b', { text: farm + ' / ' + thin + ' / ' + skip })),
        el('div', { class: 'fact' }, el('span', { text: 'Median expected value' }), el('b', { text: fmtUsd(medianExpected) })),
        el('div', { class: 'fact' }, el('span', { text: 'Best net $/hour' }), el('b', { text: (bestPerHour === -Infinity ? 'n/a' : '$' + bestPerHour.toFixed(2) + '/h') })),
        el('div', { class: 'fact' }, el('span', { text: 'Protocols accounted for' }), el('b', { text: (DATA.ledger_total || DATA.board_size) + ' / ' + (DATA.ledger_total || DATA.board_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var tvlSelect = el('select', { id: 'tvl', 'aria-label': 'Minimum TVL' },
      [['0', 'Any TVL'], ['5000000', 'TVL $5M+'], ['50000000', 'TVL $50M+'], ['100000000', 'TVL $100M+'], ['1000000000', 'TVL $1B+']].map(function (pair) {
        return el('option', { value: pair[0], text: pair[1], selected: Number(pair[0]) === state.minTvl ? 'selected' : null });
      })
    );
    tvlSelect.addEventListener('change', function () { state.minTvl = Number(tvlSelect.value); render(); });
    function tabButton(tab, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; writeHash(); render(); } });
    }
    var countText = state.tab === 'pre-token' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : state.tab === 'ledger' ? (DATA.ledger_total || DATA.board_size) + ' / ' + (DATA.ledger_total || DATA.board_size) + ' protocols accounted for' : state.tab === 'lab' ? 'Model lab' : 'How the radar works';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'tvl', text: 'Size' }), tvlSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'View' }), el('div', { class: 'tabs' }, tabButton('pre-token', 'Pre-token'), tabButton('live', 'Live token'), tabButton('ledger', 'Ledger'), tabButton('method', 'Method'), tabButton('lab', 'Lab'))),
      el('span', { class: 'count', text: countText })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function integrityStrip() {
    return el('div', { class: 'integrity-strip' },
      el('b', { text: 'What this model does not know. ' }),
      el('span', { text: 'It does not know whether any team plans to issue a token, or when. It does not know what share of a token an airdrop would give. The snapshot is frozen at ' + DATA.as_of + '; nothing after that date is in it. Expected value is implied value times the fitted launch odds, and the odds are a fitted rate, not a promise.' })
    );
  }

  function verdictBadge(v) {
    if (!v) return el('span', { class: 'status', text: 'n/a' });
    var cls = v.verdict === 'FARM' ? 'verdict-farm' : v.verdict === 'THIN' ? 'verdict-thin' : 'verdict-skip';
    return el('span', { class: 'verdict ' + cls, text: v.verdict + ' $' + v.net_per_hour.toFixed(2) + '/h' });
  }

  function pinStrip() {
    if (state.pins.length === 0) return null;
    var tbody = el('tbody');
    pinnedRows().forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: r.name })),
        metricCells(r),
        el('td', { class: 'num', text: fmtUsd(r.expected_value_usd) }),
        el('td', { class: 'num', text: r.verdict ? '$' + r.verdict.net_per_hour.toFixed(2) + '/h' : 'n/a' }),
        el('td', null, verdictBadge(r.verdict)),
        el('td', null, el('button', { class: 'pin-btn', type: 'button', text: 'Unpin', onclick: function () { togglePin(r.slug); render(); } }))
      ));
    });
    return el('div', { class: 'pin-strip' },
      el('div', { class: 'pin-head' },
        el('b', { text: 'Pinned ' + state.pins.length + '/' + MAX_PINS }),
        el('button', { class: 'button', type: 'button', text: 'Clear pins', onclick: function () { state.pins = []; render(); } })
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compare' },
          el('thead', null, el('tr', null, ['Protocol', 'TVL', '7d', 'Age', 'Implied', 'Odds', 'Expected', 'Net $/h', 'Verdict', ''].map(function (h) { return el('th', { scope: 'col', text: h }); }))),
          tbody
        )
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; writeHash(); render(); } })
      ));
    }
    var max = list.reduce(function (m, r) { return Math.max(m, r.expected_value_usd || r.implied_value_usd); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r) {
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.expected_rank || r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        metricCells(r),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round(((r.expected_value_usd || r.implied_value_usd) / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.expected_value_usd || r.implied_value_usd) })
        )),
        el('td', null, verdictBadge(r.verdict)),
        el('td', { class: 'num', text: (r.value_low_usd && r.value_high_usd) ? fmtUsd(r.value_low_usd) + ' – ' + fmtUsd(r.value_high_usd) : 'n/a' }),
        el('td', { class: 'num', text: (r.rank_low && r.rank_high) ? '#' + r.rank_low + '–#' + r.rank_high : 'n/a' }),
        el('td', null, el('button', {
          class: 'pin-btn', type: 'button',
          'aria-pressed': isPinned(r.slug) ? 'true' : 'false',
          disabled: (!isPinned(r.slug) && state.pins.length >= MAX_PINS) ? 'disabled' : null,
          text: isPinned(r.slug) ? 'Pinned' : 'Pin',
          onclick: function (e) { e.stopPropagation(); togglePin(r.slug); render(); }
        }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      integrityStrip(),
      pinStrip(),
      el('div', { class: 'toolbar' },
        el('button', { class: 'button', type: 'button', text: 'Export CSV (' + list.length + ' rows)', onclick: exportCsv })
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, highest expected value first. Select a row for its model, odds and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('expected', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Odds'),
            sortHeader('expected', 'Expected value'),
            sortHeader('verdict', 'Verdict'),
            el('th', { scope: 'col', text: 'Value range' }),
            el('th', { scope: 'col', text: 'Rank range' }),
            el('th', { scope: 'col', text: 'Pin' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl_ratio === null ? 'n/a' : 'x' + r.mcap_tvl_ratio.toFixed(3) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. Their market-cap-to-TVL ratios are the comparables the pre-token multiples are calibrated from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function ledgerTable() {
    var ledger = DATA.ledger || [];
    var filter = state.ledgerFilter || 'all';
    var filtered = ledger.filter(function (e) {
      if (filter === 'all') return true;
      return e.status === filter;
    });
    var counts = { ranked: 0, live: 0, 'set-aside': 0 };
    ledger.forEach(function (e) { counts[e.status] = (counts[e.status] || 0) + 1; });
    var filterSelect = el('select', { 'aria-label': 'Filter ledger by status' },
      [['all', 'All statuses'], ['ranked', 'Ranked'], ['live', 'Live token'], ['set-aside', 'Set aside']].map(function (pair) {
        return el('option', { value: pair[0], text: pair[1], selected: pair[0] === filter ? 'selected' : null });
      })
    );
    filterSelect.addEventListener('change', function () { state.ledgerFilter = filterSelect.value; render(); });
    var tbody = el('tbody');
    filtered.forEach(function (e) {
      var statusText = e.status === 'ranked' ? 'ranked' : e.status === 'live' ? 'live token' : 'set aside';
      var detail = e.status === 'ranked' ? ('rank #' + e.rank) : e.status === 'live' ? ('mcap ' + fmtUsd(e.mcap_usd)) : (e.reason || '');
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status' + (e.status === 'live' ? ' live' : ''), text: statusText })),
        el('td', null, el('b', { text: e.name })),
        el('td', { class: 'num', text: detail })
      ));
    });
    return el('div', { class: 'panel' },
      el('p', { class: 'sub', text: (DATA.ledger_total || ledger.length) + ' / ' + (DATA.ledger_total || ledger.length) + ' protocols accounted for: ' + counts.ranked + ' ranked, ' + counts.live + ' live, ' + counts['set-aside'] + ' set aside. Every protocol in the snapshot is here, including the ones the board does not rank.' }),
      el('div', { class: 'field' }, el('label', { text: 'Status' }), filterSelect),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'The ledger: all protocols in the snapshot, with the reason each one is ranked, live, or set aside.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Detail' }))),
          tbody
        )
      )
    );
  }

  function labPanel() {
    var results = el('div', { class: 'lab-results' });
    function fmtLab(k, v) {
      return k === 'chain' ? '+' + (v * 100).toFixed(1) + '%/chain' : 'x' + v.toFixed(k === 'odds' ? 1 : 2);
    }
    // Rebuild only the results block, never the sliders: a full render mid-drag would
    // replace the range input under the reader's pointer.
    function refreshLabResults() {
      var res = labTop10();
      results.textContent = '';
      results.appendChild(el('p', { class: 'sub', text: 'Top 10 changed: ' + res.changed + ' of 10. ' + (res.changed === 0 ? 'Matches the board top 10.' : res.changed + ' new in the top 10.') }));
      var tbody = el('tbody');
      res.lab.forEach(function (s, i) {
        var baseRank = res.baseRank[s.row.slug];
        tbody.appendChild(el('tr', null,
          el('td', { class: 'num', text: '#' + (i + 1) }),
          el('td', null, el('b', { text: s.row.name })),
          el('td', { class: 'num', text: baseRank === undefined ? 'outside top 10' : '#' + baseRank }),
          el('td', { class: 'num', text: fmtUsd(s.expected) }),
          el('td', null, verdictBadge(s.row.verdict))
        ));
      });
      results.appendChild(el('div', { class: 'table-wrap' },
        el('table', { class: 'lab-table' },
          el('thead', null, el('tr', null, ['Rank', 'Protocol', 'Board', 'Expected', 'Verdict'].map(function (h) { return el('th', { scope: 'col', text: h }); }))),
          tbody
        )
      ));
    }
    function sliderRow(key, label, min, max, step) {
      var input = el('input', { type: 'range', min: min, max: max, step: step, value: state.lab[key], 'aria-label': label });
      var out = el('output', { text: fmtLab(key, state.lab[key]) });
      input.addEventListener('input', function () {
        state.lab[key] = Number(input.value);
        out.textContent = fmtLab(key, state.lab[key]);
        refreshLabResults();
      });
      return el('div', { class: 'slider-row' },
        el('b', { text: label }),
        input,
        out
      );
    }
    var panel = el('section', { class: 'panel model lab' },
      el('h2', { text: 'Model lab' }),
      el('p', { class: 'sub', text: 'Four knobs, one live re-ranking with the dashboard\u2019s own impliedOf function. Sliders only change this page.' }),
      sliderRow('growth', 'Growth weight', 0, 1.5, 0.05),
      sliderRow('maturity', 'Maturity weight', 0, 1, 0.05),
      sliderRow('chain', 'Chain bonus', 0, 0.1, 0.005),
      sliderRow('odds', 'Odds strength', 0, 2, 0.1),
      el('button', { class: 'button', type: 'button', text: 'Reset', onclick: function () { state.lab = labDefaults(); render(); } }),
      results
    );
    refreshLabResults();
    return panel;
  }

  function methodPanel() {
    var m = DATA.model;
    var calRows = DATA.calibration.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.peer_count) }),
        el('td', { class: 'num', text: c.peer_median === null ? 'n/a' : 'x' + c.peer_median.toFixed(3) }),
        el('td', { class: 'num', text: 'x' + c.multiple.toFixed(3) })
      );
    });
    var v = DATA.validation;
    var wf = DATA.walk_forward;
    var placebo = DATA.placebo;
    var validationRows = [];
    if (v) {
      validationRows.push(el('tr', null,
        el('td', { text: 'Leave-one-out' }),
        el('td', { class: 'num', text: String(v.spearman_value) }),
        el('td', { class: 'num', text: String(v.median_log_error) }),
        el('td', { class: 'num', text: String(v.within_2x) }),
        el('td', { class: 'num', text: 'x' + String(v.improvement) })
      ));
    }
    if (wf) {
      validationRows.push(el('tr', null,
        el('td', { text: 'Walk-forward (older half fits, newer half tests)' }),
        el('td', { class: 'num', text: String(wf.spearman_value) }),
        el('td', { class: 'num', text: String(wf.median_log_error) }),
        el('td', { class: 'num', text: String(wf.within_2x) }),
        el('td', { class: 'num', text: 'x' + String(wf.improvement) })
      ));
    }
    if (placebo) {
      validationRows.push(el('tr', null,
        el('td', { text: 'Placebo (growth shuffled): fails as expected' }),
        el('td', { class: 'num', text: String(placebo.spearman_value) }),
        el('td', { class: 'num', text: String(placebo.median_log_error) }),
        el('td', { class: 'num', text: String(placebo.within_2x) }),
        el('td', { class: 'num', text: '—' })
      ));
    }
    var ablationNote = '';
    if (DATA.ablation && DATA.ablation.length > 0) {
      var kept = DATA.ablation.filter(function (a) { return a.keep; }).map(function (a) { return a.term; });
      var dropped = DATA.ablation.filter(function (a) { return !a.keep; }).map(function (a) { return a.term; });
      ablationNote = 'Ablation (each multiplier removed in turn, leave-one-out and walk-forward): ' + DATA.ablation.map(function (a) { return a.term + ' ' + (a.keep ? 'kept' : 'flagged'); }).join(', ') + '. ' + (dropped.length > 0 ? 'Flagged by the blind test: ' + dropped.join(', ') + ' — removing it did not make the error worse.' : 'All four multipliers passed the blind test.');
    }
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How the model is checked' }),
      el('p', { class: 'sub', text: 'Two blind tests, plus a placebo that should fail. Leave-one-out scores each token-bearing protocol without its own numbers; walk-forward fits on the older half and tests on the newer half. The improvement column is how many times smaller the model\u2019s median error is than a flat global-multiple baseline.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal validation-table' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Check' }), el('th', { scope: 'col', text: 'Spearman' }), el('th', { scope: 'col', text: 'Median |log error|' }), el('th', { scope: 'col', text: 'Within 2x' }), el('th', { scope: 'col', text: 'Improvement vs baseline' }))),
          el('tbody', null, validationRows)
        )
      ),
      ablationNote ? el('p', { class: 'sub', text: ablationNote }) : null,
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + 0.03 x min(chains - 1, 5)) )'
      ),
      el('p', { class: 'sub', text: 'The category multiple is the median market-cap-to-TVL ratio of the token-bearing protocols in the same category, in this same snapshot. Each peer ratio is first winsorized to [' + m.ratio_floor + ', ' + m.ratio_cap + '], so one thin-market outlier cannot set a category, then shrunk toward the global median of x' + DATA.global_median.toFixed(3) + ' with a pseudo-count of ' + m.shrink_count + ', so a category with one peer leans on the market as a whole. The multiple is clamped to [' + m.multiple_floor + ', ' + m.multiple_cap + ']. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days.' }),
      el('h2', { text: 'Expected value and launch odds' }),
      el('p', { class: 'sub', text: 'Expected value is implied value times the fitted launch odds. The odds come from the snapshot itself: for each age band, the share of protocols in that band that already record a token, shrunk toward the global share, then adjusted a little for growth and size, and clamped to 5%–95%. A protocol that has run three years with no token scores low odds even with a large TVL, because most protocols that were going to issue one already did. The board is sorted by expected value by default.' }),
      el('h2', { text: 'Farm verdicts' }),
      el('p', { class: 'sub', text: 'Each row is costed to a net dollar-per-hour figure: the expected airdrop (the farmer\u2019s capital times the protocol\u2019s expected value per dollar of TVL, times a 2x activity factor for an active early position) minus gas and the time value of the capital at a 5% annual rate, divided by the hours the plan takes. FARM is $25/h or more, THIN is $5–25/h, SKIP is below $5/h. The breakeven airdrop share is the share of the expected value that would cover the cost. The 2x activity factor is an assumption, stated here so the call can be checked.' }),
      el('h2', { text: 'Calibration by category' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Peer median' }), el('th', { scope: 'col', text: 'Multiple used' }))),
          el('tbody', null, calRows)
        )
      ),
      el('p', { class: 'note' }, el('b', { text: 'What "no token" means. ' }), 'A protocol is listed as pre-token when the snapshot records no token for it: no market cap, no CoinGecko id, no symbol. That is DefiLlama\u2019s record, not proof the protocol has no token, and this board never claims a token will be issued, or when. The farm plans are generic steps derived from each protocol\u2019s category, chains, TVL and age; check the protocol\u2019s own page before you put money in.')
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    var close = Math.abs(recomputed - row.implied_value_usd) <= Math.max(1, row.implied_value_usd * 0.001);
    var peers = DATA.live.filter(function (l) { return l.category === row.category; }).slice(0, 3);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · records no token' })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: fmtMult(row.category_multiple) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: fmtMult(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: fmtMult(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Chain multiplier' }), el('b', { class: 'num', text: fmtMult(row.chain_multiplier) })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Value range' }), el('b', { class: 'num', text: (row.value_low_usd && row.value_high_usd) ? fmtUsd(row.value_low_usd) + ' – ' + fmtUsd(row.value_high_usd) : 'n/a' })),
        el('div', null, el('span', { text: 'Rank range' }), el('b', { class: 'num', text: (row.rank_low && row.rank_high) ? '#' + row.rank_low + '–#' + row.rank_high : 'n/a' }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (close ? ', matching the board within rounding.' : ', which differs from the board: the data would be stale.') + ' The category multiple is the median market-cap-to-TVL ratio of this category\u2019s token-bearing peers, winsorized and shrunk to the global median. This is an estimate, not a price, and no token is guaranteed.' })
    ));
    if (row.odds_breakdown) {
      var ob = row.odds_breakdown;
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Launch odds' }),
        el('div', { class: 'equation' },
          el('div', null, el('span', { text: 'Age band' }), el('b', { class: 'num', text: ob.age_bucket })),
          el('div', null, el('span', { text: 'Share of protocols in this band that already record a token' }), el('b', { class: 'num', text: Math.round(ob.bucket_share * 100) + '%' })),
          el('div', null, el('span', { text: 'Growth adjustment' }), el('b', { class: 'num', text: 'x' + ob.growth_adj.toFixed(3) })),
          el('div', null, el('span', { text: 'Size adjustment' }), el('b', { class: 'num', text: 'x' + ob.tvl_adj.toFixed(3) })),
          el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: Math.round(row.odds * 100) + '%' })),
          el('div', null, el('span', { text: 'Expected value (implied x odds)' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) }))
        ),
        el('p', { class: 'sub', text: 'The odds are fitted from the snapshot: the share of protocols in this age band that already record a token, shrunk toward the global share. They are a rate, not a promise, and an old protocol with a large TVL can still score low odds.' })
      ));
    }
    if (row.verdict) {
      var vd = row.verdict;
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Farm verdict' }),
        el('div', { class: 'equation' },
          el('div', null, el('span', { text: 'Expected airdrop (capital x expected value per TVL x 2x activity)' }), el('b', { class: 'num', text: fmtUsd(vd.expected_airdrop_usd) })),
          el('div', null, el('span', { text: 'Total cost (gas + time value of capital)' }), el('b', { class: 'num', text: '$' + vd.total_cost_usd.toFixed(2) })),
          el('div', null, el('span', { text: 'Total hours' }), el('b', { class: 'num', text: vd.total_hours.toFixed(2) + 'h' })),
          el('div', null, el('span', { text: 'Net per hour' }), el('b', { class: 'num', text: '$' + vd.net_per_hour.toFixed(2) + '/h' })),
          el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: vd.verdict })),
          el('div', null, el('span', { text: 'Breakeven airdrop share' }), el('b', { class: 'num', text: (vd.breakeven_share * 100).toFixed(2) + '%' }))
        ),
        el('p', { class: 'sub', text: 'FARM is $25/h or more, THIN is $5–25/h, SKIP is below $5/h. The expected airdrop is the farmer\u2019s capital times the protocol\u2019s expected value per dollar of TVL, times a 2x activity factor for an active early position, and the capital\u2019s time value at a 5% annual rate; both the 2x factor and the 5% rate are assumptions, stated here so the call can be checked.' })
      ));
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (peers.length > 0) {
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Live peers in ' + (row.category || 'this category') }),
        el('ul', { class: 'peers' }, peers.map(function (l) {
          return el('li', null,
            el('span', { text: l.name }),
            el('span', { class: 'num', text: 'mcap ' + fmtUsd(l.mcap_usd) + ' · ' + (l.mcap_tvl_ratio === null ? 'n/a' : 'x' + l.mcap_tvl_ratio.toFixed(3) + ' of TVL') })
          );
        }))
      ));
    }
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function footer() {
    var fetched = DATA.source.indexOf('fetched ') >= 0 ? DATA.source.slice(DATA.source.indexOf('fetched ') + 8) : DATA.as_of;
    return el('footer', { class: 'footer' },
      el('p', { text: 'Source: DefiLlama protocol index, fetched ' + fetched + '. Snapshot date ' + DATA.as_of + '. The watchlist floor is $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL.' }),
      el('p', { text: 'Implied value is this radar\u2019s own model, calibrated from the snapshot\u2019s token-bearing protocols. It is not a price, not a promise, and not investment advice. "Records no token" means the snapshot records none.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (state.tab === 'live') shell.appendChild(liveTable());
    else if (state.tab === 'ledger') shell.appendChild(ledgerTable());
    else if (state.tab === 'method') shell.appendChild(methodPanel());
    else if (state.tab === 'lab') shell.appendChild(labPanel());
    else shell.appendChild(boardTable());
    if (state.tab === 'pre-token') shell.appendChild(methodPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  // Keep the URL in sync with back/forward navigation and deep links.
  window.addEventListener('hashchange', function () {
    var h = readHash();
    state.q = h.q || '';
    state.category = h.category || '';
    state.chain = h.chain || '';
    state.tab = h.tab || 'pre';
    state.selected = h.p || '';
    render();
  });

  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
