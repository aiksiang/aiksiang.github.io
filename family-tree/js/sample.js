// An invented family to look around in before signing in. Nothing here is saved anywhere.
const P = {
  au: 'Augusto /Pereira/', be: 'Beatriz /Xavier/', bt: '/Lim/ Boon Teck', se: '/Goh/ Siew Eng', he: 'Helena /Pereira/', ar: 'Arthur /Collins/', ra: 'Rafael /Pereira/', to: 'Tomás /Pereira/', me: '/Lim/ Mei Ling',
  kw: '/Lim/ Kok Wah', ro: 'Rose /Fernandez/', sl: '/Lim/ Siew Lan', da: 'David /Collins/', mg: 'Margaret /Collins/', cl: 'Clara /Pereira/', dn: 'Daniel /Okafor/', mc: 'Marcus /Pereira/', in: 'Ingrid /Solberg/',
  el: 'Elena /Pereira/', ad: 'Adrian /Lim/', na: 'Naomi /Okafor/', jo: 'Jonas /Weber/', sa: 'Samuel /Okafor/', th: 'Theo /Pereira/', as: 'Astrid /Pereira/', id: 'Ida /Weber/', le: 'Leo /Weber/'
};
const F = ['au be he ra to', 'bt se me kw sl', 'he ar da mg', 'to me cl mc el', 'kw ro ad', 'cl dn na sa', 'mc in th as', 'na jo id le'].map((f) => f.split(' '));
export const SAMPLE_ME = '@na@';
export const SAMPLE = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8',
  ...Object.entries(P).flatMap(([k, n]) => [`0 @${k}@ INDI`, `1 NAME ${n}`]),
  ...F.flatMap(([a, b, ...kids], i) => [`0 @F${i}@ FAM`, `1 HUSB @${a}@`, `1 WIFE @${b}@`, ...kids.map((k) => `1 CHIL @${k}@`)]), '0 TRLR'].join('\n');
