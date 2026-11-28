// A scripted, fictional central-bank press conference used for demos and the
// simulator. Every line is written for Blyrk; it does not quote any real person.
// `pct` is the scripted market move (vs. the price when the replay started) that
// the replay applies from that second on, so price reactions look realistic.

export interface ScriptLine {
  at: number // seconds from start
  who: string
  text: string
  pct?: number
}

export const DEMO_EVENT_NAME = 'FOMC presser'

export const DEMO_SCRIPT: ScriptLine[] = [
  { at: 1, who: 'CHAIR', text: 'Good afternoon. My colleagues and I remain squarely focused on our dual mandate.' },
  { at: 6, who: 'CHAIR', text: 'Today the Committee decided to hold the target range steady.', pct: 0.1 },
  { at: 11, who: 'CHAIR', text: 'Inflation has eased over the past year but remains somewhat elevated.' },
  { at: 16, who: 'REPORTER', text: 'Is a cut in December still on the table?' },
  { at: 20, who: 'CHAIR', text: 'A further reduction in December is not a foregone conclusion. Far from it.', pct: -0.6 },
  { at: 26, who: 'CHAIR', text: 'Several participants felt it would not be appropriate to cut again this year.', pct: -1.1 },
  { at: 33, who: 'CHAIR', text: 'We will be guided by the data, meeting by meeting.', pct: -1.4 },
  { at: 38, who: 'REPORTER', text: 'What about the balance sheet?' },
  { at: 42, who: 'CHAIR', text: 'We have decided to conclude balance sheet runoff on December first.', pct: -1.2 },
  { at: 48, who: 'CHAIR', text: 'Reserves are approaching levels we judge to be ample.', pct: -0.6 },
  { at: 53, who: 'CHAIR', text: 'Liquidity conditions should remain supportive into the new year.', pct: -0.2 },
  { at: 59, who: 'REPORTER', text: 'Are you worried about the labor market?' },
  { at: 63, who: 'CHAIR', text: 'Hiring has slowed and downside risks to employment have risen.', pct: -0.5 },
  { at: 68, who: 'CHAIR', text: 'But we do not see a recession in our baseline.', pct: -0.3 },
  { at: 73, who: 'CHAIR', text: 'Thank you. That concludes today’s press conference.', pct: -0.2 },
]

export const DEMO_DURATION = 78
