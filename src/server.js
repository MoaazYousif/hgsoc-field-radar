'use strict';
/*
 * High-Grade Serous Ovarian Cancer (HGSOC) Field Radar — standalone local desktop app.
 * Security posture: binds ONLY to 127.0.0.1; outbound HTTPS only to
 * Europe PMC (www.ebi.ac.uk), ClinicalTrials.gov and OpenAlex (api.openalex.org, citations only); no telemetry,
 * no credentials, no autostart/persistence beyond a local cache+state
 * folder under %LOCALAPPDATA%\HGSOCFieldRadar (Windows).
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');

const APP_NAME = 'High-Grade Serous Ovarian Cancer (HGSOC) Field Radar';
const VERSION = '2.1.0';
const HOST = '127.0.0.1'; // never bind externally
const PREFERRED_PORT = 8734;
const ALLOWED_HOSTS = new Set(['www.ebi.ac.uk', 'clinicaltrials.gov', 'api.openalex.org']);

const DATA_DIR = process.env.HGSOC_RADAR_DATA ||
  (process.platform === 'win32' && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'HGSOCFieldRadar')
    : path.join(os.homedir(), '.local', 'share', 'HGSOCFieldRadar'));
const CACHE_FILE = path.join(DATA_DIR, 'cache.json');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const PERIODS_CACHE_FILE = path.join(DATA_DIR, 'periods-cache.json');
const PERIODS_TTL_MS = 24 * 60 * 60 * 1000;

/* ---------------- 12 domains ---------------- */
const OV = 'TITLE_ABS:("ovarian cancer" OR "ovarian carcinoma" OR HGSOC OR HGSC OR "high-grade serous" OR "high grade serous")';
const LIT = '(SRC:MED OR SRC:PMC OR SRC:PPR)'; // literature + preprints only, no patents
const DOMAINS = [
  { id: 'biology', en: 'Biology & Origins', q: `${OV} AND TITLE_ABS:(STIC OR "fallopian tube" OR precursor OR "tumour microenvironment" OR "tumor microenvironment" OR metastasis OR evolution OR ascites)` },
  { id: 'genes', en: 'Genes & Pathways', q: `${OV} AND TITLE_ABS:(gene OR mutation OR variant OR pathway OR "homologous recombination" OR BRCA OR TP53 OR CCNE1 OR "molecular subtype")` },
  { id: 'biomarkers', en: 'Biomarkers & Early Detection', q: `${OV} AND TITLE_ABS:(biomarker OR "early detection" OR "liquid biopsy" OR cfDNA OR cfRNA OR miRNA OR "extracellular vesicle" OR methylation OR fragmentomics OR CA125 OR HE4)` },
  { id: 'ai', en: 'AI & Computational Oncology', q: `${OV} AND TITLE_ABS:("artificial intelligence" OR "machine learning" OR "deep learning" OR "foundation model" OR radiomics OR pathomics OR "neural network")` },
  { id: 'precision', en: 'Precision Oncology & Treatments', q: `${OV} AND TITLE_ABS:("PARP inhibitor" OR olaparib OR niraparib OR "antibody-drug conjugate" OR immunotherapy OR "targeted therapy" OR resistance OR "precision oncology")` },
  { id: 'trials', en: 'Trials & Guidelines', q: `${OV} AND TITLE_ABS:("phase III" OR "phase 3" OR "randomized" OR guideline OR consensus OR "overall survival")` },
  { id: 'diagnostics', en: 'Diagnostics, Imaging & Surgery', q: `${OV} AND TITLE_ABS:(diagnosis OR imaging OR ultrasound OR MRI OR pathology OR surgery OR cytoreduction OR "adnexal mass")` },
  { id: 'prevention', en: 'Prevention & Screening', q: `${OV} AND TITLE_ABS:(screening OR prevention OR "risk-reducing" OR salpingectomy OR epidemiology OR "genetic testing" OR "germline")` },
  { id: 'omics', en: 'Omics & New Methods', q: `${OV} AND TITLE_ABS:("single-cell" OR "single cell" OR spatial OR "multi-omics" OR multiomics OR organoid OR proteomics OR transcriptomics)` },
  { id: 'datasets', en: 'Datasets & Tools', q: `${OV} AND TITLE_ABS:(dataset OR cohort OR biobank OR database OR "data resource" OR software OR tool OR atlas)` },
  { id: 'conferences', en: 'Conferences & Consensus', q: `${OV} AND TITLE_ABS:(ESMO OR ESGO OR ASCO OR consensus OR "expert panel" OR review)` },
  { id: 'terms', en: 'New Terms & Emerging Branches', q: `${OV} AND TITLE_ABS:("emerging" OR novel OR "first-in" OR "new approach" OR paradigm)` },
];
const DOMAIN_BY_ID = Object.fromEntries(DOMAINS.map(d => [d.id, d]));

/* Keyword classifier (title+abstract) — an item can carry several domains. */
const DOMAIN_KEYWORDS = {
  biology: ['stic', 'fallopian tube', 'precursor', 'microenvironment', 'metasta', 'ascites', 'evolution', 'origin'],
  genes: ['gene', 'mutation', 'variant', 'pathway', 'brca', 'tp53', 'ccne1', 'homologous recombination', 'amplification', 'genomic'],
  biomarkers: ['biomarker', 'early detection', 'liquid biopsy', 'cfdna', 'cfrna', 'mirna', 'extracellular vesicle', 'exosome', 'methylation', 'fragmentomic', 'ca125', 'ca-125', 'he4', 'screening test', 'diagnostic model', 'mrd', 'minimal residual'],
  ai: ['artificial intelligence', 'machine learning', 'deep learning', 'neural network', 'foundation model', 'radiomics', 'pathomics', 'algorithm', 'classifier'],
  precision: ['parp', 'olaparib', 'niraparib', 'rucaparib', 'antibody-drug', 'adc', 'immunotherapy', 'targeted', 'resistance', 'precision', 'inhibitor', 'bevacizumab', 'mirvetuximab'],
  trials: ['phase iii', 'phase 3', 'phase ii', 'phase 2', 'randomized', 'randomised', 'trial', 'guideline', 'overall survival', 'progression-free'],
  diagnostics: ['imaging', 'ultrasound', 'mri', 'pathology', 'histopatholog', 'surgery', 'cytoreduction', 'adnexal', 'diagnosis', 'diagnostic'],
  prevention: ['screening', 'prevention', 'risk-reducing', 'salpingectomy', 'epidemiolog', 'germline', 'genetic testing', 'prophylactic'],
  omics: ['single-cell', 'single cell', 'spatial', 'multi-omics', 'multiomics', 'organoid', 'proteomic', 'transcriptomic', 'scrna', 'snrna'],
  datasets: ['dataset', 'cohort', 'biobank', 'database', 'atlas', 'software', 'resource', 'registry'],
  conferences: ['esmo', 'esgo', 'asco', 'consensus', 'expert panel', 'guideline'],
  terms: ['emerging', 'novel', 'first-in', 'paradigm', 'new approach'],
};

