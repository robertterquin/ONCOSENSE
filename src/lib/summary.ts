import { lightPalette } from '@/theme/palette';
import type { Appointment } from '@/types/appointment';
import type { JourneyEntry } from '@/types/journeyEntry';
import { treatmentTypeLabel, type Treatment } from '@/types/treatment';

import { addDays, formatLongDate, formatShortDate, formatTime, isSameDay } from './dates';
import { FOCUS_OPTIONS, type JourneyFocus } from './focus';
import { mostCommonSymptoms } from './journey';
import { MOODS, SLEEP } from './journeyLabels';

// "Share with my doctor" (redesign Phase 4): the facts for a date range, as
// plain lines (the preview, and what tests check) and as HTML for expo-print.

type SummaryInput = {
  name: string;
  focus: JourneyFocus | null;
  cancerName?: string | null;
  diagnosisDate?: Date | null;
  cancerFreeDate?: Date | null;
  days: number;
  now: Date;
  entries: JourneyEntry[];
  treatments: Treatment[];
  appointments: Appointment[];
  includeNotes: boolean;
  questions?: string[];
};

type Trend = 'better' | 'worse' | 'about the same';

export type Summary = {
  name: string;
  focus: JourneyFocus | null;
  focusLabel: string | null;
  cancerName: string | null;
  diagnosisDate: Date | null;
  cancerFreeDate: Date | null;
  from: Date;
  to: Date;
  checkIns: number;
  notesInRange: boolean;
  averages: { mood: number; pain: number; energy: number; sleep: number } | null;
  /** Second half of the range compared with the first; null with too few check-ins. */
  trend: { pain: Trend; energy: Trend } | null;
  symptoms: [string, number][];
  treatments: { name: string; detail: string }[];
  appointments: { title: string; when: string; where: string | null }[];
  notes: { date: string; text: string }[];
  questions?: string[];
};

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Pain going down is better; energy going up is better. Half a point counts as a change. */
function compare(first: number[], second: number[], higherIsBetter: boolean): Trend {
  const change = mean(second) - mean(first);
  if (Math.abs(change) < 0.5) return 'about the same';
  return change > 0 === higherIsBetter ? 'better' : 'worse';
}

