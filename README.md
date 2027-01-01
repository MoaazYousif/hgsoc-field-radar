# High-Grade Serous Ovarian Cancer (HGSOC) Field Radar
Native Windows desktop app (Electron) for tracking ovarian cancer /
high-grade serous ovarian cancer (HGSOC) research across 12 domains:
biology & origins, genes & pathways, biomarkers & early detection,
AI & computational oncology, precision oncology & treatments, trials &
guidelines, diagnostics/imaging/surgery, prevention & screening,
omics & new methods, datasets & tools, conferences & consensus, and
new terminology & emerging branches. English interface with
English technical terms, expert tiering (Landmark / Important / Watch /
Background), a transparent Signal Score, red-flag warnings, and a
field-direction / hotspots charts tab, a Period Trends tab comparing
domain share over the last 1 / 3 / 5 years (publication activity, not
importance), and a Scientific Impact layer (OpenAlex citations per
year since publication, kept separate from the Signal Score).
Since v2.1.3 every section carries a short plain-language
"How to read this" note explaining what its numbers mean, what
conclusion they do and do not support, and the key caveats
(tracked sample vs whole field, publication activity vs scientific
importance, citation lag, overlapping domain shares, tier
thresholds, penalties/caps, and trial last-updated dates). v2.1.4 adds a professional interface polish: refined dark palette, clearer hierarchy, stat cards, tab/filter/card/table styling, focus and hover states, and responsive layout.



- [Europe PMC](https://europepmc.org/) REST API — literature.
- [ClinicalTrials.gov](https://clinicaltrials.gov/) API v2 — trials.
- [OpenAlex](https://openalex.org/) API — citation counts by DOI
  (Scientific Impact = citations / years since publication).

Every item is dated and linked to its original source. Coverage is
best-effort across these named sources, not a guarantee of literally
every publication worldwide. The Signal Score is a transparent triage
aid, not a final quality judgement — read the original abstract before
any research decision. Since v2.1.1 scoring is context-aware: terms
mentioned only as absent or future work (e.g. "benign diseases were not
included", "prospective external validation is mandatory") earn no
points; healthy-controls-only comparisons, internal-validation-only and
retrospective designs, very small samples, perfect metrics on small
samples, proof-of-concept/preclinical work, and reviews/opinions/case
reports/qualitative studies are penalised or capped, with every penalty
and cap shown in the item breakdown. Translation badges (FDA/approval/
guideline/Phase III) describe the item itself, never mere mentions
inside a review. Regression tests: `node --test test/scoring.test.js`. When a new
version is available the app shows a prominent in-app banner (current
vs new version), again when the update has downloaded and is ready to
install, plus a native Windows notification on download; dismissing the
banner for a version stops it reappearing for that version/state, while
the update bar and install-on-quit remain.


- The app runs a local server bound only to `127.0.0.1` (ephemeral port)
  inside its own window; no browser tab, no Console.
- Outbound app-data traffic is allowlisted to Europe PMC
  (`www.ebi.ac.uk`), ClinicalTrials.gov (`clinicaltrials.gov`) and
  OpenAlex (`api.openalex.org`, citation counts only).
  The one added exception is the auto-updater checking this repo's
  GitHub Releases.
- Saved/read state and the data cache stay on your machine under
  `%LOCALAPPDATA%\HGSOCFieldRadar`. No telemetry, no credentials,
  no autostart.


Download `HGSOC-Field-Radar-Setup-<version>.exe` from
[Releases](https://github.com/MoaazYousif/hgsoc-field-radar/releases)
and run it (per-user install, no admin rights needed; desktop and
Start-menu shortcuts are created).

The installer is **unsigned**, so Windows SmartScreen may warn on first
run: choose **More info → Run anyway** only after verifying the file
(SHA-256 from the release / accompanying README, and a Microsoft
Defender scan).


The installed app checks this repo's GitHub Releases shortly after
installs on quit. New versions become available when a new release is
published here.

## Run / build from source

```bash
npm install
npm start          # Electron window
npm run start:server   # server only (browser UI on 127.0.0.1:8734)
npm run build:win  # NSIS installer into dist/
```

Env: `HGSOC_RADAR_DATA=<dir>`, `HGSOC_RADAR_NO_OPEN=1`,
`HGSOC_RADAR_OFFLINE=1` (seed fallback test).

## License

Copyright (C) 2026 Moaaz Yousif.

Licensed under the GNU General Public License v3.0 (GPL-3.0-only). See [LICENSE](LICENSE) for the full text.