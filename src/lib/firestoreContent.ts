import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  ContentItem,
  ContentItemType,
  FeaturedStreamConfig,
  MarkdownMeetingNote,
  StreamSourceType,
} from '../types/calendar';
import {
  type AdminRole,
  db,
  handleFirestoreError,
  OperationType,
} from './googleAuth';

// Verbatim schema limits synchronized with firebase-blueprint.json
export const SCHEMA_LIMITS = {
  TITLE_MIN: 2,
  TITLE_MAX: 140,
  SUBTITLE_MAX: 260,
  CREATOR_MIN: 1,
  CREATOR_MAX: 100,
  CATEGORY_MIN: 1,
  CATEGORY_MAX: 50,
  CITY_MAX: 50,
  BODY_MD_MAX: 20000,
  MEDIA_URL_MAX: 1000,
  COVER_URL_MAX: 1000,
  DURATION_MAX: 24,
  NOTE_EVENT_ID_MAX: 256,
  NOTE_TITLE_MAX: 200,
  NOTE_DATE_MAX: 32,
  NOTE_OBJECTIVE_MAX: 300,
  NOTE_BODY_MAX: 25000,
} as const;

export const LOCAL_ARTWORK_PRESETS = [
  {
    label: 'Maboneng Twilight Street (Tabloid)',
    url: '/src/assets/images/sa_tabloid_joburg_1797000278708.jpg',
  },
  {
    label: 'Amapiano Geometric Cover (Music)',
    url: '/src/assets/images/sa_music_amapiano_1797000278345.jpg',
  },
  {
    label: 'Jozi Neon Video Studio (Video)',
    url: '/src/assets/images/sa_video_studio_1797000279588.jpg',
  },
  {
    label: 'Johannesburg Rooftop Skyline (Banner)',
    url: '/src/assets/images/sa_culture_banner_1797000280404.jpg',
  },
] as const;

export const AI_MEDIA_SLOTS: {
  id: 'ai_movies' | 'ai_shorts' | 'ai_images' | 'ai_music' | 'ai_podcast';
  label: string;
  shortLabel: string;
  description: string;
  defaultDuration: string;
  mediaHint: string;
}[] = [
  {
    id: 'ai_movies',
    label: 'AI Movies',
    shortLabel: 'Movies',
    description: 'Feature-length AI cinema, films, and episodic releases.',
    defaultDuration: '45:00',
    mediaHint: 'Mux Playback ID, YouTube URL, or direct .mp4 / .webm URL',
  },
  {
    id: 'ai_shorts',
    label: 'AI Shorts',
    shortLabel: 'Shorts',
    description: 'Quick AI visual reels, trailers, and bite-sized clips.',
    defaultDuration: '01:30',
    mediaHint: 'Mux Playback ID, YouTube URL, or direct .mp4 / .webm URL',
  },
  {
    id: 'ai_images',
    label: 'AI Images',
    shortLabel: 'Images',
    description: 'AI artwork, concept stills, character sheets, and visual drops.',
    defaultDuration: '4K Still',
    mediaHint: 'Direct high-resolution image URL (.png / .jpg / .webp)',
  },
  {
    id: 'ai_music',
    label: 'AI Music',
    shortLabel: 'Music',
    description: 'AI-composed tracks, beats, soundtracks, and mixes.',
    defaultDuration: '03:45',
    mediaHint: 'Direct audio stream URL (.mp3 / .wav / .ogg)',
  },
  {
    id: 'ai_podcast',
    label: 'AI Podcast',
    shortLabel: 'Podcast',
    description: 'AI-hosted conversations, audio shows, and video podcasts.',
    defaultDuration: '28:00',
    mediaHint: 'Audio URL (.mp3 / .m4a), Mux Playback ID, or video URL',
  },
];

function trimToMax(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function formatTimestampLabel(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  }
  return 'Just now';
}

function mapDocToContentItem(id: string, data: Record<string, unknown>): ContentItem {
  return {
    id,
    type: (data.type as ContentItemType) || 'tabloid',
    title: String(data.title ?? ''),
    subtitle: String(data.subtitle ?? ''),
    creator: String(data.creator ?? ''),
    category: String(data.category ?? ''),
    city: String(data.city ?? ''),
    bodyMarkdown: String(data.bodyMarkdown ?? ''),
    mediaUrl: String(data.mediaUrl ?? ''),
    coverUrl: String(data.coverUrl ?? ''),
    duration: String(data.duration ?? ''),
    featured: Boolean(data.featured),
    published: Boolean(data.published),
    authorUid: String(data.authorUid ?? ''),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    createdAtLabel: formatTimestampLabel(data.createdAt),
    isStarterFallback: false,
  };
}

