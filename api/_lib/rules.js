// Trust Score rules, copied from the prototype data in index.html (tests/rules.test.js checks they stay equal).
// Change VERSION whenever a criterion, weight, level or question changes: old scores keep the version they used.
export const VERSION = 'pilot-1';

export const LV = {
  sys: { k: 'sys', m: 1, name: 'Verified by system' },
  staff: { k: 'staff', m: 0.85, name: 'Checked by staff or field visit' },
  self: { k: 'self', m: 0.6, name: 'Self-declared' }
};

export const criteria = [
  { id: 'c1', p: 'MC', n: 'Sector experience of the lead founder', pts: 8, full: '5+ years in the sector', ev: 'CV checked against VssID', earned: 1, lv: 'sys', note: '7 years in tea processing' },
  { id: 'c2', p: 'MC', n: 'Finance function', pts: 5, full: 'In-house accountant or accounting contract', ev: 'Contract or insurance record', earned: 1, lv: 'staff', note: 'Accounting service contract signed' },
  { id: 'c3', p: 'MC', n: 'Bookkeeping and governance', pts: 6, full: 'Separate bank account; tax-finalised statements', ev: 'Bank data, tax finalisation', earned: 1, lv: 'self', note: 'Separate account declared' },
  { id: 'c4', p: 'MC', n: 'Training', pts: 3, full: '2+ Knowledge Hub or partner certificates', ev: 'Platform record', earned: 0.5, lv: 'sys', note: '1 certificate so far' },
  { id: 'c5', p: 'MC', n: 'Track record', pts: 3, full: 'No past business closed with unpaid debts', ev: 'Business registry, court records', earned: 1, lv: 'sys', note: 'Clean record' },
  { id: 'c6', p: 'BM', n: 'Customer and value proposition', pts: 5, full: 'Canvas complete and reviewed by an analyst', ev: 'Analyst review', earned: 1, lv: 'staff', note: 'Canvas reviewed 02/12' },
  { id: 'c7', p: 'BM', n: 'Unit economics', pts: 5, full: 'Positive gross margin, known per product', ev: 'Invoices and cost records', earned: 1, lv: 'self', note: 'Gross margin 41% (declared)' },
  { id: 'c8', p: 'BM', n: 'Market access', pts: 5, full: 'Signed offtake or distribution contracts', ev: 'Contracts, checked with the buyer', earned: 1, lv: 'staff', note: '2 distributor contracts' },
  { id: 'c9', p: 'BM', n: 'Use of funds', pts: 5, full: 'Plan tied to 3+ dated milestones', ev: 'Platform plan, reviewed', earned: 1, lv: 'staff', note: '4 milestones to Q4 2027' },
  { id: 'c10', p: 'IG', n: 'Revenue scale, last 12 months', pts: 7, full: 'VND 10 bn or more (scaled from VND 1 bn)', ev: 'E-invoice data', earned: 0.5, lv: 'self', note: 'VND 3.2 bn (declared)' },
  { id: 'c11', p: 'IG', n: 'Revenue growth', pts: 7, full: '20%+ a year, or 3 quarters of growth', ev: 'E-invoice data', earned: 1, lv: 'self', note: '+34% year on year (declared)' },
  { id: 'c12', p: 'IG', n: 'Cash-flow regularity', pts: 5, full: '10 of 12 months with positive net inflow', ev: 'Bank Open API or statements', earned: 0.8, lv: 'self', note: '8 positive months' },
  { id: 'c13', p: 'IG', n: 'Customer concentration', pts: 3, full: 'Largest customer under 40% of revenue', ev: 'E-invoice data', earned: 1, lv: 'self', note: 'Largest buyer 27%' },
  { id: 'c14', p: 'IG', n: 'Tax and insurance compliance', pts: 3, full: 'All filings on time; staff matches insurance', ev: 'Tax account, VssID', earned: 1, lv: 'sys', note: '18 insured staff' },
  { id: 'c15', p: 'ST', n: 'Verified customer reviews', pts: 4, full: '3+ reviews with a matching invoice', ev: 'Review plus invoice match', earned: 0.34, lv: 'sys', note: '1 verified review' },
  { id: 'c16', p: 'ST', n: 'Partner endorsement', pts: 5, full: 'Endorsed by an SME centre, co-op alliance, university or bank', ev: 'Signed partner form', earned: 1, lv: 'staff', note: 'Provincial SME support centre' },
  { id: 'c17', p: 'ST', n: 'Supplier or bank references', pts: 3, full: '2+ references', ev: 'Reference call log', earned: 0.67, lv: 'staff', note: '1 of 2 references' },
  { id: 'c18', p: 'ST', n: 'Certification', pts: 3, full: 'OCOP 3★+, VietGAP, organic or an award', ev: 'Certificate checked with the issuer', earned: 1, lv: 'sys', note: 'OCOP 4 stars' },
  { id: 'c19', p: 'CP', n: 'Courses completed', pts: 5, full: '3+ courses', ev: 'Platform record', earned: 0.67, lv: 'sys', note: '2 courses' },
  { id: 'c20', p: 'CP', n: 'Forum reputation', pts: 4, full: '"Helpful member" level', ev: 'Platform record', earned: 0.5, lv: 'sys', note: 'Active member' },
  { id: 'c21', p: 'CP', n: 'Milestone updates on time', pts: 4, full: 'All committed updates filed on time', ev: 'Growth Care record', earned: 0, lv: 'sys', note: 'Starts after funding' },
  { id: 'c22', p: 'CP', n: 'Offline participation', pts: 2, full: 'Attended a Local Day or hosted a visit', ev: 'Event check-in', earned: 0, lv: 'staff', note: 'No visit yet' }
];