const GENES = ['BRCA1','BRCA2','TP53','CCNE1','CDK12','PKMYT1','RAD51C','RAD51D','BRIP1','PALB2','ATM','ATR','CHEK2','NF1','RB1','PTEN','PIK3CA','AKT1','KRAS','MYC','FOXL2','ARID1A','MSH3','MLH3','KCNK1','MUC1','FOLR1','HER2','ERBB2','CDK4','CDK6','WEE1','PLK1','AURKA','BCL2','MCL1','PARP1','HRD','STIC','Tu-stroma','CA125','HE4','WFDC2','MUC16'];
const DRUGS = ['olaparib','niraparib','rucaparib','talazoparib','bevacizumab','mirvetuximab','trastuzumab','pembrolizumab','nivolumab','durvalumab','atezolizumab','relacorilant','adavosertib','ceralasertib','AZD8421','datopotamab','sacituzumab','patritumab','luveltamab','rinatabart','upifitamab','letrozole','anastrozole','paclitaxel','carboplatin','gemcitabine','doxorubicin','topotecan'];
const METHODS = ['cfDNA','cfRNA','ctDNA','miRNA','extracellular vesicle','exosome','methylation','fragmentomics','single-cell','spatial transcriptomics','multi-omics','organoid','radiomics','pathomics','deep learning','machine learning','foundation model','liquid biopsy','proteomics','glycopeptide','tsRNA','lncRNA','CRISPR','digital twin','MRD'];
const TERMS = ['STIC','HRD','homologous recombination deficiency','synthetic lethality','antibody-drug conjugate','ADC','minimal residual disease','MRD','fragmentomics','pathomics','radiomics','foundation model','digital twin','spatial omics','liquid biopsy','adnexal mass triage','pre-diagnostic','early interception','PARP resistance','reversion mutation','CCNE1 amplification','genomic instability score','GIS'];

/* Verified seed/fallback items (real, from primary records checked 2026-12-26).
   Used only when live APIs are unreachable; always labelled as seed. */
const SEED_ITEMS = [
  {
    id: 'seed:tu-stroma-2026', source: 'seed', date: '2026-11-10',
    title: 'Blood-based RNA biomarker for the early detection of ovarian cancer (Tu-stroma)',
    journal: 'Nature Medicine', authors: 'Wilhelm J. et al.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/43009642/',
    abstract: 'Serum extracellular-vesicle Tu-stroma (tumour-associated lncRNA) measured in 506 individuals: normal adnexa, benign adnexal lesions (n=88), isolated STIC (n=43) and HGSC FIGO I-IV (n=232). AUC 0.99 for STIC vs controls and vs benign masses (CA125 0.59 and 0.31); HGSC vs benign AUC 0.98 (CA125 0.84). Prospective evaluation in consecutively enrolled real-world cohorts is required.',
    domains: ['biomarkers', 'biology', 'genes'], doi: '10.1038/s41591-026-04732-9',
  },
  {
    id: 'seed:cfrna-densenet-2026', source: 'seed', date: '2026-07-17',
    title: 'Ovarian Cancer Diagnosis and Chemoresistance Prediction Model Based on cfRNA Molecular Signature',
    journal: 'Advanced Science', authors: 'Guo Q. et al.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42467997/',
    abstract: 'DenseNet deep-learning model on plasma cfRNA features: ovarian cancer vs healthy controls AUC 0.9997 training / 0.9747 test; chemoresistance AUC 0.9442 / 0.8421. FLOT1, IFITM3, IFITM2 proposed as diagnostic cfRNA biomarkers. Healthy-control comparison; benign-mass and early-stage performance need independent validation.',
    domains: ['ai', 'biomarkers', 'precision'],
  },
  {
    id: 'seed:glycopeptide-ml-2026', source: 'seed', date: '2026-07-01',
    title: 'Enhancing the positive predictive value of early-stage ovarian cancer detection using a two-step machine learning framework',
    journal: 'Journal of Translational Medicine', authors: 'Mikami M. et al.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42387536/',
    abstract: 'Serum glycopeptide spectrum (1,712 enriched glycopeptides) + CA125/HE4/CA72-4, two-step LightGBM: prevalence-adjusted projected PPV 18.7%, NPV 99.99%; sensitivity 65% at predefined 99.5% specificity (553 EOC, 1,144 non-EOC). Internally validated; prospective external validation required.',
    domains: ['ai', 'biomarkers', 'diagnostics'],
  },
];

