import type {
  DailyScheduleAnalysis,
  DeepWorkSuggestionItem,
  FocusBlockItem,
  FragmentedGapItem,
  GoogleCalendarEvent,
  MeetingItem,
  PlannerPreferences,
  TimelineSlot,
} from '../types/calendar';

const MS_PER_MIN = 60_000;

function diffMinutes(start: Date, end: Date): number {
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / MS_PER_MIN));
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MS_PER_MIN);
}

function clampDate(date: Date, min: Date, max: Date): Date {
  if (date < min) return new Date(min);
  if (date > max) return new Date(max);
  return date;
}

function extractVideoLink(event: GoogleCalendarEvent): string | undefined {
  if (event.hangoutLink) return event.hangoutLink;
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  );
  return videoEntry?.uri;
}

function isEventSelfDeclined(event: GoogleCalendarEvent): boolean {
  const selfAttendee = event.attendees?.find((a) => a.self);
  return selfAttendee?.responseStatus === 'declined';
}

function isFocusEvent(event: GoogleCalendarEvent): boolean {
  if (event.eventType === 'focusTime') return true;
  if (event.extendedProperties?.private?.cadenceType === 'deep_work') {
    return true;
  }

  const title = (event.summary ?? '').toLowerCase();
  const externalAttendees = (event.attendees ?? []).filter((a) => !a.self);
  if (externalAttendees.length > 0) return false;

  return /\b(deep work|focus time|focus block|heads down|maker time|no meetings)\b/.test(
    title
  );
}

interface BusyInterval {
  start: Date;
  end: Date;
  eventTitle: string;
  eventId: string;
  kind: 'meeting' | 'focus_block';
}

