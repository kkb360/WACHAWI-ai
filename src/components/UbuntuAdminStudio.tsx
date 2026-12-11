import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import MuxPlayer from '@mux/mux-player-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Disc3,
  Edit3,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  Mic,
  Newspaper,
  Plus,
  Radio,
  RotateCcw,
  ShieldAlert,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ContentItem,
  ContentItemType,
  FeaturedStreamConfig,
  StreamSourceType,
} from '../types/calendar';
import {
  AI_MEDIA_SLOTS,
  DEFAULT_FEATURED_STREAM,
  deleteContentItem,
  detectStreamSourceType,
  LOCAL_ARTWORK_PRESETS,
  publishContentItem,
  resetFeaturedStreamConfig,
  saveFeaturedStreamConfig,
  SCHEMA_LIMITS,
  subscribeAdminContent,
  subscribeFeaturedStream,
  updateContentItem,
  type SaveFeaturedStreamInput,
  type UpsertContentInput,
} from '../lib/firestoreContent';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

interface UbuntuAdminStudioProps {
  user: User | null;
  isAdmin: boolean;
  isCheckingAdmin: boolean;
  isSigningIn: boolean;
  onSignIn: () => void;
  onExitToAudience: () => void;
}

const SA_CITIES = [
  'Johannesburg',
  'Cape Town',
  'Pretoria',
  'Durban',
  'Soweto',
  'Gqeberha',
  'Polokwane',
  'Bloemfontein',
];

type DockSection =
  | 'quickstart'
  | 'all'
  | 'ai_movies'
  | 'ai_shorts'
  | 'ai_images'
  | 'ai_music'
  | 'ai_podcast'
  | 'tabloid'
  | 'terminal';

const EMPTY_FORM: UpsertContentInput = {
  type: 'ai_movies',
  title: '',
  subtitle: '',
  creator: '',
  category: 'AI Cinema',
  city: 'Johannesburg',
  bodyMarkdown: '',
  mediaUrl: '',
  coverUrl: '',
  duration: '45:00',
  featured: false,
  published: true,
};

const UPLOAD_SLOT_OPTIONS: {
  id: ContentItemType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'ai_movies', label: 'AI Movies', icon: Film },
  { id: 'ai_shorts', label: 'AI Shorts', icon: Clapperboard },
  { id: 'ai_images', label: 'AI Images', icon: ImageIcon },
  { id: 'ai_music', label: 'AI Music', icon: Disc3 },
  { id: 'ai_podcast', label: 'AI Podcast', icon: Mic },
  { id: 'tabloid', label: 'Tabloid', icon: Newspaper },
];

