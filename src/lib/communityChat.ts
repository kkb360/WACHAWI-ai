import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  ChatMessageDoc,
  ChatRoomDoc,
  UserProfileDoc,
  VideoRoomDoc,
  VideoRoomStatus,
} from '../types/calendar';
import { db, handleFirestoreError, OperationType } from './googleAuth';
import { generateValidDocId } from './firestoreContent';

export const BUILT_IN_CHAT_ROOMS: ChatRoomDoc[] = [
  {
    id: 'general',
    name: 'General Lounge',
    topic: 'Hang out, drop ideas, and share files with the WACHAWI crew.',
    createdBy: 'system',
    createdAtLabel: 'Default',
  },
  {
    id: 'ai-creators',
    name: 'AI Creators',
    topic: 'Discuss AI movies, shorts, images, prompts, and audio drops.',
    createdBy: 'system',
    createdAtLabel: 'Default',
  },
  {
    id: 'music-drops',
    name: 'Music & Podcasts',
    topic: 'Share beats, tracks, mixes, and podcast episodes.',
    createdBy: 'system',
    createdAtLabel: 'Default',
  },
];

export const RTC_ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
      ],
    },
  ],
  iceCandidatePoolSize: 10,
};

function formatTimeLabel(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

function mapDocToChatRoom(id: string, data: Record<string, unknown>): ChatRoomDoc {
  return {
    id,
    name: String(data.name ?? id),
    topic: String(data.topic ?? ''),
    createdBy: String(data.createdBy ?? ''),
    createdAt: data.createdAt,
    createdAtLabel: formatTimeLabel(data.createdAt),
  };
}

function mapDocToChatMessage(id: string, data: Record<string, unknown>): ChatMessageDoc {
  return {
    id,
    roomId: String(data.roomId ?? ''),
    senderUid: String(data.senderUid ?? ''),
    senderName: String(data.senderName ?? 'Member'),
    senderPhotoUrl: String(data.senderPhotoUrl ?? ''),
    text: String(data.text ?? ''),
    attachmentUrl: String(data.attachmentUrl ?? ''),
    attachmentName: String(data.attachmentName ?? ''),
    attachmentType: String(data.attachmentType ?? ''),
    createdAt: data.createdAt,
    createdAtLabel: formatTimeLabel(data.createdAt),
  };
}

function mapDocToVideoRoom(id: string, data: Record<string, unknown>): VideoRoomDoc {
  return {
    id,
    roomName: String(data.roomName ?? 'Live Room'),
    hostUid: String(data.hostUid ?? ''),
    hostName: String(data.hostName ?? 'Host'),
    guestUid: String(data.guestUid ?? ''),
    guestName: String(data.guestName ?? ''),
    status: (data.status as VideoRoomStatus) || 'waiting',
    offerSdp: String(data.offerSdp ?? ''),
    offerType: data.offerType === 'offer' ? 'offer' : '',
    answerSdp: String(data.answerSdp ?? ''),
    answerType: data.answerType === 'answer' ? 'answer' : '',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    createdAtLabel: formatTimeLabel(data.createdAt),
  };
}

// ==========================================
// TEXT CHAT ROOMS & MESSAGES
// ==========================================

export function subscribeChatRooms(
  onData: (rooms: ChatRoomDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'chatRooms'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const custom = snap.docs
        .map((d) => mapDocToChatRoom(d.id, d.data() as Record<string, unknown>))
        .filter((r) => !BUILT_IN_CHAT_ROOMS.some((b) => b.id === r.id));
      onData([...BUILT_IN_CHAT_ROOMS, ...custom]);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'chatRooms');
    }
  );
}

