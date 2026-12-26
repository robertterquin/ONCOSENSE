import { CRISIS_LINE } from '@/constants/crisis';
import { initials, questionMeta } from '@/lib/community';
import {
  callLabel,
  cancerKeyword,
  HELP_SECTIONS,
  helpSectionsFor,
  isNear,
  matchesResource,
  regionFor,
  supportGroupsFor,
} from '@/lib/help';
import { normalizeDialNumber, normalizeWebUrl } from '@/lib/links';
import { FORUM_CATEGORIES } from '@/types/question';

describe('regions for the Near filter', () => {
  it('maps the locations in the resources table', () => {
    expect(regionFor('Metro Manila')).toBe('Metro Manila');
    expect(regionFor('Quezon City')).toBe('Metro Manila');
    expect(regionFor('Manila')).toBe('Metro Manila');
    expect(regionFor('Pampanga')).toBe('Central Luzon');
    expect(regionFor('San Fernando, Pampanga')).toBe('Central Luzon');
    expect(regionFor('Cebu City')).toBe('Cebu');
    expect(regionFor('San Fernando, Cebu')).toBe('Cebu');
    expect(regionFor('Davao City')).toBe('Davao');
    expect(regionFor('Philippines')).toBe('Nationwide');
    expect(regionFor('Online & Local')).toBe('Online');
    expect(regionFor('Iloilo')).toBeNull();
    expect(regionFor(null)).toBeNull();
  });

  it('shows nationwide and online help everywhere, and unknown places only for all', () => {
    expect(isNear({ location: 'Cebu City' }, 'Cebu')).toBe(true);
    expect(isNear({ location: 'Cebu City' }, 'Davao')).toBe(false);
    expect(isNear({ location: 'Philippines' }, 'Davao')).toBe(true);
    expect(isNear({ location: 'Online' }, 'Metro Manila')).toBe(true);
    expect(isNear({ location: 'Philippines' }, 'Online')).toBe(false);
    expect(isNear({ location: 'Online' }, 'Nationwide')).toBe(false);
    expect(isNear({ location: 'Online' }, 'Online')).toBe(true);
    expect(isNear({ location: 'Philippines' }, 'Nationwide')).toBe(true);
    expect(isNear({ location: 'Iloilo' }, 'Cebu')).toBe(false);
    expect(isNear({ location: 'Iloilo' }, null)).toBe(true);
  });

  it('opens screening centers from Learn', () => {
    expect(HELP_SECTIONS.find((s) => s.key === 'screening')?.type).toBe('screening_center');
    const keys = (focus: Parameters<typeof helpSectionsFor>[0]) =>
      helpSectionsFor(focus).map((s) => s.key);
    expect(keys('learning')).toEqual(['hotlines', 'screening', 'costs', 'groups']);
    expect(keys('treatment')).toEqual(['hotlines', 'costs', 'groups', 'screening']);
    expect(keys('finished')).toEqual(['hotlines', 'costs', 'groups', 'screening']);
  });
});

describe('crisis line', () => {
  it('stays the NCMH Crisis Hotline, dialable as written', () => {
    expect(CRISIS_LINE.display).toBe('0917-899-8727');
    expect(CRISIS_LINE.dial).toBe(CRISIS_LINE.display.replace(/\D/g, ''));
    expect(CRISIS_LINE.name).toContain('NCMH');
  });

  it('gives call buttons a full label', () => {
    expect(callLabel({ name: 'Philippine Cancer Society', phone: '(02) 8508-7777' })).toBe(
      'Call Philippine Cancer Society, (02) 8508-7777',
    );
  });
});