export function generateValidDocId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${safePrefix}_${Date.now()}_${rand}`;
}

export function sanitizeCalendarEventNoteId(eventId: string): string {
  // Deterministic safe Firestore doc ID matching ^[a-zA-Z0-9_-]{1,128}$
  let hash = 5381;
  for (let i = 0; i < eventId.length; i++) {
    hash = ((hash << 5) + hash + eventId.charCodeAt(i)) >>> 0;
  }
  const clean = eventId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return `ev_${clean}_${hash.toString(36)}`.slice(0, 128);
}

// ==========================================
// CONTENT ITEMS (TABLOIDS, MUSIC, VIDEOS)
// ==========================================

export function subscribePublishedContent(
  onData: (items: ContentItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'contentItems';
  const q = query(
    collection(db, path),
    where('published', '==', true),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToContentItem(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function fetchPublishedContentFresh(): Promise<ContentItem[]> {
  const path = 'contentItems';
  const q = query(
    collection(db, path),
    where('published', '==', true),
    limit(50)
  );
  let snapshot;
  try {
    snapshot = await getDocsFromServer(q);
  } catch {
    snapshot = await getDocs(q);
  }
  return snapshot.docs
    .map((d) => mapDocToContentItem(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => {
      const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
      const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
      return bMs - aMs;
    });
}

export function subscribeAdminContent(
  onData: (items: ContentItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'contentItems';
  const q = query(collection(db, path), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToContentItem(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export interface UpsertContentInput {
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
}

export async function publishContentItem(
  input: UpsertContentInput,
  authorUid: string
): Promise<string> {
  const itemId = generateValidDocId(input.type);
  const path = `contentItems/${itemId}`;
  const title = trimToMax(input.title, SCHEMA_LIMITS.TITLE_MAX);
  const creator = trimToMax(input.creator, SCHEMA_LIMITS.CREATOR_MAX);
  const category = trimToMax(input.category, SCHEMA_LIMITS.CATEGORY_MAX);

  if (title.length < SCHEMA_LIMITS.TITLE_MIN) {
    throw new Error('Title must be at least 2 characters.');
  }
  if (creator.length < SCHEMA_LIMITS.CREATOR_MIN) {
    throw new Error('Creator / Artist name is required.');
  }
  if (category.length < SCHEMA_LIMITS.CATEGORY_MIN) {
    throw new Error('Category / Genre is required.');
  }

  try {
    await setDoc(doc(db, 'contentItems', itemId), {
      type: input.type,
      title,
      subtitle: trimToMax(input.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX),
      creator,
      category,
      city: trimToMax(input.city || 'Johannesburg', SCHEMA_LIMITS.CITY_MAX),
      bodyMarkdown: input.bodyMarkdown.slice(0, SCHEMA_LIMITS.BODY_MD_MAX),
      mediaUrl: trimToMax(input.mediaUrl, SCHEMA_LIMITS.MEDIA_URL_MAX),
      coverUrl: trimToMax(
        input.coverUrl || LOCAL_ARTWORK_PRESETS[0].url,
        SCHEMA_LIMITS.COVER_URL_MAX
      ),
      duration: trimToMax(input.duration, SCHEMA_LIMITS.DURATION_MAX),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
      authorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContentItem(
  itemId: string,
  input: UpsertContentInput
): Promise<void> {
  const path = `contentItems/${itemId}`;
  const title = trimToMax(input.title, SCHEMA_LIMITS.TITLE_MAX);
  const creator = trimToMax(input.creator, SCHEMA_LIMITS.CREATOR_MAX);
  const category = trimToMax(input.category, SCHEMA_LIMITS.CATEGORY_MAX);

  if (title.length < SCHEMA_LIMITS.TITLE_MIN) {
    throw new Error('Title must be at least 2 characters.');
  }

  try {
    await updateDoc(doc(db, 'contentItems', itemId), {
      type: input.type,
      title,
      subtitle: trimToMax(input.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX),
      creator,
      category,
      city: trimToMax(input.city || 'Johannesburg', SCHEMA_LIMITS.CITY_MAX),
      bodyMarkdown: input.bodyMarkdown.slice(0, SCHEMA_LIMITS.BODY_MD_MAX),
      mediaUrl: trimToMax(input.mediaUrl, SCHEMA_LIMITS.MEDIA_URL_MAX),
      coverUrl: trimToMax(input.coverUrl, SCHEMA_LIMITS.COVER_URL_MAX),
      duration: trimToMax(input.duration, SCHEMA_LIMITS.DURATION_MAX),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContentItem(itemId: string): Promise<void> {
  const path = `contentItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'contentItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// PRIVATE MARKDOWN MEETING PREP NOTES
