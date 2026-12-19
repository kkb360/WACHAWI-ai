import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { updateProfile, type User } from 'firebase/auth';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  Film,
  Globe,
  Hash,
  Image as ImageIcon,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  PhoneOff,
  Plus,
  Send,
  Trash2,
  UploadCloud,
  UserCircle2,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  ChatMessageDoc,
  ChatRoomDoc,
  UploadFileCategory,
  UserProfileDoc,
  UserUploadDoc,
  VideoRoomDoc,
} from '../types/calendar';
import { resendVerificationEmail } from '../lib/googleAuth';
import {
  deleteUserUpload,
  formatFileSize,
  startSingleFileUpload,
  subscribeMyUploads,
  subscribePublicUploads,
  toggleUploadVisibility,
  validateUploadFile,
} from '../lib/storageUploads';
import {
  addIceCandidateDoc,
  BUILT_IN_CHAT_ROOMS,
  createChatRoom,
  createVideoRoomDoc,
  deleteChatMessage,
  endVideoRoomDoc,
  fetchVideoRoomDoc,
  joinVideoRoomWithAnswer,
  RTC_ICE_CONFIG,
  saveUserProfile,
  sendChatMessage,
  subscribeChatRooms,
  subscribeIceCandidates,
  subscribeRoomMessages,
  subscribeUserProfiles,
  subscribeVideoRoom,
  subscribeVideoRooms,
} from '../lib/communityChat';
import { MultiFileUploader } from './MultiFileUploader';

type CommunitySection = 'uploads' | 'chat' | 'video';
type UploadFilter = 'all' | UploadFileCategory | 'mine';

interface CommunityHubProps {
  user: User | null;
  isStaff: boolean;
  onOpenSplash: () => void;
  onRefreshAccess: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

function getCategoryIcon(category: UploadFileCategory, className = 'w-4 h-4') {
  switch (category) {
    case 'video':
      return <Film className={className} />;
    case 'audio':
      return <FileAudio className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    default:
      return <FileText className={className} />;
  }
}

function describeMediaError(err: unknown): string {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera or microphone access was denied. Allow permissions in your browser settings and try again.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera or microphone was detected on this device.';
    case 'NotReadableError':
      return 'Your camera or microphone is currently in use by another app.';
    default:
      return err instanceof Error
        ? err.message
        : 'Unable to start camera or microphone.';
  }
}

