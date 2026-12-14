export const groups = {
  Vowels: [...'aeiou'],
  Consonants: [...'bcdfghjklmnpqrstvwxyz'],
  Punctuation: Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33)).filter(c => !/[a-z0-9]/i.test(c)),
  Numbers: [...'0123456789']
};

// Each row runs from vowels through consonants, punctuation, and numerals.
const palettes = {
  Cloud: [ ['#638bac', '#9baee1'], ['#12a4cb', '#649be2', '#4e3ebd'], ['#c53cbf', '#ed5b8b', '#d53755'], ['#d84535', '#efa04d', '#f6ce71'] ],
  Sunset: [ ['#b7295c', '#f37568'], ['#c84b32', '#dd7137', '#f4b448'], ['#553797', '#99438a', '#df687a'], ['#e78b29', '#f9d758'] ],
  Forest: [ ['#526d43', '#a8ac71'], ['#184d40', '#377c50', '#98ae4b'], ['#61413c', '#a87357', '#ce9a69'], ['#657053', '#cbb47b'] ],
  Pastel: [ ['#aaa9d1', '#dac1dc'], ['#9abbbd', '#c1d3ad', '#adc6de'], ['#c99db1', '#e8c1c4', '#f0d1b5'], ['#d8a9a2', '#e7d39b'] ],
  Ocean: [ ['#234b9a', '#418ac3'], ['#173f78', '#168cac', '#64cdd3'], ['#1b6c76', '#52b4ae', '#a5e0cf'], ['#305eac', '#559cec', '#8eded6'] ],
  Rainbow: [ ['#e43b44', '#eb852c'], ['#ed9538', '#e4c341', '#63a951', '#1c9a80'], ['#1793b4', '#335ecc', '#7041c1', '#ab43b7'], ['#a741b0', '#dd4b91', '#ed6263'] ]
};

function mix(stops, position) {
  const step = position * (stops.length - 1);
  const start = Math.min(Math.floor(step), stops.length - 2);
  const percent = step - start;
  return '#' + [1, 3, 5].map(offset => {
    const a = parseInt(stops[start].slice(offset, offset + 2), 16);
    const b = parseInt(stops[start + 1].slice(offset, offset + 2), 16);
    return Math.round(a + (b - a) * percent).toString(16).padStart(2, '0');
  }).join('');
}

const alphabet = Object.values(groups);
const matches = new Map(alphabet.flatMap((group, kind) => group.map((character, index) => [character, [kind, index / (group.length - 1)]])));

export function colorFor(character, palette, custom) {
  const canonical = character.normalize('NFC');
  if (palette === 'Custom' && Object.hasOwn(custom, canonical)) return custom[canonical];
  const normalized = canonical.toLowerCase();
  const hash = [...normalized].reduce((number, symbol) => (number * 31 + symbol.codePointAt(0)) >>> 0, 0);
  const fallbackGroup = /^\p{L}/u.test(normalized) ? 1 : /^\p{N}/u.test(normalized) ? 3 : 2;
  const [group, position] = matches.get(normalized) ?? [fallbackGroup, (hash % 1009) / 1008];
  return mix((palettes[palette] ?? palettes.Cloud)[group], position);
}

export function paletteStops(name) {
  return (palettes[name] ?? palettes.Cloud).flat();
}