export async function createChatRoom(params: {
  name: string;
  topic: string;
  createdBy: string;
}): Promise<string> {
  const name = params.name.trim().slice(0, 60);
  const topic = params.topic.trim().slice(0, 200);
  if (name.length < 2) {
    throw new Error('Room name must be at least 2 characters.');
  }
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const roomId = `${slug || 'room'}_${Date.now().toString(36)}`;
  const path = `chatRooms/${roomId}`;
  try {
    await setDoc(doc(db, 'chatRooms', roomId), {
      name,
      topic,
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
    });
    return roomId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeRoomMessages(
  roomId: string,
  onData: (messages: ChatMessageDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `chatRooms/${roomId}/messages`;
  const q = query(
    collection(db, path),
    where('roomId', '==', roomId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const messages = snap.docs
        .map((d) => mapDocToChatMessage(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
          return aMs - bMs;
        });
      onData(messages);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function sendChatMessage(params: {
  roomId: string;
  senderUid: string;
  senderName: string;
  senderPhotoUrl?: string;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
}): Promise<void> {
  const text = params.text.trim().slice(0, 2000);
  const senderPhotoUrl = (params.senderPhotoUrl ?? '').trim().slice(0, 1500);
  const safePhotoUrl = senderPhotoUrl.startsWith('https://') ? senderPhotoUrl : '';
  const attachmentUrl = (params.attachmentUrl ?? '').trim().slice(0, 1500);
  const attachmentName = (params.attachmentName ?? '').trim().slice(0, 180);
  const attachmentType = (params.attachmentType ?? '').trim().slice(0, 120);

  if (!text && !attachmentUrl) {
    throw new Error('Enter a message or attach a file.');
  }
  if (attachmentUrl && !attachmentUrl.startsWith('https://')) {
    throw new Error('Only secure HTTPS attachments are allowed.');
  }

  const messageId = generateValidDocId('msg');
  const path = `chatRooms/${params.roomId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'chatRooms', params.roomId, 'messages', messageId), {
      roomId: params.roomId,
      senderUid: params.senderUid,
      senderName: (params.senderName.trim() || 'WACHAWI Member').slice(0, 100),
      senderPhotoUrl: safePhotoUrl,
      text,
      attachmentUrl,
      attachmentName,
      attachmentType,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ==========================================
// PUBLIC USER PROFILES (/userProfiles)
// ==========================================

export function subscribeUserProfiles(
  onData: (profiles: Record<string, UserProfileDoc>) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'userProfiles'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, UserProfileDoc> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        map[d.id] = {
          uid: String(data.uid ?? d.id),
          username: String(data.username ?? 'Member'),
          photoUrl: String(data.photoUrl ?? ''),
          updatedAt: data.updatedAt,
        };
      });
      onData(map);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'userProfiles');
    }
  );
}

export async function saveUserProfile(params: {
  uid: string;
  username: string;
  photoUrl: string;
}): Promise<UserProfileDoc> {
  const username = params.username.trim().slice(0, 40);
  const rawPhoto = params.photoUrl.trim().slice(0, 1500);
  if (username.length < 2) {
    throw new Error('Username must be at least 2 characters.');
  }
  if (rawPhoto && !rawPhoto.startsWith('https://')) {
    throw new Error('Profile picture URL must start with https://');
  }
  const path = `userProfiles/${params.uid}`;
  try {
    await setDoc(doc(db, 'userProfiles', params.uid), {
      uid: params.uid,
      username,
      photoUrl: rawPhoto,
      updatedAt: serverTimestamp(),
    });
    return {
      uid: params.uid,
      username,
      photoUrl: rawPhoto,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteChatMessage(roomId: string, messageId: string): Promise<void> {
  const path = `chatRooms/${roomId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'chatRooms', roomId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// WEBRTC VIDEO CHAT SIGNALING (/videoRooms)
// ==========================================

export function subscribeVideoRooms(
  onData: (rooms: VideoRoomDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'videoRooms'),
    where('status', 'in', ['waiting', 'active']),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rooms = snap.docs
        .map((d) => mapDocToVideoRoom(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
      onData(rooms);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'videoRooms');
    }
  );
}

export async function createVideoRoomDoc(params: {
  roomName: string;
  hostUid: string;
  hostName: string;
  offerSdp: string;
}): Promise<string> {
  const roomId = generateValidDocId('vid');
  const roomName = params.roomName.trim().slice(0, 80) || 'WACHAWI Video Room';
  const hostName = (params.hostName.trim() || 'Host').slice(0, 100);
  const path = `videoRooms/${roomId}`;
  try {
    await setDoc(doc(db, 'videoRooms', roomId), {
      roomName,
      hostUid: params.hostUid,
      hostName,
      guestUid: '',
      guestName: '',
      status: 'waiting',
      offerSdp: params.offerSdp.slice(0, 25000),
      offerType: 'offer',
      answerSdp: '',
      answerType: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return roomId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchVideoRoomDoc(roomId: string): Promise<VideoRoomDoc | null> {
  const safeId = roomId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(safeId)) {
    throw new Error('Invalid room ID format.');
  }
  const snap = await getDoc(doc(db, 'videoRooms', safeId));
  if (!snap.exists()) return null;
  return mapDocToVideoRoom(snap.id, snap.data() as Record<string, unknown>);
}

export async function joinVideoRoomWithAnswer(params: {
  roomId: string;
  guestUid: string;
  guestName: string;
  answerSdp: string;
}): Promise<void> {
  const path = `videoRooms/${params.roomId}`;
  try {
    await updateDoc(doc(db, 'videoRooms', params.roomId), {
      guestUid: params.guestUid,
      guestName: (params.guestName.trim() || 'Guest').slice(0, 100),
      answerSdp: params.answerSdp.slice(0, 25000),
      answerType: 'answer',
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function endVideoRoomDoc(roomId: string): Promise<void> {
  const path = `videoRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'videoRooms', roomId), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Room may already be ended or deleted
    console.warn('Could not mark video room ended:', err);
  }
}

export async function addIceCandidateDoc(params: {
  roomId: string;
  subcollection: 'offerCandidates' | 'answerCandidates';
  candidate: RTCIceCandidate;
  senderUid: string;
}): Promise<void> {
  const colRef = collection(db, 'videoRooms', params.roomId, params.subcollection);
  const candidateStr = (params.candidate.candidate || '').slice(0, 2000);
  if (!candidateStr) return;
  const sdpMid = (params.candidate.sdpMid ?? '0').slice(0, 64);
  const sdpMLineIndex =
    typeof params.candidate.sdpMLineIndex === 'number' &&
    params.candidate.sdpMLineIndex >= 0 &&
    params.candidate.sdpMLineIndex <= 32
      ? Math.round(params.candidate.sdpMLineIndex)
      : 0;
  try {
    await addDoc(colRef, {
      candidate: candidateStr,
      sdpMid,
      sdpMLineIndex,
      senderUid: params.senderUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('ICE candidate write skipped:', err);
  }
}

export function subscribeVideoRoom(
  roomId: string,
  onData: (room: VideoRoomDoc | null) => void
): () => void {
  return onSnapshot(doc(db, 'videoRooms', roomId), (snap) => {
    if (!snap.exists()) {
      onData(null);
      return;
    }
    onData(mapDocToVideoRoom(snap.id, snap.data() as Record<string, unknown>));
  });
}

export function subscribeIceCandidates(
  roomId: string,
  subcollection: 'offerCandidates' | 'answerCandidates',
  onCandidate: (candidate: RTCIceCandidateInit) => void
): () => void {
  const colRef = collection(db, 'videoRooms', roomId, subcollection);
  return onSnapshot(colRef, (snap) => {
    snap.docChanges().forEach((change) => {
      if (change.type === 'added') {
        const data = change.doc.data() as Record<string, unknown>;
        const candidate = String(data.candidate ?? '');
        if (!candidate) return;
        onCandidate({
          candidate,
          sdpMid: String(data.sdpMid ?? '0'),
          sdpMLineIndex: Number(data.sdpMLineIndex ?? 0),
        });
      }
    });
  });
}
