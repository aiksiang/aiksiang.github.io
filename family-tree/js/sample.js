// An invented family to look around in before signing in. Nothing here is saved anywhere.
const P = {
  au: 'Augusto /Pereira/', be: 'Beatriz /Xavier/', bt: '/Lim/ Boon Teck', se: '/Goh/ Siew Eng', he: 'Helena /Pereira/', ar: 'Arthur /Collins/', ra: 'Rafael /Pereira/', to: 'Tomás /Pereira/', me: '/Lim/ Mei Ling',
  kw: '/Lim/ Kok Wah', ro: 'Rose /Fernandez/', sl: '/Lim/ Siew Lan', da: 'David /Collins/', mg: 'Margaret /Collins/', cl: 'Clara /Pereira/', dn: 'Daniel /Okafor/', mc: 'Marcus /Pereira/', in: 'Ingrid /Solberg/',
  el: 'Elena /Pereira/', ad: 'Adrian /Lim/', na: 'Naomi /Okafor/', jo: 'Jonas /Weber/', sa: 'Samuel /Okafor/', th: 'Theo /Pereira/', as: 'Astrid /Pereira/', id: 'Ida /Weber/', le: 'Leo /Weber/'
};
const F = ['au be he ra to', 'bt se me kw sl', 'he ar da mg', 'to me cl mc el', 'kw ro ad', 'cl dn na sa', 'mc in th as', 'na jo id le'].map((f) => f.split(' '));
// Born, and died where there is a second year.
const L = { au: '1905 1978', be: '1910 1996', bt: '1908 1981', se: '1912 2001', he: '1933', ar: '1930 2011', ra: '1941', to: '1936 2015', me: '1939', kw: '1935 2019', ro: '1938', sl: '1943', da: '1959', mg: '1962', cl: '1963', dn: '1961', mc: '1966', in: '1968', el: '1971', ad: '1967', na: '1991', jo: '1990', sa: '1994', th: '1998', as: '2001', id: '2019', le: '2022' };
const life = (k) => { const [born, died] = L[k].split(' '); return ['1 BIRT', `2 DATE 12 MAR ${born}`, ...(died ? ['1 DEAT', `2 DATE 5 SEP ${died}`] : [])]; };
export const SAMPLE = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8',
  ...Object.entries(P).flatMap(([k, n]) => [`0 @${k}@ INDI`, `1 NAME ${n}`, ...life(k)]),
  ...F.flatMap(([a, b, ...kids], i) => [`0 @F${i}@ FAM`, `1 HUSB @${a}@`, `1 WIFE @${b}@`, ...kids.map((k) => `1 CHIL @${k}@`)]), '0 TRLR'].join('\n');