describe('question rows', () => {
  const now = new Date(2026, 9, 24, 14, 0);
  it('says answers, helpful count and time', () => {
    expect(
      questionMeta({ answerCount: 3, upvotes: 5, createdAt: new Date(2026, 9, 24, 12, 0) }, now),
    ).toBe('3 answers · 5 found this helpful · 2 hours ago');
    expect(
      questionMeta(
        { answerCount: 1, upvotes: 0, createdAt: new Date(2026, 9, 24, 13, 59, 30) },
        now,
      ),
    ).toBe('1 answer · Just now');
    expect(
      questionMeta({ answerCount: 0, upvotes: 1, createdAt: new Date(2026, 9, 20) }, now),
    ).toBe('No answers yet · 1 found this helpful · 4 days ago');
  });

  it('has the redesign topics', () => {
    expect(FORUM_CATEGORIES).toEqual([
      'Symptoms',
      'Diagnosis',
      'Treatment',
      'Mental Health',
      'Lifestyle',
      'Family Support',
    ]);
  });

  it('makes initials', () => {
    expect(initials('Ana Reyes')).toBe('AR');
    expect(initials('  ana ')).toBe('A');
    expect(initials(null)).toBe('?');
  });
});

describe('matchesResource', () => {
  const doh = {
    name: 'Department of Health',
    location: 'Philippines',
    phone: '1555',
    description: 'National health hotline',
  };
  it('matches every typed word against name, place, number and description', () => {
    expect(matchesResource(doh, 'health 1555')).toBe(true);
    expect(matchesResource(doh, '  DEPARTMENT  ')).toBe(true);
    expect(matchesResource(doh, 'health cebu')).toBe(false);
  });
});

describe('support groups on a cancer page', () => {
  const cancers = ['Breast cancer', 'Prostate cancer', 'Lymphoma'];
  const groups = [
    { name: 'ICanServe Foundation', description: 'Breast cancer support community' },
    { name: 'Cancer Warriors Foundation', description: 'Peer support for cancer patients' },
    { name: 'Pink Ribbon Brigade PH', description: 'Online breast cancer survivor community' },
  ];
  const names = (cancer: string) => supportGroupsFor(cancer, groups, cancers).map((g) => g.name);

  it('shows groups about that cancer and general ones', () => {
    expect(names('Breast cancer')).toEqual([
      'ICanServe Foundation',
      'Cancer Warriors Foundation',
      'Pink Ribbon Brigade PH',
    ]);
  });

  it('leaves out groups about another cancer', () => {
    expect(names('Prostate cancer')).toEqual(['Cancer Warriors Foundation']);
  });

  it('uses the first word of the name', () => {
    expect(cancerKeyword('Breast cancer')).toBe('breast');
    expect(cancerKeyword('Lymphoma')).toBe('lymphoma');
  });

  it('uses whole-word matching so substrings like moral or asking do not misclassify groups', () => {
    const allCancers = ['Oral cancer', 'Skin cancer', 'Breast cancer'];
    const trickyGroups = [
      { name: 'Pastoral Care Circle', description: 'Moral support when asking questions' },
      { name: 'Oral Cancer PH', description: 'Peer support for oral cancer survivors' },
    ];
    expect(supportGroupsFor('Breast cancer', trickyGroups, allCancers).map((g) => g.name)).toEqual([
      'Pastoral Care Circle',
    ]);
    expect(supportGroupsFor('Oral cancer', trickyGroups, allCancers).map((g) => g.name)).toEqual([
      'Pastoral Care Circle',
      'Oral Cancer PH',
    ]);
  });
});

describe('links safety helpers', () => {
  it('normalizes web URLs and rejects unsafe schemes', () => {
    expect(normalizeWebUrl('https://www.who.int/health')).toBe('https://www.who.int/health');
    expect(normalizeWebUrl('www.philcancer.org.ph')).toBe('https://www.philcancer.org.ph/');
    expect(normalizeWebUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeWebUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeWebUrl('not a url')).toBeNull();
    expect(normalizeWebUrl('')).toBeNull();
  });

  it('extracts a single dialable phone number and rejects too-short strings', () => {
    expect(normalizeDialNumber('(02) 8508-7777 / 8508-7778')).toBe('0285087777');
    expect(normalizeDialNumber('+63 (02) 8554-8400 loc. 2045')).toBe('+630285548400');
    expect(normalizeDialNumber('1553; 0917-899-8727')).toBe('1553');
    expect(normalizeDialNumber('155 + 911')).toBe('155911');
    expect(normalizeDialNumber('N/A')).toBeNull();
    expect(normalizeDialNumber('12')).toBeNull();
  });
});
