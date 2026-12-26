/**
 * The hostel's local calendar day. Menus are planned Monday to Sunday in the
 * hostel's own time, so "today" must not be taken from UTC: in India, UTC is
 * still on the previous day until 5:30 AM.
 *
 * Every hostel is in India for now. A hostel elsewhere would need a per-hostel
 * setting.
 */
export const HOSTEL_TIME_ZONE = 'Asia/Kolkata';

export function hostelToday(now: Date = new Date(), timeZone: string = HOSTEL_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;

  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return {
    /** YYYY-MM-DD in the hostel's time zone. */
    date: `${get('year')}-${get('month')}-${get('day')}`,
    /** 0 = Monday ... 6 = Sunday, matching the menu's slot order. */
    dayIndex: weekdays.indexOf(get('weekday')),
  };
}