/* ---------------- classification, entities, scoring ---------------- */
function classify(text, fallbackDomain) {
  const t = text.toLowerCase();
  const hits = [];
  for (const [id, kws] of Object.entries(DOMAIN_KEYWORDS)) {
    let n = 0;
    for (const k of kws) if (t.includes(k)) n++;
    if (n > 0) hits.push([id, n]);
  }
  hits.sort((a, b) => b[1] - a[1]);
  const ids = hits.filter(h => h[1] >= 2).slice(0, 3).map(h => h[0]);
  if (fallbackDomain && !ids.includes(fallbackDomain) && ids.length < 3) ids.push(fallbackDomain);
  return ids.length ? ids.slice(0, 3) : [fallbackDomain || 'biology'];
}
function findEntities(text, dict, caseSensitive) {
  const hay = caseSensitive ? text : text.toLowerCase();
  const out = [];
  for (const e of dict) {
    const needle = caseSensitive ? e : e.toLowerCase();
    // word-ish boundary check for short tokens
    const idx = hay.indexOf(needle);
    if (idx === -1) continue;
    const before = idx === 0 ? ' ' : hay[idx - 1];
    const after = idx + needle.length >= hay.length ? ' ' : hay[idx + needle.length];
    if (/[A-Za-z0-9]/.test(before) || /[A-Za-z0-9]/.test(after)) continue;
    out.push(e);
  }
  return out;
}
function extractNumbers(abstract) {
  if (!abstract) return [];
  const out = [];
  const patterns = [
    /AUC[^0-9]{0,12}(0\.\d{2,4})/gi,
    /sensitivity[^0-9]{0,16}(\d{1,3}(?:\.\d+)?\s?%)/gi,
    /specificity[^0-9]{0,16}(\d{1,3}(?:\.\d+)?\s?%)/gi,
    /PPV[^0-9]{0,16}(\d{1,3}(?:\.\d+)?\s?%)/gi,
    /hazard ratio[^0-9]{0,10}(\d\.\d{2})/gi,
    /\bHR\s*[:=]?\s*(0\.\d{2}|1\.\d{2})/g,
    /median (?:overall |progression-free )?survival[^0-9]{0,20}(\d+(?:\.\d+)?\s?months)/gi,
    /\bn\s*=\s*([\d,]{2,})/g,
  ];
  const labels = ['AUC', 'Sensitivity', 'Specificity', 'PPV', 'Hazard ratio', 'HR', 'Median survival', 'n'];
  patterns.forEach((re, i) => {
    let m, count = 0;
    while ((m = re.exec(abstract)) !== null && count < 2) { out.push(`${labels[i]} ${m[1]}`); count++; }
  });
  return [...new Set(out)].slice(0, 6);
}

/* Transparent heuristic Signal Score (0-100), weighted to Moaaz's North Star:
   early HGSOC detection biomarkers + reproducibility/external validation. */
