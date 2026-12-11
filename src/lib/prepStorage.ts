import type { MeetingPrepNote, PlannerPreferences } from '../types/calendar';

const PREFS_KEY = 'cadence_planner_preferences_v1';
const NOTES_PREFIX = 'cadence_meeting_prep_v1_';

export const DEFAULT_PREFERENCES: PlannerPreferences = {
  workStartHour: 9,
  workEndHour: 18,
  minFocusMinutes: 60,
};

export function loadPreferences(): PlannerPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<PlannerPreferences>;
    const workStartHour =
      typeof parsed.workStartHour === 'number' &&
      parsed.workStartHour >= 5 &&
      parsed.workStartHour <= 14
        ? parsed.workStartHour
        : DEFAULT_PREFERENCES.workStartHour;
    const workEndHour =
      typeof parsed.workEndHour === 'number' &&
      parsed.workEndHour > workStartHour &&
      parsed.workEndHour <= 23
        ? parsed.workEndHour
        : DEFAULT_PREFERENCES.workEndHour;
    const minFocusMinutes =
      parsed.minFocusMinutes === 45 ||
      parsed.minFocusMinutes === 60 ||
      parsed.minFocusMinutes === 90
        ? parsed.minFocusMinutes
        : DEFAULT_PREFERENCES.minFocusMinutes;

    return { workStartHour, workEndHour, minFocusMinutes };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: PlannerPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function getNotesStorageKey(userEmail: string | null | undefined): string {
  const safeUser = (userEmail || 'default').toLowerCase().trim();
  return `${NOTES_PREFIX}${safeUser}`;
}

export function loadAllPrepNotes(
  userEmail: string | null | undefined
): Record<string, MeetingPrepNote> {
  try {
    const raw = localStorage.getItem(getNotesStorageKey(userEmail));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MeetingPrepNote>;
  } catch {
    return {};
  }
}

export function savePrepNote(
  userEmail: string | null | undefined,
  note: MeetingPrepNote
): Record<string, MeetingPrepNote> {
  const existing = loadAllPrepNotes(userEmail);
  const updated = {
    ...existing,
    [note.eventId]: {
      ...note,
      updatedAt: new Date().toISOString(),
    },
  };
  try {
    localStorage.setItem(getNotesStorageKey(userEmail), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function createEmptyPrepNote(eventId: string): MeetingPrepNote {
  return {
    eventId,
    objective: '',
    talkingPoints: [],
    notes: '',
    actionItems: [],
    updatedAt: new Date().toISOString(),
  };
}

export function hasPrepContent(note: MeetingPrepNote | undefined): boolean {
  if (!note) return false;
  return Boolean(
    note.objective.trim() ||
      note.notes.trim() ||
      note.talkingPoints.length > 0 ||
      note.actionItems.length > 0
  );
}

export function formatPrepNoteAsText(
  meetingTitle: string,
  note: MeetingPrepNote
): string {
  const sections: string[] = [];
  if (note.objective.trim()) {
    sections.push(`Objective: ${note.objective.trim()}`);
  }
  if (note.talkingPoints.length > 0) {
    sections.push(
      `Talking Points:\n${note.talkingPoints
        .map((pt) => `${pt.done ? '[x]' : '[ ]'} ${pt.text}`)
        .join('\n')}`
    );
  }
  if (note.notes.trim()) {
    sections.push(`Notes & Questions:\n${note.notes.trim()}`);
  }
  if (note.actionItems.length > 0) {
    sections.push(
      `Follow-ups:\n${note.actionItems
        .map((item) => `${item.done ? '[x]' : '[ ]'} ${item.text}`)
        .join('\n')}`
    );
  }
  if (sections.length === 0) {
    return `${meetingTitle} — No prep notes entered yet.`;
  }
  return sections.join('\n\n');
}