function mergeBusyIntervals(intervals: BusyInterval[]): BusyInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime()
  );

  const merged: BusyInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const last = merged[merged.length - 1];
    if (curr.start.getTime() <= last.end.getTime()) {
      if (curr.end.getTime() > last.end.getTime()) {
        last.end = curr.end;
        last.eventTitle = curr.eventTitle;
        last.eventId = curr.eventId;
      }
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function buildDeepWorkSuggestionsForGap(
  gapStart: Date,
  gapEnd: Date,
  minFocusMinutes: number,
  nextMeetingTitle?: string,
  indexSeed = 0
): DeepWorkSuggestionItem[] {
  const rawMinutes = diffMinutes(gapStart, gapEnd);
  if (rawMinutes < minFocusMinutes) return [];

  // Leave a 15-min transition/prep buffer before a following meeting if window allows
  const wantsBuffer = Boolean(nextMeetingTitle) && rawMinutes >= minFocusMinutes + 15;
  const bufferMinutes = wantsBuffer ? 15 : 0;
  const effectiveEnd = addMinutes(gapEnd, -bufferMinutes);
  const usableMinutes = diffMinutes(gapStart, effectiveEnd);

  // If the open window is very long (e.g. > 3.5 hours), suggest crisp structured blocks
  // rather than one giant 7-hour block
  const suggestions: DeepWorkSuggestionItem[] = [];

  if (usableMinutes >= 210) {
    // Split into up to two prime sessions (e.g. Morning 120m + Afternoon 90-120m)
    const firstDuration = Math.min(120, Math.floor(usableMinutes / 2 / 15) * 15);
    const firstEnd = addMinutes(gapStart, firstDuration);
    suggestions.push(
      createSuggestionObject({
        id: `suggest-${gapStart.getTime()}-${indexSeed}-a`,
        windowStart: gapStart,
        windowEnd: firstEnd,
        suggestedStart: gapStart,
        suggestedEnd: firstEnd,
        bufferMinutesBeforeNext: 0,
      })
    );

    // Leave a 30-min break/lunch/admin pause between two long focus blocks
    const secondStart = addMinutes(firstEnd, 30);
    const remaining = diffMinutes(secondStart, effectiveEnd);
    if (remaining >= minFocusMinutes) {
      const secondDuration = Math.min(120, Math.floor(remaining / 15) * 15);
      const secondEnd = addMinutes(secondStart, secondDuration);
      suggestions.push(
        createSuggestionObject({
          id: `suggest-${secondStart.getTime()}-${indexSeed}-b`,
          windowStart: secondStart,
          windowEnd: gapEnd,
          suggestedStart: secondStart,
          suggestedEnd: secondEnd,
          bufferMinutesBeforeNext: diffMinutes(secondEnd, gapEnd),
          nextMeetingTitle,
        })
      );
    }
    return suggestions;
  }

  // Standard single deep-work block trimmed cleanly to 15-min increments if >= 90m
  const cappedDuration =
    usableMinutes > 120 ? 120 : usableMinutes;
  const suggestedEnd = addMinutes(gapStart, cappedDuration);

  suggestions.push(
    createSuggestionObject({
      id: `suggest-${gapStart.getTime()}-${indexSeed}`,
      windowStart: gapStart,
      windowEnd: gapEnd,
      suggestedStart: gapStart,
      suggestedEnd,
      bufferMinutesBeforeNext: diffMinutes(suggestedEnd, gapEnd),
      nextMeetingTitle,
    })
  );

  return suggestions;
}

function createSuggestionObject(params: {
  id: string;
  windowStart: Date;
  windowEnd: Date;
  suggestedStart: Date;
  suggestedEnd: Date;
  bufferMinutesBeforeNext: number;
  nextMeetingTitle?: string;
}): DeepWorkSuggestionItem {
  const hour = params.suggestedStart.getHours();
  const duration = diffMinutes(params.suggestedStart, params.suggestedEnd);
  const windowDuration = diffMinutes(params.windowStart, params.windowEnd);

  let qualityLabel: DeepWorkSuggestionItem['qualityLabel'] = 'Uninterrupted Window';
  let suggestedTitle = 'Deep Work Block';

  if (hour < 12) {
    qualityLabel = 'Prime Morning Focus';
    suggestedTitle = 'Deep Work: Morning Focus';
  } else if (hour >= 13 && hour < 17) {
    qualityLabel = 'Afternoon Deep Block';
    suggestedTitle = 'Deep Work: Afternoon Sprint';
  }

  let reason = `${duration} min of uninterrupted focus`;
  if (params.nextMeetingTitle && params.bufferMinutesBeforeNext >= 10) {
    reason = `${duration} min focus with ${params.bufferMinutesBeforeNext} min prep buffer before ${params.nextMeetingTitle}`;
  } else if (params.nextMeetingTitle) {
    reason = `${duration} min open before ${params.nextMeetingTitle}`;
  }

  return {
    kind: 'deep_work_suggestion',
    id: params.id,
    windowStart: params.windowStart,
    windowEnd: params.windowEnd,
    windowDurationMinutes: windowDuration,
    suggestedStart: params.suggestedStart,
    suggestedEnd: params.suggestedEnd,
    suggestedDurationMinutes: duration,
    suggestedTitle,
    qualityLabel,
    reason,
    bufferMinutesBeforeNext: params.bufferMinutesBeforeNext,
    nextMeetingTitle: params.nextMeetingTitle,
  };
}

export function analyzeDailySchedule(
  date: Date,
  events: GoogleCalendarEvent[],
  preferences: PlannerPreferences
): DailyScheduleAnalysis {
  const workStart = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    preferences.workStartHour,
    0,
    0,
    0
  );
  const workEnd = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    preferences.workEndHour,
    0,
    0,
    0
  );

  const allDayEvents: GoogleCalendarEvent[] = [];
  const meetings: MeetingItem[] = [];
  const focusBlocks: FocusBlockItem[] = [];
  const busyForGapCalc: BusyInterval[] = [];

  for (const event of events) {
    if (!event.start?.dateTime || !event.end?.dateTime) {
      allDayEvents.push(event);
      continue;
    }

    const start = new Date(event.start.dateTime);
    const end = new Date(event.end.dateTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    if (end <= start) continue;

    const durationMinutes = diffMinutes(start, end);
    const declined = isEventSelfDeclined(event);
    const transparent = event.transparency === 'transparent';

    if (isFocusEvent(event) && !declined) {
      const focusItem: FocusBlockItem = {
        kind: 'focus_block',
        id: event.id,
        event,
        title: event.summary?.trim() || 'Deep Work',
        start,
        end,
        durationMinutes,
        createdByCadence:
          event.extendedProperties?.private?.cadenceType === 'deep_work',
      };
      focusBlocks.push(focusItem);
      if (!transparent) {
        busyForGapCalc.push({
          start: clampDate(start, workStart, workEnd),
          end: clampDate(end, workStart, workEnd),
          eventTitle: focusItem.title,
          eventId: event.id,
          kind: 'focus_block',
        });
      }
      continue;
    }

    const attendees = event.attendees ?? [];
    const meetingItem: MeetingItem = {
      kind: 'meeting',
      id: event.id,
      event,
      title: event.summary?.trim() || '(Untitled meeting)',
      start,
      end,
      durationMinutes,
      isBackToBackBefore: false,
      isBackToBackAfter: false,
      isSelfDeclined: declined,
      isTransparent: transparent,
      attendeeCount: attendees.length,
      videoLink: extractVideoLink(event),
    };
    meetings.push(meetingItem);

    if (!declined && !transparent && end > workStart && start < workEnd) {
      busyForGapCalc.push({
        start: clampDate(start, workStart, workEnd),
        end: clampDate(end, workStart, workEnd),
        eventTitle: meetingItem.title,
        eventId: event.id,
        kind: 'meeting',
      });
    }
  }

  // Sort meetings and detect back-to-back clusters (<= 5 min between active meetings)
  meetings.sort((a, b) => a.start.getTime() - b.start.getTime());
  focusBlocks.sort((a, b) => a.start.getTime() - b.start.getTime());

  const activeMeetings = meetings.filter(
    (m) => !m.isSelfDeclined && !m.isTransparent
  );
  let backToBackTransitions = 0;

  for (let i = 0; i < activeMeetings.length - 1; i++) {
    const current = activeMeetings[i];
    const next = activeMeetings[i + 1];
    const gapMins = diffMinutes(current.end, next.start);
    if (gapMins <= 5) {
      current.isBackToBackAfter = true;
      next.isBackToBackBefore = true;
      backToBackTransitions += 1;
    }
  }

  // Compute free intervals within working hours
  const validBusy = busyForGapCalc.filter((b) => b.end > b.start);
  const mergedBusy = mergeBusyIntervals(validBusy);

  const fragmentedGaps: FragmentedGapItem[] = [];
  const deepWorkSuggestions: DeepWorkSuggestionItem[] = [];

  let cursor = new Date(workStart);
  let prevTitle: string | undefined;

  for (let i = 0; i <= mergedBusy.length; i++) {
    const nextBusy = i < mergedBusy.length ? mergedBusy[i] : undefined;
    const gapEnd = nextBusy ? nextBusy.start : workEnd;
    const gapMinutes = diffMinutes(cursor, gapEnd);

    if (gapMinutes >= 10) {
      if (gapMinutes < preferences.minFocusMinutes) {
        const isSandwiched = Boolean(prevTitle && nextBusy);
        const severity: FragmentedGapItem['severity'] =
          gapMinutes <= 25 ? 'sliver' : 'short';

        let recommendation =
          'Too brief for deep work — batch quick messages or take a reset.';
        if (nextBusy && nextBusy.kind === 'meeting') {
          recommendation = `Ideal ${gapMinutes}-min prep buffer before ${nextBusy.eventTitle}.`;
        } else if (isSandwiched) {
          recommendation =
            'Fragmented between blocks — use for async triage or a stretch.';
        }

        const gapItem: FragmentedGapItem = {
          kind: 'fragmented_gap',
          id: `gap-${cursor.getTime()}-${gapEnd.getTime()}`,
          start: new Date(cursor),
          end: new Date(gapEnd),
          durationMinutes: gapMinutes,
          beforeEventTitle: prevTitle,
          afterEventTitle: nextBusy?.eventTitle,
          afterEventId:
            nextBusy?.kind === 'meeting' ? nextBusy.eventId : undefined,
          severity,
          recommendation,
        };
        fragmentedGaps.push(gapItem);

        // Attach preceding gap hint to the upcoming meeting
        if (nextBusy?.kind === 'meeting') {
          const targetMeeting = meetings.find((m) => m.id === nextBusy.eventId);
          if (targetMeeting) {
            targetMeeting.precedingGap = gapItem;
          }
        }
      } else {
        const suggestions = buildDeepWorkSuggestionsForGap(
          new Date(cursor),
          new Date(gapEnd),
          preferences.minFocusMinutes,
          nextBusy?.kind === 'meeting' ? nextBusy.eventTitle : undefined,
          i
        );
        deepWorkSuggestions.push(...suggestions);
      }
    }

    if (nextBusy) {
      cursor = new Date(nextBusy.end);
      prevTitle = nextBusy.eventTitle;
    }
  }

  // Combine into chronological timeline
  const timelineSlots: TimelineSlot[] = [
    ...meetings,
    ...focusBlocks,
    ...fragmentedGaps,
    ...deepWorkSuggestions,
  ].sort((a, b) => {
    const aTime =
      a.kind === 'deep_work_suggestion'
        ? a.suggestedStart.getTime()
        : a.start.getTime();
    const bTime =
      b.kind === 'deep_work_suggestion'
        ? b.suggestedStart.getTime()
        : b.start.getTime();
    return aTime - bTime;
  });

  const meetingMinutes = activeMeetings.reduce(
    (sum, m) => sum + m.durationMinutes,
    0
  );
  const protectedFocusMinutes = focusBlocks.reduce(
    (sum, b) => sum + b.durationMinutes,
    0
  );
  const fragmentedMinutes = fragmentedGaps.reduce(
    (sum, g) => sum + g.durationMinutes,
    0
  );
  const availableDeepWorkMinutes = deepWorkSuggestions.reduce(
    (sum, s) => sum + s.suggestedDurationMinutes,
    0
  );

  return {
    date,
    workStart,
    workEnd,
    allDayEvents,
    timelineSlots,
    meetings,
    focusBlocks,
    fragmentedGaps,
    deepWorkSuggestions,
    metrics: {
      meetingCount: activeMeetings.length,
      meetingMinutes,
      protectedFocusCount: focusBlocks.length,
      protectedFocusMinutes,
      fragmentedGapCount: fragmentedGaps.length,
      fragmentedMinutes,
      availableDeepWorkCount: deepWorkSuggestions.length,
      availableDeepWorkMinutes,
      backToBackTransitions,
    },
  };
}

export function formatTimeShort(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTime24(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function formatDayHeading(date: Date): string {
  return date.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
