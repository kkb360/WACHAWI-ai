export interface GoogleCalendarDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface GoogleCalendarAttendee {
  email: string;
  displayName?: string;
  responseStatus?: 'needsAction' | 'declined' | 'tentative' | 'accepted';
  organizer?: boolean;
  self?: boolean;
  optional?: boolean;
}

export interface GoogleCalendarConferenceEntryPoint {
  entryPointType?: string;
  uri?: string;
  label?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  htmlLink?: string;
  summary?: string;
  description?: string;
  location?: string;
  start: GoogleCalendarDateTime;
  end: GoogleCalendarDateTime;
  eventType?: string;
  transparency?: 'opaque' | 'transparent';
  creator?: {
    email?: string;
    displayName?: string;
    self?: boolean;
  };
  organizer?: {
    email?: string;
    displayName?: string;
    self?: boolean;
  };
  attendees?: GoogleCalendarAttendee[];
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: GoogleCalendarConferenceEntryPoint[];
    conferenceSolution?: {
      name?: string;
    };
  };
  extendedProperties?: {
    private?: Record<string, string>;
    shared?: Record<string, string>;
  };
}

export type ScheduleItemKind =
  | 'meeting'
  | 'focus_block'
  | 'fragmented_gap'
  | 'deep_work_suggestion';

export interface MeetingItem {
  kind: 'meeting';
  id: string;
  event: GoogleCalendarEvent;
  title: string;
  start: Date;
  end: Date;
  durationMinutes: number;
  isBackToBackBefore: boolean;
  isBackToBackAfter: boolean;
  isSelfDeclined: boolean;
  isTransparent: boolean;
  attendeeCount: number;
  videoLink?: string;
  precedingGap?: FragmentedGapItem;
}

export interface FocusBlockItem {
  kind: 'focus_block';
  id: string;
  event: GoogleCalendarEvent;
  title: string;
  start: Date;
  end: Date;
  durationMinutes: number;
  createdByCadence: boolean;
}

export interface FragmentedGapItem {
  kind: 'fragmented_gap';
  id: string;
  start: Date;
  end: Date;
  durationMinutes: number;
  beforeEventTitle?: string;
  afterEventTitle?: string;
  afterEventId?: string;
  severity: 'sliver' | 'short';
  recommendation: string;
}

export interface DeepWorkSuggestionItem {
  kind: 'deep_work_suggestion';
  id: string;
  windowStart: Date;
  windowEnd: Date;
  windowDurationMinutes: number;
  suggestedStart: Date;
  suggestedEnd: Date;
  suggestedDurationMinutes: number;
  suggestedTitle: string;
  qualityLabel: 'Prime Morning Focus' | 'Afternoon Deep Block' | 'Uninterrupted Window';
  reason: string;
  bufferMinutesBeforeNext: number;
  nextMeetingTitle?: string;
}

export type TimelineSlot =
  | MeetingItem
  | FocusBlockItem
  | FragmentedGapItem
  | DeepWorkSuggestionItem;

export type CalendarEventSlot = MeetingItem | FocusBlockItem;

export interface DailyScheduleAnalysis {
  date: Date;
  workStart: Date;
  workEnd: Date;
  allDayEvents: GoogleCalendarEvent[];
  timelineSlots: TimelineSlot[];
  meetings: MeetingItem[];
  focusBlocks: FocusBlockItem[];
  fragmentedGaps: FragmentedGapItem[];
  deepWorkSuggestions: DeepWorkSuggestionItem[];
  metrics: {
    meetingCount: number;
    meetingMinutes: number;
    protectedFocusCount: number;
    protectedFocusMinutes: number;
    fragmentedGapCount: number;
    fragmentedMinutes: number;
    availableDeepWorkCount: number;
    availableDeepWorkMinutes: number;
    backToBackTransitions: number;
  };
}

export interface MarkdownMeetingNote {
  noteId: string;
  ownerUid: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  objective: string;
  markdownBody: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtIso?: string;
}

export interface PrepChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface MeetingPrepNote {
  eventId: string;
  objective: string;
  talkingPoints: PrepChecklistItem[];
  notes: string;
  actionItems: PrepChecklistItem[];
  updatedAt: string;
}

export interface PlannerPreferences {
  workStartHour: number;
  workEndHour: number;
  minFocusMinutes: 45 | 60 | 90;
}

export type AiMediaSlotType =
  | 'ai_movies'
  | 'ai_shorts'
  | 'ai_images'
  | 'ai_music'
  | 'ai_podcast';

export type ContentItemType = AiMediaSlotType | 'tabloid' | 'music' | 'video';

export interface ContentItem {
  id: string;
  type: ContentItemType;
  title: string;
  subtitle: string;
  creator: string;
  category: string;
  city: string;
  bodyMarkdown: string;
  mediaUrl: string;
  coverUrl: string;
  duration: string;
  featured: boolean;
  published: boolean;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtLabel?: string;
  isStarterFallback?: boolean;
}

export type StreamSourceType = 'mux' | 'url';

export interface FeaturedStreamConfig {
  title: string;
  subtitle: string;
  sourceType: StreamSourceType;
  videoSource: string;
  posterUrl: string;
  updatedBy?: string;
  updatedAt?: unknown;
  isCustomOverride?: boolean;
}

export type CalendarConfirmationRequest =
  | {
      type: 'create_focus_block';
      title: string;
      start: Date;
      end: Date;
      description: string;
    }
  | {
      type: 'delete_event';
      eventId: string;
      title: string;
      start: Date;
      end: Date;
    }
  | {
      type: 'append_prep_notes';
      eventId: string;
      title: string;
      existingDescription?: string;
      formattedNotes: string;
      hasExternalAttendees: boolean;
      attendeeCount: number;
    };

export type UploadFileCategory = 'video' | 'audio' | 'image' | 'document';
export type UploadVisibility = 'public' | 'private';

export interface UserUploadDoc {
  id: string;
  ownerUid: string;
  ownerName: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  category: UploadFileCategory;
  visibility: UploadVisibility;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtLabel?: string;
}

export interface ChatRoomDoc {
  id: string;
  name: string;
  topic: string;
  createdBy: string;
  createdAt?: unknown;
  createdAtLabel?: string;
}

export interface ChatMessageDoc {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderPhotoUrl: string;
  text: string;
  attachmentUrl: string;
  attachmentName: string;
  attachmentType: string;
  createdAt?: unknown;
  createdAtLabel?: string;
}

export interface UserProfileDoc {
  uid: string;
  username: string;
  photoUrl: string;
  updatedAt?: unknown;
}

export type VideoRoomStatus = 'waiting' | 'active' | 'ended';

export interface VideoRoomDoc {
  id: string;
  roomName: string;
  hostUid: string;
  hostName: string;
  guestUid: string;
  guestName: string;
  status: VideoRoomStatus;
  offerSdp: string;
  offerType: '' | 'offer';
  answerSdp: string;
  answerType: '' | 'answer';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtLabel?: string;
}
