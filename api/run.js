import { sql, parseNotes, buildList } from './_lib.js';

// One run = these steps. Each one sends a real event to the page when it starts and ends.
export const config = { maxDuration: 30 };

async function getWeather(broken) {
  const host = broken ? 'https://weather.invalid' : 'https://api.open-meteo.com';
  const url = `${host}/v1/forecast?latitude=36.2393&longitude=-80.8448&hourly=precipitation_probability&forecast_days=1&timezone=America%2FNew_York`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2500);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('weather service said ' + r.status);
    const j = await r.json();
    const p = j.hourly.precipitation_probability;
    const aft = Math.max(...p.slice(12, 19));
    return { rainAfternoon: aft >= 50, aft };
  } finally { clearTimeout(timer); }
}

export default async function handler(req, res) {
  if (req.method === 'GET') { return replay(req, res); }
  if (req.method !== 'POST') { res.status(405).json({ error: 'GET or POST only' }); return; }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const text = String(body.notes || '').slice(0, 8000);
  const breakWeather = !!body.breakWeather;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const events = [];
  const t0 = Date.now();
  const send = (e) => { e.t = Date.now() - t0; events.push(e); res.write(JSON.stringify(e) + '\n'); };
  async function step(id, layer, fn) {
    send({ type: 'start', step: id, layer });
    const s = Date.now();
    try {
      const r = await fn();
      send({ type: 'done', step: id, layer, ms: Date.now() - s, detail: r.detail, status: r.status || 'ok' });
      return r;
    } catch (err) {
      send({ type: 'done', step: id, layer, ms: Date.now() - s, detail: String(err.message || err).slice(0, 160), status: 'failed' });
      throw err;
    }
  }
  let runId = null, noteId = null, parsed, weather = null, list, status = 'ok';
  try {
    await step('receive', 'server', async () => {
      if (!text.trim()) throw new Error('No notes were sent, so there is nothing to do');
      return { detail: `Received ${text.length} characters, ${text.split(/\n/).filter(l => l.trim()).length} lines` };
    });
    await step('save_note', 'database', async () => {
      let rows;
      try { rows = await sql('INSERT INTO showwork.notes(body) VALUES ($1) RETURNING id', [text]); }
      catch (e) { rows = await sql('INSERT INTO showwork.notes(body) VALUES ($1) RETURNING id', [text]); }
      noteId = rows[0].id;
      return { detail: `Saved the raw notes as note #${noteId}` };
    });
    parsed = (await step('parse', 'server', async () => {
      const p = parseNotes(text);
      if (!p.arrivals.length && !p.departures.length && !p.notes.length) throw new Error('Found no arrivals, departures or notes. Expected headings like "Arrivals" and "Departures"');
      return { p, detail: `Read ${p.arrivals.length} arrivals, ${p.departures.length} departures, ${p.notes.length} notes` + (p.skipped.length ? `; couldn't read ${p.skipped.length} line(s)` : ''), status: p.skipped.length ? 'warning' : 'ok' };
    })).p;
    await step('weather', 'outside', async () => {
      try {
        weather = await getWeather(breakWeather);
        return { detail: `Open-Meteo: ${weather.aft}% max rain chance 12-6 PM in Jonesville` + (weather.rainAfternoon ? ', so outdoor fixes go before noon' : ', so no reordering') };
      } catch (e) {
        weather = null;
        return { status: 'recovered', detail: `Weather didn't answer (${e.name === 'AbortError' ? 'no reply in 2.5 s' : 'request failed'}). Kept going without it: outdoor fixes not reordered, flagged in Questions` };
      }
    });
    list = (await step('build', 'server', async () => {
      const l = buildList(parsed, weather);
      if (!weather) l.questions.push('Weather check failed: look outside before scheduling outdoor fixes.');
      const owed = l.payments.reduce((a, b) => a + b.amount, 0);
      return { l, detail: `${l.counts.turnovers} turnovers, ${l.payments.length} payments due ($${owed}), ${l.maint.length} fixes, ${l.questions.length} questions` };
    })).l;
  } catch (e) { status = 'failed'; }
  const total = Date.now() - t0;
  try {
    await step('save_run', 'database', async () => {
      const rows = await sql('INSERT INTO showwork.runs(note_id,status,total_ms,events,work_list) VALUES ($1,$2,$3,$4,$5) RETURNING id', [noteId, status, total, JSON.stringify(events), list ? JSON.stringify(list) : null]);
      runId = rows[0].id;
      return { detail: `Saved run #${runId} so it can be replayed` };
    });
    await sql('UPDATE showwork.runs SET events=$2 WHERE id=$1', [runId, JSON.stringify(events)]);
  } catch (e) { /* the failure event was already sent */ }
  send({ type: 'end', status, runId, list: list || null });
  res.end();
}

// GET /api/run?id=N returns a saved run (or the latest) so the page can replay it.
async function replay(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const id = parseInt(req.query.id || '0', 10);
    const rows = id
      ? await sql('SELECT id, to_char(created_at AT TIME ZONE 'America/New_York','Mon DD, HH12:MI AM') || ' ET' AS created_et, status, total_ms, events, work_list FROM showwork.runs WHERE id=$1', [id])
      : await sql('SELECT id, to_char(created_at AT TIME ZONE 'America/New_York','Mon DD, HH12:MI AM') || ' ET' AS created_et, status, total_ms, events, work_list FROM showwork.runs ORDER BY id DESC LIMIT 1');
    const recent = await sql("SELECT id, created_at, status, total_ms FROM showwork.runs ORDER BY id DESC LIMIT 8");
    res.status(200).json({ run: rows[0] || null, recent });
  } catch (e) { res.status(500).json({ error: String(e.message).slice(0, 200) }); }
}
