/**
 * The festive season on the public site: snow, lights and a Santa hat on the badge
 * at Christmas; falling paper, fireworks and a party hat at New Year. It follows
 * Uganda's date on every request, so it starts, changes and ends by itself each
 * year. The dates match the Sir Apollo Kaggwa Schools websites.
 */
export type FestiveSeason = 'christmas' | 'newyear';

// Month and day, both included.
const CHRISTMAS_FROM = '12-10';
const NEW_YEAR_FROM = '12-31';
const NEW_YEAR_UNTIL = '01-06';

/** "YYYY-MM-DD" in Kampala, whatever the server's clock is set to. */
function ugandaDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** @param preview look at a season outside its dates (?festive=newyear) */
export function festiveSeason(preview?: string | null, now = new Date()): FestiveSeason | null {
  if (preview === 'christmas' || preview === 'newyear') return preview;
  const day = ugandaDate(now).slice(5);
  if (day >= NEW_YEAR_FROM || day <= NEW_YEAR_UNTIL) return 'newyear';
  return day >= CHRISTMAS_FROM ? 'christmas' : null;
}

/** "Merry Christmas" on the days of Christmas only; from 31 December the year to come. */
export function festiveGreeting(season: FestiveSeason, now = new Date()): string {
  const date = ugandaDate(now);
  const day = date.slice(5);
  if (season === 'newyear') {
    const year = Number(date.slice(0, 4));
    return `Happy New Year ${day.startsWith('12') ? year + 1 : year}`;
  }
  return ['12-24', '12-25', '12-26'].includes(day) ? 'Merry Christmas' : "Season's greetings";
}