export const CommunityHub: React.FC<CommunityHubProps> = ({
  user,
  isStaff,
  onOpenSplash,
  onRefreshAccess,
  onToast,
}) => {
  const [section, setSection] = useState<CommunitySection>('uploads');
  const [verificationBusy, setVerificationBusy] = useState(false);

  // ==========================================
  // UPLOADS STATE
  // ==========================================
  const [publicUploads, setPublicUploads] = useState<UserUploadDoc[]>([]);
  const [myUploads, setMyUploads] = useState<UserUploadDoc[]>([]);
  const [uploadFilter, setUploadFilter] = useState<UploadFilter>('all');
  const [previewUpload, setPreviewUpload] = useState<UserUploadDoc | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // ==========================================
  // TEXT CHAT STATE
  // ==========================================
  const [rooms, setRooms] = useState<ChatRoomDoc[]>(BUILT_IN_CHAT_ROOMS);
  const [activeRoomId, setActiveRoomId] = useState<string>('general');
  const [messages, setMessages] = useState<ChatMessageDoc[]>([]);
  const [chatText, setChatText] = useState('');
  const [isSendingMsg, setIsSendingMsg] = useState(false);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomTopic, setNewRoomTopic] = useState('');
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [selectedAttachment, setSelectedAttachment] =
    useState<UserUploadDoc | null>(null);
  const [chatUploadingItems, setChatUploadingItems] = useState<
    { id: string; name: string; progress: number; error?: string }[]
  >([]);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // ==========================================
  // USER PROFILE STATE (USERNAME & AVATAR)
  // ==========================================
  const [profilesByUid, setProfilesByUid] = useState<Record<string, UserProfileDoc>>({});
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileUsername, setProfileUsername] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // ==========================================
  // WEBRTC VIDEO CHAT STATE
  // ==========================================
  const [videoRooms, setVideoRooms] = useState<VideoRoomDoc[]>([]);
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [activeVideoRoomId, setActiveVideoRoomId] = useState<string | null>(null);
  const [activeVideoRoomName, setActiveVideoRoomName] = useState<string>('');
  const [callState, setCallState] = useState<
    'idle' | 'connecting' | 'waiting' | 'connected' | 'ended'
  >('idle');
  const [callError, setCallError] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCamOff, setIsCamOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [showCallChat, setShowCallChat] = useState(true);
  const [callChatMessages, setCallChatMessages] = useState<ChatMessageDoc[]>([]);
  const [callChatInput, setCallChatInput] = useState('');
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const signalUnsubsRef = useRef<Array<() => void>>([]);
  const activeVideoRoomIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeVideoRoomIdRef.current = activeVideoRoomId;
  }, [activeVideoRoomId]);

  const isVerified = Boolean(user?.emailVerified);
  const canWrite = Boolean(user && isVerified);
  const myProfile = user ? profilesByUid[user.uid] : undefined;
  const displayName =
    myProfile?.username?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Member';
  const displayPhotoUrl =
    myProfile?.photoUrl?.trim() || user?.photoURL?.trim() || '';

  // Subscribe to public non-PII user profiles (username + avatar)
  useEffect(() => {
    if (!user) {
      setProfilesByUid({});
      return;
    }
    const unsub = subscribeUserProfiles(
      (map) => setProfilesByUid(map),
      (err) => console.warn('Profiles subscription skipped:', err.message)
    );
    return unsub;
  }, [user]);

  useEffect(() => {
    if (showProfileModal && user) {
      setProfileUsername(displayName);
      setProfilePhotoUrl(displayPhotoUrl);
    }
  }, [showProfileModal, user, displayName, displayPhotoUrl]);

  // Keep local/remote streams bound to video elements when call UI renders
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callState, activeVideoRoomId]);

  // Subscribe to public uploads (always readable)
  useEffect(() => {
    const unsub = subscribePublicUploads(
      (items) => setPublicUploads(items),
      (err) => {
        console.warn('Public uploads read skipped:', err.message);
      }
    );
    return unsub;
  }, []);

  // Subscribe to user's own uploads (includes private)
  useEffect(() => {
    if (!user?.uid) {
      setMyUploads([]);
      return;
    }
    const unsub = subscribeMyUploads(
      user.uid,
      (items) => setMyUploads(items),
      (err) => {
        console.warn('My uploads read skipped:', err.message);
      }
    );
    return unsub;
  }, [user?.uid]);

  // Combined de-duplicated upload list for attachment picker & "All"
  const availableAttachments = useMemo(() => {
    const map = new Map<string, UserUploadDoc>();
    myUploads.forEach((u) => map.set(u.id, u));
    publicUploads.forEach((u) => {
      if (!map.has(u.id)) map.set(u.id, u);
    });
    return Array.from(map.values());
  }, [myUploads, publicUploads]);

  const filteredUploads = useMemo(() => {
    if (uploadFilter === 'mine') return myUploads;
    if (uploadFilter === 'all') return availableAttachments;
    return availableAttachments.filter((u) => u.category === uploadFilter);
  }, [availableAttachments, myUploads, uploadFilter]);

  // Subscribe to chat rooms when signed in
  useEffect(() => {
    if (!user) {
      setRooms(BUILT_IN_CHAT_ROOMS);
      return;
    }
    const unsub = subscribeChatRooms(
      (loaded) => setRooms(loaded),
      (err) => console.warn('Chat rooms subscription error:', err.message)
    );
    return unsub;
  }, [user]);

  // Subscribe to messages for active text chat room
  useEffect(() => {
    if (!user || section !== 'chat') {
      return;
    }
    const unsub = subscribeRoomMessages(
      activeRoomId,
      (loaded) => setMessages(loaded),
      (err) => console.warn('Chat messages error:', err.message)
    );
    return unsub;
  }, [user, section, activeRoomId]);

  useEffect(() => {
    if (section === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, section]);

  // Subscribe to active/waiting video rooms
  useEffect(() => {
    if (!user) {
      setVideoRooms([]);
      return;
    }
    const unsub = subscribeVideoRooms(
      (loaded) => setVideoRooms(loaded),
      (err) => console.warn('Video rooms subscription error:', err.message)
    );
    return unsub;
  }, [user]);

  // Subscribe to side text chat inside active video room
  useEffect(() => {
    if (!user || !activeVideoRoomId) {
      setCallChatMessages([]);
      return;
    }
    const unsub = subscribeRoomMessages(
      activeVideoRoomId,
      (loaded) => setCallChatMessages(loaded),
      () => {
        // Optional call chat may start empty
      }
    );
    return unsub;
  }, [user, activeVideoRoomId]);

  // Clean up WebRTC resources & Firestore listeners
  const teardownCall = useCallback(
    async (markEndedInDb: boolean) => {
      const roomId = activeVideoRoomIdRef.current;

      signalUnsubsRef.current.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // ignore
        }
      });
      signalUnsubsRef.current = [];
      pendingIceRef.current = [];

      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }

      if (peerConnRef.current) {
        peerConnRef.current.ontrack = null;
        peerConnRef.current.onicecandidate = null;
        peerConnRef.current.onconnectionstatechange = null;
        peerConnRef.current.close();
        peerConnRef.current = null;
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
      }

      remoteStreamRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;

      setIsMicMuted(false);
      setIsCamOff(false);
      setIsScreenSharing(false);
      setActiveVideoRoomId(null);
      setCallState('idle');

      if (markEndedInDb && roomId) {
        await endVideoRoomDoc(roomId);
      }
    },
    []
  );

  // Unmount & page-unload safety cleanup for WebRTC
  useEffect(() => {
    const handleUnload = () => {
      if (activeVideoRoomIdRef.current) {
        void teardownCall(true);
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      void teardownCall(true);
    };
  }, [teardownCall]);

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  };

  const handleStartVideoRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite) return;
    setCallError(null);
    setCallState('connecting');

    try {
      const localStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      localStreamRef.current = localStream;
      if (localVideoRef.current) localVideoRef.current.srcObject = localStream;

      const pc = new RTCPeerConnection(RTC_ICE_CONFIG);
      peerConnRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        setCallState('connected');
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setCallState('connected');
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'disconnected'
        ) {
          setCallState('waiting');
        }
      };

      // Buffer host ICE candidates until room document exists
      const bufferedHostCandidates: RTCIceCandidate[] = [];
      let createdRoomId: string | null = null;

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        if (createdRoomId) {
          void addIceCandidateDoc({
            roomId: createdRoomId,
            subcollection: 'offerCandidates',
            candidate: event.candidate,
            senderUid: user.uid,
          });
        } else {
          bufferedHostCandidates.push(event.candidate);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const roomName =
        newVideoTitle.trim() || `${displayName}'s Live Studio`;
      createdRoomId = await createVideoRoomDoc({
        roomName,
        hostUid: user.uid,
        hostName: displayName,
        offerSdp: offer.sdp || '',
      });

      setActiveVideoRoomId(createdRoomId);
      setActiveVideoRoomName(roomName);
      setNewVideoTitle('');
      setCallState('waiting');

      // Flush buffered offer ICE candidates
      for (const candidate of bufferedHostCandidates) {
        await addIceCandidateDoc({
          roomId: createdRoomId,
          subcollection: 'offerCandidates',
          candidate,
          senderUid: user.uid,
        });
      }

      // Listen for guest SDP answer and room status changes
      const unsubRoom = subscribeVideoRoom(createdRoomId, (room) => {
        if (!room) return;
        if (room.status === 'ended') {
          onToast('Video call ended.');
          void teardownCall(false);
          return;
        }
        if (room.answerSdp && !pc.currentRemoteDescription) {
          const answerDesc = new RTCSessionDescription({
            type: 'answer',
            sdp: room.answerSdp,
          });
          pc.setRemoteDescription(answerDesc)
            .then(() => flushPendingIce(pc))
            .catch((err) => {
              console.warn('Could not apply remote answer:', err);
            });
        }
      });

      // Listen for guest ICE candidates
      const unsubCandidates = subscribeIceCandidates(
        createdRoomId,
        'answerCandidates',
        (candInit) => {
          if (pc.currentRemoteDescription) {
            pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
          } else {
            pendingIceRef.current.push(candInit);
          }
        }
      );

      signalUnsubsRef.current = [unsubRoom, unsubCandidates];
      onToast(`Video room ready. Share code: ${createdRoomId}`);
    } catch (err) {
      await teardownCall(false);
      setCallError(describeMediaError(err));
    }
  };

  const handleJoinVideoRoom = async (roomIdToJoin: string) => {
    if (!user || !canWrite) return;
    const cleanId = roomIdToJoin.trim();
    if (!cleanId) {
      setCallError('Enter a valid room code to join.');
      return;
    }

    setCallError(null);
    setCallState('connecting');

    try {
      const roomDoc = await fetchVideoRoomDoc(cleanId);
      if (!roomDoc) {
        setCallState('idle');
        setCallError('Video room not found. Check the room code and try again.');
        return;
      }
      if (roomDoc.status !== 'waiting' || !roomDoc.offerSdp) {
        setCallState('idle');
        setCallError(
          roomDoc.status === 'ended'
            ? 'This video room has already ended.'
            : 'This video room already has another participant.'
        );
        return;
      }
      if (roomDoc.hostUid === user.uid) {
        setCallState('idle');
        setCallError('You created this room — open it from a second browser/account to join.');
        return;
      }

      const localStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      localStreamRef.current = localStream;
      if (localVideoRef.current) localVideoRef.current.srcObject = localStream;

      const pc = new RTCPeerConnection(RTC_ICE_CONFIG);
      peerConnRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        setCallState('connected');
      };

      const bufferedGuestCandidates: RTCIceCandidate[] = [];
      let joinedInDb = false;

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        if (joinedInDb) {
          void addIceCandidateDoc({
            roomId: cleanId,
            subcollection: 'answerCandidates',
            candidate: event.candidate,
            senderUid: user.uid,
          });
        } else {
          bufferedGuestCandidates.push(event.candidate);
        }
      };

      await pc.setRemoteDescription(
        new RTCSessionDescription({
          type: 'offer',
          sdp: roomDoc.offerSdp,
        })
      );

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      // Update room FIRST so Firestore rules see guestUid == request.auth.uid
      await joinVideoRoomWithAnswer({
        roomId: cleanId,
        guestUid: user.uid,
        guestName: displayName,
        answerSdp: answer.sdp || '',
      });
      joinedInDb = true;

      setActiveVideoRoomId(cleanId);
      setActiveVideoRoomName(roomDoc.roomName);
      setJoinCodeInput('');
      setCallState('connected');

      for (const candidate of bufferedGuestCandidates) {
        await addIceCandidateDoc({
          roomId: cleanId,
          subcollection: 'answerCandidates',
          candidate,
          senderUid: user.uid,
        });
      }

      const unsubRoom = subscribeVideoRoom(cleanId, (updated) => {
        if (updated?.status === 'ended') {
          onToast('Host ended the video call.');
          void teardownCall(false);
        }
      });

      const unsubCandidates = subscribeIceCandidates(
        cleanId,
        'offerCandidates',
        (candInit) => {
          pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
        }
      );

      signalUnsubsRef.current = [unsubRoom, unsubCandidates];
    } catch (err) {
      await teardownCall(false);
      setCallError(describeMediaError(err));
    }
  };

  const handleToggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    tracks.forEach((t) => {
      t.enabled = isMicMuted;
    });
    setIsMicMuted((prev) => !prev);
  };

  const handleToggleCam = () => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    tracks.forEach((t) => {
      t.enabled = isCamOff;
    });
    setIsCamOff((prev) => !prev);
  };

  const handleToggleScreenShare = async () => {
    const pc = peerConnRef.current;
    const localStream = localStreamRef.current;
    if (!pc || !localStream) return;

    if (isScreenSharing && screenTrackRef.current) {
      const camTrack = localStream.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) await sender.replaceTrack(camTrack);
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
      setIsScreenSharing(false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      const displayTrack = displayStream.getVideoTracks()[0];
      if (!displayTrack) return;

      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(displayTrack);

      displayTrack.onended = () => {
        const camTrack = localStream.getVideoTracks()[0];
        if (sender && camTrack) void sender.replaceTrack(camTrack);
        screenTrackRef.current = null;
        if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
        setIsScreenSharing(false);
      };

      screenTrackRef.current = displayTrack;
      if (localVideoRef.current) localVideoRef.current.srcObject = displayStream;
      setIsScreenSharing(true);
    } catch {
      // User cancelled screen share prompt
    }
  };

  // Handlers for Uploads
  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      onToast('Copied file URL to clipboard.');
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast('Could not access clipboard.', 'error');
    }
  };

  const handleToggleUploadVisibility = async (item: UserUploadDoc) => {
    const next = item.visibility === 'public' ? 'private' : 'public';
    try {
      await toggleUploadVisibility(item.id, next);
      onToast(`File set to ${next}.`);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not update visibility.',
        'error'
      );
    }
  };

  const handleDeleteUpload = async (item: UserUploadDoc) => {
    try {
      await deleteUserUpload(item);
      if (previewUpload?.id === item.id) setPreviewUpload(null);
      onToast(`Deleted "${item.fileName}".`);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not delete file.',
        'error'
      );
    }
  };

  // Handlers for Text Chat & Direct Multi-File Upload inside Chat
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite) return;
    if (!chatText.trim() && !selectedAttachment) return;

    setIsSendingMsg(true);
    try {
      await sendChatMessage({
        roomId: activeRoomId,
        senderUid: user.uid,
        senderName: displayName,
        senderPhotoUrl: displayPhotoUrl,
        text: chatText,
        attachmentUrl: selectedAttachment?.downloadUrl,
        attachmentName: selectedAttachment?.fileName,
        attachmentType: selectedAttachment?.mimeType,
      });
      setChatText('');
      setSelectedAttachment(null);
      setShowAttachPicker(false);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Failed to send message.',
        'error'
      );
    } finally {
      setIsSendingMsg(false);
    }
  };

  const handleChatDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || !user || !canWrite) return;
    const files = Array.from(fileList).slice(0, 8);
    if (files.length === 0) return;

    for (const file of files) {
      const localId = `cu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const validationError = validateUploadFile(file);
      if (validationError) {
        onToast(`${file.name}: ${validationError}`, 'error');
        continue;
      }

      setChatUploadingItems((prev) => [
        ...prev,
        { id: localId, name: file.name, progress: 0 },
      ]);

      const { promise } = startSingleFileUpload({
        file,
        ownerUid: user.uid,
        ownerName: displayName,
        visibility: 'public',
        onProgress: (pct) => {
          setChatUploadingItems((prev) =>
            prev.map((item) =>
              item.id === localId ? { ...item, progress: pct } : item
            )
          );
        },
      });

      promise
        .then(async (uploadedDoc) => {
          // Immediately read & display what the user uploaded right in the chat room
          await sendChatMessage({
            roomId: activeRoomId,
            senderUid: user.uid,
            senderName: displayName,
            senderPhotoUrl: displayPhotoUrl,
            text: files.length === 1 && chatText.trim() ? chatText.trim() : '',
            attachmentUrl: uploadedDoc.downloadUrl,
            attachmentName: uploadedDoc.fileName,
            attachmentType: uploadedDoc.mimeType,
          });
          if (files.length === 1 && chatText.trim()) setChatText('');
          setChatUploadingItems((prev) => prev.filter((item) => item.id !== localId));
          onToast(`Shared "${uploadedDoc.fileName}" in chat.`);
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Upload failed.';
          setChatUploadingItems((prev) =>
            prev.map((item) =>
              item.id === localId ? { ...item, error: msg } : item
            )
          );
          onToast(msg, 'error');
        });
    }
  };

  const handleAvatarFileSelected = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file || !user || !canWrite) return;
    if (!file.type.startsWith('image/')) {
      onToast('Select an image file (.png, .jpg, .webp) for your profile picture.', 'error');
      return;
    }
    const validationError = validateUploadFile(file);
    if (validationError) {
      onToast(validationError, 'error');
      return;
    }
    setIsUploadingAvatar(true);
    const { promise } = startSingleFileUpload({
      file,
      ownerUid: user.uid,
      ownerName: profileUsername || displayName,
      visibility: 'public',
      onProgress: () => {},
    });
    promise
      .then((uploaded) => {
        setProfilePhotoUrl(uploaded.downloadUrl);
        onToast('Profile picture uploaded. Click Save Profile to apply.');
      })
      .catch((err) => {
        onToast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error');
      })
      .finally(() => setIsUploadingAvatar(false));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite) return;
    setIsSavingProfile(true);
    try {
      const saved = await saveUserProfile({
        uid: user.uid,
        username: profileUsername,
        photoUrl: profilePhotoUrl,
      });
      await updateProfile(user, {
        displayName: saved.username,
        photoURL: saved.photoUrl || null,
      }).catch(() => {});
      setProfilesByUid((prev) => ({ ...prev, [user.uid]: saved }));
      setShowProfileModal(false);
      onToast(`Profile updated — now chatting as ${saved.username}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSendCallChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite || !activeVideoRoomId || !callChatInput.trim()) return;
    try {
      await sendChatMessage({
        roomId: activeVideoRoomId,
        senderUid: user.uid,
        senderName: displayName,
        senderPhotoUrl: displayPhotoUrl,
        text: callChatInput,
      });
      setCallChatInput('');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not send chat message.',
        'error'
      );
    }
  };

  const handleCreateChatRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canWrite) return;
    try {
      const roomId = await createChatRoom({
        name: newRoomName,
        topic: newRoomTopic,
        createdBy: user.uid,
      });
      setNewRoomName('');
      setNewRoomTopic('');
      setShowCreateRoom(false);
      setActiveRoomId(roomId);
      onToast('Created chat room.');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not create room.',
        'error'
      );
    }
  };

  const handleResendVerification = async () => {
    setVerificationBusy(true);
    try {
      await resendVerificationEmail();
      onToast('Verification email sent. Check your inbox.');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not send verification email.',
        'error'
      );
    } finally {
      setVerificationBusy(false);
    }
  };

  const activeRoom =
    rooms.find((r) => r.id === activeRoomId) ?? BUILT_IN_CHAT_ROOMS[0];

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            WACHAWI Community
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Upload multiple files, chat in real time, and jump into live video
            rooms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          {user && (
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-[#12121E] border border-white/15 hover:border-[#38F2FF]/60 transition-colors cursor-pointer"
              title="Edit username & profile picture"
            >
              {displayPhotoUrl ? (
                <img
                  src={displayPhotoUrl}
                  alt={displayName}
                  className="w-7 h-7 rounded-full object-cover border border-white/20"
                />
              ) : (
                <UserCircle2 className="w-7 h-7 text-[#38F2FF]" />
              )}
              <span className="text-xs font-semibold text-white max-w-[120px] truncate">
                {displayName}
              </span>
            </button>
          )}

          <div
            role="tablist"
            aria-label="Community sections"
            className="inline-flex bg-[#12121E] border border-white/10 rounded-lg p-1 gap-1"
          >
            {(
              [
                { id: 'uploads', label: 'File Uploads', icon: UploadCloud },
                { id: 'chat', label: 'Text Chat', icon: MessageSquare },
                { id: 'video', label: 'Video Chat', icon: Video },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Email verification notice for signed-in unverified accounts */}
      {user && !isVerified && (
        <div
          role="status"
          className="p-4 rounded-lg bg-[#1A1626] border border-[#FF4DA6]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs text-zinc-200">
            <Mail className="w-4 h-4 text-[#FF4DA6] mt-0.5 shrink-0" />
            <span>
              Verify <strong className="text-white">{user.email}</strong> to
              upload files, send messages, or start video calls.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={verificationBusy}
              onClick={() => void handleResendVerification()}
              className="px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-md cursor-pointer disabled:opacity-50"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={() => void onRefreshAccess()}
              className="px-3 py-1.5 text-xs font-semibold bg-[#38F2FF] text-[#09090F] rounded-md cursor-pointer"
            >
              I&apos;ve Verified
            </button>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 1: MULTI-FILE UPLOADS                  */}
      {/* ========================================== */}
      {section === 'uploads' && (
        <div className="space-y-6">
          {user ? (
            <section className="bg-[#12121E] border border-white/10 rounded-xl p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Upload Multiple Files
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Share videos, audio tracks, images, PDFs, or studio assets
                    in a single batch.
                  </p>
                </div>
              </div>
              <MultiFileUploader
                user={user}
                disabled={!canWrite}
                onUploaded={(doc) =>
                  onToast(`Uploaded "${doc.fileName}" successfully.`)
                }
              />
            </section>
          ) : (
            <section className="bg-[#12121E] border border-white/10 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Sign in to upload files
                </h2>
                <p className="text-sm text-zinc-400 mt-0.5">
                  Browse public community uploads below, or sign in to upload
                  multiple videos, audio tracks, images, and documents.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSplash}
                className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In / Sign Up
              </button>
            </section>
          )}

          {/* Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'All Public' },
                  { id: 'video', label: 'Videos' },
                  { id: 'audio', label: 'Audio' },
                  { id: 'image', label: 'Images' },
                  { id: 'document', label: 'Documents' },
                  ...(user ? [{ id: 'mine' as const, label: 'My Uploads' }] : []),
                ] as { id: UploadFilter; label: string }[]
              ).map((f) => {
                const active = uploadFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUploadFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#38F2FF]/15 border-[#38F2FF]/60 text-[#38F2FF]'
                        : 'bg-[#12121E] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              {filteredUploads.length}{' '}
              {filteredUploads.length === 1 ? 'file' : 'files'}
            </span>
          </div>

          {/* Uploads Grid */}
          {filteredUploads.length === 0 ? (
            <div className="bg-[#12121E] border border-white/10 rounded-xl p-12 text-center space-y-2">
              <UploadCloud className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">
                No uploaded files in this view yet
              </p>
              <p className="text-xs text-zinc-500">
                Drop one or more files above to publish them here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredUploads.map((item) => {
                const canManage =
                  Boolean(user) && (item.ownerUid === user?.uid || isStaff);
                return (
                  <article
                    key={item.id}
                    className="bg-[#12121E] border border-white/10 rounded-xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewUpload(item)}
                      className="relative aspect-[16/10] bg-[#0B0D19] w-full flex items-center justify-center overflow-hidden group cursor-pointer"
                    >
                      {item.category === 'image' ? (
                        <img
                          src={item.downloadUrl}
                          alt={item.fileName}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : item.category === 'video' ? (
                        <div className="flex flex-col items-center gap-2 text-[#38F2FF]">
                          <Film className="w-9 h-9" />
                          <span className="text-[11px] text-zinc-300">
                            Click to preview video
                          </span>
                        </div>
                      ) : item.category === 'audio' ? (
                        <div className="flex flex-col items-center gap-2 text-[#FF4DA6]">
                          <FileAudio className="w-9 h-9" />
                          <span className="text-[11px] text-zinc-300">
                            Click to play audio
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-[#C8FF00]">
                          <FileText className="w-9 h-9" />
                          <span className="text-[11px] text-zinc-300">
                            Click to open file
                          </span>
                        </div>
                      )}
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white truncate">
                            {item.fileName}
                          </h3>
                          {item.visibility === 'private' ? (
                            <Lock
                              className="w-3.5 h-3.5 text-[#FF4DA6] shrink-0 mt-0.5"
                              aria-label="Private"
                            />
                          ) : (
                            <Globe
                              className="w-3.5 h-3.5 text-zinc-500 shrink-0 mt-0.5"
                              aria-label="Public"
                            />
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 truncate">
                          {item.ownerName} · {formatFileSize(item.sizeBytes)} ·{' '}
                          {item.createdAtLabel}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyUrl(item.id, item.downloadUrl)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-300 hover:text-white bg-white/5 hover:bg-white/10 rounded cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3 h-3 text-[#C8FF00]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Copy URL</span>
                          </button>
                          <a
                            href={item.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 rounded"
                            aria-label="Open file in new tab"
                            title="Open file"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        {canManage && (
                          <div className="flex items-center gap-1">
                            {item.ownerUid === user?.uid && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleUploadVisibility(item)
                                }
                                title={
                                  item.visibility === 'public'
                                    ? 'Make Private'
                                    : 'Make Public'
                                }
                                className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white rounded hover:bg-white/10 cursor-pointer"
                              >
                                {item.visibility === 'public'
                                  ? 'Hide'
                                  : 'Publish'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteUpload(item)}
                              aria-label="Delete upload"
                              title="Delete file"
                              className="p-1.5 text-zinc-400 hover:text-red-400 rounded hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 2: REAL-TIME TEXT CHAT                 */}
      {/* ========================================== */}
      {section === 'chat' && (
        <>
          {!user ? (
            <section className="bg-[#12121E] border border-white/10 rounded-xl p-10 text-center space-y-4">
              <MessageSquare className="w-9 h-9 text-[#38F2FF] mx-auto" />
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-white">
                  Join the WACHAWI Text Chat
                </h2>
                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                  Sign in to message other creators in real time, create topic
                  rooms, and attach uploaded files.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSplash}
                className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-md cursor-pointer"
              >
                Sign In / Sign Up
              </button>
            </section>
          ) : (
            <div className="bg-[#12121E] border border-white/10 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
              {/* Room Sidebar */}
              <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0E101C] flex flex-col">
                <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Chat Rooms
                  </span>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => setShowCreateRoom((v) => !v)}
                    aria-label="Create chat room"
                    title="Create room"
                    className="p-1 text-zinc-400 hover:text-[#38F2FF] rounded hover:bg-white/5 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {showCreateRoom && (
                  <form
                    onSubmit={(e) => void handleCreateChatRoom(e)}
                    className="p-3 border-b border-white/10 space-y-2 bg-[#12121E]"
                  >
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="Room name"
                      className="w-full px-2.5 py-1.5 text-xs bg-[#09090F] border border-white/15 rounded text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={200}
                      value={newRoomTopic}
                      onChange={(e) => setNewRoomTopic(e.target.value)}
                      placeholder="Short topic (optional)"
                      className="w-full px-2.5 py-1.5 text-xs bg-[#09090F] border border-white/15 rounded text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCreateRoom(false)}
                        className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-2.5 py-1 text-[11px] font-bold bg-[#38F2FF] text-[#09090F] rounded cursor-pointer"
                      >
                        Create
                      </button>
                    </div>
                  </form>
                )}

                <nav className="p-2 space-y-1 flex-1 overflow-y-auto">
                  {rooms.map((room) => {
                    const active = room.id === activeRoomId;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => setActiveRoomId(room.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-2 cursor-pointer ${
                          active
                            ? 'bg-[#38F2FF]/15 text-[#38F2FF]'
                            : 'text-zinc-300 hover:bg-white/5'
                        }`}
                      >
                        <Hash className="w-4 h-4 shrink-0 mt-0.5 opacity-70" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {room.name}
                          </div>
                          {room.topic && (
                            <div className="text-[11px] text-zinc-500 truncate">
                              {room.topic}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              {/* Message Area */}
              <section className="lg:col-span-9 flex flex-col max-h-[680px]">
                <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                      <Hash className="w-4 h-4 text-[#38F2FF]" />
                      <span className="truncate">{activeRoom.name}</span>
                    </div>
                    {activeRoom.topic && (
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {activeRoom.topic}
                      </p>
                    )}
                  </div>
                </div>

                {/* Message List */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 text-zinc-500 text-xs">
                      No messages in #{activeRoom.name} yet. Start the
                      conversation below.
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.senderUid === user.uid;
                      const canDelete = isMine || isStaff;
                      const liveProfile = profilesByUid[msg.senderUid];
                      const avatarUrl =
                        liveProfile?.photoUrl || msg.senderPhotoUrl || '';
                      const shownName =
                        liveProfile?.username || msg.senderName || 'Member';
                      const initials = shownName
                        .split(/\s+/)
                        .map((part) => part[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      const isImageAtt = msg.attachmentType.startsWith('image/');
                      const isVideoAtt = msg.attachmentType.startsWith('video/');
                      const isAudioAtt = msg.attachmentType.startsWith('audio/');
                      return (
                        <div
                          key={msg.id}
                          className={`group flex gap-2.5 ${
                            isMine ? 'flex-row-reverse' : 'flex-row'
                          } items-start`}
                        >
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={shownName}
                              className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0 mt-0.5"
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              className="w-8 h-8 rounded-full bg-gradient-to-br from-[#FF3B9A]/40 to-[#38F2FF]/40 border border-white/15 flex items-center justify-center text-[10px] font-bold text-white shrink-0 mt-0.5"
                            >
                              {initials || 'M'}
                            </div>
                          )}

                          <div
                            className={`flex flex-col max-w-[78%] ${
                              isMine ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div className="flex items-center gap-2 mb-1 text-[11px] text-zinc-400">
                              <span className="font-semibold text-zinc-200">
                                {isMine ? `${shownName} (You)` : shownName}
                              </span>
                              <span className="font-mono tabular-nums">
                                {msg.createdAtLabel}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void deleteChatMessage(activeRoomId, msg.id)
                                  }
                                  aria-label="Delete message"
                                  className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition-opacity cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            <div
                              className={`rounded-xl px-4 py-2.5 text-sm space-y-2 ${
                                isMine
                                  ? 'bg-[#38F2FF]/15 border border-[#38F2FF]/35 text-white'
                                  : 'bg-[#1B1D2E] border border-white/10 text-zinc-100'
                              }`}
                            >
                              {msg.text && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.text}
                                </p>
                              )}

                            {msg.attachmentUrl && (
                              <div className="pt-1">
                                {isImageAtt ? (
                                  <a
                                    href={msg.attachmentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <img
                                      src={msg.attachmentUrl}
                                      alt={msg.attachmentName || 'Attachment'}
                                      className="max-h-56 rounded-lg object-cover border border-white/10"
                                    />
                                  </a>
                                ) : isVideoAtt ? (
                                  <video
                                    src={msg.attachmentUrl}
                                    controls
                                    className="max-h-56 rounded-lg border border-white/10 bg-black"
                                  />
                                ) : isAudioAtt ? (
                                  <audio
                                    src={msg.attachmentUrl}
                                    controls
                                    className="w-64 max-w-full"
                                  />
                                ) : (
                                  <a
                                    href={msg.attachmentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-black/30 border border-white/10 text-xs text-[#38F2FF] hover:underline"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" />
                                    <span className="truncate max-w-[200px]">
                                      {msg.attachmentName || 'Open attachment'}
                                    </span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                )}
                              </div>
                            )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Selected Attachment Preview */}
                {selectedAttachment && (
                  <div className="px-4 py-2 border-t border-white/10 bg-[#0E101C] flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0 text-[#38F2FF]">
                      {getCategoryIcon(selectedAttachment.category, 'w-4 h-4 shrink-0')}
                      <span className="truncate">
                        Attached: {selectedAttachment.fileName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedAttachment(null)}
                      aria-label="Remove attachment"
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Inline Direct Chat Upload Progress */}
                {chatUploadingItems.length > 0 && (
                  <div className="px-4 py-2.5 border-t border-white/10 bg-[#0E101C] space-y-2">
                    {chatUploadingItems.map((up) => (
                      <div key={up.id} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-200 truncate">
                            Uploading {up.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#38F2FF] shrink-0">
                            {up.error ? 'Failed' : `${up.progress}%`}
                          </span>
                        </div>
                        {up.error ? (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-red-300">
                            <span className="truncate">{up.error}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setChatUploadingItems((prev) =>
                                  prev.filter((i) => i.id !== up.id)
                                )
                              }
                              className="text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        ) : (
                          <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#38F2FF] to-[#FF4DA6] transition-all"
                              style={{ width: `${up.progress}%` }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Attachment Picker Drawer */}
                {showAttachPicker && (
                  <div className="px-4 py-3 border-t border-white/10 bg-[#0E101C] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-200">
                        Pick a file you already uploaded
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAttachPicker(false)}
                        className="text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {availableAttachments.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        No uploaded files yet. Use the upload button below to
                        send images, videos, audio, or docs straight into chat.
                      </p>
                    ) : (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {availableAttachments.slice(0, 16).map((file) => (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => {
                              setSelectedAttachment(file);
                              setShowAttachPicker(false);
                            }}
                            className="shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#12121E] border border-white/10 hover:border-[#38F2FF]/60 text-xs text-zinc-200 cursor-pointer"
                          >
                            {getCategoryIcon(file.category, 'w-3.5 h-3.5 text-[#38F2FF]')}
                            <span className="max-w-[140px] truncate">
                              {file.fileName}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={(e) => void handleSendChatMessage(e)}
                  className="p-4 border-t border-white/10 flex items-center gap-2 bg-[#0E101C]"
                >
                  <input
                    ref={chatFileInputRef}
                    type="file"
                    multiple
                    disabled={!canWrite}
                    className="hidden"
                    accept="image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.json,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"
                    onChange={(e) => {
                      void handleChatDirectUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => chatFileInputRef.current?.click()}
                    aria-label="Upload and display files in chat"
                    title="Upload files directly to chat"
                    className="p-2.5 text-[#38F2FF] hover:text-white bg-[#12121E] border border-[#38F2FF]/40 hover:border-[#38F2FF] rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    <UploadCloud className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => setShowAttachPicker((v) => !v)}
                    aria-label="Choose from uploaded library"
                    title="Choose from uploaded files"
                    className="p-2.5 text-zinc-400 hover:text-[#38F2FF] bg-[#12121E] border border-white/10 rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    disabled={!canWrite || isSendingMsg}
                    maxLength={2000}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      canWrite
                        ? `Message #${activeRoom.name} as ${displayName}...`
                        : 'Verify your email to chat...'
                    }
                    className="flex-1 px-3.5 py-2.5 text-sm bg-[#12121E] border border-white/15 rounded-lg text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      !canWrite ||
                      isSendingMsg ||
                      (!chatText.trim() && !selectedAttachment)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </section>
            </div>
          )}
        </>
      )}

      {/* ========================================== */}
      {/* TAB 3: WEBRTC VIDEO CHAT                   */}
      {/* ========================================== */}
      {section === 'video' && (
        <>
          {!user ? (
            <section className="bg-[#12121E] border border-white/10 rounded-xl p-10 text-center space-y-4">
              <Video className="w-9 h-9 text-[#FF4DA6] mx-auto" />
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-white">
                  Start Live Video Chat
                </h2>
                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                  Sign in to launch peer-to-peer WebRTC video rooms with screen
                  sharing and live side chat.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSplash}
                className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-md cursor-pointer"
              >
                Sign In / Sign Up
              </button>
            </section>
          ) : callState !== 'idle' ? (
            /* Active Video Call Stage */
            <div className="bg-[#0B0D19] border border-white/10 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
              <div
                className={`${
                  showCallChat ? 'lg:col-span-8' : 'lg:col-span-12'
                } flex flex-col justify-between bg-black relative`}
              >
                {/* Top Call Bar */}
                <div className="px-4 py-3 bg-[#12121E]/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-white truncate">
                      {activeVideoRoomName}
                    </h2>
                    <p className="text-[11px] text-zinc-400 font-mono">
                      {callState === 'connecting'
                        ? 'Connecting camera & microphone...'
                        : callState === 'waiting'
                          ? 'Waiting for peer to join'
                          : 'Connected · Peer-to-peer WebRTC'}
                    </p>
                  </div>

                  {activeVideoRoomId && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(activeVideoRoomId)
                          .then(() => {
                            setCopiedRoomCode(true);
                            onToast('Room code copied.');
                            window.setTimeout(
                              () => setCopiedRoomCode(false),
                              2000
                            );
                          })
                          .catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono bg-white/10 hover:bg-white/15 text-[#38F2FF] rounded-md cursor-pointer"
                    >
                      {copiedRoomCode ? (
                        <Check className="w-3.5 h-3.5 text-[#C8FF00]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Code: {activeVideoRoomId}</span>
                    </button>
                  )}
                </div>

                {/* Video Feeds */}
                <div className="relative flex-1 min-h-[360px] bg-black flex items-center justify-center overflow-hidden">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  {callState !== 'connected' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 text-center px-6 space-y-2">
                      <Video className="w-10 h-10 text-[#38F2FF] opacity-80" />
                      <p className="text-sm font-semibold text-white">
                        {callState === 'connecting'
                          ? 'Starting your media stream...'
                          : 'Share your room code so someone can join'}
                      </p>
                      {activeVideoRoomId && (
                        <p className="font-mono text-xs text-[#38F2FF]">
                          {activeVideoRoomId}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Local Self-View PiP */}
                  <div className="absolute bottom-4 right-4 w-36 sm:w-44 aspect-video rounded-lg overflow-hidden border border-white/25 bg-[#12121E] shadow-xl">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full object-cover ${
                        isScreenSharing ? '' : '-scale-x-100'
                      }`}
                    />
                    {isCamOff && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#12121E] text-xs text-zinc-400">
                        Camera Off
                      </div>
                    )}
                  </div>
                </div>

                {/* Call Controls */}
                <div className="px-4 py-3.5 bg-[#12121E] border-t border-white/10 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      isMicMuted
                        ? 'bg-red-500/20 border border-red-500/50 text-red-200'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {isMicMuted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    <span>{isMicMuted ? 'Unmute' : 'Mute'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleCam}
                    aria-label={isCamOff ? 'Turn camera on' : 'Turn camera off'}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      isCamOff
                        ? 'bg-red-500/20 border border-red-500/50 text-red-200'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {isCamOff ? (
                      <VideoOff className="w-4 h-4" />
                    ) : (
                      <Video className="w-4 h-4" />
                    )}
                    <span>{isCamOff ? 'Start Video' : 'Stop Video'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleScreenShare()}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      isScreenSharing
                        ? 'bg-[#38F2FF]/20 border border-[#38F2FF]/60 text-[#38F2FF]'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    <MonitorUp className="w-4 h-4" />
                    <span>{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCallChat((v) => !v)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Chat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void teardownCall(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>End Call</span>
                  </button>
                </div>
              </div>

              {/* In-Call Text Chat Sidebar */}
              {showCallChat && (
                <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#12121E] flex flex-col max-h-[540px]">
                  <div className="px-4 py-3 border-b border-white/10 text-xs font-bold text-white">
                    In-Call Text Chat
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {callChatMessages.length === 0 ? (
                      <p className="text-xs text-zinc-500 text-center py-8">
                        Send links or notes during your call.
                      </p>
                    ) : (
                      callChatMessages.map((msg) => {
                        const liveProfile = profilesByUid[msg.senderUid];
                        const avatarUrl =
                          liveProfile?.photoUrl || msg.senderPhotoUrl || '';
                        const shownName =
                          liveProfile?.username || msg.senderName || 'Member';
                        return (
                          <div key={msg.id} className="flex items-start gap-2 text-xs">
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt={shownName}
                                className="w-6 h-6 rounded-full object-cover border border-white/15 shrink-0 mt-0.5"
                              />
                            ) : (
                              <div
                                aria-hidden="true"
                                className="w-6 h-6 rounded-full bg-gradient-to-br from-[#FF3B9A]/40 to-[#38F2FF]/40 border border-white/15 flex items-center justify-center text-[9px] font-bold text-white shrink-0 mt-0.5"
                              >
                                {shownName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                <span className="font-semibold text-zinc-200 truncate">
                                  {msg.senderUid === user.uid
                                    ? `${shownName} (You)`
                                    : shownName}
                                </span>
                                <span className="font-mono tabular-nums shrink-0">
                                  {msg.createdAtLabel}
                                </span>
                              </div>
                              <p className="text-zinc-200 break-words">
                                {msg.text}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <form
                    onSubmit={(e) => void handleSendCallChat(e)}
                    className="p-3 border-t border-white/10 flex gap-2"
                  >
                    <input
                      type="text"
                      value={callChatInput}
                      onChange={(e) => setCallChatInput(e.target.value)}
                      placeholder="Message room..."
                      className="flex-1 px-3 py-2 text-xs bg-[#09090F] border border-white/15 rounded-md text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!callChatInput.trim()}
                      className="px-3 py-2 text-xs font-bold bg-[#38F2FF] text-[#09090F] rounded-md cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </aside>
              )}
            </div>
          ) : (
            /* Video Lobby */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Start or Join Controls */}
              <div className="lg:col-span-5 space-y-5">
                {callError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200"
                  >
                    {callError}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleStartVideoRoom(e)}
                  className="bg-[#12121E] border border-white/10 rounded-xl p-5 space-y-4"
                >
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Start a Video Room
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Creates a live WebRTC room and generates a shareable code.
                    </p>
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    value={newVideoTitle}
                    onChange={(e) => setNewVideoTitle(e.target.value)}
                    placeholder="Room title (e.g., Studio Session)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#09090F] border border-white/15 rounded-lg text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!canWrite}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-40"
                  >
                    <Video className="w-4 h-4" />
                    <span>Start Video Call</span>
                  </button>
                </form>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleJoinVideoRoom(joinCodeInput);
                  }}
                  className="bg-[#12121E] border border-white/10 rounded-xl p-5 space-y-3"
                >
                  <h3 className="font-display text-base font-bold text-white">
                    Join by Room Code
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="Paste room code..."
                      className="flex-1 px-3.5 py-2 text-xs font-mono bg-[#09090F] border border-white/15 rounded-lg text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!canWrite || !joinCodeInput.trim()}
                      className="px-4 py-2 text-xs font-bold bg-[#38F2FF] text-[#09090F] rounded-lg cursor-pointer disabled:opacity-40"
                    >
                      Join
                    </button>
                  </div>
                </form>
              </div>

              {/* Active / Waiting Rooms List */}
              <section className="lg:col-span-7 bg-[#12121E] border border-white/10 rounded-xl overflow-hidden flex flex-col">
                <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    Live &amp; Waiting Rooms
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-zinc-400">
                    {videoRooms.length}
                  </span>
                </div>
                <div className="divide-y divide-white/10 flex-1">
                  {videoRooms.length === 0 ? (
                    <div className="p-12 text-center text-xs text-zinc-500">
                      No active video rooms right now. Start one on the left.
                    </div>
                  ) : (
                    videoRooms.map((room) => {
                      const canJoin =
                        room.status === 'waiting' && room.hostUid !== user.uid;
                      return (
                        <div
                          key={room.id}
                          className="px-5 py-4 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-sm font-semibold text-white truncate">
                              {room.roomName}
                            </div>
                            <div className="text-xs text-zinc-400 font-mono truncate">
                              Host: {room.hostName} · {room.status} · {room.id}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {canJoin ? (
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => void handleJoinVideoRoom(room.id)}
                                className="px-3.5 py-1.5 text-xs font-bold bg-[#C8FF00] text-[#09090F] rounded-md hover:brightness-110 cursor-pointer disabled:opacity-40"
                              >
                                Join Call
                              </button>
                            ) : room.hostUid === user.uid || isStaff ? (
                              <button
                                type="button"
                                onClick={() => void endVideoRoomDoc(room.id)}
                                className="px-3 py-1.5 text-xs font-medium text-red-300 border border-red-500/40 rounded-md hover:bg-red-500/10 cursor-pointer"
                              >
                                Close
                              </button>
                            ) : (
                              <span className="text-xs text-zinc-500">
                                In call
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {/* ========================================== */}
      {/* FILE PREVIEW MODAL                         */}
      {/* ========================================== */}
      {previewUpload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewUpload.fileName}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewUpload(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#12121E] border border-white/15 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {previewUpload.fileName}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {previewUpload.ownerName} ·{' '}
                  {formatFileSize(previewUpload.sizeBytes)} ·{' '}
                  {previewUpload.mimeType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUpload(null)}
                aria-label="Close preview"
                className="p-1.5 text-zinc-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 bg-black/40 flex items-center justify-center max-h-[65vh] overflow-auto">
              {previewUpload.category === 'image' ? (
                <img
                  src={previewUpload.downloadUrl}
                  alt={previewUpload.fileName}
                  className="max-h-[58vh] rounded-lg object-contain"
                />
              ) : previewUpload.category === 'video' ? (
                <video
                  src={previewUpload.downloadUrl}
                  controls
                  autoPlay
                  className="w-full max-h-[58vh] rounded-lg bg-black"
                />
              ) : previewUpload.category === 'audio' ? (
                <audio
                  src={previewUpload.downloadUrl}
                  controls
                  autoPlay
                  className="w-full max-w-lg"
                />
              ) : (
                <div className="py-12 text-center space-y-3">
                  <FileText className="w-12 h-12 text-[#C8FF00] mx-auto" />
                  <p className="text-sm text-zinc-200">
                    Open or download this document directly.
                  </p>
                  <a
                    href={previewUpload.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#38F2FF] text-[#09090F] rounded-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open File</span>
                  </a>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  void handleCopyUrl(previewUpload.id, previewUpload.downloadUrl)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-md cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Download URL</span>
              </button>
              <a
                href={previewUpload.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#38F2FF] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download / Open</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* USER PROFILE MODAL (USERNAME & AVATAR)     */}
      {/* ========================================== */}
      {showProfileModal && user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit chat profile"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowProfileModal(false)}
        >
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="w-full max-w-md bg-[#12121E] border border-white/15 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Edit Chat Profile
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Shown on your text chat and video call messages
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                aria-label="Close profile editor"
                className="p-1.5 text-zinc-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {!canWrite && (
                <div className="p-3 rounded-md bg-[#1A1626] border border-[#FF4DA6]/40 text-xs text-zinc-200">
                  Verify your email address first to save profile changes.
                </div>
              )}

              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  {profilePhotoUrl.trim() ? (
                    <img
                      src={profilePhotoUrl.trim()}
                      alt={profileUsername || displayName}
                      className="w-16 h-16 rounded-full object-cover border-2 border-[#38F2FF]/60"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-[#38F2FF]">
                      <UserCircle2 className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="space-y-2 min-w-0 flex-1">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    disabled={!canWrite || isUploadingAvatar}
                    className="hidden"
                    onChange={(e) => {
                      handleAvatarFileSelected(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={!canWrite || isUploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-md cursor-pointer disabled:opacity-40"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#38F2FF]" />
                    <span>
                      {isUploadingAvatar
                        ? 'Uploading photo...'
                        : 'Upload Profile Picture'}
                    </span>
                  </button>
                  {profilePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setProfilePhotoUrl('')}
                      className="block text-[11px] text-zinc-400 hover:text-red-300 cursor-pointer"
                    >
                      Remove picture
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="chat-profile-username"
                  className="block text-xs font-medium text-zinc-200"
                >
                  Username *
                </label>
                <input
                  id="chat-profile-username"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  disabled={!canWrite || isSavingProfile}
                  value={profileUsername}
                  onChange={(e) => setProfileUsername(e.target.value)}
                  placeholder="Enter display username"
                  className="w-full px-3 py-2 text-sm bg-[#09090F] border border-white/15 rounded-lg text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="chat-profile-photo-url"
                  className="block text-xs font-medium text-zinc-200"
                >
                  Profile Picture URL (optional)
                </label>
                <input
                  id="chat-profile-photo-url"
                  type="url"
                  maxLength={1500}
                  disabled={!canWrite || isSavingProfile}
                  value={profilePhotoUrl}
                  onChange={(e) => setProfilePhotoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs font-mono bg-[#09090F] border border-white/15 rounded-lg text-white placeholder-zinc-500 focus:border-[#38F2FF] focus:outline-none disabled:opacity-50"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-end gap-2 bg-[#0E101C]">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !canWrite ||
                  isSavingProfile ||
                  isUploadingAvatar ||
                  profileUsername.trim().length < 2
                }
                className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] rounded-md hover:brightness-110 cursor-pointer disabled:opacity-40"
              >
                {isSavingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
