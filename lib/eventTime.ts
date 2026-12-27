export interface EventStartDisplay {
  label: string;
  isLive: boolean;
  startsSoon: boolean;
  clock: string;
}

function padClock(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayDiff(from: Date, to: Date): number {
  const ms = startOfDay(to).getTime() - startOfDay(from).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export function formatEventStart(isoString: string, now: Date = new Date()): EventStartDisplay {
  const start = new Date(isoString);
  if (Number.isNaN(start.getTime())) {
    return { label: 'TBD', isLive: false, startsSoon: false, clock: '' };
  }

  const clock = padClock(start);
  const diffMs = start.getTime() - now.getTime();

  if (diffMs <= 0) {
    return {
      label: `LIVE · Started ${clock}`,
      isLive: true,
      startsSoon: false,
      clock,
    };
  }

  const diffMins = Math.max(1, Math.round(diffMs / (1000 * 60)));
  if (diffMins < 60) {
    return {
      label: `Starts in ${diffMins}m`,
      isLive: false,
      startsSoon: true,
      clock,
    };
  }

  const days = dayDiff(now, start);
  if (days === 0) {
    return { label: `Today · ${clock}`, isLive: false, startsSoon: false, clock };
  }
  if (days === 1) {
    return { label: `Tomorrow · ${clock}`, isLive: false, startsSoon: false, clock };
  }

  const dateLabel = start.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return {
    label: `${dateLabel} · ${clock}`,
    isLive: false,
    startsSoon: false,
    clock,
  };
}