function scoreItem(item) {
  const text = `${item.title} ${item.abstract || ''}`;
  const t = text.toLowerCase();
  const parts = [];
  const add = (label, pts, max) => parts.push({ label, pts: Math.max(0, Math.min(pts, max)), max });
  let s = 0;
  // HGSOC specificity (20)
  let p = 0;
  if (/high-grade serous|high grade serous|hgsoc|hgsc/.test(t)) p = 20;
  else if (/serous/.test(t)) p = 14;
  else if (/ovarian/.test(t)) p = 9;
  add('HGSOC specificity', p, 20); s += p;
  // Early-detection / STIC relevance (20)
  p = 0;
  if (/stic|serous tubal intraepithelial/.test(t)) p = 20;
  else if (/early[- ]stage|early detection|stage i\b|figo i/.test(t)) p = 17;
  else if (/screening|pre-diagnostic|prediagnostic|early interception/.test(t)) p = 14;
  else if (/biomarker|liquid biopsy|cfdna|cfrna|mirna/.test(t)) p = 10;
  add('Early-detection relevance', p, 20); s += p;
  // Comparator quality (15): benign masses > healthy only
  p = 0;
  if (/benign/.test(t)) p = 15;
  else if (/healthy control|healthy women|healthy individuals/.test(t)) p = 5;
  else if (/control/.test(t)) p = 8;
  add('Comparator quality', p, 15); s += p;
  // Validation strength (20)
  p = 0;
  if (/prospective/.test(t) && /external|independent|multicenter|multi-center|multicentre/.test(t)) p = 20;
  else if (/external validation|independent cohort|independent validation|validated in/.test(t)) p = 16;
  else if (/prospective/.test(t)) p = 13;
  else if (/phase iii|phase 3|randomized|randomised/.test(t)) p = 15;
  else if (/validation cohort|test set|held-out/.test(t)) p = 10;
  else if (/cross-validation|cross validation/.test(t)) p = 6;
  add('Validation strength', p, 20); s += p;
  // Clinical actionability / venue (15)
  p = 0;
  const j = (item.journal || '').toLowerCase();
  if (/nature medicine|new england|the lancet|lancet oncology|jama|nature communications|nature cancer|cancer cell/.test(j)) p = 15;
  else if (/annals of oncology|journal of clinical oncology|gynecologic oncology|clinical cancer research/.test(j)) p = 12;
  else if (item.source === 'clinicaltrials') p = /phase_3|phase3/i.test(item.phase || '') ? 13 : 9;
  else if (j) p = 8;
  if (/fda|approved|approval|guideline/.test(t)) p = Math.min(15, p + 4);
  add('Clinical / platform feasibility', p, 15); s += p;
  // Recency (10)
  p = 0;
  const ageDays = (Date.now() - new Date(item.date).getTime()) / 86400000;
  if (ageDays <= 30) p = 10; else if (ageDays <= 90) p = 8; else if (ageDays <= 180) p = 6;
  else if (ageDays <= 365) p = 4; else if (ageDays <= 730) p = 2;
  add('Recency', p, 10); s += p;
  // Relevance penalties: off-target populations/topics must not top the radar.
  let penalty = 0;
  if (/fetal|foetal|pediatric|paediatric|neonatal|childhood|adolescent/.test(t)) penalty += 35;
  if (/breastfeeding|dietary|physical activity|body mass index/.test(t)) penalty += 22;
  if (/low-grade serous|low grade serous/.test(t)) penalty += 20;
  if (/clear cell|mucinous|endometrioid/.test((item.title || '').toLowerCase()) && !/high-grade|hgsoc/.test(t)) penalty += 12;
  if (/double primary|breast-ovarian/.test(t)) penalty += 12;
  if (/traditional chinese medicine|herbal/.test(t)) penalty += 15;
  if (/(biosensor|in vitro|cell line)/.test(t) && !/(patients|cohort|women|serum samples|plasma samples)/.test(t)) penalty += 12;
  if (/breast cancer/.test(t) && !/ovarian/.test((item.title || '').toLowerCase())) penalty += 15;
  if (item.source === 'clinicaltrials' && !/phase_?3|phase iii/i.test(item.phase || '')) penalty += 10;
  if (penalty) { parts.push({ label: 'Off-target penalty', pts: -penalty, max: 0 }); s -= penalty; }
  s = Math.round(Math.max(0, Math.min(100, s)));
  const tier = s >= 72 ? 'landmark' : s >= 55 ? 'important' : s >= 38 ? 'watch' : 'background';
  return { score: s, tier, breakdown: parts };
}
function redFlags(item) {
  const t = `${item.title} ${item.abstract || ''}`.toLowerCase();
  const flags = [];
  if (/healthy control|healthy women|healthy individuals/.test(t) && !/benign/.test(t))
    flags.push({ id: 'healthy-only', label: 'Healthy controls only — easier than distinguishing benign masses' });
  if (/internal validation|internally validated|cross-validation|cross validation/.test(t) &&
      !/external validation|independent cohort|independent validation/.test(t))
    flags.push({ id: 'internal-only', label: 'Internal validation only — no external validation yet' });
  if (/preprint|biorxiv|medrxiv/.test(t) || /preprint/i.test(item.journal || ''))
    flags.push({ id: 'preprint', label: 'Preprint — not yet fully peer-reviewed' });
  if (/(machine learning|deep learning|neural network|classifier|algorithm)/.test(t) &&
      !/(external validation|independent cohort|prospective)/.test(t))
    flags.push({ id: 'leakage-risk', label: 'AI model without external validation — data leakage / overfitting risk' });
  if (/\bauc\b[^0-9]{0,12}(0\.9[5-9]|1\.0)/.test(t))
    flags.push({ id: 'auc-too-high', label: 'Very high AUC — check for data leakage and an easy comparator before getting excited' });
  if (/retrospective/.test(t) && !/prospective/.test(t))
    flags.push({ id: 'retrospective', label: 'Retrospective study — prone to selection bias' });
  if (/mouse|murine|rat model|cell line|in vitro/.test(t) && !/patients|cohort|women/.test(t))
    flags.push({ id: 'preclinical', label: 'Preclinical — far from patient application' });
  return flags;
}
function evidenceLevel(item) {
  const t = `${item.title} ${item.abstract || ''}`.toLowerCase();
  if (item.source === 'clinicaltrials') return `Clinical trial ${item.phase || ''}`.trim();
  if (/meta-analysis|systematic review/.test(t)) return 'Systematic review / meta-analysis';
  if (/phase iii|phase 3|randomized|randomised controlled/.test(t)) return 'Randomized / Phase III';
  if (/prospective/.test(t)) return 'Prospective cohort';
  if (/external validation|independent cohort/.test(t)) return 'External validation';
  if (/retrospective|case-control|case control/.test(t)) return 'Retrospective / case-control';
  if (/preprint/.test(t)) return 'Preprint';
  if (/mouse|murine|cell line|in vitro|organoid/.test(t)) return 'Preclinical / model';
  if (/review/.test(t)) return 'Review';
  return 'Original study';
}
const WHY = {
  biomarkers: 'Core to early detection: judge any new blood/EV/cfDNA signal by true early-stage cases, benign controls, and a locked model before external validation.',
  ai: 'Methodologically important: check where feature selection happened and whether validation is truly independent, or the numbers are optimistic due to leakage.',
  genes: 'May open a new biomarker or therapeutic target, or change understanding of HGSOC biology and its targetable pathways.',
  biology: 'Understanding origins and biology (STIC / fallopian tube) is the basis of any real early detection before tumour spread.',
  precision: 'Affects treatment selection by BRCA/HRD and predictive markers, and understanding of PARP resistance and targeted therapies.',
  trials: 'Trial results and guidelines are what actually change clinical practice, not headlines.',
  diagnostics: 'Diagnostics, imaging and surgery define the realistic intended use of any new biomarker test (triage vs screening).',
  prevention: 'Prevention, screening and genetic risk assessment define who should receive an early-detection test at all.',
  omics: 'New omics technologies may generate biomarker candidates or reveal previously hidden subtypes.',
  datasets: 'New data and cohorts may offer an independent validation opportunity or a new study.',
  conferences: 'Expert consensus and guidelines summarise where the field stands and which controversies remain open.',
  terms: 'An emerging term or branch — track it early to tell a real direction from temporary hype.',
};
function translationSignals(item) {
  const t = `${item.title} ${item.abstract || ''}`.toLowerCase();
  const out = [];
  if (/\bfda\b|food and drug administration/.test(t)) out.push('FDA mentioned');
  if (/\bema\b|european medicines agency/.test(t)) out.push('EMA mentioned');
  if (/approved|approval/.test(t)) out.push('Approval mentioned');
  if (/guideline|consensus|nccn|esmo/.test(t)) out.push('Guideline / consensus');
  if (/phase iii|phase 3|phase_3/.test(t) || /phase_?3/i.test(item.phase || '')) out.push('Phase III');
  return out;
}
function enrich(item, fallbackDomain) {
  const text = `${item.title} ${item.abstract || ''}`;
  item.domains = item.domains && item.domains.length ? item.domains : classify(text, fallbackDomain);
  item.entities = {
    genes: findEntities(text, GENES, true),
    drugs: findEntities(text, DRUGS, false),
    methods: findEntities(text, METHODS, false),
    terms: findEntities(text, TERMS, false),
  };
  const sc = scoreItem(item);
  item.score = sc.score; item.tier = sc.tier; item.breakdown = sc.breakdown;
  item.flags = redFlags(item);
  item.evidence = evidenceLevel(item);
  item.numbers = extractNumbers(item.abstract);
  item.why = WHY[item.domains[0]] || WHY.biology;
  item.translation = translationSignals(item);
  if (item.impact === undefined) item.impact = null;
  return item;
}

