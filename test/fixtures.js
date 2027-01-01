'use strict';
/* Regression fixtures for Signal Score.
   The three screenshot papers use abstract text from their published records.
   The Top Signals examples are representative fixtures built from the titles,
   journals and labels in Moaaz's v2.1.0 list (mentions of phase III / FDA /
   guidelines inside reviews, etc.), not verbatim abstracts. */
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

const FIXTURES = {
  lgbmHealthyOnly: {
    source: 'europepmc', date: daysAgo(22), journal: 'Oncology letters',
    title: 'Development and internal validation of an explainable light gradient boosting machine classifier using routine blood tests to distinguish ovarian cancer cases from healthy controls',
    abstract: 'The present study aimed to develop an interpretable machine learning model based on routine blood parameters to retrospectively discriminate patients with histopathologically confirmed ovarian cancer, including high-grade serous carcinoma, from age-matched healthy female controls. In this retrospective case-control study, 387 women were enrolled, including 166 patients with ovarian cancer and 221 healthy controls. A stratified random split of the data into a training set (70%, n=270) and a locked test set (30%, n=117) was performed. On the locked held-out internal test set, the light gradient boosting machine model achieved an AUC of 0.912, with sensitivity 84.0% and specificity 79.1%. In conclusion, the model showed good discriminative performance in separating patients with ovarian cancer from selected healthy controls in internal validation. In addition, as women with benign ovarian diseases were not included in this cohort, the classifier only separates ovarian cancer from healthy controls and cannot be used to distinguish benign from malignant adnexal lesions. However, these retrospective case-control findings cannot be directly extrapolated to population-based screening in asymptomatic women; prospective multicenter external validation is mandatory.',
  },
  he4Biosensor: {
    source: 'europepmc', date: daysAgo(95), journal: 'Spectrochimica acta. Part A, Molecular and biomolecular spectroscopy',
    title: 'Development of a europium-thiosemicarbazide-based nano-optical biosensor for early detection of HE4 in ovarian cancer',
    abstract: 'Early diagnosis of ovarian cancer remains a major clinical challenge. Human epididymis protein 4 (HE4) has emerged as a promising biomarker for early ovarian cancer detection. We developed a nano-optical biosensor based on a luminescent europium-thiosemicarbazide complex. The practical validated quantification interval is extremely narrow. This interval is far too narrow to cover the clinical HE4 range, and the present sensor should therefore be regarded as a preliminary proof-of-concept platform rather than a clinically suitable quantitative assay. The biosensor was further evaluated using 21 human serum samples (11 ovarian cancer patients, 10 healthy controls), demonstrating agreement with a commercial HE4 ELISA assay. Therefore, the analytical accuracy of the present method is preliminary and not satisfactory for clinical quantification. ROC analysis yielded an AUC of 1.000, with 90.9% sensitivity and 100% specificity. These findings are based on a limited case-control cohort (n = 21) and must be interpreted as a preliminary proof-of-concept analytical and clinical evaluation, not as a clinically validated diagnostic platform.',
  },
  endometriosisReview: {
    source: 'europepmc', date: daysAgo(100), journal: 'European journal of obstetrics & gynecology and reproductive biology: X',
    title: 'Prediction models for endometriosis-associated ovarian malignancy: A systematic review and meta-analysis',
    abstract: 'Background: Endometriosis is benign, but it is associated with an increased risk of clear-cell and endometrioid ovarian carcinoma. Several multivariable prediction models have been developed to identify malignant transformation or differentiate endometriosis-associated ovarian cancer from benign ovarian endometrioma. It remains unclear whether these models are sufficiently validated and reported for clinical use. Methods: We searched PubMed, Embase and Scopus. Results: Eighteen reports describing heterogeneous model-development or model-evaluation studies were included. The pooled AUC was 0.907 for model-development datasets and 0.915 for internal validation datasets. The two independent external or temporal evaluations were not pooled. Calibration was inconsistently reported, and all included studies had an overall high risk of bias. Conclusion: Current models often report high discrimination, but the supporting evidence is limited by high risk of bias, inconsistent calibration reporting, few independent validations, and geographic concentration. Routine use is premature. The most promising models should first undergo prospective external validation, calibration assessment, and evaluation of clinical net benefit in diverse populations.',
  },
  tuStromaLike: {
    source: 'europepmc', date: daysAgo(50), journal: 'Nature Medicine',
    title: 'Blood-based RNA biomarker for the early detection of high-grade serous ovarian cancer (Tu-stroma)',
    abstract: 'Serum extracellular-vesicle Tu-stroma measured in 506 individuals: normal adnexa, benign adnexal lesions (n=88), isolated STIC (n=43) and high-grade serous carcinoma FIGO I-IV (n=232). AUC 0.99 for STIC vs controls and vs benign masses; HGSC vs benign AUC 0.98. Prospective evaluation in consecutively enrolled real-world cohorts is required.',
  },
  strongExternal: {
    source: 'europepmc', date: daysAgo(20), journal: 'Nature Communications',
    title: 'Deep-learning prediction of PARP inhibitor response in high-grade serous ovarian cancer with external validation',
    abstract: 'We developed a deep-learning model in 519 patients with high-grade serous ovarian cancer and performed external validation in two independent cohorts totalling 3905 patients. In an independent validation cohort, predicted risk was associated with progression-free survival. The biomarker model was validated in patients receiving first-line niraparib.',
  },
  phase3Trial: {
    source: 'clinicaltrials', date: daysAgo(10), journal: 'ClinicalTrials.gov', phase: 'PHASE3',
    title: 'A Phase 3 Randomized Trial of Maintenance Therapy in High-Grade Serous Ovarian Cancer',
    abstract: 'Status: Recruiting. Phase: PHASE3. Conditions: High-grade serous ovarian carcinoma. Interventions: maintenance therapy after platinum response. Randomized double-blind placebo-controlled design.',
  },
  adcReview: {
    source: 'europepmc', date: daysAgo(30), journal: 'Anti-cancer drugs',
    title: 'Antibody-drug conjugates in platinum-resistant ovarian cancer: current evidence and future directions',
    abstract: 'This review summarises antibody-drug conjugates in platinum-resistant ovarian cancer, including high-grade serous carcinoma. Phase III trials of mirvetuximab soravtansine showed progression-free survival benefit in randomized studies. We discuss biomarker selection, resistance and ongoing trials. External validation of predictive biomarkers is needed.',
  },
  neuralReview: {
    source: 'europepmc', date: daysAgo(30), journal: 'Frontiers in oncology',
    title: 'Neural-ovarian crosstalk in ovarian cancer: a narrative review',
    abstract: 'This narrative review discusses neural-ovarian crosstalk in high-grade serous ovarian cancer. We summarise preclinical evidence and mention randomized phase III trials of related agents. Prospective studies are required to establish clinical relevance.',
  },
  adcGyneReview: {
    source: 'europepmc', date: daysAgo(40), journal: 'Gynecologic oncology reports',
    title: 'Therapeutic potential of antibody-drug conjugates in gynecologic cancers: a review',
    abstract: 'This review covers antibody-drug conjugates in gynecologic cancers including ovarian cancer. Several agents have FDA approval, guidelines recommend biomarker testing, and phase III trials are ongoing. We discuss early detection biomarkers and precision oncology.',
  },
  mirvetuximabOpinion: {
    source: 'europepmc', date: daysAgo(35), journal: 'Expert opinion on drug safety',
    title: 'Mirvetuximab soravtansine in platinum-resistant ovarian cancer: expert opinion',
    abstract: 'Expert opinion on mirvetuximab soravtansine for platinum-resistant high-grade serous ovarian cancer. The phase III MIRASOL trial demonstrated benefit. We discuss patient selection by FR alpha expression and safety management.',
  },
  endocrineLowGrade: {
    source: 'europepmc', date: daysAgo(45), journal: 'Gynecologic oncology',
    title: 'Endocrine therapy in low-grade serous ovarian cancer: a review',
    abstract: 'This review summarises endocrine therapy in low-grade serous ovarian cancer. A phase III randomized trial is ongoing. Biomarker selection and guideline recommendations are discussed.',
  },
  caseReport: {
    source: 'europepmc', date: daysAgo(25), journal: 'Gynecologic oncology reports',
    title: 'Primary fallopian tube carcinoma with unusual metastasis: a case report',
    abstract: 'We report a case of a 62-year-old woman with high-grade serous fallopian tube carcinoma presenting with distant metastasis. Early detection biomarkers including CA125 were elevated. The patient received platinum chemotherapy.',
  },
  climateReview: {
    source: 'europepmc', date: daysAgo(30), journal: 'Gynecologic oncology',
    title: 'Climate change and the carbon footprint of gynecologic oncology care: a review',
    abstract: 'This review examines climate change, carbon footprint and environmental sustainability in gynecologic oncology, including ovarian cancer surgery pathways and guideline implementation.',
  },
  mouseGlycomics: {
    source: 'europepmc', date: daysAgo(30), journal: 'Nature Communications',
    title: 'Spatial glycomics reveals early detection biomarkers in a mouse model of high-grade serous ovarian cancer',
    abstract: 'Using spatial glycomics in a mouse model of high-grade serous ovarian cancer, we identified glycan biomarkers distinguishing early-stage tumours from controls. Cell line experiments confirmed the signature. Validation in patients is required.',
  },
  plcoScreening: {
    source: 'europepmc', date: daysAgo(60), journal: 'JAMA oncology',
    title: 'Long-term follow-up of ovarian cancer screening in the PLCO trial',
    abstract: 'In this randomized screening trial, 78216 women were assigned to annual CA125 and transvaginal ultrasound screening or usual care. Screening did not reduce ovarian cancer mortality. Regulatory approval of screening tests was not addressed.',
  },
  qualitativeHrd: {
    source: 'europepmc', date: daysAgo(30), journal: 'Gynecologic oncology reports',
    title: 'Patient and clinician perspectives on homologous recombination deficiency testing in ovarian cancer: a qualitative study',
    abstract: 'We conducted qualitative interviews with 20 patients with high-grade serous ovarian cancer and 12 clinicians about HRD biomarker testing and early detection. Themes included understanding of results and access to testing.',
  },
};
module.exports = { FIXTURES, daysAgo };
