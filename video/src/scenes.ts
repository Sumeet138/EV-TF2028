// The video, scene by scene, following docs/demo-script.md in order. Captions are the script's lines, shortened only
// where a sentence would not fit a caption; every figure is the one the script and the app show.
// A shot scene shows public/shots/<shot>.png (made by scripts/capture.mjs) with its recorded focus box and clicks.
import { FPS } from './theme';

export type Objective = 'O1' | 'O2' | 'O3' | 'O4' | 'O5' | null;

export type Scene =
  | { kind: 'title'; id: string; title: string; sub: string; seconds: number }
  | { kind: 'chapter'; id: string; obj: Exclude<Objective, null>; title: string; sub: string; seconds: number }
  | { kind: 'shot'; id: string; shot: string; obj: Objective; chip: string; captions: string[]; zoom?: boolean }
  | { kind: 'brief'; id: string; shot: string; obj: Objective; chip: string; captions: string[] }
  | { kind: 'end'; id: string; seconds: number };

export const SCENES: Scene[] = [
  { kind: 'title', id: 'title', title: 'Where India’s next chargers should go', sub: 'EV Infra Map India · Techfest 2026-27 finale · Challenge 1', seconds: 4 },
  { kind: 'shot', id: 'hook', shot: 'hook', obj: null, chip: 'The question', captions: [
    '755 modelled EVs share each charger in Amravati. The district median is 174.',
    'Chargers in India are not where the EVs are, and nobody could see that in one place.',
    'We walk the brief’s five objectives on one state: Maharashtra, Pune against Amravati.',
  ] },

  { kind: 'chapter', id: 'c1', obj: 'O1', title: 'Integrated chargers', sub: 'Six public lists, one deduplicated dataset', seconds: 2.6 },
  { kind: 'shot', id: 'o1-data', shot: 'o1-data', obj: 'O1', chip: 'Data page', captions: [
    'Six public sources: 38,824 listings, 38,812 inside India.',
    'Merged into 31,259 stations: within 30 m, or 100 m with similar names.',
    'That is 59.3% of the official 52,718 (Lok Sabha, 21 Jul 2026). The share stays on screen everywhere.',
  ] },
  { kind: 'shot', id: 'o1-sources', shot: 'o1-sources', obj: 'O1', chip: 'Sources', captions: [
    'Every source with its snapshot date and its share of the official count.',
    'A gap can be missing data, not a missing charger. Zeon is listed as pending, not counted.',
  ] },
  { kind: 'shot', id: 'o1-api', shot: 'o1-api', obj: 'O1', chip: 'Download and API', captions: [
    'The same rows as a CSV download and a read-only API. Copy any route in one click.',
  ] },
  { kind: 'shot', id: 'o1-json', shot: 'o1-json', obj: 'O1', chip: '/api/chargers', captions: [
    'Same rows in both: id, location, source, operator and district.',
    'No station names, phone numbers or contacts. The BEE snapshot holds them, so we drop them.',
  ] },

  { kind: 'chapter', id: 'c2', obj: 'O2', title: 'EVs against chargers', sub: 'Modelled demand, measured supply, checked against RTO counts', seconds: 2.6 },
  { kind: 'shot', id: 'o2-pune', shot: 'o2-pune', obj: 'O2', chip: 'Map · EVs and chargers', captions: [
    'VAHAN gives EVs per state. Maharashtra has 12,18,821, measured.',
    'We split them across districts with RTO registrations, so district EVs are modelled, and labelled that way.',
    'Pune: 3,04,876 modelled EVs, 1,802 stations, 118 per charger.',
  ] },
  { kind: 'shot', id: 'o2-amravati', shot: 'o2-amravati', obj: 'O2', chip: 'Map · Amravati', captions: [
    'Amravati: 37,744 modelled EVs, 35 stations, 755 per charger. Under-served.',
  ] },
  { kind: 'shot', id: 'o2-rto', shot: 'o2-rto', obj: 'O2', chip: 'Method · RTO check', captions: [
    'Round 1 promised a check against real RTO counts. Maharashtra: 15.5% weighted error over 30 districts; the state total is −4.7%.',
    'All India: 610 districts, 19.4%. Pune +7.8%, Amravati +14.7%, so read both as upper estimates.',
  ] },

  { kind: 'chapter', id: 'c3', obj: 'O3', title: 'Gaps', sub: 'Districts and national highways', seconds: 2.6 },
  { kind: 'shot', id: 'o3-gap', shot: 'o3-gap', obj: 'O3', chip: 'Map · Gap score', captions: [
    'Gap score 89.4 of 100: the worst of all 735 districts.',
    '15.4 km to the nearest charger on average; 3% of the district meets the 3 km urban norm (MoP guidelines, 2022, amended 2023).',
    'Pune scores 50.6, band 3. Amravati’s confidence is high: an exact census match and matched RTOs.',
  ] },
  { kind: 'shot', id: 'o3-links', shot: 'o3-links', obj: 'O3', chip: 'Map links', captions: [
    'Open in Google Maps or Street View, straight from the panel, to see the ground.',
  ] },
  { kind: 'shot', id: 'o3-satellite', shot: 'o3-satellite', obj: 'O3', chip: 'Satellite', captions: [
    'Satellite imagery on demand; roads and highways stay drawn above the district colours.',
  ], zoom: false },
  { kind: 'shot', id: 'o3-corridors', shot: 'o3-corridors', obj: 'O3', chip: 'Corridors · NH 27', captions: [
    'Highways against the 25 km spacing norm, on MoRTH GatiShakti geometry from June 2022. Lengths are lower bounds.',
    'NH 27 needs 30 more stations, the most of 18 corridors, which need 219. Its longest stretch without a charger: 170 km.',
  ] },
  { kind: 'shot', id: 'o3-sites', shot: 'o3-sites', obj: 'O3', chip: 'Candidate sites', captions: [
    '256 candidate sites: 161 urban, 95 on corridors at 60 or 120 kW, each within 5 km of its highway.',
    'Amravati’s corridor site sits on NH 53, next to a substation. Every site carries a grid tag: near, medium or far.',
  ] },

  { kind: 'chapter', id: 'c4', obj: 'O4', title: '2030 need', sub: 'An estimate with its range, and a backtest', seconds: 2.6 },
  { kind: 'shot', id: 'o4-planner', shot: 'o4-planner', obj: 'O4', chip: 'Planner · Amravati, 2030', captions: [
    'Amravati needs 2,759 chargers added by 2030, modelled. Range: 2,156 to 3,173.',
    'Pune needs 13,669, range 9,646 to 16,419. We never quote the base without the range.',
  ] },
  { kind: 'shot', id: 'o4-slider', shot: 'o4-slider', obj: 'O4', chip: 'Every input is editable', captions: [
    'Public charging share from 15% to 20%: Amravati’s need rises to 3,715, and the change is listed.',
    'Utilisation of 15% is a 2035 target, ramping from 4.5% today.',
  ] },
  { kind: 'shot', id: 'o4-backtest', shot: 'o4-backtest', obj: 'O4', chip: 'Method · Backtest', captions: [
    'Fitted to 2023, the curve ran 16.7% high on 2024 national stock and 47.0% on 2025.',
    'Maharashtra’s share held within 1.5%, so we read the forecast as an upper-leaning path.',
  ] },

  { kind: 'chapter', id: 'c5', obj: 'O5', title: 'Planning output', sub: 'What a funding meeting can use', seconds: 2.6 },
  { kind: 'shot', id: 'o5-fund', shot: 'o5-fund', obj: 'O5', chip: 'Fund these first', captions: [
    'Ranked by chargers to add times gap band, the top 15 districts hold 17% of India’s 2030 shortfall of 7,31,524.',
    'Pune is 3rd, Nagpur 6th, Kolhapur 15th. Amravati ranks 36th: worst gap, smaller absolute need.',
  ] },
  { kind: 'shot', id: 'o5-scorecard', shot: 'o5-scorecard', obj: 'O5', chip: 'Scorecard', captions: [
    'Installed is not working: on 1 Mar 2026, 82% of oil-company stations were operational.',
  ] },
  { kind: 'shot', id: 'o5-uptime', shot: 'o5-uptime', obj: 'O5', chip: 'Effective chargers', captions: [
    'Maharashtra: 79.6%. Amravati’s 35 stations are 28 effective chargers, oil-company only, never used in planner maths.',
    'PM E-DRIVE: 6,562 public chargers sanctioned, 0 installed, as reported in August 2026.',
  ] },
  { kind: 'shot', id: 'o5-city', shot: 'o5-city', obj: 'O5', chip: 'City scope · Pune', captions: [
    'Inside Pune’s GHSL urban centre: 1,388 stations and 69 modelled EVs per charger, against 118 for the district.',
  ] },
  { kind: 'brief', id: 'o5-brief', shot: 'o5-brief', obj: 'O5', chip: 'Print district brief', captions: [
    'One A4 page: numbers, drivers, the 2030 range and type split, top sites with map links,',
    'every assumption that was changed, and the sources.',
  ] },
  { kind: 'end', id: 'end', seconds: 11 },
];

/** Reading time: about 2.8 words a second plus a beat for the camera; at least 3 s a caption. */
export function sceneFrames(s: Scene): number {
  if (s.kind === 'title' || s.kind === 'chapter' || s.kind === 'end') return Math.round(s.seconds * FPS);
  return s.captions.reduce((a, c) => a + captionFrames(c), 0) + Math.round(1.3 * FPS);
}
export function captionFrames(text: string): number {
  const words = text.split(/\s+/).length;
  return Math.round(Math.max(3, words / 2.8 + 0.7) * FPS);
}
export const TRANSITION = 12; // frames of cross-fade between scenes
export const totalFrames = () => SCENES.reduce((a, s) => a + sceneFrames(s), 0) - TRANSITION * (SCENES.length - 1);