/* ---------------- outbound fetch (allowlisted public APIs only) ---------------- */
function getJson(urlStr, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname))
      return reject(new Error(`Blocked non-allowlisted host: ${u.hostname}`));
    const req = https.get(u, { headers: { 'User-Agent': `${APP_NAME}/${VERSION} (local research tracker)`, Accept: 'application/json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location)
        return resolve(getJson(new URL(res.headers.location, u).toString(), timeoutMs));
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; if (body.length > 12 * 1024 * 1024) req.destroy(new Error('Response too large')); });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} from ${u.hostname}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`Timeout: ${u.hostname}`)));
    req.on('error', reject);
  });
}
function dateWindow() {
  const to = new Date();
  const from = new Date(Date.now() - 548 * 86400000); // ~18 months
  const f = d => d.toISOString().slice(0, 10);
  return { from: f(from), to: f(to) };
}
async function fetchEuropePmc() {
  const { from, to } = dateWindow();
  const items = [];
  const errors = [];
  await Promise.all(DOMAINS.map(async d => {
    const q = `${d.q} AND ${LIT} AND FIRST_PDATE:[${from} TO ${to}]`;
    const url = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=25&sort=P_PDATE_D%20desc&query=' + encodeURIComponent(q);
    try {
      const data = await getJson(url);
      for (const r of (data.resultList && data.resultList.result) || []) {
        const title = (r.title || '').replace(/\s+/g, ' ').trim();
        if (!title) continue;
        const hay = `${title} ${r.abstractText || ''}`.toLowerCase();
        if (!/ovarian|hgsoc|hgsc|fallopian|adnexal|serous tubal/.test(hay)) continue; // relevance gate
        const date = r.firstPublicationDate || r.firstIndexDate || (r.pubYear ? `${r.pubYear}-01-01` : to);
        const link = r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`
          : r.doi ? `https://doi.org/${r.doi}`
          : `https://europepmc.org/article/${r.source || 'MED'}/${r.id}`;
        items.push(enrich({
          id: `epmc:${r.source || 'MED'}:${r.id}`, source: 'europepmc', date,
          title, journal: (r.journalInfo && r.journalInfo.journal && r.journalInfo.journal.title) || (r.bookOrReportDetails && r.bookOrReportDetails.publisher) || '',
          authors: r.authorString || '', url: link,
          abstract: (r.abstractText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000),
          doi: r.doi || '', pmid: r.pmid || '',
        }, d.id));
      }
    } catch (e) { errors.push(`${d.id}: ${e.message}`); }
  }));
  return { items, errors };
}
async function fetchTrials() {
  const fields = ['NCTId','BriefTitle','OfficialTitle','OverallStatus','Phase','LeadSponsorName','StartDate','PrimaryCompletionDate','LastUpdatePostDate','BriefSummary','Condition','InterventionName','InterventionType'].join(',');
  const url = 'https://clinicaltrials.gov/api/v2/studies?format=json&pageSize=30&sort=LastUpdatePostDate:desc' +
    '&query.cond=' + encodeURIComponent('ovarian cancer OR high-grade serous ovarian carcinoma') +
    '&fields=' + encodeURIComponent(fields);
  const data = await getJson(url);
  const items = [];
  for (const s of data.studies || []) {
    const p = s.protocolSection || {};
    const idm = p.identificationModule || {}, stm = p.statusModule || {}, dm = p.designModule || {};
    const desc = p.descriptionModule || {}, cond = p.conditionsModule || {}, arms = p.armsInterventionsModule || {};
    const interventions = ((arms.interventions || []).map(i => i.name).filter(Boolean)).join('; ');
    const phase = (dm.phases || []).join('/');
    const date = (stm.lastUpdatePostDateStruct && stm.lastUpdatePostDateStruct.date) || (stm.startDateStruct && stm.startDateStruct.date) || dateWindow().to;
    items.push(enrich({
      id: `ct:${idm.nctId}`, source: 'clinicaltrials', date,
      title: idm.briefTitle || idm.officialTitle || idm.nctId,
      journal: 'ClinicalTrials.gov', authors: (p.sponsorCollaboratorsModule && p.sponsorCollaboratorsModule.leadSponsor && p.sponsorCollaboratorsModule.leadSponsor.name) || '',
      url: `https://clinicaltrials.gov/study/${idm.nctId}`,
      abstract: `${desc.briefSummary || ''} Status: ${stm.overallStatus || ''}. Phase: ${phase || 'n/a'}. Conditions: ${(cond.conditions || []).join('; ')}. Interventions: ${interventions}.`.slice(0, 4000),
      phase, status: stm.overallStatus || '', nctId: idm.nctId,
    }, 'trials'));
  }
  return items;
}
function dedupe(items) {
  const seen = new Map();
  for (const it of items) {
    const key = (it.doi && `doi:${it.doi.toLowerCase()}`) || (it.pmid && `pmid:${it.pmid}`) ||
      it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);
    const prev = seen.get(key);
    if (!prev) { seen.set(key, it); continue; }
    prev.domains = [...new Set([...prev.domains, ...it.domains])].slice(0, 4);
    if ((it.abstract || '').length > (prev.abstract || '').length) prev.abstract = it.abstract;
  }
  return [...seen.values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}


/* ---------------- OpenAlex citations (Scientific Impact) ---------------- */
function normDoi(d) {
  return String(d || '').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
}
async function fetchCitations(items) {
  const withDoi = items.filter(i => normDoi(i.doi));
  const errors = [];
  let matched = 0;
  const byDoi = new Map();
  for (let k = 0; k < withDoi.length; k += 10) {
    const chunk = withDoi.slice(k, k + 10);
    const filter = 'doi:' + chunk.map(i => normDoi(i.doi)).join('|');
    const url = 'https://api.openalex.org/works?per-page=50&select=id,doi,cited_by_count,publication_year,counts_by_year&filter=' +
      encodeURIComponent(filter);
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        const data = await getJson(url);
        for (const w of data.results || []) if (w.doi) byDoi.set(normDoi(w.doi), w);
        done = true;
      } catch (e) {
        if (/HTTP 429/.test(e.message) && attempt < 2) {
          await new Promise(r => setTimeout(r, 2500 * (attempt + 1)));
        } else { errors.push(`openalex: ${e.message}`); done = true; }
      }
    }
    await new Promise(r => setTimeout(r, 350)); // stay polite to the free API
  }
  const now = Date.now();
  for (const item of items) {
    const w = byDoi.get(normDoi(item.doi));
    if (!w || typeof w.cited_by_count !== 'number') { item.impact = null; continue; }
    const pub = new Date(item.date).getTime();
    const ageYears = Math.max(0.5, isFinite(pub) ? (now - pub) / (365.25 * 86400000) : 0.5);
    item.impact = {
      citations: w.cited_by_count,
      publicationYear: w.publication_year || null,
      ageYears: Math.round(ageYears * 10) / 10,
      perYear: Math.round((w.cited_by_count / ageYears) * 10) / 10,
      countsByYear: Array.isArray(w.counts_by_year)
        ? w.counts_by_year.map(c => ({ year: c.year, citedByCount: c.cited_by_count })) : [],
      source: 'OpenAlex',
    };
    matched++;
  }
  return { matched, withDoi: withDoi.length, errors };
}

