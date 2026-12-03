const shanghai = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});

export function mealParts(instant) {
  const parts = Object.fromEntries(shanghai.formatToParts(instant).map(({type,value})=>[type,value]));
  return [parts.year+'-'+parts.month+'-'+parts.day, parts.hour+':'+parts.minute];
}

export function mealShortcut(key, now = new Date()) {
  const [today] = mealParts(now);
  const [tomorrow] = mealParts(new Date(now.getTime()+24*3600000));
  const fixed = {lunch:'12:00', dinner:'18:30'};
  if (key==='soon') return mealParts(new Date(now.getTime()+60*60000));
  if (!Object.hasOwn(fixed,key)) return null;
  const time = fixed[key];
  return [new Date(today+'T'+time+':00+08:00')>now ? today : tomorrow, time];
}

export function matchesMenuQuery(query, ...fields) {
  const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replaceAll('餛飩','馄饨').replaceAll('混沌','馄饨').replaceAll('混饨','馄饨');
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const corpus = fields.map(normalize).join(' ');
  return terms.every(term => corpus.includes(term));
}