export function buildSummary(input: SummaryInput): Summary {
  const to = input.now;
  const from = addDays(new Date(to.getFullYear(), to.getMonth(), to.getDate()), -(input.days - 1));
  const inRange = input.entries
    .filter(
      (entry) => entry.date.getTime() >= from.getTime() && entry.date.getTime() <= to.getTime(),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const averages = inRange.length
    ? {
        mood: round1(mean(inRange.map((e) => e.moodLevel))),
        pain: round1(mean(inRange.map((e) => e.painLevel))),
        energy: round1(mean(inRange.map((e) => e.energyLevel))),
        sleep: round1(mean(inRange.map((e) => e.sleepQuality))),
      }
    : null;

  const middle = Math.floor(inRange.length / 2);
  const trend =
    inRange.length >= 4
      ? {
          pain: compare(
            inRange.slice(0, middle).map((e) => e.painLevel),
            inRange.slice(middle).map((e) => e.painLevel),
            false,
          ),
          energy: compare(
            inRange.slice(0, middle).map((e) => e.energyLevel),
            inRange.slice(middle).map((e) => e.energyLevel),
            true,
          ),
        }
      : null;

  const notesEntries = inRange.filter((entry) => Boolean(entry.notes?.trim()));

  return {
    name: input.name,
    focus: input.focus,
    focusLabel: FOCUS_OPTIONS.find((option) => option.value === input.focus)?.title ?? null,
    cancerName: input.cancerName ?? null,
    diagnosisDate: input.diagnosisDate ?? null,
    cancerFreeDate: input.cancerFreeDate ?? null,
    from,
    to,
    checkIns: inRange.length,
    notesInRange: notesEntries.length > 0,
    averages,
    trend,
    symptoms: mostCommonSymptoms(inRange).slice(0, 5),
    treatments: input.treatments.map((treatment) => ({
      name: treatment.name,
      detail: [
        treatmentTypeLabel(treatment.type),
        `started ${formatShortDate(treatment.startDate)}`,
        treatment.totalSessions
          ? `${treatment.completedSessions} of ${treatment.totalSessions} sessions`
          : null,
        treatment.isActive ? null : 'finished',
      ]
        .filter(Boolean)
        .join(', '),
    })),
    appointments: input.appointments
      .filter((appointment) => appointment.startsAt.getTime() >= to.getTime())
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .slice(0, 5)
      .map((appointment) => ({
        title: appointment.title,
        when: `${formatLongDate(appointment.startsAt)}, ${formatTime(appointment.startsAt)}`,
        where: appointment.location,
      })),
    notes: input.includeNotes
      ? notesEntries.map((entry) => ({
          date: formatShortDate(entry.date),
          text: entry.notes!.trim(),
        }))
      : [],
    questions: input.questions?.filter((q) => q.trim().length > 0) ?? [],
  };
}

const moodWord = (value: number) => MOODS[Math.round(value) - 1]?.label.toLowerCase() ?? '';
const sleepWord = (value: number) => SLEEP[Math.round(value) - 1]?.label.toLowerCase() ?? '';

/** One row of the preview: a label, and a short value beside it or a longer detail under it. */
export type SummaryRow = { label: string; value?: string; detail?: string; trend?: Trend };

// "Hair Loss" reads as "Hair loss"; all-caps words like "UTI" stay as they are.
const sentenceCase = (text: string) =>
  text.replace(/ ([A-Z])(?=[a-z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

/** The summary as headed sections of rows: the on-screen preview of the PDF. */
export function summarySections(summary: Summary): { title: string; rows: SummaryRow[] }[] {
  const range = isSameDay(summary.from, summary.to)
    ? formatLongDate(summary.to)
    : `${formatLongDate(summary.from)} to ${formatLongDate(summary.to)}`;
  const weekly = summary.focus === 'finished';
  const countUnit = (count: number) =>
    weekly ? `${count} check-in${count === 1 ? '' : 's'}` : `${count} day${count === 1 ? '' : 's'}`;
  const sections: { title: string; rows: SummaryRow[] }[] = [
    {
      title: 'About',
      rows: [
        { label: 'Name', value: summary.name },
        ...(summary.cancerName ? [{ label: 'Cancer', value: summary.cancerName }] : []),
        ...(summary.focusLabel ? [{ label: 'Focus', value: summary.focusLabel }] : []),
        ...(summary.diagnosisDate
          ? [{ label: 'Treatment started', value: formatShortDate(summary.diagnosisDate) }]
          : []),
        ...(summary.cancerFreeDate
          ? [{ label: 'Treatment finished', value: formatShortDate(summary.cancerFreeDate) }]
          : []),
        { label: 'Covers', detail: range },
      ],
    },
    {
      title: 'Check-ins',
      rows: summary.averages
        ? [
            { label: weekly ? 'Check-ins logged' : 'Days logged', value: String(summary.checkIns) },
            {
              label: 'Mood',
              value: `${summary.averages.mood} of 5, ${moodWord(summary.averages.mood)}`,
            },
            { label: 'Pain', value: `${summary.averages.pain} of 10`, trend: summary.trend?.pain },
            {
              label: 'Energy',
              value: `${summary.averages.energy} of 10`,
              trend: summary.trend?.energy,
            },
            {
              label: 'Sleep',
              value: `${summary.averages.sleep} of 5, ${sleepWord(summary.averages.sleep)}`,
            },
          ]
        : [{ label: 'No check-ins in this period' }],
    },
  ];
  if (summary.symptoms.length) {
    sections.push({
      title: 'Most common symptoms',
      rows: summary.symptoms.map(([name, count]) => ({
        label: sentenceCase(name),
        value: countUnit(count),
      })),
    });
  }
  if (summary.treatments.length) {
    sections.push({
      title: 'Treatments',
      rows: summary.treatments.map((t) => ({ label: t.name, detail: t.detail })),
    });
  }
  if (summary.appointments.length) {
    sections.push({
      title: 'Upcoming appointments',
      rows: summary.appointments.map((a) => ({
        label: a.title,
        detail: `${a.when}${a.where ? `, ${a.where}` : ''}`,
      })),
    });
  }
  if (summary.questions?.length) {
    sections.push({
      title: 'Questions for my doctor',
      rows: summary.questions.map((question) => ({ label: question })),
    });
  }
  if (summary.notes.length) {
    sections.push({
      title: 'Notes',
      rows: summary.notes.map((n) => ({ label: n.date, detail: n.text })),
    });
  }
  return sections;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A standardized, clinical 1-to-2 page PDF document for physician review. */
export function summaryHtml(summary: Summary): string {
  // Paper is always light; the fonts load from Google Fonts and fall back to the system font offline.
  const p = lightPalette;
  const range = isSameDay(summary.from, summary.to)
    ? formatLongDate(summary.to)
    : `${formatLongDate(summary.from)} to ${formatLongDate(summary.to)}`;

  const painTrendClass =
    summary.trend?.pain === 'better'
      ? 'trend-positive'
      : summary.trend?.pain === 'worse'
        ? 'trend-negative'
        : 'trend-neutral';
  const energyTrendClass =
    summary.trend?.energy === 'better'
      ? 'trend-positive'
      : summary.trend?.energy === 'worse'
        ? 'trend-negative'
        : 'trend-neutral';

  const painTrendSymbol =
    summary.trend?.pain === 'better' ? '↓' : summary.trend?.pain === 'worse' ? '↑' : '→';
  const energyTrendSymbol =
    summary.trend?.energy === 'better' ? '↑' : summary.trend?.energy === 'worse' ? '↓' : '→';

  const metricsHtml = summary.averages
    ? `
    <div class="metrics-grid">
      <div class="metric-card">
        <div class="metric-label">Average pain</div>
        <div class="metric-value">${summary.averages.pain} <span class="metric-unit">/ 10</span></div>
        <div class="metric-trend ${painTrendClass}">
          ${summary.trend ? `${painTrendSymbol} ${summary.trend.pain}` : 'Baseline tracking'}
        </div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Average energy</div>
        <div class="metric-value">${summary.averages.energy} <span class="metric-unit">/ 10</span></div>
        <div class="metric-trend ${energyTrendClass}">
          ${summary.trend ? `${energyTrendSymbol} ${summary.trend.energy}` : 'Baseline tracking'}
        </div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Sleep quality</div>
        <div class="metric-value">${summary.averages.sleep} <span class="metric-unit">/ 5</span></div>
        <div class="metric-sub">${escapeHtml(sleepWord(summary.averages.sleep))}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Overall mood</div>
        <div class="metric-value">${summary.averages.mood} <span class="metric-unit">/ 5</span></div>
        <div class="metric-sub">${escapeHtml(moodWord(summary.averages.mood))}</div>
      </div>
    </div>`
    : `<div class="empty-notice">No check-ins recorded during this period.</div>`;

  const weekly = summary.focus === 'finished';
  const symptomsHtml = summary.symptoms.length
    ? `
    <div class="section-card">
      <h2 class="section-title">Most common symptoms</h2>
      <div class="symptom-list">
        ${summary.symptoms
          .map(([name, count]) => {
            const pct = Math.min(100, Math.round((count / Math.max(1, summary.checkIns)) * 100));
            const countText = weekly
              ? `${count} check-in${count === 1 ? '' : 's'}`
              : `${count} day${count === 1 ? '' : 's'}`;
            return `
            <div class="symptom-item">
              <div class="symptom-header">
                <span class="symptom-name">${escapeHtml(sentenceCase(name))}</span>
                <span class="symptom-meta">${countText} (${pct}%)</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width: ${pct}%;"></div>
              </div>
            </div>`;
          })
          .join('')}
      </div>
    </div>`
    : '';

  const treatmentsHtml = summary.treatments.length
    ? `
    <div class="section-card">
      <h2 class="section-title">Treatments</h2>
      <ul class="treatment-list">
        ${summary.treatments
          .map(
            (t) => `
            <li class="treatment-item">
              <strong>${escapeHtml(t.name)}</strong>: ${escapeHtml(t.detail)}
            </li>`,
          )
          .join('')}
      </ul>
    </div>`
    : '';

  const appointmentsHtml = summary.appointments.length
    ? `
    <div class="section-card">
      <h2 class="section-title">Upcoming appointments</h2>
      <ul class="appointment-list">
        ${summary.appointments
          .map(
            (a) => `
            <li class="appointment-item">
              <strong>${escapeHtml(a.title)}</strong> — ${escapeHtml(a.when)}${a.where ? `, <em>${escapeHtml(a.where)}</em>` : ''}
            </li>`,
          )
          .join('')}
      </ul>
    </div>`
    : '';

  const questionsHtml = summary.questions?.length
    ? `
    <div class="section-card questions-card">
      <h2 class="section-title questions-title">Questions for the doctor</h2>
      <ul class="questions-list">
        ${summary.questions
          .map((q) => `<li class="question-item"><strong>${escapeHtml(q)}</strong></li>`)
          .join('')}
      </ul>
    </div>`
    : '';

  const notesHtml = summary.notes.length
    ? `
    <div class="section-card">
      <h2 class="section-title">Notes</h2>
      <ul class="notes-list">
        ${summary.notes
          .map(
            (n) => `
            <li class="note-item">
              <span class="note-date">${escapeHtml(n.date)}:</span>
              <span class="note-text">${escapeHtml(n.text)}</span>
            </li>`,
          )
          .join('')}
      </ul>
    </div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Health summary for my doctor — OncoSense</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@800&family=Lexend:wght@400;600;800&display=swap">
<style>
  @page { margin: 12mm 14mm; size: portrait; }
  * { box-sizing: border-box; }
  body {
    font-family: Lexend, -apple-system, Roboto, sans-serif;
    color: ${p.ink};
    margin: 0;
    padding: 24px;
    font-size: 13px;
    line-height: 1.5;
    background-color: ${p.surface};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header-card {
    background: ${p.panel};
    color: ${p.onPanel};
    border-radius: 12px;
    padding: 20px 24px;
    margin-bottom: 20px;
  }
  .header-title-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    border-bottom: 1px solid rgba(255, 255, 255, 0.22);
    padding-bottom: 10px;
    margin-bottom: 14px;
  }
  h1 {
    font-family: Figtree, Lexend, sans-serif;
    font-size: 20px;
    font-weight: 800;
    margin: 0;
    letter-spacing: -0.2px;
    color: ${p.onPanel};
  }
  .app-tag {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 1px;
    opacity: 0.85;
  }
  .header-info-grid {
    display: flex;
    justify-content: space-between;
    gap: 16px;
  }
  .info-col {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .info-label {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    opacity: 0.75;
  }
  .info-val {
    font-size: 13px;
    font-weight: 600;
  }
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    margin-bottom: 20px;
  }
  .metric-card {
    background: ${p.ground};
    border: 1px solid ${p.line};
    border-radius: 10px;
    padding: 12px 14px;
    text-align: center;
  }
  .metric-label {
    font-size: 11px;
    font-weight: 600;
    color: ${p.muted};
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }
  .metric-value {
    font-family: Figtree, Lexend, sans-serif;
    font-size: 22px;
    font-weight: 800;
    color: ${p.ink};
    line-height: 1.2;
  }
  .metric-unit {
    font-size: 12px;
    font-weight: 400;
    color: ${p.muted};
  }
  .metric-sub {
    font-size: 11px;
    color: ${p.muted};
    margin-top: 4px;
    text-transform: capitalize;
  }
  .metric-trend {
    display: inline-block;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    margin-top: 6px;
    text-transform: capitalize;
  }
  .trend-positive {
    background: ${p.helpTint};
    color: ${p.onHelpTint};
  }
  .trend-negative {
    background: ${p.dangerTint};
    color: ${p.danger};
  }
  .trend-neutral {
    background: ${p.raised};
    color: ${p.muted};
  }
  .section-card {
    background: ${p.surface};
    border: 1px solid ${p.line};
    border-radius: 10px;
    padding: 14px 16px;
    margin-bottom: 16px;
    page-break-inside: avoid;
  }
  .section-title {
    font-family: Figtree, Lexend, sans-serif;
    font-size: 14px;
    font-weight: 800;
    color: ${p.ink};
    margin: 0 0 10px;
    padding-bottom: 6px;
    border-bottom: 1.5px solid ${p.line};
  }
  .symptom-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .symptom-header {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 3px;
  }
  .symptom-meta {
    color: ${p.muted};
    font-weight: 400;
  }
  .bar-track {
    width: 100%;
    height: 7px;
    background: ${p.line};
    border-radius: 4px;
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: ${p.action};
    border-radius: 4px;
  }
  ul {
    margin: 0;
    padding-left: 20px;
  }
  li {
    margin-bottom: 5px;
  }
  .questions-card {
    border-color: ${p.border};
    background: ${p.actionTint};
  }
  .questions-title {
    color: ${p.onActionTint};
    border-bottom-color: ${p.border};
  }
  .notes-list {
    list-style: none;
    padding: 0;
  }
  .note-item {
    padding: 8px 12px;
    background: ${p.ground};
    border-radius: 6px;
    margin-bottom: 6px;
    font-size: 12px;
  }
  .note-date {
    font-weight: 600;
    color: ${p.action};
    margin-right: 8px;
  }
  .note-text {
    white-space: pre-wrap;
  }
  .empty-notice {
    padding: 16px;
    color: ${p.muted};
    font-style: italic;
    background: ${p.ground};
    border-radius: 8px;
    text-align: center;
    margin-bottom: 16px;
  }
  .footer-notice {
    color: ${p.muted};
    font-size: 11px;
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid ${p.line};
    text-align: center;
  }
</style>
</head>
<body>
  <div class="header-card">
    <div class="header-title-row">
      <h1>Health summary for my doctor</h1>
      <span class="app-tag">OncoSense Report</span>
    </div>
    <div class="header-info-grid">
      <div class="info-col">
        <span class="info-label">Patient</span>
        <span class="info-val">${escapeHtml(summary.name)}</span>
      </div>
      ${
        summary.cancerName
          ? `<div class="info-col">
        <span class="info-label">Cancer</span>
        <span class="info-val">${escapeHtml(summary.cancerName)}</span>
      </div>`
          : ''
      }
      <div class="info-col">
        <span class="info-label">Focus</span>
        <span class="info-val">${escapeHtml(summary.focusLabel ?? 'General Tracking')}${
          summary.cancerFreeDate
            ? ` (finished ${escapeHtml(formatShortDate(summary.cancerFreeDate))})`
            : summary.diagnosisDate
              ? ` (started ${escapeHtml(formatShortDate(summary.diagnosisDate))})`
              : ''
        }</span>
      </div>
      <div class="info-col">
        <span class="info-label">Reporting period</span>
        <span class="info-val">${escapeHtml(range)} (${summary.checkIns} check-in${summary.checkIns === 1 ? '' : 's'})</span>
      </div>
      <div class="info-col">
        <span class="info-label">Generated</span>
        <span class="info-val">${escapeHtml(formatLongDate(summary.to))}</span>
      </div>
    </div>
  </div>

  ${metricsHtml}
  ${questionsHtml}
  ${symptomsHtml}
  ${treatmentsHtml}
  ${appointmentsHtml}
  ${notesHtml}

  <p class="footer-notice note">Made with OncoSense from the check-ins I recorded. It is not a medical record. Intended to facilitate clinical discussion during healthcare consultations.</p>
</body>
</html>`;
}
