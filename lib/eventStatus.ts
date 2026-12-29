import { formatEventStart } from './eventTime';
import type { SportEvent } from './services/sportsData';

export function formatEventStatus(event: SportEvent, now: Date = new Date()): string {
  if (event.completed) {
    if (event.awayScore != null && event.homeScore != null) {
      return `Final · ${event.awayScore}-${event.homeScore}`;
    }
    return 'Final';
  }

  const start = formatEventStart(event.commenceTime, now);
  if (start.isLive && event.awayScore != null && event.homeScore != null) {
    return `LIVE · ${event.awayScore}-${event.homeScore}`;
  }
  return start.label;
}
