# Front Desk to Work List

An app that shows its work. Paste a campground's arrivals, departures and front-desk notes for one day and it builds the staff work list. A "How it works" diagram lights up each step as the server reports it, with real timings, and a Replay button plays a saved run back at a speed you can follow.

Live: https://front-desk-work-list.vercel.app

## The steps of one run

| Step | Layer | What it does |
|---|---|---|
| Send notes | Page | Posts the notes to the server |
| Receive | Server | Checks there is something to work on |
| Save notes | Database | Stores the raw notes (Postgres on Neon's free tier) |
| Read notes | Server | Parses arrivals, departures and notes |
| Check weather | Outside service | Open-Meteo forecast for Jonesville, NC; rain after noon moves outdoor fixes to the morning |
| Build list | Server | Turnovers (TIGHT under 2 hours, CONFLICT if overlapping), payments due, fixes, questions |
| Save run | Database | Stores every event so the run can be replayed |
| Show list | Page | Renders the list |

The server streams one event per step start and finish (newline-delimited JSON). Timings are never padded; replay slows playback instead.

## Failures

- **Weather down or slow** (2.5 s timeout, or tick "Break the weather call"): the step turns amber, the run continues without reordering, and a question tells staff to check outside.
- **Notes it can't read** ("Broken notes" sample): Read notes turns red, the run stops, and the failed run is still saved so it can be replayed.
- **Unreadable lines**: listed under Questions instead of being guessed at.
- **Database hiccup on the first save**: retried once.

## Honest notes

- Built with an AI coding agent on Vercel + Neon, not on Replit (no paid Replit plan).
- The parser is plain JavaScript, not an AI model, so every line on the list traces back to the notes.
- The samples use made-up guests and amounts. No real reservation data is in this public demo.
