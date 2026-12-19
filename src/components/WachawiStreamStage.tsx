import React, { useEffect, useMemo, useRef, useState } from 'react';
import MuxPlayer from '@mux/mux-player-react';
import type MuxPlayerElement from '@mux/mux-player';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bookmark,
  Check,
  Clapperboard,
  Disc3,
  ExternalLink,
  Film,
  Flame,
  Image as ImageIcon,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AiMediaSlotType,
  ContentItem,
  FeaturedStreamConfig,
  StreamSourceType,
} from '../types/calendar';
import { AI_MEDIA_SLOTS } from '../lib/firestoreContent';

export interface CuePoint {
  time: number;
  value: string;
}

export const WACHAWI_DEFAULT_PLAYBACK_ID =
  'jwmIE4m9De02B8TLpBHxOHX7ywGnjWxYQxork1Jn5ffE';

export const WACHAWI_CUE_POINTS: CuePoint[] = [
  {
    time: 0,
    value:
      "Hey everyone, we're The Keyboard Kowboyz with WACHAWI, and today we are going to get started with Mux Player.",
  },
  {
    time: 6.320666666666667,
    value:
      'WACHAWI Player is a drop in web component for doing video playback with Mux assets in your web application.',
  },
  {
    time: 16.480666666666664,
    value:
      "Let's jump into it. So first I'm gonna start here in the WACHAWI dashboard.",
  },
  {
    time: 47.64066666666667,
    value:
      'So I am going to need this playback ID jwmIE4m9De02B8TLpBHxOHX7ywGnjWxYQxork1Jn5ffE.',
  },
  {
    time: 128.79066666666668,
    value:
      "Everything's working out of the box and really all I needed was that one playback id, one line of code.",
  },
  {
    time: 238.68066666666667,
    value:
      'One line of code. You get all the features of WACHAWI video and WACHAWI data integrated.',
  },
];

export const formatCueTime = (seconds: number | undefined): string => {
  if (seconds == null || Number.isNaN(seconds)) return '--:--';
  const date = new Date(0);
  date.setSeconds(Math.floor(seconds));
  const substrStart = seconds / 3600 >= 1 ? 11 : 14;
  return date.toISOString().substring(substrStart, 19);
};

export function isMuxPlaybackId(value: string): boolean {
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return false;
  }
  return /^[a-zA-Z0-9]{20,80}$/.test(trimmed);
}

function getYouTubeEmbedUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.slice(1);
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (parsed.pathname.startsWith('/embed/')) return url;
    }
  } catch {
    return null;
  }
  return null;
}

function isVideoMediaSource(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return false;
  if (isMuxPlaybackId(url)) return true;
  if (getYouTubeEmbedUrl(url)) return true;
  return /\.(mp4|webm|m3u8|mov|ogv)(\?.*)?$/.test(trimmed);
}

const MY_LIST_STORAGE_KEY = 'wachawi_my_list_ids_v1';