export const actions = [
  { id: 'data', title: 'Connect e-invoices and your bank (Open API)', why: 'Turns 6 revenue and cash criteria from Self-declared (60%) into Verified (100%).', go: 'Connect data',
    fx: { c3: { lv: 'sys' }, c7: { lv: 'sys' }, c10: { lv: 'sys' }, c11: { lv: 'sys' }, c12: { lv: 'sys' }, c13: { lv: 'sys' } } },
  { id: 'visit', title: 'Host a field visit', why: 'A score of 70 or more only goes live after a Beneath field associate visits you.', go: 'Book the field visit',
    fx: { c22: { earned: 1, lv: 'staff' } } },
  { id: 'course', title: 'Finish "Finance for non-finance people"', why: 'Adds a certificate (Training) and a third course (Courses completed).', go: 'Open the course',
    fx: { c4: { earned: 1 }, c19: { earned: 1 } } },
  { id: 'reviews', title: 'Collect 2 more verified customer reviews', why: 'Reviews count only when the reviewer has a matching invoice.', go: 'Send review link',
    fx: { c15: { earned: 1 } } },
  { id: 'forum', title: 'Answer 3 questions in your forums', why: 'Reaching "Helpful member" fills the Forum reputation criterion.', go: 'Go to forums',
    fx: { c20: { earned: 1 } } }
];

// Sample investors and companies: true when the sample side is already interested, so a like becomes a mutual match.
export const partners = {
  khoa: true, ha: true, tam: false, bao: false, yen: false, duc: false, lan: false, phuong: false,
  'son-moc': true, 'muong-lo': true, 'lai-chau': false, 'dien-bien': false, 'moc-chau': false, 'sa-pa': false, 'thu-bon': false, agrisense: false
};

// Lessons in each course and how many the sample account starts with.
export const courses = { k1: [6, 2], k2: [4, 4], k3: [3, 3], k4: [5, 1], k5: [3, 3], k6: [4, 2], k7: [4, 0], k8: [3, 0] };

export const questions = [
  { g: 'Size', q: 'How many employees are on social insurance?', o: ['Under 10', '10–49', '50–99', '100 or more'], a: 1 },
  { g: 'Size', q: 'What was revenue over the last 12 months?', o: ['None yet', 'Under VND 1 bn', 'VND 1–10 bn', 'Over VND 10 bn'], a: 2 },
  { g: 'Sector', q: 'What is your main sector?', o: ['Specialty farm produce', 'OCOP products', 'Handicrafts', 'Community tourism', 'Applied technology', 'Other'], a: 0 },
  { g: 'Stage', q: 'What legal form does the business have?', o: ['Not yet registered', 'Household business', 'Company', 'Cooperative'], a: 2 },
  { g: 'Stage', q: 'Does the product have regular paying customers?', o: ['Not yet', 'A few first buyers', 'Yes, most sales repeat'], a: 2 },
  { g: 'Innovation', q: 'How is the product different from similar local products?', o: ['Nothing clear yet', 'Customers notice it', 'Certified or hard to copy'], a: 2 },
  { g: 'Scaling', q: 'With capital, where would you grow first?', o: ['New markets', 'Production capacity', 'Sales channels'], a: 1 },
  { g: 'Scaling', q: 'In how many provinces do you sell?', o: ['1', '2–3', '4 or more'], a: 2 },
  { g: 'Finance', q: 'How much capital do you need?', o: ['Under VND 500 m', 'VND 0.5–1 bn', 'VND 1–2 bn', 'Over VND 2 bn'], a: 2 },
  { g: 'Finance', q: 'Equity or a convertible loan?', o: ['Equity', 'Convertible loan', 'Either', 'Loan only'], a: 0 },
  { g: 'Finance', q: 'Which of these do you use? Pick all that apply.', o: ['E-invoices', 'Separate bank account', 'Accounting software'], a: [0, 1], multi: true },
  { g: 'Impact', q: 'How many local households earn income through you?', o: ['Under 10', '10–49', '50 or more'], a: 1 },
  { g: 'Founder', q: 'Besides capital, what help do you want most?', o: ['Distribution', 'Finance', 'Branding', 'Operations'], a: 0 }
];