/* ---------------- period trends (1 / 3 / 5 years) ---------------- */
async function epmcHitCount(query) {
  const url = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=lite&pageSize=1&query=' +
    encodeURIComponent(query);
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { const d = await getJson(url); return d.hitCount || 0; }
    catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 700 * (attempt + 1))); }
  }
  throw lastErr;
}
async function pool(jobs, size) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) { const idx = next++; out[idx] = await jobs[idx](); }
  }));
  return out;
}
function isoDay(d) { return d.toISOString().slice(0, 10); }
async function fetchEntitySample(from, to) {
  const q = `${OV} AND ${LIT} AND FIRST_PDATE:[${from} TO ${to}]`;
  const url = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=500&query=' +
    encodeURIComponent(q);
  const data = await getJson(url, 40000);
  const counts = { genes: {}, drugs: {}, methods: {}, terms: {} };
  const dicts = { genes: [GENES, true], drugs: [DRUGS, false], methods: [METHODS, false], terms: [TERMS, false] };
  let n = 0;
  for (const r of (data.resultList && data.resultList.result) || []) {
    const text = `${r.title || ''} ${(r.abstractText || '').replace(/<[^>]+>/g, ' ')}`;
    if (!/ovarian|hgsoc|hgsc|fallopian|adnexal|serous tubal/i.test(text)) continue;
    n++;
    for (const [kind, [dict, cs]] of Object.entries(dicts))
      for (const e of findEntities(text, dict, cs)) counts[kind][e] = (counts[kind][e] || 0) + 1;
  }
  return { sampleSize: n, hitCount: data.hitCount || 0, counts };
}
let periodsMemory = null;
async function getPeriods(forceRefresh) {
  if (!forceRefresh) {
    if (periodsMemory && Date.now() - periodsMemory.generatedAt < PERIODS_TTL_MS) return periodsMemory;
    const disk = readJson(PERIODS_CACHE_FILE, null);
    if (disk && disk.buckets && Date.now() - disk.generatedAt < PERIODS_TTL_MS) { periodsMemory = disk; return disk; }
  }
  if (process.env.HGSOC_RADAR_OFFLINE === '1') {
    const disk = readJson(PERIODS_CACHE_FILE, null);
    if (disk && disk.buckets) return { ...disk, stale: true, errors: ['offline mode'] };
    return { error: 'Offline — period trends need a connection to Europe PMC once, then they are cached for 24 hours.', buckets: [], periods: {}, entities: [], errors: ['offline mode'] };
  }
  const errors = [];
  const today = new Date();
  // 10 rolling 12-month buckets: 0 = last 12 months ... 9 = 10 years ago.
  // Buckets 0-4 build 1/3/5-year views; buckets 5-9 give the previous 5 years.
  const buckets = [];
  for (let b = 0; b < 10; b++) {
    const to = new Date(today.getTime() - b * 365.25 * 86400000);
    const from = new Date(today.getTime() - (b + 1) * 365.25 * 86400000 + 86400000);
    buckets.push({ index: b, from: isoDay(from), to: isoDay(to),
      label: b === 0 ? 'Last 12 months' : `${b}-${b + 1} years ago`, total: 0, domains: {} });
  }
  const jobs = [];
  for (const bucket of buckets) {
    jobs.push(async () => {
      try { bucket.total = await epmcHitCount(`${OV} AND ${LIT} AND FIRST_PDATE:[${bucket.from} TO ${bucket.to}]`); }
      catch (e) { errors.push(`period total ${bucket.index}: ${e.message}`); }
    });
    for (const d of DOMAINS) jobs.push(async () => {
      try { bucket.domains[d.id] = await epmcHitCount(`${d.q} AND ${LIT} AND FIRST_PDATE:[${bucket.from} TO ${bucket.to}]`); }
      catch (e) { bucket.domains[d.id] = 0; errors.push(`period ${d.id} ${bucket.index}: ${e.message}`); }
    });
  }
  await pool(jobs, 8);
  const sumBuckets = idxs => {
    const total = idxs.reduce((s, i) => s + (buckets[i].total || 0), 0);
    const domains = {};
    for (const d of DOMAINS) {
      const count = idxs.reduce((s, i) => s + (buckets[i].domains[d.id] || 0), 0);
      domains[d.id] = { count, share: total ? Math.round(count / total * 1000) / 10 : 0 };
    }
    return { total, domains };
  };
  const periods = {};
  for (const years of [1, 3, 5]) {
    const cur = sumBuckets(Array.from({ length: years }, (_, i) => i));
    const prev = sumBuckets(Array.from({ length: years }, (_, i) => i + years));
    for (const d of DOMAINS)
      cur.domains[d.id].changePp = Math.round((cur.domains[d.id].share - prev.domains[d.id].share) * 10) / 10;
    periods[years] = { years, current: cur, previous: prev,
      from: buckets[years - 1].from, to: buckets[0].to,
      prevFrom: buckets[2 * years - 1].from, prevTo: buckets[years].to };
  }
  // Rising / falling entities: last 12 months vs the prior 2 years (annualised),
  // from a relevance-ranked sample of up to 500 records per period.
  let entities = [], entitySample = null;
  try {
    const [recent, prior] = await Promise.all([
      fetchEntitySample(buckets[0].from, buckets[0].to),
      fetchEntitySample(buckets[2].from, buckets[1].to),
    ]);
    entitySample = { recentSize: recent.sampleSize, recentHits: recent.hitCount,
      priorSize: prior.sampleSize, priorHits: prior.hitCount };
    for (const kind of ['genes', 'drugs', 'methods', 'terms']) {
      const names = new Set([...Object.keys(recent.counts[kind]), ...Object.keys(prior.counts[kind])]);
      for (const name of names) {
        const cur = recent.counts[kind][name] || 0;
        const prevAnnual = (prior.counts[kind][name] || 0) / 2;
        if (cur + prevAnnual < 4) continue;
        entities.push({ kind, name, current: cur, priorAnnual: Math.round(prevAnnual * 10) / 10,
          change: Math.round((cur - prevAnnual) * 10) / 10,
          direction: cur > prevAnnual ? 'rising' : cur < prevAnnual ? 'falling' : 'stable' });
      }
    }
    entities.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const seenNames = new Set();
    entities = entities.filter(e => !seenNames.has(e.name.toLowerCase()) && seenNames.add(e.name.toLowerCase()));
    entities = entities.slice(0, 36);
    // Replace sample mentions with exact Europe PMC hit counts for these
    // candidate entities (last 12 months vs prior 2 years, annualised).
    const exactJobs = [];
    for (const e of entities) exactJobs.push(async () => {
      const q = name => `${OV} AND ${LIT} AND TITLE_ABS:"${name.replace(/"/g, '')}"`;
      try {
        const cur = await epmcHitCount(`${q(e.name)} AND FIRST_PDATE:[${buckets[0].from} TO ${buckets[0].to}]`);
        const prior = await epmcHitCount(`${q(e.name)} AND FIRST_PDATE:[${buckets[2].from} TO ${buckets[1].to}]`);
        e.sampleCurrent = e.current; e.current = cur;
        e.priorAnnual = Math.round(prior / 2 * 10) / 10;
        e.change = Math.round((cur - prior / 2) * 10) / 10;
        e.direction = e.change > 0 ? 'rising' : e.change < 0 ? 'falling' : 'stable';
        e.exact = true;
      } catch (err) { e.exact = false; errors.push(`entity count ${e.name}: ${err.message}`); }
    });
    await pool(exactJobs, 8);
    entities.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  } catch (e) { errors.push(`entity sample: ${e.message}`); }
  const payload = { generatedAt: Date.now(), buckets: buckets.slice(0, 5), periods, entities,
    entitySample, errors, stale: false };
  periodsMemory = payload;
  try { writeJson(PERIODS_CACHE_FILE, payload); } catch (e) { errors.push(`periods cache write: ${e.message}`); }
  return payload;
}