function loadMyListIds(): string[] {
  try {
    const raw = window.localStorage.getItem(MY_LIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

interface ActiveTheaterStream {
  id: string;
  sourceType: StreamSourceType | 'youtube';
  videoSource: string;
  title: string;
  subtitle: string;
  slotLabel: string;
  posterUrl?: string;
}

interface WachawiStreamStageProps {
  featuredStream: FeaturedStreamConfig;
  heroAdvert?: FeaturedStreamConfig | null;
  allItems: ContentItem[];
  isLoadingContent: boolean;
  isAdmin: boolean;
  onOpenAdminConsole: () => void;
  onNavigateToCulture: () => void;
  onNavigateToPlanner: () => void;
}

type SlotFilter = 'all' | AiMediaSlotType | 'mylist';

const SLOT_ICON_MAP: Record<AiMediaSlotType, React.ComponentType<{ className?: string }>> = {
  ai_movies: Film,
  ai_shorts: Clapperboard,
  ai_images: ImageIcon,
  ai_music: Disc3,
  ai_podcast: Mic,
};

const SLOT_ACCENT_MAP: Record<
  AiMediaSlotType,
  { text: string; borderHover: string; glow: string }
> = {
  ai_movies: {
    text: 'text-[#38F2FF]',
    borderHover: 'hover:border-[#38F2FF]/70',
    glow: 'hover:shadow-[0_0_24px_rgba(56,242,255,0.2)]',
  },
  ai_shorts: {
    text: 'text-[#FF4DA6]',
    borderHover: 'hover:border-[#FF4DA6]/70',
    glow: 'hover:shadow-[0_0_24px_rgba(255,77,166,0.2)]',
  },
  ai_images: {
    text: 'text-[#C084FC]',
    borderHover: 'hover:border-[#C084FC]/70',
    glow: 'hover:shadow-[0_0_24px_rgba(192,132,252,0.2)]',
  },
  ai_music: {
    text: 'text-[#C8FF00]',
    borderHover: 'hover:border-[#C8FF00]/70',
    glow: 'hover:shadow-[0_0_24px_rgba(200,255,0,0.18)]',
  },
  ai_podcast: {
    text: 'text-[#FFB800]',
    borderHover: 'hover:border-[#FFB800]/70',
    glow: 'hover:shadow-[0_0_24px_rgba(255,184,0,0.18)]',
  },
};

export const WachawiStreamStage: React.FC<WachawiStreamStageProps> = ({
  featuredStream,
  heroAdvert = null,
  allItems,
  isLoadingContent,
}) => {
  const playerRef = useRef<MuxPlayerElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isTheaterOpen, setIsTheaterOpen] = useState(false);
  const [isAdvertMuted, setIsAdvertMuted] = useState(true);
  const [activeTheaterStream, setActiveTheaterStream] =
    useState<ActiveTheaterStream | null>(null);
  const [activeImageItem, setActiveImageItem] = useState<ContentItem | null>(
    null
  );
  const [activeAudioItem, setActiveAudioItem] = useState<ContentItem | null>(
    null
  );
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [myListIds, setMyListIds] = useState<string[]>(() => loadMyListIds());
  const [activeCuePoint, setActiveCuePoint] = useState<CuePoint | undefined>(
    WACHAWI_CUE_POINTS[0]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(MY_LIST_STORAGE_KEY, JSON.stringify(myListIds));
    } catch {
      // ignore storage quota failures
    }
  }, [myListIds]);

  const toggleMyList = (id: string) => {
    setMyListIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Map uploaded Firestore content strictly into the 5 official AI slots
  const itemsBySlot = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = (item: ContentItem) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q)
      );
    };

    const grouped: Record<AiMediaSlotType, ContentItem[]> = {
      ai_movies: [],
      ai_shorts: [],
      ai_images: [],
      ai_music: [],
      ai_podcast: [],
    };

    for (const item of allItems) {
      if (!matchesSearch(item)) continue;
      if (item.type === 'ai_movies' || item.type === 'video') {
        grouped.ai_movies.push(item);
      } else if (item.type === 'ai_shorts') {
        grouped.ai_shorts.push(item);
      } else if (item.type === 'ai_images') {
        grouped.ai_images.push(item);
      } else if (item.type === 'ai_music' || item.type === 'music') {
        grouped.ai_music.push(item);
      } else if (item.type === 'ai_podcast') {
        grouped.ai_podcast.push(item);
      }
    }

    return grouped;
  }, [allItems, searchQuery]);

  const myListItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (!myListIds.includes(item.id)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [allItems, myListIds, searchQuery]);

  // Open the featured quickstart stream in the theater player
  const handleWatchFeatured = () => {
    const yt = getYouTubeEmbedUrl(featuredStream.videoSource);
    setActiveTheaterStream({
      id: 'featured-quickstart',
      sourceType: yt ? 'youtube' : featuredStream.sourceType,
      videoSource: yt ?? featuredStream.videoSource,
      title: featuredStream.title,
      subtitle: featuredStream.subtitle,
      slotLabel: 'FEATURED STREAM',
      posterUrl: featuredStream.posterUrl,
    });
    setIsTheaterOpen(true);
  };

  // Play or open any uploaded item according to its slot type
  const handleOpenItem = (item: ContentItem, slotType: AiMediaSlotType) => {
    if (slotType === 'ai_images') {
      setActiveImageItem(item);
      return;
    }

    const rawUrl = item.mediaUrl.trim();
    if (
      slotType === 'ai_music' ||
      (slotType === 'ai_podcast' && !isVideoMediaSource(rawUrl))
    ) {
      if (activeAudioItem?.id === item.id) {
        if (audioRef.current) {
          if (isPlayingAudio) {
            audioRef.current.pause();
            setIsPlayingAudio(false);
          } else {
            void audioRef.current.play().catch(() => {});
            setIsPlayingAudio(true);
          }
        }
        return;
      }
      setActiveAudioItem(item);
      setAudioProgress(0);
      setIsPlayingAudio(true);
      window.requestAnimationFrame(() => {
        if (audioRef.current && rawUrl) {
          audioRef.current.src = rawUrl;
          void audioRef.current.play().catch(() => setIsPlayingAudio(false));
        }
      });
      return;
    }

    // Video playback (AI Movies, AI Shorts, or Video Podcast)
    const yt = getYouTubeEmbedUrl(rawUrl);
    const slotMeta = AI_MEDIA_SLOTS.find((s) => s.id === slotType);
    setActiveTheaterStream({
      id: item.id,
      sourceType: yt ? 'youtube' : isMuxPlaybackId(rawUrl) ? 'mux' : 'url',
      videoSource: yt ?? rawUrl,
      title: item.title,
      subtitle: `${item.creator}${item.city ? ` · ${item.city}` : ''}${item.category ? ` · ${item.category}` : ''}`,
      slotLabel: slotMeta?.label.toUpperCase() ?? 'WACHAWI STREAM',
      posterUrl: item.coverUrl,
    });
    setIsTheaterOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isDefaultQuickstartClip =
    activeTheaterStream?.sourceType === 'mux' &&
    activeTheaterStream.videoSource === WACHAWI_DEFAULT_PLAYBACK_ID;

  const handleTimeUpdate = (e: Event) => {
    const el = e.target as HTMLMediaElement | null;
    if (!el || !isDefaultQuickstartClip) return;
    const now = el.currentTime;
    let matched = WACHAWI_CUE_POINTS[0];
    for (let i = 0; i < WACHAWI_CUE_POINTS.length; i++) {
      if (WACHAWI_CUE_POINTS[i].time <= now + 0.15) {
        matched = WACHAWI_CUE_POINTS[i];
      } else {
        break;
      }
    }
    if (matched && matched.time !== activeCuePoint?.time) {
      setActiveCuePoint(matched);
    }
  };

  const featuredInMyList = myListIds.includes('featured-quickstart');
  const visibleSlots =
    slotFilter === 'all'
      ? AI_MEDIA_SLOTS
      : slotFilter === 'mylist'
        ? []
        : AI_MEDIA_SLOTS.filter((s) => s.id === slotFilter);

  const renderSlotCard = (item: ContentItem, slotType: AiMediaSlotType) => {
    const accent = SLOT_ACCENT_MAP[slotType];
    const SlotIcon = SLOT_ICON_MAP[slotType];
    const isSaved = myListIds.includes(item.id);
    const isThisAudioPlaying =
      activeAudioItem?.id === item.id && isPlayingAudio;
    const thumbnailSrc =
      slotType === 'ai_images'
        ? item.coverUrl || item.mediaUrl
        : item.coverUrl;

    return (
      <article
        key={item.id}
        className={`group relative bg-[#141729]/90 border border-white/10 ${accent.borderHover} ${accent.glow} rounded-xl overflow-hidden flex flex-col transition-all duration-200`}
      >
        <button
          type="button"
          onClick={() => handleOpenItem(item, slotType)}
          className="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-[#38F2FF]"
        >
          <div
            className={`relative w-full overflow-hidden bg-[#0E1020] ${
              slotType === 'ai_shorts'
                ? 'aspect-[4/5]'
                : slotType === 'ai_images'
                  ? 'aspect-[4/3]'
                  : 'aspect-video'
            }`}
          >
            {thumbnailSrc ? (
              <img
                src={thumbnailSrc}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1C2038] via-[#121526] to-[#1E1430] flex items-center justify-center">
                <SlotIcon className="w-9 h-9 text-white/25" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F1D]/85 via-transparent to-transparent" />

            {/* Action Icon Overlay */}
            <div className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] text-white flex items-center justify-center shadow-[0_0_16px_rgba(255,59,154,0.45)] group-hover:scale-105 transition-transform">
              {slotType === 'ai_images' ? (
                <ImageIcon className="w-4 h-4" />
              ) : isThisAudioPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </div>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span className={`font-semibold ${accent.text}`}>
                  {item.category || 'WACHAWI'}
                </span>
                {item.duration && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {item.duration}
                    </span>
                  </>
                )}
              </div>
              <h3 className="font-display text-sm font-bold text-white mt-1 line-clamp-2 leading-snug group-hover:text-[#38F2FF] transition-colors">
                {item.title}
              </h3>
              {item.subtitle && (
                <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                  {item.subtitle}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-white/10 text-[11px] text-zinc-400 truncate">
              {item.creator}
              {item.city ? ` · ${item.city}` : ''}
            </div>
          </div>
        </button>

        {/* Save to My List quick toggle */}
        <button
          type="button"
          onClick={() => toggleMyList(item.id)}
          aria-label={isSaved ? 'Remove from My List' : 'Add to My List'}
          title={isSaved ? 'Remove from My List' : 'Add to My List'}
          className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-lg backdrop-blur-md border flex items-center justify-center transition-colors cursor-pointer ${
            isSaved
              ? 'bg-[#FF3B9A]/85 border-[#FF4DA6] text-white'
              : 'bg-[#0B0D19]/70 border-white/20 text-zinc-200 hover:border-[#38F2FF] hover:text-white'
          }`}
        >
          {isSaved ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
        </button>
      </article>
    );
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Hidden native audio element powering AI Music & AI Podcast playback */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setAudioProgress((el.currentTime / el.duration) * 100);
          }
        }}
        onEnded={() => setIsPlayingAudio(false)}
      />

      {/* Full-Bleed Neon Twilight Hero Banner OR Expanded Cinema Player */}
      {isTheaterOpen && activeTheaterStream ? (
        <section
          aria-label="WACHAWI Cinema Player"
          className="w-full bg-[#111426] border border-white/15 rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
        >
          <div className="px-5 py-3.5 bg-[#151930] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold tracking-wider text-[#38F2FF]">
                {activeTheaterStream.slotLabel}
              </div>
              <h1 className="font-display text-lg font-bold text-white truncate">
                {activeTheaterStream.title}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setIsTheaterOpen(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close Player</span>
            </button>
          </div>

          <div className="aspect-video bg-black w-full relative">
            {activeTheaterStream.sourceType === 'mux' ? (
              <MuxPlayer
                key={activeTheaterStream.videoSource}
                ref={playerRef}
                playbackId={activeTheaterStream.videoSource}
                streamType="on-demand"
                accentColor="#38F2FF"
                primaryColor="#FFFFFF"
                secondaryColor="#0A0B14"
                poster={activeTheaterStream.posterUrl || undefined}
                metadata={{
                  video_title: activeTheaterStream.title,
                  viewer_user_id: 'wachawi-audience',
                }}
                onLoadedMetadata={(e) => {
                  const playerEl = e.target as unknown as MuxPlayerElement;
                  if (
                    isDefaultQuickstartClip &&
                    typeof playerEl?.addCuePoints === 'function'
                  ) {
                    void playerEl.addCuePoints(WACHAWI_CUE_POINTS);
                  }
                }}
                onCuePointChange={(e) => {
                  const detail = (e as unknown as CustomEvent<CuePoint>)?.detail;
                  if (detail && typeof detail.time === 'number') {
                    setActiveCuePoint(detail);
                  }
                }}
                onTimeUpdate={(e) => handleTimeUpdate(e)}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  aspectRatio: '16 / 9',
                }}
              />
            ) : activeTheaterStream.sourceType === 'youtube' ? (
              <iframe
                src={activeTheaterStream.videoSource}
                title={activeTheaterStream.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : activeTheaterStream.videoSource ? (
              <video
                key={activeTheaterStream.videoSource}
                src={activeTheaterStream.videoSource}
                poster={activeTheaterStream.posterUrl || undefined}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                No stream URL configured for this item yet.
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-white/10 bg-[#141729] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-semibold text-[#38F2FF]">WACHAWI Player</span>
              <span aria-hidden="true">·</span>
              <span>{activeTheaterStream.subtitle || 'Streaming live'}</span>
              {isDefaultQuickstartClip && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    Cue {formatCueTime(activeCuePoint?.time)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => toggleMyList(activeTheaterStream.id)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4DA6] hover:text-[#ff7bbf] cursor-pointer"
            >
              {myListIds.includes(activeTheaterStream.id) ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>In My List</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to My List</span>
                </>
              )}
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Featured WACHAWI stream"
          className="relative w-full min-h-[400px] lg:min-h-[460px] rounded-2xl overflow-hidden border border-white/10 bg-[#0A0C18] flex items-center shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
        >
          {/* Hero Backdrop: Developer "What's Hot Now" Video Advert OR Animated Looping Characters */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
            {heroAdvert?.videoSource ? (
              heroAdvert.sourceType === 'mux' ? (
                <div className="w-full h-full scale-[1.08] opacity-90">
                  <MuxPlayer
                    key={heroAdvert.videoSource}
                    playbackId={heroAdvert.videoSource}
                    streamType="on-demand"
                    autoPlay="muted"
                    loop
                    muted={isAdvertMuted}
                    poster={heroAdvert.posterUrl || undefined}
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'block',
                      objectFit: 'cover',
                    }}
                  />
                </div>
              ) : (
                <video
                  key={heroAdvert.videoSource}
                  src={heroAdvert.videoSource}
                  poster={heroAdvert.posterUrl || undefined}
                  autoPlay
                  loop
                  muted={isAdvertMuted}
                  playsInline
                  className="w-full h-full object-cover opacity-90"
                />
              )
            ) : (
              <>
                <img
                  src="/assets/aistudio/Gemini_Generated_Image_quvoifquvoifquvo_b83398a1.jpeg"
                  alt="Two friends on a twilight rooftop watching a holographic stream under neon lights and sakura blossoms"
                  referrerPolicy="no-referrer"
                  className="hero-character-loop absolute right-0 -top-[19%] w-full h-[178%] max-w-none object-cover object-[78%_20%]"
                />
                {/* Subtle animated neon ambient sheen sweeping across the rooftop scene */}
                <div
                  aria-hidden="true"
                  className="hero-neon-sweep absolute inset-0 bg-[radial-gradient(circle_at_72%_42%,rgba(56,242,255,0.22),transparent_42%),radial-gradient(circle_at_84%_58%,rgba(255,77,166,0.2),transparent_40%)] mix-blend-screen"
                />
              </>
            )}
            {/* Clean midnight indigo scrim masking the left region where live hero typography sits */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute inset-0 bg-[linear-gradient(90deg,#0A0B14_0%,#0A0B14_37%,rgba(10,11,20,0.92)_44%,rgba(10,11,20,0.28)_58%,rgba(10,11,20,0.06)_100%)]"
            />
            <div
              aria-hidden="true"
              className="lg:hidden absolute inset-0 bg-[linear-gradient(180deg,rgba(10,11,20,0.75)_0%,rgba(10,11,20,0.88)_100%)]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0A0B14] via-[#0A0B14]/40 to-transparent"
            />
          </div>

          {heroAdvert?.videoSource && (
            <button
              type="button"
              onClick={() => setIsAdvertMuted((v) => !v)}
              aria-label={isAdvertMuted ? 'Unmute advert video' : 'Mute advert video'}
              title={isAdvertMuted ? 'Unmute advert' : 'Mute advert'}
              className="absolute bottom-4 right-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0B0D19]/80 hover:bg-[#0B0D19] border border-white/20 text-xs font-medium text-white backdrop-blur-md cursor-pointer"
            >
              {isAdvertMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-[#FF4DA6]" />
                  <span>Unmute</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[#38F2FF]" />
                  <span>Sound On</span>
                </>
              )}
            </button>
          )}

          {/* Live Dynamic Hero Content */}
          <div className="relative z-10 w-full px-6 sm:px-10 lg:px-12 py-10 lg:py-14">
            <div className="max-w-lg space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-[#38F2FF]">
                <Flame className="w-4 h-4 text-[#FF4DA6]" />
                <span>
                  {heroAdvert?.videoSource
                    ? `WHAT'S HOT NOW · ${heroAdvert.title.toUpperCase()}`
                    : featuredStream.isCustomOverride
                      ? 'FEATURED STREAM · THE KEYBOARD KOWBOYZ'
                      : 'FEATURED STREAM · WACHAWI ORIGINALS'}
                </span>
              </div>

              <h1
                className="font-display text-3xl sm:text-4xl lg:text-[46px] font-extrabold tracking-tight leading-[1.08] bg-gradient-to-r from-[#38F2FF] via-[#D8B4FE] to-[#FF4DA6] bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(56,242,255,0.25)]"
                style={{ textWrap: 'balance' }}
              >
                {heroAdvert?.videoSource ? heroAdvert.title : featuredStream.title}
              </h1>

              <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-md">
                {heroAdvert?.videoSource
                  ? heroAdvert.subtitle || "Now trending on WACHAWI — stream what's hot right now."
                  : featuredStream.subtitle ||
                    'The Keyboard Kowboyz · Johannesburg Studio'}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (heroAdvert?.videoSource) {
                      setActiveTheaterStream({
                        id: 'hero-advert',
                        sourceType: heroAdvert.sourceType,
                        videoSource: heroAdvert.videoSource,
                        title: heroAdvert.title,
                        subtitle: heroAdvert.subtitle,
                        slotLabel: "WHAT'S HOT NOW",
                        posterUrl: heroAdvert.posterUrl,
                      });
                      setIsTheaterOpen(true);
                    } else {
                      handleWatchFeatured();
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2.5 h-11 px-6 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider text-white bg-gradient-to-r from-[#FF3B9A] via-[#A855F7] to-[#2CE6FF] hover:brightness-110 shadow-[0_0_28px_rgba(255,59,154,0.45)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>WATCH NOW</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleMyList('featured-quickstart')}
                  className={`inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-xs sm:text-sm font-bold tracking-wider border backdrop-blur-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    featuredInMyList
                      ? 'bg-[#FF3B9A]/25 border-[#FF4DA6] text-white'
                      : 'bg-white/10 hover:bg-white/16 border-white/25 text-white'
                  }`}
                >
                  {featuredInMyList ? (
                    <>
                      <Check className="w-4 h-4 text-[#38F2FF]" />
                      <span>IN MY LIST</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>MY LIST</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Slot Filter Tabs + Neon-Bordered Search Input */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div
          role="tablist"
          aria-label="Filter AI streaming slots"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={slotFilter === 'all'}
            onClick={() => setSlotFilter('all')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              slotFilter === 'all'
                ? 'bg-gradient-to-r from-[#FF3B9A]/25 to-[#2CE6FF]/25 text-white border border-[#38F2FF]/60'
                : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            All Slots ({allItems.length})
          </button>

          {AI_MEDIA_SLOTS.map((slot) => {
            const active = slotFilter === slot.id;
            const count = itemsBySlot[slot.id].length;
            return (
              <button
                key={slot.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSlotFilter(slot.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-gradient-to-r from-[#FF3B9A]/25 to-[#2CE6FF]/25 text-white border border-[#38F2FF]/60'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                {slot.label} ({count})
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={slotFilter === 'mylist'}
            onClick={() => setSlotFilter('mylist')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              slotFilter === 'mylist'
                ? 'bg-[#FF3B9A]/25 text-white border border-[#FF4DA6]/70'
                : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>My List ({myListItems.length})</span>
          </button>
        </div>

        {/* Sleek Neon-Bordered Search Input matching reference header */}
        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#38F2FF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search AI movies, shorts, music..."
            className="w-full h-10 pl-10 pr-4 rounded-full bg-[#131629]/90 border border-[#38F2FF]/45 focus:border-[#FF4DA6] text-xs text-white placeholder-zinc-400 focus:outline-none shadow-[0_0_18px_rgba(56,242,255,0.12)] transition-colors"
          />
        </div>
      </div>

      {/* My List Dedicated View */}
      {slotFilter === 'mylist' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                My List
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Saved uploads bookmarked for quick streaming
              </p>
            </div>
          </div>

          {myListItems.length === 0 ? (
            <div className="rounded-xl bg-[#131629]/70 border border-white/10 p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-white">
                Your list is currently empty
              </p>
              <p className="text-xs text-zinc-400">
                Click + on any uploaded AI Movie, Short, Image, Music track, or
                Podcast to bookmark it here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {myListItems.map((item) => {
                const slotKey: AiMediaSlotType =
                  item.type === 'ai_shorts' ||
                  item.type === 'ai_images' ||
                  item.type === 'ai_music' ||
                  item.type === 'ai_podcast'
                    ? item.type
                    : item.type === 'music'
                      ? 'ai_music'
                      : 'ai_movies';
                return renderSlotCard(item, slotKey);
              })}
            </div>
          )}
        </section>
      ) : (
        /* The 5 Official AI Media Slots: AI Movies, AI Shorts, AI Images, AI Music, AI Podcast */
        <div className="space-y-10">
          {visibleSlots.map((slot) => {
            const SlotIcon = SLOT_ICON_MAP[slot.id];
            const accent = SLOT_ACCENT_MAP[slot.id];
            const slotItems = itemsBySlot[slot.id];

            return (
              <section key={slot.id} className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlotIcon className={`w-4 h-4 ${accent.text}`} />
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                        {slot.label}
                      </h2>
                      <span className="font-mono tabular-nums text-xs text-zinc-500">
                        · {slotItems.length}{' '}
                        {slotItems.length === 1 ? 'upload' : 'uploads'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {slot.description}
                    </p>
                  </div>
                </div>

                {isLoadingContent ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {[1, 2].map((n) => (
                      <div
                        key={n}
                        className="rounded-xl bg-[#131629]/70 border border-white/10 overflow-hidden animate-pulse"
                      >
                        <div className="aspect-video bg-white/5" />
                        <div className="p-4 space-y-2">
                          <div className="h-3 w-20 bg-white/10 rounded" />
                          <div className="h-4 w-3/4 bg-white/10 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : slotItems.length === 0 ? (
                  <div className="rounded-xl bg-[#111426]/65 border border-dashed border-white/15 px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                        <SlotIcon className={`w-5 h-5 ${accent.text}`} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {searchQuery.trim()
                            ? `No ${slot.label} matched "${searchQuery.trim()}"`
                            : `${slot.label} slot ready for uploads`}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                          {searchQuery.trim()
                            ? 'Try clearing your search query to view all uploaded items.'
                            : 'Admins and developers can upload real content to this slot manually via the Ubuntu Admin Studio.'}
                        </p>
                      </div>
                    </div>

                    {!searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          handleWatchFeatured();
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] hover:brightness-110 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Watch now</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      slot.id === 'ai_shorts'
                        ? 'lg:grid-cols-5'
                        : 'lg:grid-cols-4'
                    } gap-5`}
                  >
                    {slotItems.map((item) => renderSlotCard(item, slot.id))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* AI Image Full Lightbox Viewer Modal */}
      {activeImageItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-image-modal-title"
          onClick={() => setActiveImageItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
        >
          <article
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] bg-[#111426] border border-white/15 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#151930]">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#C084FC]">
                  AI Images · {activeImageItem.category}
                </div>
                <h2
                  id="ai-image-modal-title"
                  className="font-display text-base font-bold text-white truncate"
                >
                  {activeImageItem.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveImageItem(null)}
                aria-label="Close image viewer"
                className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto">
              <div className="bg-[#090B15] flex items-center justify-center max-h-[62vh] overflow-hidden">
                <img
                  src={activeImageItem.mediaUrl || activeImageItem.coverUrl}
                  alt={activeImageItem.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[62vh] w-auto object-contain"
                />
              </div>

              <div className="p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
                  <span>
                    By <span className="text-white">{activeImageItem.creator}</span>
                    {activeImageItem.city ? ` · ${activeImageItem.city}` : ''}
                  </span>
                  {(activeImageItem.mediaUrl || activeImageItem.coverUrl) && (
                    <a
                      href={activeImageItem.mediaUrl || activeImageItem.coverUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#38F2FF] hover:underline"
                    >
                      <span>Open full image</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {activeImageItem.subtitle && (
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {activeImageItem.subtitle}
                  </p>
                )}
                {activeImageItem.bodyMarkdown && (
                  <div className="markdown-prose pt-3 border-t border-white/10">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {activeImageItem.bodyMarkdown}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          </article>
        </div>
      )}

      {/* Persistent Neon Audio Deck for AI Music & AI Podcast */}
      {activeAudioItem && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-[#13172B]/95 backdrop-blur-md border border-[#38F2FF]/45 rounded-xl px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.6)] flex items-center gap-4">
          {activeAudioItem.coverUrl && (
            <img
              src={activeAudioItem.coverUrl}
              alt={activeAudioItem.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-lg object-cover shrink-0 border border-white/10"
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-[#38F2FF] shrink-0" />
              <p className="text-xs font-semibold text-white truncate">
                {activeAudioItem.title}
              </p>
            </div>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
              {activeAudioItem.type === 'ai_podcast' ? 'AI Podcast' : 'AI Music'}{' '}
              · {activeAudioItem.creator}
            </p>
            <div className="mt-2 h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FF3B9A] to-[#38F2FF] transition-all duration-150"
                style={{ width: `${audioProgress}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!audioRef.current) return;
                if (isPlayingAudio) {
                  audioRef.current.pause();
                  setIsPlayingAudio(false);
                } else {
                  void audioRef.current.play().catch(() => {});
                  setIsPlayingAudio(true);
                }
              }}
              aria-label={isPlayingAudio ? 'Pause' : 'Play'}
              className="w-9 h-9 rounded-full bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] text-white flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
            >
              {isPlayingAudio ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                audioRef.current?.pause();
                setIsPlayingAudio(false);
                setActiveAudioItem(null);
              }}
              aria-label="Close audio deck"
              className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
