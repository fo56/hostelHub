/**
 * Today's date (YYYY-MM-DD) in the hostel's own time. Don't take it from UTC:
 * in India, UTC is still on the previous day until 5:30 AM.
 *
 * Every hostel is in India for now. A hostel elsewhere would need a per-hostel
 * setting.
 */
export const hostelToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