/* ---------------- cache + user state ---------------- */
function ensureDataDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, obj) {
  ensureDataDir();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
  fs.renameSync(tmp, file);
}
let memoryCache = null;
async function getData(forceRefresh) {
  if (!forceRefresh) {
    if (memoryCache && Date.now() - memoryCache.fetchedAt < CACHE_TTL_MS) return memoryCache;
    const disk = readJson(CACHE_FILE, null);
    if (disk && disk.version === VERSION && disk.items && disk.items.length && Date.now() - disk.fetchedAt < CACHE_TTL_MS) {
      memoryCache = disk; return disk;
    }
  }
  const errors = [];
  let items = [];
  if (process.env.HGSOC_RADAR_OFFLINE === '1') errors.push('offline mode (HGSOC_RADAR_OFFLINE=1)');
  else try {
    const [epmc, trials] = await Promise.allSettled([fetchEuropePmc(), fetchTrials()]);
    if (epmc.status === 'fulfilled') { items.push(...epmc.value.items); errors.push(...epmc.value.errors); }
    else errors.push(`europepmc: ${epmc.reason.message}`);
    if (trials.status === 'fulfilled') items.push(...trials.value);
    else errors.push(`clinicaltrials: ${trials.reason.message}`);
  } catch (e) { errors.push(e.message); }
  items = dedupe(items);
  if (items.length >= 5 && process.env.HGSOC_RADAR_OFFLINE !== '1') {
    try {
      const cit = await fetchCitations(items);
      errors.push(...cit.errors);
      var citationStats = { matched: cit.matched, withDoi: cit.withDoi };
    } catch (e) { errors.push(`openalex: ${e.message}`); }
  }
  let usedSeed = false;
  if (items.length < 5) {
    const disk = readJson(CACHE_FILE, null);
    if (disk && disk.items && disk.items.length >= 5) {
      return { ...disk, stale: true, errors };
    }
    items = dedupe([...items, ...SEED_ITEMS.map(s => enrich({ ...s }))]);
    usedSeed = true;
  }
  const payload = { version: VERSION, fetchedAt: Date.now(), items, errors, usedSeed, stale: false, citationStats: typeof citationStats !== 'undefined' ? citationStats : null };
  memoryCache = payload;
  try { writeJson(CACHE_FILE, payload); } catch (e) { errors.push(`cache write: ${e.message}`); }
  return payload;
}
function getState() { return readJson(STATE_FILE, { saved: {}, read: {}, follows: {} }); }
function setState(patch) {
  const cur = getState();
  for (const k of ['saved', 'read', 'follows']) if (patch[k] && typeof patch[k] === 'object') cur[k] = patch[k];
  writeJson(STATE_FILE, cur);
  return cur;
}

