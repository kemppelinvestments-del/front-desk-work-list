// Tiny Postgres-over-HTTPS client for Neon (no npm packages needed).
export async function sql(query, params = []) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL not set');
  const host = new URL(url).hostname;
  const r = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': url, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, params }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error('database said ' + r.status + ': ' + t.slice(0, 160));
  return JSON.parse(t).rows;
}
// Deterministic parser: front-desk notes -> daily work list. Rules come from my
// campground-daily-work-list skill. No AI model: every line can be traced to the notes.
const UNIT = /^(site|cabin|lot)\s*#?\s*(\d+)/i;
export function shortName(n) {
  n = (n || '').trim(); if (!n) return 'name not given';
  const parts = n.split(/\s+/);
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  return parts.slice(0, -1).join(' ') + ' ' + last[0].toUpperCase() + '.';
}
export function parseTime(s) {
  const m = s.match(/(~|\baround|\babout|\bmaybe|\bapprox\.?)?\s*\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\b/i);
  if (!m) return null;
  let h = +m[2], min = +(m[3] || 0);
  if (h > 12 || min > 59) return null;
  let ap = m[4] ? m[4][0].toLowerCase() : null;
  const guess = !!m[1] || !m[4];
  if (!ap) ap = (h >= 7 && h <= 11) ? 'a' : 'p';
  let h24 = h % 12 + (ap === 'p' ? 12 : 0);
  return { mins: h24 * 60 + min, label: (guess ? '~' : '') + (h % 12 || 12) + ':' + String(min).padStart(2, '0') + ' ' + (ap === 'p' ? 'PM' : 'AM'), guess };
}
export function parseNotes(text) {
  const out = { title: '', arrivals: [], departures: [], notes: [], skipped: [] };
  let sec = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    if (!line) continue;
    if (/^arriv/i.test(line)) { sec = 'arrivals'; continue; }
    if (/^depart/i.test(line)) { sec = 'departures'; continue; }
    const nm = line.match(/^notes?\s*:?\s*(.*)$/i);
    if (nm) { sec = 'notes'; if (nm[1]) out.notes.push(...nm[1].split(/(?<=\.)\s+/).filter(Boolean)); continue; }
    if (!sec && !out.title) { out.title = line; continue; }
    if (sec === 'notes') { out.notes.push(...line.split(/(?<=\.)\s+/).filter(Boolean)); continue; }
    if (sec === 'arrivals' || sec === 'departures') {
      const fields = line.split(',').map(s => s.trim());
      const u = fields[0].match(UNIT);
      if (!u) { out.skipped.push(line); continue; }
      const unit = u[1][0].toUpperCase() + u[1].slice(1).toLowerCase() + ' ' + u[2];
      const rest = fields.slice(2).join(', ');
      const time = parseTime(rest);
      const money = rest.match(/\$\s?(\d+(?:\.\d\d)?)/);
      const paid = /\bpaid\b/i.test(rest) && !/unpaid/i.test(rest);
      const TIME_RE = /(~|\baround|\babout|\bmaybe|\bapprox\.?)?\s*\b\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?\b/i;
      let usedTime = false;
      const bits = [];
      for (const f of fields.slice(2)) {
        let g = f;
        if (!usedTime && parseTime(f)) { g = f.replace(TIME_RE, ''); usedTime = true; }
        for (const piece of g.split(/[.,;]\s*/)) { const t = piece.trim(); if (t) bits.push(t); }
      }
      const owedFor = (rest.match(/\$\s?\d+(?:\.\d\d)?\s+([a-z ]+?)\s+(unpaid|due|owed)/i) || [])[1] || '';
      const extras = bits.filter(t => !/^paid$/i.test(t) && !/balance due|\$\s?\d|^\d+(ft)?$/i.test(t)).join('; ');
      out[sec].push({ unit, name: shortName(fields[1]), time, owed: money && !paid ? +money[1] : 0, owedFor, paid, extras, raw: line });
    } else out.skipped.push(line);
  }
  return out;
}
export const OUTDOOR = /(fire ring|sewer|picnic|gravel|tree|grill|hookup|pedestal|fence|gate|mow|leak|water line)/i;
export function buildList(p, weather) {
  const byTime = (a, b) => (a.time ? a.time.mins : 9999) - (b.time ? b.time.mins : 9999);
  const turnovers = [];
  const questions = [];
  for (const a of p.arrivals) {
    const d = p.departures.find(x => x.unit === a.unit);
    if (!d) continue;
    let flag = '', win = 'window unknown (time missing)';
    if (a.time && d.time) {
      const w = a.time.mins - d.time.mins;
      win = w <= 0 ? 'no window' : `${Math.floor(w / 60)}h ${w % 60}m window`;
      flag = w <= 0 ? 'CONFLICT' : w < 120 ? 'TIGHT' : '';
      if (a.time.guess || d.time.guess) win += ' (unconfirmed)';
    }
    turnovers.push({ unit: a.unit, out: `${d.name} out ${d.time ? d.time.label : 'time not given'}`, check: d.extras || '', in: `${a.name} in ${a.time ? a.time.label : 'time not given'}`, win, flag });
  }
  const tu = new Set(turnovers.map(t => t.unit));
  const deps = p.departures.filter(d => !tu.has(d.unit)).sort(byTime);
  const arrs = [...p.arrivals].sort(byTime);
  const payments = [...p.arrivals.map(x => ({ ...x, when: 'at check-in' })), ...p.departures.map(x => ({ ...x, when: 'at check-out' }))].filter(x => x.owed).map(x => ({ unit: x.unit, name: x.name, amount: x.owed, what: x.owedFor || 'balance', when: x.when }));
  const maint = p.notes.map(n => {
    const s = n.match(/(site|cabin)\s*(\d+)|\bat (\d+)/i);
    const outdoor = OUTDOOR.test(n);
    return { note: n.replace(/\.$/, ''), unit: s ? (s[1] ? s[1][0].toUpperCase() + s[1].slice(1).toLowerCase() + ' ' + s[2] : 'Site ' + s[3]) : 'no site given', outdoor, when: outdoor && weather && weather.rainAfternoon ? 'do before noon (rain likely this afternoon)' : '' };
  });
  for (const x of [...p.arrivals, ...p.departures]) if (x.time && x.time.guess) questions.push(`${x.unit}: ${x.name}'s time ${x.time.label} is a guess. Confirm it.`);
  for (const x of [...p.arrivals, ...p.departures]) if (!x.time) questions.push(`${x.unit}: no time given for ${x.name}.`);
  for (const t of turnovers) if (t.flag === 'CONFLICT') questions.push(`${t.unit}: arriving guest is due before the departing guest leaves.`);
  for (const s of p.skipped) questions.push(`Couldn't read this line: "${s}"`);
  return { title: p.title || 'Today', counts: { arrivals: p.arrivals.length, departures: p.departures.length, turnovers: turnovers.length }, turnovers, departures: deps, arrivals: arrs, payments, maint, questions };
}