// ==========================================

export async function loadUserMeetingNotes(
  uid: string
): Promise<Record<string, MarkdownMeetingNote>> {
  const path = `users/${uid}/meetingNotes`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const map: Record<string, MarkdownMeetingNote> = {};
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const eventId = String(data.eventId ?? '');
      if (!eventId) continue;
      map[eventId] = {
        noteId: d.id,
        ownerUid: String(data.ownerUid ?? uid),
        eventId,
        eventTitle: String(data.eventTitle ?? ''),
        eventDate: String(data.eventDate ?? ''),
        objective: String(data.objective ?? ''),
        markdownBody: String(data.markdownBody ?? ''),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        updatedAtIso:
          data.updatedAt instanceof Timestamp
            ? data.updatedAt.toDate().toISOString()
            : undefined,
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SaveMeetingNoteInput {
  eventId: string;
  eventTitle: string;
  eventDate: string;
  objective: string;
  markdownBody: string;
  existsInCloud: boolean;
}

export async function saveUserMeetingNote(
  uid: string,
  input: SaveMeetingNoteInput
): Promise<MarkdownMeetingNote> {
  const noteId = sanitizeCalendarEventNoteId(input.eventId);
  const path = `users/${uid}/meetingNotes/${noteId}`;
  const docRef = doc(db, 'users', uid, 'meetingNotes', noteId);

  const sanitizedEventId = trimToMax(
    input.eventId,
    SCHEMA_LIMITS.NOTE_EVENT_ID_MAX
  );
  const sanitizedTitle = trimToMax(
    input.eventTitle,
    SCHEMA_LIMITS.NOTE_TITLE_MAX
  );
  const sanitizedDate = trimToMax(input.eventDate, SCHEMA_LIMITS.NOTE_DATE_MAX);
  const sanitizedObjective = trimToMax(
    input.objective,
    SCHEMA_LIMITS.NOTE_OBJECTIVE_MAX
  );
  const sanitizedMarkdown = input.markdownBody.slice(
    0,
    SCHEMA_LIMITS.NOTE_BODY_MAX
  );

  try {
    if (input.existsInCloud) {
      await updateDoc(docRef, {
        eventTitle: sanitizedTitle,
        eventDate: sanitizedDate,
        objective: sanitizedObjective,
        markdownBody: sanitizedMarkdown,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ownerUid: uid,
        eventId: sanitizedEventId,
        eventTitle: sanitizedTitle,
        eventDate: sanitizedDate,
        objective: sanitizedObjective,
        markdownBody: sanitizedMarkdown,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      noteId,
      ownerUid: uid,
      eventId: sanitizedEventId,
      eventTitle: sanitizedTitle,
      eventDate: sanitizedDate,
      objective: sanitizedObjective,
      markdownBody: sanitizedMarkdown,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(
      error,
      input.existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteUserMeetingNote(
  uid: string,
  eventId: string
): Promise<void> {
  const noteId = sanitizeCalendarEventNoteId(eventId);
  const path = `users/${uid}/meetingNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'meetingNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function hasMarkdownNoteContent(
  note: MarkdownMeetingNote | undefined
): boolean {
  if (!note) return false;
  return Boolean(note.objective.trim() || note.markdownBody.trim());
}

// ==========================================
// FEATURED QUICKSTART VIDEO STREAM CONFIG
// ==========================================

export const FEATURED_STREAM_DOC_ID = 'featured';
export const HERO_ADVERT_DOC_ID = 'heroAdvert';

export function normalizeKeyboardKowboyzLabel(text: string): string {
  return text.replace(/hosted by sanele/gi, 'The Keyboard Kowboyz');
}

export const DEFAULT_FEATURED_STREAM: FeaturedStreamConfig = {
  title: 'WACHAWI Original — The Keyboard Kowboyz',
  subtitle: 'The Keyboard Kowboyz · Johannesburg Studio',
  sourceType: 'mux',
  videoSource: 'jwmIE4m9De02B8TLpBHxOHX7ywGnjWxYQxork1Jn5ffE',
  posterUrl: '',
  isCustomOverride: false,
};

export function detectStreamSourceType(rawSource: string): StreamSourceType {
  const trimmed = rawSource.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.includes('.')
  ) {
    return 'url';
  }
  return 'mux';
}

export function subscribeFeaturedStream(
  onData: (config: FeaturedStreamConfig) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `streamConfig/${FEATURED_STREAM_DOC_ID}`;
  const docRef = doc(db, 'streamConfig', FEATURED_STREAM_DOC_ID);

  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_FEATURED_STREAM);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const sourceType: StreamSourceType =
        data.sourceType === 'url' ? 'url' : 'mux';
      const videoSource = String(data.videoSource ?? '').trim();
      if (!videoSource) {
        onData(DEFAULT_FEATURED_STREAM);
        return;
      }
      onData({
        title: String(data.title ?? DEFAULT_FEATURED_STREAM.title),
        subtitle: normalizeKeyboardKowboyzLabel(String(data.subtitle ?? '')),
        sourceType,
        videoSource,
        posterUrl: String(data.posterUrl ?? ''),
        updatedBy: String(data.updatedBy ?? ''),
        updatedAt: data.updatedAt,
        isCustomOverride: true,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function fetchFeaturedStreamFresh(): Promise<FeaturedStreamConfig> {
  const docRef = doc(db, 'streamConfig', FEATURED_STREAM_DOC_ID);
  let snap;
  try {
    snap = await getDocFromServer(docRef);
  } catch {
    snap = await getDoc(docRef);
  }
  if (!snap.exists()) {
    return DEFAULT_FEATURED_STREAM;
  }
  const data = snap.data() as Record<string, unknown>;
  const sourceType: StreamSourceType = data.sourceType === 'url' ? 'url' : 'mux';
  const videoSource = String(data.videoSource ?? '').trim();
  if (!videoSource) {
    return DEFAULT_FEATURED_STREAM;
  }
  return {
    title: String(data.title ?? DEFAULT_FEATURED_STREAM.title),
    subtitle: normalizeKeyboardKowboyzLabel(String(data.subtitle ?? '')),
    sourceType,
    videoSource,
    posterUrl: String(data.posterUrl ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    updatedAt: data.updatedAt,
    isCustomOverride: true,
  };
}

export interface SaveFeaturedStreamInput {
  title: string;
  subtitle: string;
  sourceType: StreamSourceType;
  videoSource: string;
  posterUrl: string;
}

export async function saveFeaturedStreamConfig(
  input: SaveFeaturedStreamInput,
  adminUid: string
): Promise<void> {
  const path = `streamConfig/${FEATURED_STREAM_DOC_ID}`;
  const title = trimToMax(input.title, SCHEMA_LIMITS.TITLE_MAX);
  const subtitle = trimToMax(input.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX);
  const videoSource = trimToMax(input.videoSource, SCHEMA_LIMITS.MEDIA_URL_MAX);
  const posterUrl = trimToMax(input.posterUrl, SCHEMA_LIMITS.COVER_URL_MAX);
  const sourceType: StreamSourceType =
    input.sourceType === 'url' ? 'url' : 'mux';

  if (title.length < SCHEMA_LIMITS.TITLE_MIN) {
    throw new Error('Stream title must be at least 2 characters.');
  }
  if (!videoSource) {
    throw new Error('Provide a Mux Playback ID or a direct video URL.');
  }

  try {
    await setDoc(doc(db, 'streamConfig', FEATURED_STREAM_DOC_ID), {
      title,
      subtitle,
      sourceType,
      videoSource,
      posterUrl,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetFeaturedStreamConfig(): Promise<void> {
  const path = `streamConfig/${FEATURED_STREAM_DOC_ID}`;
  try {
    await deleteDoc(doc(db, 'streamConfig', FEATURED_STREAM_DOC_ID));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// HERO "WHAT'S HOT NOW" VIDEO ADVERT CONFIG
// ==========================================

export function subscribeHeroAdvert(
  onData: (config: FeaturedStreamConfig | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `streamConfig/${HERO_ADVERT_DOC_ID}`;
  const docRef = doc(db, 'streamConfig', HERO_ADVERT_DOC_ID);

  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const videoSource = String(data.videoSource ?? '').trim();
      if (!videoSource) {
        onData(null);
        return;
      }
      onData({
        title: String(data.title ?? "What's Hot Now"),
        subtitle: String(data.subtitle ?? ''),
        sourceType: data.sourceType === 'mux' ? 'mux' : 'url',
        videoSource,
        posterUrl: String(data.posterUrl ?? ''),
        updatedBy: String(data.updatedBy ?? ''),
        updatedAt: data.updatedAt,
        isCustomOverride: true,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function fetchHeroAdvertFresh(): Promise<FeaturedStreamConfig | null> {
  const docRef = doc(db, 'streamConfig', HERO_ADVERT_DOC_ID);
  let snap;
  try {
    snap = await getDocFromServer(docRef);
  } catch {
    snap = await getDoc(docRef);
  }
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const videoSource = String(data.videoSource ?? '').trim();
  if (!videoSource) return null;
  return {
    title: String(data.title ?? "What's Hot Now"),
    subtitle: String(data.subtitle ?? ''),
    sourceType: data.sourceType === 'mux' ? 'mux' : 'url',
    videoSource,
    posterUrl: String(data.posterUrl ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    updatedAt: data.updatedAt,
    isCustomOverride: true,
  };
}

export async function saveHeroAdvertConfig(
  input: SaveFeaturedStreamInput,
  adminUid: string
): Promise<void> {
  const path = `streamConfig/${HERO_ADVERT_DOC_ID}`;
  const title = trimToMax(input.title || "What's Hot Now", SCHEMA_LIMITS.TITLE_MAX);
  const subtitle = trimToMax(input.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX);
  const videoSource = trimToMax(input.videoSource, SCHEMA_LIMITS.MEDIA_URL_MAX);
  const posterUrl = trimToMax(input.posterUrl, SCHEMA_LIMITS.COVER_URL_MAX);
  const sourceType: StreamSourceType =
    input.sourceType === 'mux' ? 'mux' : 'url';

  if (title.length < SCHEMA_LIMITS.TITLE_MIN) {
    throw new Error('Advert title must be at least 2 characters.');
  }
  if (!videoSource) {
    throw new Error('Provide a direct video URL (.mp4 / .webm) or Mux Playback ID.');
  }

  try {
    await setDoc(doc(db, 'streamConfig', HERO_ADVERT_DOC_ID), {
      title,
      subtitle,
      sourceType,
      videoSource,
      posterUrl,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetHeroAdvertConfig(): Promise<void> {
  const path = `streamConfig/${HERO_ADVERT_DOC_ID}`;
  try {
    await deleteDoc(doc(db, 'streamConfig', HERO_ADVERT_DOC_ID));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// ADMIN & DEVELOPER STAFF REGISTRY (/admins)
// ==========================================

export interface StaffMemberRecord {
  uid: string;
  email: string;
  role: AdminRole;
  grantedBy: string;
  createdAtLabel: string;
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function subscribeStaffDirectory(
  onData: (members: StaffMemberRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'admins';
  const q = query(collection(db, path), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const members = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawRole = String(data.role ?? 'admin');
        const role: AdminRole =
          rawRole === 'admin_developer' ||
          rawRole === 'admin' ||
          rawRole === 'developer'
            ? rawRole
            : 'admin';
        return {
          uid: d.id,
          email: String(data.email ?? ''),
          role,
          grantedBy: String(data.grantedBy ?? ''),
          createdAtLabel: formatTimestampLabel(data.createdAt),
        };
      });
      onData(members);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function grantStaffMember(params: {
  uid: string;
  email: string;
  role: AdminRole;
  grantedByUid: string;
}): Promise<void> {
  const uid = params.uid.trim();
  const email = params.email.trim().toLowerCase().slice(0, 254);
  if (!VALID_DOC_ID_REGEX.test(uid)) {
    throw new Error(
      'Firebase UID must be 1–128 alphanumeric, underscore, or hyphen characters.'
    );
  }
  if (email.length < 3 || !email.includes('@')) {
    throw new Error('Provide a valid email address (3–254 characters).');
  }
  const path = `admins/${uid}`;
  try {
    await setDoc(doc(db, 'admins', uid), {
      email,
      role: params.role,
      grantedBy: params.grantedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStaffMemberRole(
  uid: string,
  role: AdminRole
): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await updateDoc(doc(db, 'admins', uid), { role });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeStaffMember(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