/* ---------------- curated glossary + emerging branches ---------------- */
const GLOSSARY = [
  { term: 'STIC', text: 'Serous tubal intraepithelial carcinoma — a precancerous fallopian-tube lesion believed to be the origin of most HGSOC. Detecting it in blood is the earliest possible early-detection target.' },
  { term: 'HRD', text: 'Homologous recombination deficiency — defective repair of DNA double-strand breaks; makes the tumour sensitive to PARP inhibitors and platinum.' },
  { term: 'Synthetic lethality', text: 'Killing the tumour by disabling a second repair pathway while normal cells survive via the first — the basis of PARP inhibitors in BRCA/HRD.' },
  { term: 'Fragmentomics', text: 'Analysing cfDNA fragmentation patterns (lengths and ends) as a cancer signal, instead of mutations alone.' },
  { term: 'Pathomics', text: 'Extracting quantitative features from pathology slide images with AI for diagnosis or response prediction.' },
  { term: 'Foundation model', text: 'A large AI model trained on broad data (images/genome/text) adapted to many tasks; its power and data-leakage risk are both large.' },
  { term: 'MRD', text: 'Minimal residual disease — microscopic disease remaining after treatment, measured by ctDNA; may predict relapse before imaging.' },
  { term: 'ADC', text: 'Antibody-drug conjugate — an antibody delivering a cytotoxic drug to cells bearing a surface target such as FRα (mirvetuximab).' },
  { term: 'Early interception', text: 'Intervening at the precancerous or earliest stage (e.g. STIC) before it becomes disseminated cancer.' },
  { term: 'Adnexal mass triage', text: 'Sorting adnexal masses: benign or malignant? A completely different intended use from screening the general population.' },
  { term: 'Genomic instability score (GIS)', text: 'A score measuring genomic-instability scars (LOH/TAI/LST); ≥42 is used to define HRD in some assays.' },
  { term: 'Reversion mutation', text: 'A secondary mutation restoring BRCA function, causing resistance to PARP inhibitors and platinum.' },
];
const BRANCHES = [
  { name: 'EV-RNA / EV-protein liquid biopsy', maturity: 'Emerging — strong early results', text: 'Extracellular vesicles carrying RNA/proteins from tumour or STIC (e.g. Tu-stroma). Promise: an earlier signal than CA125. Missing: prospective validation and standardised isolation/measurement.' },
  { name: 'cfDNA fragmentomics + methylation', maturity: 'Emerging — cohort studies', text: 'Combining fragmentation patterns and methylation to raise early-detection sensitivity. Missing: stage I performance, benign controls, and PPV at realistic prevalence.' },
  { name: 'AI pathology (H&E → HRD/PARP response)', maturity: 'Emerging — broad validation', text: 'Inferring HRD or PARP response from cheap routine slides. Missing: proof it actually changes treatment decisions.' },
  { name: 'Spatial multi-omics of STIC→HGSOC', maturity: 'Early research', text: 'Spatial maps of lesion evolution from the fallopian tube. May reveal interception targets and earlier biomarkers.' },
  { name: 'ADC era in platinum-resistant disease', maturity: 'Clinical — expanding', text: 'Surface-targeted drugs (FRα and others) expand post-platinum options; selection biomarkers (IHC) are critical.' },
  { name: 'MRD-guided maintenance', maturity: 'Experimental — trials ongoing', text: 'Using ctDNA after surgery/chemotherapy to guide maintenance therapy escalation or de-escalation.' },
];

/* ---------------- HTTP server (localhost only) ---------------- */
function uiHtml() {
  const candidates = [path.join(__dirname, 'ui.html'), path.join(process.cwd(), 'src', 'ui.html')];
  for (const c of candidates) { try { return fs.readFileSync(c, 'utf8'); } catch { /* next */ } }
  return '<!doctype html><html lang="en" dir="ltr"><body><h1>App UI not found</h1></body></html>';
}
function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${HOST}`);
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html'))
      return send(res, 200, 'text/html; charset=utf-8', uiHtml());
    if (req.method === 'GET' && u.pathname === '/api/health')
      return send(res, 200, 'application/json', JSON.stringify({ ok: true, app: APP_NAME, version: VERSION, host: HOST, dataDir: DATA_DIR }));
    if (req.method === 'GET' && u.pathname === '/api/data') {
      const data = await getData(u.searchParams.get('refresh') === '1');
      return send(res, 200, 'application/json', JSON.stringify({
        ...data, domains: DOMAINS.map(({ id, en }) => ({ id, en })),
        glossary: GLOSSARY, branches: BRANCHES, state: getState(),
      }));
    }
    if (req.method === 'GET' && u.pathname === '/api/periods') {
      const periods = await getPeriods(u.searchParams.get('refresh') === '1');
      return send(res, 200, 'application/json', JSON.stringify({ ...periods, domains: DOMAINS.map(({ id, en }) => ({ id, en })) }));
    }
    if (req.method === 'POST' && u.pathname === '/api/refresh') {
      const data = await getData(true);
      return send(res, 200, 'application/json', JSON.stringify({ ok: true, count: data.items.length, fetchedAt: data.fetchedAt, errors: data.errors, usedSeed: data.usedSeed }));
    }
    if (req.method === 'POST' && u.pathname === '/api/state') {
      const patch = await readBody(req);
      return send(res, 200, 'application/json', JSON.stringify({ ok: true, state: setState(patch) }));
    }
    return send(res, 404, 'application/json', JSON.stringify({ error: 'not found' }));
  } catch (e) {
    return send(res, 500, 'application/json', JSON.stringify({ error: String(e && e.message || e) }));
  }
});
function openBrowser(url) {
  if (process.env.HGSOC_RADAR_NO_OPEN === '1') return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"`
    : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => { /* browser open is best-effort; URL is printed too */ });
}
function listen(port) {
  return new Promise((resolve, reject) => {
    const onErr = e => { server.removeListener('listening', onOk); reject(e); };
    const onOk = () => { server.removeListener('error', onErr); resolve(server.address().port); };
    server.once('error', onErr); server.once('listening', onOk);
    server.listen(port, HOST);
  });
}
async function startServer(opts = {}) {
  ensureDataDir();
  let port;
  if (opts.port != null) port = await listen(opts.port);
  else { try { port = await listen(PREFERRED_PORT); } catch { port = await listen(0); } }
  const url = `http://${HOST}:${port}/`;
  getData(false).catch(() => { /* warm cache; UI fetches on load */ });
  return { server, port, url, host: HOST, version: VERSION, dataDir: DATA_DIR,
    close: () => new Promise(r => server.close(() => r())) };
}
if (require.main === module) {
  startServer().then(({ url }) => {
    console.log('==============================================================');
    console.log(`  ${APP_NAME} v${VERSION} — Ovarian Cancer / HGSOC Research Tracker`);
    console.log(`  Open in browser: ${url}`);
    console.log(`  Local data: ${DATA_DIR}`);
    console.log('  Local-only server (127.0.0.1) — close this window to stop the app.');
    console.log('==============================================================');
    openBrowser(url);
  }).catch(e => { console.error(e); process.exit(1); });
}
module.exports = { startServer, VERSION, APP_NAME, DATA_DIR };
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
