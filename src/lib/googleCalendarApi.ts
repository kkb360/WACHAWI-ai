import type { GoogleCalendarEvent } from '../types/calendar';

const CALENDAR_API_BASE =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export class CalendarAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'CalendarAuthError';
    this.status = status;
  }
}

async function handleCalendarResponse<T>(res: Response): Promise<T> {
  if (res.status === 401 || res.status === 403) {
    throw new CalendarAuthError(
      'Your Google Calendar session expired or permissions are missing. Please sign in again.',
      res.status
    );
  }

  if (!res.ok) {
    let details = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error?.message) {
        details = body.error.message;
      }
    } catch {
      // Ignore JSON parse errors on error payloads
    }
    throw new Error(`Google Calendar request failed: ${details}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export async function fetchDayEvents(
  date: Date,
  accessToken: string
): Promise<GoogleCalendarEvent[]> {
  const dayStart = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0
  );
  const dayEnd = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );

  const params = new URLSearchParams({
    timeMin: dayStart.toISOString(),
    timeMax: dayEnd.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });

  const res = await fetch(`${CALENDAR_API_BASE}?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const data = await handleCalendarResponse<{ items?: GoogleCalendarEvent[] }>(
    res
  );

  return (data.items ?? []).filter((ev) => ev.status !== 'cancelled');
}

export interface CreateFocusBlockInput {
  title: string;
  start: Date;
  end: Date;
  description?: string;
}

export async function createFocusBlockEvent(
  input: CreateFocusBlockInput,
  accessToken: string
): Promise<GoogleCalendarEvent> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const payload = {
    summary: input.title.trim() || 'Deep Work',
    description:
      input.description?.trim() ||
      'Protected deep-work session scheduled with Cadence.',
    start: {
      dateTime: input.start.toISOString(),
      timeZone,
    },
    end: {
      dateTime: input.end.toISOString(),
      timeZone,
    },
    transparency: 'opaque',
    extendedProperties: {
      private: {
        cadenceType: 'deep_work',
      },
    },
  };

  const res = await fetch(CALENDAR_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  return handleCalendarResponse<GoogleCalendarEvent>(res);
}

export async function deleteCalendarEvent(
  eventId: string,
  accessToken: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API_BASE}/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  await handleCalendarResponse<void>(res);
}

export async function appendPrepNotesToEvent(
  eventId: string,
  existingDescription: string | undefined,
  formattedNotes: string,
  accessToken: string
): Promise<GoogleCalendarEvent> {
  const base = existingDescription ? `${existingDescription.trim()}\n\n` : '';
  const updatedDescription = `${base}--- Meeting Prep Notes ---\n${formattedNotes.trim()}`;

  const res = await fetch(
    `${CALENDAR_API_BASE}/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        description: updatedDescription,
      }),
    }
  );

  return handleCalendarResponse<GoogleCalendarEvent>(res);
}