export const UbuntuAdminStudio: React.FC<UbuntuAdminStudioProps> = ({
  user,
  isAdmin,
  isCheckingAdmin,
  isSigningIn,
  onSignIn,
  onExitToAudience,
}) => {
  const [dockSection, setDockSection] = useState<DockSection>('quickstart');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UpsertContentInput>(EMPTY_FORM);
  const [previewMarkdown, setPreviewMarkdown] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Featured Quickstart Stream state (synced with /streamConfig/featured)
  const [featuredStream, setFeaturedStream] = useState<FeaturedStreamConfig>(
    DEFAULT_FEATURED_STREAM
  );
  const [streamForm, setStreamForm] = useState<SaveFeaturedStreamInput>({
    title: DEFAULT_FEATURED_STREAM.title,
    subtitle: DEFAULT_FEATURED_STREAM.subtitle,
    sourceType: DEFAULT_FEATURED_STREAM.sourceType,
    videoSource: DEFAULT_FEATURED_STREAM.videoSource,
    posterUrl: DEFAULT_FEATURED_STREAM.posterUrl,
  });
  const [isSavingStream, setIsSavingStream] = useState(false);
  const [streamNotice, setStreamNotice] = useState<string | null>(null);
  const [clockStr, setClockStr] = useState(() =>
    new Date().toLocaleTimeString([], {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    'Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-cadence x86_64)',
    'cadence-cms daemon active · Firestore content pipeline ready',
  ]);

  const appendLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setTerminalLogs((prev) => [`[${stamp}] ${line}`, ...prev].slice(0, 40));
  };

  useEffect(() => {
    const t = window.setInterval(() => {
      setClockStr(
        new Date().toLocaleTimeString([], {
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    }, 15_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!user || !isAdmin) return;
    const unsub = subscribeAdminContent(
      (loaded) => {
        setItems(loaded);
      },
      (err) => {
        appendLog(`[ERR] Firestore stream failed: ${err.message}`);
      }
    );
    return unsub;
  }, [user, isAdmin]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    const unsub = subscribeFeaturedStream(
      (config) => {
        setFeaturedStream(config);
        setStreamForm({
          title: config.title,
          subtitle: config.subtitle,
          sourceType: config.sourceType,
          videoSource: config.videoSource,
          posterUrl: config.posterUrl,
        });
      },
      (err) => {
        appendLog(`[ERR] Featured stream config failed: ${err.message}`);
      }
    );
    return unsub;
  }, [user, isAdmin]);

  const startNewItem = (type: ContentItemType) => {
    setEditingId(null);
    const slotMeta = AI_MEDIA_SLOTS.find((s) => s.id === type);
    const defaultCategory =
      type === 'ai_movies'
        ? 'AI Cinema'
        : type === 'ai_shorts'
          ? 'AI Reel'
          : type === 'ai_images'
            ? 'AI Art'
            : type === 'ai_music' || type === 'music'
              ? 'AI Sound'
              : type === 'ai_podcast'
                ? 'AI Talk'
                : 'Editorial';
    const defaultDuration = slotMeta?.defaultDuration ?? '3 min read';
    setForm({
      ...EMPTY_FORM,
      type,
      category: defaultCategory,
      duration: defaultDuration,
    });
    if (
      type === 'ai_movies' ||
      type === 'ai_shorts' ||
      type === 'ai_images' ||
      type === 'ai_music' ||
      type === 'ai_podcast' ||
      type === 'tabloid'
    ) {
      setDockSection(type);
    } else {
      setDockSection('all');
    }
  };

  const handleEditItem = (item: ContentItem) => {
    setEditingId(item.id);
    setForm({
      type: item.type,
      title: item.title,
      subtitle: item.subtitle,
      creator: item.creator,
      category: item.category,
      city: item.city,
      bodyMarkdown: item.bodyMarkdown,
      mediaUrl: item.mediaUrl,
      coverUrl: item.coverUrl,
      duration: item.duration,
      featured: item.featured,
      published: item.published,
    });
    if (
      item.type === 'ai_movies' ||
      item.type === 'ai_shorts' ||
      item.type === 'ai_images' ||
      item.type === 'ai_music' ||
      item.type === 'ai_podcast' ||
      item.type === 'tabloid'
    ) {
      setDockSection(item.type);
    } else {
      setDockSection('all');
    }
    appendLog(`Loaded document /contentItems/${item.id} into editor`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setIsSaving(true);
    try {
      if (editingId) {
        await updateContentItem(editingId, form);
        appendLog(
          `[OK] PATCH /contentItems/${editingId} ("${form.title}") — synced to Audience`
        );
        setEditingId(null);
      } else {
        const newId = await publishContentItem(form, user.uid);
        appendLog(
          `[OK] PUT /contentItems/${newId} (${form.type}) — live on Audience feed`
        );
      }
      setForm({
        ...EMPTY_FORM,
        type: form.type,
        coverUrl: form.coverUrl,
        category: form.category,
      });
    } catch (err) {
      appendLog(
        `[ERR] Write rejected: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    try {
      await deleteContentItem(itemId);
      appendLog(`[OK] DELETE /contentItems/${itemId}`);
      if (editingId === itemId) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      appendLog(
        `[ERR] Delete failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSaveFeaturedStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setIsSavingStream(true);
    setStreamNotice(null);
    try {
      await saveFeaturedStreamConfig(streamForm, user.uid);
      appendLog(
        `[OK] PUT /streamConfig/featured (${streamForm.sourceType}: "${streamForm.videoSource.slice(0, 36)}") — live on WACHAWI Quickstart`
      );
      setStreamNotice('Quickstart video replaced live for all Audience viewers.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`[ERR] Quickstart update failed: ${msg}`);
      setStreamNotice(`Error: ${msg}`);
    } finally {
      setIsSavingStream(false);
    }
  };

  const handleResetFeaturedStream = async () => {
    if (!user || !isAdmin) return;
    setIsSavingStream(true);
    setStreamNotice(null);
    try {
      await resetFeaturedStreamConfig();
      appendLog(
        '[OK] DELETE /streamConfig/featured — restored default WACHAWI Quickstart clip'
      );
      setStreamNotice('Restored default WACHAWI intro clip.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`[ERR] Reset failed: ${msg}`);
      setStreamNotice(`Error: ${msg}`);
    } finally {
      setIsSavingStream(false);
    }
  };

  const handlePromoteVideoDrop = (drop: ContentItem) => {
    const detected = detectStreamSourceType(drop.mediaUrl);
    setStreamForm({
      title: drop.title,
      subtitle: `${drop.creator} · ${drop.city} · ${drop.category}`,
      sourceType: detected,
      videoSource: drop.mediaUrl,
      posterUrl: drop.coverUrl,
    });
    setStreamNotice(
      `Loaded "${drop.title}" into the Quickstart editor. Click "Replace Quickstart Video" to publish live.`
    );
    appendLog(`Staged video drop /contentItems/${drop.id} for Quickstart slot`);
  };

  const videoDrops = items.filter(
    (item) =>
      (item.type === 'ai_movies' ||
        item.type === 'ai_shorts' ||
        item.type === 'ai_podcast' ||
        item.type === 'video') &&
      item.mediaUrl.trim().length > 0
  );

  const visibleItems = items.filter((item) => {
    if (
      dockSection === 'ai_movies' ||
      dockSection === 'ai_shorts' ||
      dockSection === 'ai_images' ||
      dockSection === 'ai_music' ||
      dockSection === 'ai_podcast' ||
      dockSection === 'tabloid'
    ) {
      return item.type === dockSection;
    }
    return true;
  });

  return (
    <div
      className="min-h-screen font-ubuntu text-[#F2F2F2] flex flex-col"
      style={{
        background:
          'radial-gradient(circle at 20% 20%, #5E2750 0%, #300A24 45%, #1A0514 100%)',
      }}
    >
      {/* Authentic Ubuntu GNOME Top Panel */}
      <header className="h-8 bg-[#1D1D1D] border-b border-black/60 px-3 flex items-center justify-between text-xs select-none sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <span className="font-medium text-white">Activities</span>
          <span className="text-[#AEA79F] hidden sm:inline">
            Cadence Admin Studio (Ubuntu 24.04 LTS)
          </span>
        </div>

        <div className="font-medium text-white tabular-nums">{clockStr}</div>

        <div className="flex items-center gap-3">
          {user?.email && (
            <span className="hidden md:inline font-mono text-[11px] text-[#AEA79F]">
              {user.email}
            </span>
          )}
          <button
            type="button"
            onClick={onExitToAudience}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium bg-[#E95420] hover:bg-[#f06433] text-white rounded transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Exit to Audience</span>
          </button>
        </div>
      </header>

      {/* Main Ubuntu Desktop Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Ubuntu Yaru Dock */}
        <aside
          aria-label="Ubuntu Admin Dock"
          className="w-14 sm:w-16 bg-[#180713]/90 border-r border-white/10 py-3 flex flex-col items-center gap-2.5 shrink-0"
        >
          {(
            [
              { id: 'quickstart', label: 'Quickstart Video', icon: Radio },
              { id: 'all', label: 'All Uploads', icon: FolderOpen },
              { id: 'ai_movies', label: 'AI Movies', icon: Film },
              { id: 'ai_shorts', label: 'AI Shorts', icon: Clapperboard },
              { id: 'ai_images', label: 'AI Images', icon: ImageIcon },
              { id: 'ai_music', label: 'AI Music', icon: Disc3 },
              { id: 'ai_podcast', label: 'AI Podcast', icon: Mic },
              { id: 'tabloid', label: 'Tabloids', icon: Newspaper },
              { id: 'terminal', label: 'Bash Terminal', icon: Terminal },
            ] as const
          ).map((entry) => {
            const Icon = entry.icon;
            const active = dockSection === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                title={entry.label}
                aria-label={entry.label}
                onClick={() => {
                  setDockSection(entry.id);
                  if (
                    entry.id === 'ai_movies' ||
                    entry.id === 'ai_shorts' ||
                    entry.id === 'ai_images' ||
                    entry.id === 'ai_music' ||
                    entry.id === 'ai_podcast' ||
                    entry.id === 'tabloid'
                  ) {
                    if (!editingId) {
                      startNewItem(entry.id);
                    }
                  }
                }}
                className={`relative w-10 h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/15 text-[#E95420]'
                    : 'text-[#D6D1CD] hover:bg-white/10 hover:text-white'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-2 w-1 h-5 rounded-r bg-[#E95420]"
                  />
                )}
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </aside>

        {/* Desktop Window Container */}
        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {!user ? (
            /* Ubuntu GDM Lock / Sign-In Window */
            <div className="max-w-lg mx-auto mt-10 bg-[#242424] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
              <div className="h-10 bg-[#2C2C2C] border-b border-black/40 px-4 flex items-center justify-between">
                <span className="text-xs font-medium text-[#DFDBD2]">
                  Ubuntu Authentication — root@cadence
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-[#5E5C64]" />
                  <span className="w-3 h-3 rounded-full bg-[#5E5C64]" />
                  <button
                    type="button"
                    onClick={onExitToAudience}
                    aria-label="Close admin console"
                    className="w-3 h-3 rounded-full bg-[#E95420] hover:brightness-110 cursor-pointer"
                  />
                </div>
              </div>
              <div className="p-8 text-center space-y-5">
                <div className="w-14 h-14 mx-auto rounded-full bg-[#77216F]/40 border border-[#E95420]/50 flex items-center justify-center">
                  <Lock className="w-6 h-6 text-[#E95420]" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-white">
                    Admin Console Login
                  </h1>
                  <p className="text-xs text-[#AEA79F] mt-2 leading-relaxed">
                    Sign in with your verified Google admin account to upload
                    and manage Tabloids, Music, and Videos for the Audience app.
                  </p>
                </div>
                <div className="flex justify-center pt-1">
                  <GoogleSignInButton
                    onClick={onSignIn}
                    disabled={isSigningIn}
                    label={
                      isSigningIn
                        ? 'Authenticating...'
                        : 'Sign in with Google'
                    }
                  />
                </div>
              </div>
            </div>
          ) : isCheckingAdmin ? (
            <div className="max-w-md mx-auto mt-16 text-center font-mono text-xs text-[#DFDBD2]">
              Verifying sudo privileges for {user.email}...
            </div>
          ) : !isAdmin ? (
            <div className="max-w-lg mx-auto mt-10 bg-[#242424] border border-[#E95420]/50 rounded-xl shadow-2xl overflow-hidden">
              <div className="h-10 bg-[#2C2C2C] border-b border-black/40 px-4 flex items-center justify-between">
                <span className="text-xs font-medium text-[#DFDBD2]">
                  Permission Denied — sudoers
                </span>
                <button
                  type="button"
                  onClick={onExitToAudience}
                  aria-label="Close"
                  className="w-3 h-3 rounded-full bg-[#E95420] cursor-pointer"
                />
              </div>
              <div className="p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-[#E95420] shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-bold text-white">
                      {user.email} is not in the admin group
                    </h2>
                    <p className="text-xs text-[#AEA79F] leading-relaxed">
                      Firestore security rules restrict content uploads to the
                      verified owner account ({BOOTSTRAP_ADMIN_EMAIL}) or users
                      registered in <code className="text-[#E95420]">/admins</code>.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onExitToAudience}
                    className="px-3.5 py-2 text-xs font-medium bg-[#3D3D3D] hover:bg-[#4A4A4A] text-white rounded-md cursor-pointer"
                  >
                    Return to Audience
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Authenticated Ubuntu Admin Window */
            <div className="max-w-[1320px] mx-auto bg-[#242424] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
              {/* GNOME Yaru Titlebar */}
              <div className="h-11 bg-[#2C2C2C] border-b border-black/50 px-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Terminal className="w-4 h-4 text-[#E95420] shrink-0" />
                  <span className="font-mono text-xs font-medium text-[#F2F2F2] truncate">
                    admin@ubuntu-cadence:~/content-studio
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-[#5E5C64]" />
                    <span className="w-3 h-3 rounded-full bg-[#5E5C64]" />
                    <button
                      type="button"
                      onClick={onExitToAudience}
                      title="Close & Return to Audience"
                      aria-label="Close & Return to Audience"
                      className="w-3 h-3 rounded-full bg-[#E95420] hover:brightness-110 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {dockSection === 'quickstart' ? (
                /* Quickstart Video Clip Replacer (/streamConfig/featured) */
                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-black/50">
                  {/* Left: Replace Quickstart Video Form */}
                  <section className="lg:col-span-6 p-5 sm:p-6 bg-[#1E1E1E] space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-white">
                          Quickstart Video Clip Manager
                        </h2>
                        <p className="text-xs text-[#AEA79F] mt-0.5">
                          Replace the main WACHAWI quickstart stream clip live in
                          Firestore (<code className="text-[#E95420]">/streamConfig/featured</code>)
                        </p>
                      </div>
                      {featuredStream.isCustomOverride && (
                        <button
                          type="button"
                          onClick={() => void handleResetFeaturedStream()}
                          disabled={isSavingStream}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-[#3D3D3D] hover:bg-[#4E4E4E] text-[#F2F2F2] rounded transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Default</span>
                        </button>
                      )}
                    </div>

                    {streamNotice && (
                      <div
                        role="status"
                        className={`p-3 rounded-md text-xs border ${
                          streamNotice.startsWith('Error:')
                            ? 'bg-red-950/60 border-red-500/40 text-red-200'
                            : 'bg-[#1D3219] border-[#8AE234]/40 text-[#C8F7A6]'
                        }`}
                      >
                        {streamNotice}
                      </div>
                    )}

                    {/* Source Type Toggle: Mux Playback ID vs Direct Video URL */}
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'mux', label: 'Mux Playback ID' },
                          { id: 'url', label: 'Direct Video URL (.mp4 / .webm)' },
                        ] as { id: StreamSourceType; label: string }[]
                      ).map((opt) => {
                        const active = streamForm.sourceType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setStreamForm((prev) => ({
                                ...prev,
                                sourceType: opt.id,
                              }))
                            }
                            className={`py-2 px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#E95420] border-[#E95420] text-white'
                                : 'bg-[#2B2B2B] border-white/10 text-[#DFDBD2] hover:bg-[#363636]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={(e) => void handleSaveFeaturedStream(e)}
                      className="space-y-3.5"
                    >
                      <div>
                        <label
                          htmlFor="qs-video-source"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          {streamForm.sourceType === 'mux'
                            ? 'Mux Playback ID *'
                            : 'Direct Video Clip URL (.mp4 / .webm) *'}
                        </label>
                        <input
                          id="qs-video-source"
                          type="text"
                          required
                          maxLength={SCHEMA_LIMITS.MEDIA_URL_MAX}
                          value={streamForm.videoSource}
                          onChange={(e) => {
                            const val = e.target.value;
                            const detected = val.trim()
                              ? detectStreamSourceType(val)
                              : streamForm.sourceType;
                            setStreamForm((prev) => ({
                              ...prev,
                              videoSource: val,
                              sourceType: detected,
                            }));
                          }}
                          placeholder={
                            streamForm.sourceType === 'mux'
                              ? 'e.g. jwmIE4m9De02B8TLpBHxOHX7ywGnjWxYQxork1Jn5ffE'
                              : 'e.g. https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4'
                          }
                          className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                        <p className="text-[11px] text-[#AEA79F] mt-1">
                          Paste any Mux Playback ID or direct MP4/WebM video URL
                          — source mode auto-detects automatically.
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="qs-title"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Quickstart Video Title *
                        </label>
                        <input
                          id="qs-title"
                          type="text"
                          required
                          minLength={SCHEMA_LIMITS.TITLE_MIN}
                          maxLength={SCHEMA_LIMITS.TITLE_MAX}
                          value={streamForm.title}
                          onChange={(e) =>
                            setStreamForm((prev) => ({
                              ...prev,
                              title: e.target.value,
                            }))
                          }
                          placeholder="WACHAWI Original — Featured Clip"
                          className="w-full px-3 py-2 text-sm bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="qs-subtitle"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Host / Studio Metadata
                        </label>
                        <input
                          id="qs-subtitle"
                          type="text"
                          maxLength={SCHEMA_LIMITS.SUBTITLE_MAX}
                          value={streamForm.subtitle}
                          onChange={(e) =>
                            setStreamForm((prev) => ({
                              ...prev,
                              subtitle: e.target.value,
                            }))
                          }
                          placeholder="Hosted by Sanele · Johannesburg Studio"
                          className="w-full px-3 py-2 text-sm bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="qs-poster"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Poster Thumbnail URL (optional)
                        </label>
                        <input
                          id="qs-poster"
                          type="text"
                          maxLength={SCHEMA_LIMITS.COVER_URL_MAX}
                          value={streamForm.posterUrl}
                          onChange={(e) =>
                            setStreamForm((prev) => ({
                              ...prev,
                              posterUrl: e.target.value,
                            }))
                          }
                          placeholder="/src/assets/images/... or https://..."
                          className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                        <div className="mt-2 grid grid-cols-4 gap-2">
                          {LOCAL_ARTWORK_PRESETS.map((preset) => {
                            const selected = streamForm.posterUrl === preset.url;
                            return (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() =>
                                  setStreamForm((prev) => ({
                                    ...prev,
                                    posterUrl: preset.url,
                                  }))
                                }
                                title={preset.label}
                                className={`relative aspect-[16/10] rounded overflow-hidden border-2 transition-all cursor-pointer ${
                                  selected
                                    ? 'border-[#E95420]'
                                    : 'border-white/10 opacity-70 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={preset.url}
                                  alt={preset.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-mono text-[#AEA79F]">
                          Status:{' '}
                          <span className="text-[#8AE234]">
                            {featuredStream.isCustomOverride
                              ? 'Custom Backend Clip'
                              : 'Default WACHAWI Intro'}
                          </span>
                        </span>
                        <button
                          type="submit"
                          disabled={isSavingStream}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#E95420] hover:bg-[#f16330] text-white rounded-md transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isSavingStream
                              ? 'Updating Live Stream...'
                              : 'Replace Quickstart Video'}
                          </span>
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Right: Live Quickstart Preview + Promote Uploaded Video Drops */}
                  <section className="lg:col-span-6 flex flex-col bg-[#242424]">
                    <div className="px-5 py-4 border-b border-black/40">
                      <h2 className="text-sm font-bold text-white">
                        Live Quickstart Preview
                      </h2>
                      <p className="text-xs text-[#AEA79F]">
                        Preview changes before or after publishing to WACHAWI
                        Stream
                      </p>
                    </div>

                    <div className="p-5 space-y-4 flex-1">
                      <div className="aspect-video w-full bg-black rounded-lg overflow-hidden border border-white/10">
                        {streamForm.videoSource.trim() ? (
                          streamForm.sourceType === 'mux' ? (
                            <MuxPlayer
                              playbackId={streamForm.videoSource.trim()}
                              streamType="on-demand"
                              accentColor="#E95420"
                              poster={streamForm.posterUrl.trim() || undefined}
                              style={{
                                width: '100%',
                                height: '100%',
                                display: 'block',
                                aspectRatio: '16 / 9',
                              }}
                            />
                          ) : (
                            <video
                              key={streamForm.videoSource.trim()}
                              src={streamForm.videoSource.trim()}
                              poster={streamForm.posterUrl.trim() || undefined}
                              controls
                              playsInline
                              className="w-full h-full object-contain bg-black"
                            />
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-[#AEA79F]">
                            Enter a Mux Playback ID or video URL to preview
                          </div>
                        )}
                      </div>

                      {/* Quick-Pick from Uploaded Video Drops */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#DFDBD2]">
                          Or pick from uploaded /contentItems videos (
                          {videoDrops.length})
                        </div>
                        {videoDrops.length === 0 ? (
                          <p className="text-[11px] text-[#AEA79F]">
                            No video items in Firestore yet. Upload a Video from
                            the Videos tab on the left dock, or paste any Mux
                            Playback ID / MP4 URL directly.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                            {videoDrops.map((drop) => (
                              <div
                                key={drop.id}
                                className="flex items-center justify-between gap-3 p-2.5 bg-[#1E1E1E] border border-white/10 rounded-md"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white truncate">
                                    {drop.title}
                                  </div>
                                  <div className="text-[11px] font-mono text-[#AEA79F] truncate">
                                    {drop.mediaUrl}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handlePromoteVideoDrop(drop)}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#3D3D3D] hover:bg-[#E95420] text-white rounded transition-colors shrink-0 cursor-pointer"
                                >
                                  Use Clip
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Embedded Ubuntu Aubergine Mini Terminal */}
                    <div className="bg-[#300A24] border-t border-black/60 p-4 font-mono text-[11px] h-36 overflow-y-auto space-y-1">
                      <div className="text-[#8AE234] mb-1">
                        admin@ubuntu-cadence:~$ journalctl -u wachawi-stream -n 6
                      </div>
                      {terminalLogs.slice(0, 6).map((line, i) => (
                        <div
                          key={i}
                          className={
                            line.includes('[ERR]')
                              ? 'text-[#FF6B6B]'
                              : line.includes('[OK]')
                                ? 'text-[#8AE234]'
                                : 'text-[#DFDBD2]'
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              ) : dockSection === 'terminal' ? (
                /* Pure Ubuntu Bash Terminal View */
                <div className="bg-[#300A24] p-6 min-h-[520px] font-mono text-xs space-y-2">
                  <div className="text-[#8AE234]">
                    admin@ubuntu-cadence:~$ tail -f /var/log/cadence-firestore.log
                  </div>
                  <div className="text-[#AEA79F] pb-2 border-b border-white/10">
                    Total published &amp; draft documents in /contentItems:{' '}
                    <span className="text-white font-semibold tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-2">
                    {terminalLogs.map((log, i) => (
                      <div
                        key={i}
                        className={
                          log.includes('[ERR]')
                            ? 'text-[#FF6B6B]'
                            : log.includes('[OK]')
                              ? 'text-[#8AE234]'
                              : 'text-[#DFDBD2]'
                        }
                      >
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-black/50">
                  {/* Left: Content Upload / Editor Form */}
                  <section className="lg:col-span-6 p-5 sm:p-6 bg-[#1E1E1E] space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-white">
                          {editingId
                            ? 'Edit Content Drop'
                            : 'Upload New Content Drop'}
                        </h2>
                        <p className="text-xs text-[#AEA79F] mt-0.5">
                          Publishes live to the Audience Tabloids, Music &amp;
                          Videos feed
                        </p>
                      </div>
                      {editingId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setForm(EMPTY_FORM);
                          }}
                          className="text-xs text-[#E95420] hover:underline cursor-pointer"
                        >
                          Cancel edit
                        </button>
                      )}
                    </div>

                    {/* Content Slot Selector: 5 AI Media Slots + Tabloid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {UPLOAD_SLOT_OPTIONS.map((t) => {
                        const Icon = t.icon;
                        const active = form.type === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              const slotMeta = AI_MEDIA_SLOTS.find(
                                (s) => s.id === t.id
                              );
                              setForm((prev) => ({
                                ...prev,
                                type: t.id,
                                duration:
                                  slotMeta?.defaultDuration ?? prev.duration,
                              }));
                            }}
                            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[#E95420] border-[#E95420] text-white'
                                : 'bg-[#2B2B2B] border-white/10 text-[#DFDBD2] hover:bg-[#363636]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="cms-title"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Headline / Track or Video Title *
                        </label>
                        <input
                          id="cms-title"
                          type="text"
                          required
                          minLength={SCHEMA_LIMITS.TITLE_MIN}
                          maxLength={SCHEMA_LIMITS.TITLE_MAX}
                          value={form.title}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, title: e.target.value }))
                          }
                          placeholder={
                            form.type === 'music'
                              ? 'e.g., Soweto Sunset Log-Drum Mix'
                              : form.type === 'video'
                                ? 'e.g., Braamfontein Rooftop Cypher Ep. 2'
                                : 'e.g., Inside Joburg’s Indie Streetwear Pop-Ups'
                          }
                          className="w-full px-3 py-2 text-sm bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cms-subtitle"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Subtitle / Teaser
                        </label>
                        <input
                          id="cms-subtitle"
                          type="text"
                          maxLength={SCHEMA_LIMITS.SUBTITLE_MAX}
                          value={form.subtitle}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, subtitle: e.target.value }))
                          }
                          placeholder="Short punchy description for the Audience card..."
                          className="w-full px-3 py-2 text-sm bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label
                            htmlFor="cms-creator"
                            className="block text-xs font-medium text-[#DFDBD2] mb-1"
                          >
                            {form.type === 'music'
                              ? 'Artist / DJ *'
                              : form.type === 'video'
                                ? 'Creator / Channel *'
                                : 'Author *'}
                          </label>
                          <input
                            id="cms-creator"
                            type="text"
                            required
                            maxLength={SCHEMA_LIMITS.CREATOR_MAX}
                            value={form.creator}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                creator: e.target.value,
                              }))
                            }
                            placeholder="Name"
                            className="w-full px-3 py-2 text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="cms-category"
                            className="block text-xs font-medium text-[#DFDBD2] mb-1"
                          >
                            Genre / Beat *
                          </label>
                          <input
                            id="cms-category"
                            type="text"
                            required
                            maxLength={SCHEMA_LIMITS.CATEGORY_MAX}
                            value={form.category}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                category: e.target.value,
                              }))
                            }
                            placeholder="Amapiano / Street"
                            className="w-full px-3 py-2 text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="cms-city"
                            className="block text-xs font-medium text-[#DFDBD2] mb-1"
                          >
                            City
                          </label>
                          <select
                            id="cms-city"
                            value={form.city}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, city: e.target.value }))
                            }
                            className="w-full px-2.5 py-2 text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white focus:border-[#E95420] focus:outline-none"
                          >
                            {SA_CITIES.map((city) => (
                              <option key={city} value={city}>
                                {city}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label
                            htmlFor="cms-media-url"
                            className="block text-xs font-medium text-[#DFDBD2] mb-1"
                          >
                            {form.type === 'ai_music' || form.type === 'music'
                              ? 'Audio URL (.mp3 / .wav / stream)'
                              : form.type === 'ai_images'
                                ? 'High-Res Image URL (.png / .jpg / .webp)'
                                : form.type === 'ai_podcast'
                                  ? 'Podcast Audio URL, Mux Playback ID, or Video URL'
                                  : form.type === 'ai_movies' ||
                                      form.type === 'ai_shorts' ||
                                      form.type === 'video'
                                    ? 'Mux Playback ID, YouTube URL, or Video URL (.mp4)'
                                    : 'External Reference Link (optional)'}
                          </label>
                          <input
                            id="cms-media-url"
                            type="text"
                            maxLength={SCHEMA_LIMITS.MEDIA_URL_MAX}
                            value={form.mediaUrl}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                mediaUrl: e.target.value,
                              }))
                            }
                            placeholder={
                              form.type === 'ai_movies' ||
                              form.type === 'ai_shorts' ||
                              form.type === 'video'
                                ? 'Playback ID (e.g. jwmIE4m9...) or https://...'
                                : 'https://...'
                            }
                            className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="cms-duration"
                            className="block text-xs font-medium text-[#DFDBD2] mb-1"
                          >
                            Length / Read Time
                          </label>
                          <input
                            id="cms-duration"
                            type="text"
                            maxLength={SCHEMA_LIMITS.DURATION_MAX}
                            value={form.duration}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                duration: e.target.value,
                              }))
                            }
                            placeholder="04:15 or 3 min read"
                            className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Cover Artwork Picker */}
                      <div>
                        <label
                          htmlFor="cms-cover-url"
                          className="block text-xs font-medium text-[#DFDBD2] mb-1"
                        >
                          Cover Artwork URL or Built-in Mzansi Preset
                        </label>
                        <input
                          id="cms-cover-url"
                          type="text"
                          maxLength={SCHEMA_LIMITS.COVER_URL_MAX}
                          value={form.coverUrl}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, coverUrl: e.target.value }))
                          }
                          placeholder="/src/assets/images/... or https://..."
                          className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none"
                        />
                        <div className="mt-2 grid grid-cols-4 gap-2">
                          {LOCAL_ARTWORK_PRESETS.map((preset) => {
                            const selected = form.coverUrl === preset.url;
                            return (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    coverUrl: preset.url,
                                  }))
                                }
                                title={preset.label}
                                className={`relative aspect-[16/10] rounded overflow-hidden border-2 transition-all cursor-pointer ${
                                  selected
                                    ? 'border-[#E95420]'
                                    : 'border-white/10 opacity-70 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={preset.url}
                                  alt={preset.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Markdown Body */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="cms-body"
                            className="text-xs font-medium text-[#DFDBD2]"
                          >
                            {form.type === 'tabloid'
                              ? 'Article Body (Markdown)'
                              : 'Show Notes / Credits (Markdown)'}
                          </label>
                          <button
                            type="button"
                            onClick={() => setPreviewMarkdown((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#E95420] hover:underline cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>
                              {previewMarkdown ? 'Edit Markdown' : 'Preview'}
                            </span>
                          </button>
                        </div>

                        {previewMarkdown ? (
                          <div className="min-h-[140px] max-h-56 overflow-y-auto p-3 bg-[#151515] border border-white/15 rounded-md markdown-prose">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {form.bodyMarkdown || '_Nothing written yet._'}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          <textarea
                            id="cms-body"
                            rows={6}
                            maxLength={SCHEMA_LIMITS.BODY_MD_MAX}
                            value={form.bodyMarkdown}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                bodyMarkdown: e.target.value,
                              }))
                            }
                            placeholder="Write full tabloid article, tracklist, or studio credits in Markdown..."
                            className="w-full px-3 py-2 font-mono text-xs bg-[#2B2B2B] border border-white/15 rounded-md text-white placeholder-[#888] focus:border-[#E95420] focus:outline-none resize-y"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
                        <div className="flex items-center gap-4 text-xs text-[#DFDBD2]">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.published}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  published: e.target.checked,
                                }))
                              }
                              className="accent-[#E95420]"
                            />
                            <span>Published</span>
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.featured}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  featured: e.target.checked,
                                }))
                              }
                              className="accent-[#E95420]"
                            />
                            <span>Featured</span>
                          </label>
                        </div>

                        <button
                          type="submit"
                          disabled={isSaving}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#E95420] hover:bg-[#f16330] text-white rounded-md transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {editingId ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {isSaving ? 'Updating...' : 'Save Changes'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {isSaving
                                  ? 'Publishing...'
                                  : 'Publish to Audience'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Right: Live Inventory + Mini Terminal */}
                  <section className="lg:col-span-6 flex flex-col bg-[#242424]">
                    <div className="px-5 py-4 border-b border-black/40 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-bold text-white">
                          Repository: /contentItems ({visibleItems.length})
                        </h2>
                        <p className="text-xs text-[#AEA79F]">
                          Live Firestore inventory synced to Audience users
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => startNewItem('ai_movies')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#3D3D3D] hover:bg-[#4E4E4E] text-white rounded cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New</span>
                      </button>
                    </div>

                    <div className="flex-1 divide-y divide-white/10 max-h-[430px] overflow-y-auto">
                      {visibleItems.length === 0 ? (
                        <div className="p-8 text-center space-y-2">
                          <p className="text-xs text-[#DFDBD2]">
                            No documents uploaded yet for this slot.
                          </p>
                          <p className="text-[11px] text-[#AEA79F]">
                            Use the form on the left to upload real AI Movies,
                            AI Shorts, AI Images, AI Music, AI Podcasts, or
                            Tabloids directly to Firestore.
                          </p>
                        </div>
                      ) : (
                        visibleItems.map((item) => (
                          <div
                            key={item.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {item.coverUrl && (
                                <img
                                  src={item.coverUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded object-cover shrink-0 border border-white/10"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[#AEA79F] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                  <span className="uppercase font-mono text-[#E95420]">
                                    {item.type}
                                  </span>
                                  <span>·</span>
                                  <span>{item.city}</span>
                                  <span>·</span>
                                  <span>
                                    {item.published ? 'Live' : 'Draft'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditItem(item)}
                                aria-label="Edit item"
                                className="p-1.5 text-[#DFDBD2] hover:text-white hover:bg-white/10 rounded cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === item.id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(item.id)}
                                  className="px-2 py-1 text-[11px] font-bold bg-red-600 text-white rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label="Delete item"
                                  className="p-1.5 text-[#AEA79F] hover:text-red-400 hover:bg-white/10 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Embedded Ubuntu Aubergine Mini Terminal */}
                    <div className="bg-[#300A24] border-t border-black/60 p-4 font-mono text-[11px] h-40 overflow-y-auto space-y-1">
                      <div className="text-[#8AE234] mb-1">
                        admin@ubuntu-cadence:~$ journalctl -u cadence-cms -n 6
                      </div>
                      {terminalLogs.slice(0, 8).map((line, i) => (
                        <div
                          key={i}
                          className={
                            line.includes('[ERR]')
                              ? 'text-[#FF6B6B]'
                              : line.includes('[OK]')
                                ? 'text-[#8AE234]'
                                : 'text-[#DFDBD2]'
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
