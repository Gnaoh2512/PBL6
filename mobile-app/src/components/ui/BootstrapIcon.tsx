// Same icon font as the web (Bootstrap Icons 1.11.3, MIT). Names are the web's `bi-*` classes without the prefix.
// To use another icon, add its codepoint from bootstrap-icons/font/bootstrap-icons.json.
import { createIconSet } from '@expo/vector-icons';

const GLYPHS = {
  'grid': 62460,
  'calendar-check': 61922,
  'stars': 62857,
  'gem': 62438,
  'person-circle': 62679,
  'door-open': 62216,
  'person-plus': 62685,
  'cash-coin': 63026,
  'calendar-week': 61939,
  'bell': 61834,
  'tools': 62939,
  'cpu': 62166,
  'bar-chart-line': 61820,
  'people': 62672,
  'clock-history': 62098,
  'door-closed': 62214,
  'cup-hot': 63467,
  'ticket-perforated': 63178,
  'grid-3x3-gap': 62457,
  'grid-3x3-gap-fill': 62456,
  'house': 62501,
  'person': 62689,
  'shield-check': 62767,
  'arrow-left': 61743,
  'box-arrow-right': 61891,
};

export type BiName = keyof typeof GLYPHS;
export const BootstrapIcon = createIconSet(GLYPHS, 'bootstrap-icons', require('../../assets/fonts/bootstrap-icons.ttf'));
