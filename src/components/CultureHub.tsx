import React, { useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import MuxPlayer from '@mux/mux-player-react';
import {
  Disc3,
  ExternalLink,
  Film,
  Newspaper,
  Pause,
  Play,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import type { ContentItem, ContentItemType } from '../types/calendar';
import { isMuxPlaybackId } from './WachawiStreamStage';

interface CultureHubProps {
  items: ContentItem[];
  isLoading: boolean;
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

export const CultureHub: React.FC<CultureHubProps> = ({ items, isLoading }) => {
  const [channel, setChannel] = useState<'all' | ContentItemType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTabloid, setActiveTabloid] = useState<ContentItem | null>(null);
  const [activeVideo, setActiveVideo] = useState<ContentItem | null>(null);
  const [activeTrack, setActiveTrack] = useState<ContentItem | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (channel !== 'all' && item.type !== channel) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q)
      );
    });
  }, [items, channel, searchQuery]);

  const counts = useMemo(
    () => ({
      all: items.length,
      tabloid: items.filter((i) => i.type === 'tabloid').length,
      music: items.filter((i) => i.type === 'music').length,
      video: items.filter((i) => i.type === 'video').length,
    }),
    [items]
  );

  const handlePlayTrack = (track: ContentItem) => {
    if (activeTrack?.id === track.id) {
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
    setActiveTrack(track);
    setAudioProgress(0);
    setIsPlayingAudio(true);
    window.requestAnimationFrame(() => {
      if (audioRef.current) {
        audioRef.current.src = track.mediaUrl;
        void audioRef.current.play().catch(() => setIsPlayingAudio(false));
      }
    });
  };

  const featuredSpotlight = useMemo(
    () => filteredItems.find((i) => i.featured) ?? filteredItems[0] ?? null,
    [filteredItems]
  );

  const gridItems = useMemo(
    () =>
      featuredSpotlight
        ? filteredItems.filter((i) => i.id !== featuredSpotlight.id)
        : filteredItems,
    [filteredItems, featuredSpotlight]
  );

  const accentForType = (type: ContentItemType) => {
    if (type === 'tabloid') return 'text-[#FF2A85]';
    if (type === 'music' || type === 'ai_music') return 'text-[#FFB800]';
    if (type === 'ai_images') return 'text-[#C084FC]';
    if (type === 'ai_podcast') return 'text-[#C8FF00]';
    return 'text-[#00F0FF]';
  };

  const labelForType = (type: ContentItemType) => {
    switch (type) {
      case 'ai_movies':
        return 'AI Movie';
      case 'ai_shorts':
        return 'AI Short';
      case 'ai_images':
        return 'AI Image';
      case 'ai_music':
        return 'AI Music';
      case 'ai_podcast':
        return 'AI Podcast';
      case 'tabloid':
        return 'Tabloid';
      case 'music':
        return 'Music';
      default:
        return 'Video';
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Hidden native audio element powering the bottom music deck */}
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

      {/* Culture Hub Header & Channel Filter */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-medium text-[#FF2A85]">
            Mzansi Youth Culture · Live Audience Feed
          </p>
          <h1
            className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1"
            style={{ textWrap: 'balance' }}
          >
            Tabloids, Music &amp; Videos
          </h1>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div
            role="tablist"
            aria-label="Filter content channel"
            className="inline-flex items-center p-1 bg-[#141422] border border-white/10 rounded-md"
          >
            {(
              [
                { id: 'all', label: 'All Drops', count: counts.all },
                { id: 'tabloid', label: 'Tabloids', count: counts.tabloid },
                { id: 'music', label: 'Music', count: counts.music },
                { id: 'video', label: 'Videos', count: counts.video },
              ] as const
            ).map((tab) => {
              const active = channel === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setChannel(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    active
                      ? 'bg-[#C8FF00] text-[#09090F] font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search city, artist, beat..."
              className="w-full sm:w-56 pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 bg-[#141422] border border-white/10 rounded-md focus:border-[#00F0FF] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden animate-pulse"
            >
              <div className="aspect-[16/10] bg-white/5" />
              <div className="p-5 space-y-2.5">
                <div className="h-3 w-32 bg-white/10 rounded" />
                <div className="h-5 w-full bg-white/10 rounded" />
                <div className="h-3 w-3/4 bg-white/5 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-[#12121E] border border-white/10 rounded-lg p-12 text-center">
          <p className="text-sm font-semibold text-white">
            {items.length === 0
              ? 'No content uploaded yet.'
              : 'No drops match your filter right now.'}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {items.length === 0
              ? 'Admins and developers can upload Tabloids, AI Movies, AI Shorts, AI Images, AI Music, and AI Podcasts from the Ubuntu Admin Studio.'
              : 'Try clearing your search or switching channels.'}
          </p>
        </div>
      ) : (
        <>
          {/* Featured Spotlight */}
          {featuredSpotlight && (
            <article className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 relative min-h-[260px] bg-[#181828] overflow-hidden">
                {featuredSpotlight.coverUrl ? (
                  <img
                    src={featuredSpotlight.coverUrl}
                    alt={featuredSpotlight.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#FF2A85]/25 via-[#12121E] to-[#00F0FF]/25 flex items-center justify-center">
                    <Newspaper className="w-12 h-12 text-white/30" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090F]/80 via-transparent to-transparent" />
              </div>

              <div className="lg:col-span-5 p-6 lg:p-8 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                    <span
                      className={`font-semibold ${accentForType(featuredSpotlight.type)}`}
                    >
                      Spotlight {labelForType(featuredSpotlight.type)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredSpotlight.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredSpotlight.city}</span>
                  </div>

                  <h2
                    className="font-display text-2xl font-bold text-white mt-3 leading-snug"
                    style={{ textWrap: 'balance' }}
                  >
                    {featuredSpotlight.title}
                  </h2>

                  <p className="text-sm text-zinc-300 mt-3 leading-relaxed">
                    {featuredSpotlight.subtitle}
                  </p>
                </div>

                <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                  <div className="text-xs text-zinc-400">
                    <span className="text-zinc-200 font-medium">
                      {featuredSpotlight.creator}
                    </span>
                    {featuredSpotlight.duration && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {featuredSpotlight.duration}
                        </span>
                      </>
                    )}
                  </div>

                  {featuredSpotlight.type === 'tabloid' && (
                    <button
                      type="button"
                      onClick={() => setActiveTabloid(featuredSpotlight)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090F] bg-[#FF2A85] hover:bg-[#ff4b98] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Newspaper className="w-3.5 h-3.5" />
                      <span>Read Story</span>
                    </button>
                  )}

                  {featuredSpotlight.type === 'music' && (
                    <button
                      type="button"
                      onClick={() => handlePlayTrack(featuredSpotlight)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090F] bg-[#FFB800] hover:bg-[#ffc838] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {activeTrack?.id === featuredSpotlight.id &&
                      isPlayingAudio ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause Track</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Play Track</span>
                        </>
                      )}
                    </button>
                  )}

                  {featuredSpotlight.type === 'video' && (
                    <button
                      type="button"
                      onClick={() => setActiveVideo(featuredSpotlight)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090F] bg-[#00F0FF] hover:bg-[#52f5ff] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Watch Video</span>
                    </button>
                  )}
                </div>
              </div>
            </article>
          )}

          {/* Secondary Grid */}
          {gridItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {gridItems.map((item) => {
                const isThisTrackPlaying =
                  item.type === 'music' &&
                  activeTrack?.id === item.id &&
                  isPlayingAudio;

                return (
                  <article
                    key={item.id}
                    className="bg-[#12121E] border border-white/10 hover:border-white/25 rounded-lg overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="aspect-[16/10] bg-[#181828] relative overflow-hidden">
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#C8FF00]/20 via-[#12121E] to-[#FF2A85]/20 flex items-center justify-center">
                          {item.type === 'music' ? (
                            <Disc3 className="w-10 h-10 text-white/30" />
                          ) : item.type === 'video' ? (
                            <Film className="w-10 h-10 text-white/30" />
                          ) : (
                            <Newspaper className="w-10 h-10 text-white/30" />
                          )}
                        </div>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                          <span
                            className={`font-semibold ${accentForType(item.type)}`}
                          >
                            {labelForType(item.type)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.city}</span>
                        </div>

                        <h3 className="font-display text-base font-bold text-white mt-2 leading-snug">
                          {item.title}
                        </h3>

                        {item.subtitle && (
                          <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed line-clamp-2">
                            {item.subtitle}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                        <div className="text-xs text-zinc-400 truncate">
                          <span className="text-zinc-200">{item.creator}</span>
                          {item.duration && (
                            <span className="font-mono tabular-nums text-zinc-500">
                              {' '}
                              · {item.duration}
                            </span>
                          )}
                        </div>

                        {item.type === 'tabloid' && (
                          <button
                            type="button"
                            onClick={() => setActiveTabloid(item)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#FF2A85] bg-[#FF2A85]/10 hover:bg-[#FF2A85]/20 border border-[#FF2A85]/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Read
                          </button>
                        )}

                        {item.type === 'music' && (
                          <button
                            type="button"
                            onClick={() => handlePlayTrack(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#09090F] bg-[#FFB800] hover:bg-[#ffc838] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isThisTrackPlaying ? (
                              <>
                                <Pause className="w-3 h-3" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" />
                                <span>Listen</span>
                              </>
                            )}
                          </button>
                        )}

                        {item.type === 'video' && (
                          <button
                            type="button"
                            onClick={() => setActiveVideo(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#09090F] bg-[#00F0FF] hover:bg-[#52f5ff] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Watch</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tabloid Full Markdown Reader Modal */}
      {activeTabloid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tabloid-reader-title"
          onClick={() => setActiveTabloid(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <article
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] bg-[#10101A] border border-white/15 rounded-lg overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#141422]">
              <div className="text-xs text-zinc-400">
                <span className="text-[#FF2A85] font-semibold">Tabloid</span>
                <span aria-hidden="true"> · </span>
                <span>{activeTabloid.category}</span>
                <span aria-hidden="true"> · </span>
                <span>{activeTabloid.city}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTabloid(null)}
                aria-label="Close article"
                className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto">
              {activeTabloid.coverUrl && (
                <div className="aspect-[16/9] bg-[#181828] overflow-hidden">
                  <img
                    src={activeTabloid.coverUrl}
                    alt={activeTabloid.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-6 sm:p-8 space-y-4">
                <h2
                  id="tabloid-reader-title"
                  className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight"
                >
                  {activeTabloid.title}
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {activeTabloid.subtitle}
                </p>
                <div className="text-xs text-zinc-400 pb-4 border-b border-white/10">
                  By <span className="text-zinc-200">{activeTabloid.creator}</span>
                  {activeTabloid.duration && (
                    <span className="font-mono tabular-nums">
                      {' '}
                      · {activeTabloid.duration}
                    </span>
                  )}
                </div>
                <div className="markdown-prose pt-1">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {activeTabloid.bodyMarkdown || activeTabloid.subtitle}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
          </article>
        </div>
      )}

      {/* Video Player Modal */}
      {activeVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="video-modal-title"
          onClick={() => setActiveVideo(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-[#10101A] border border-white/15 rounded-lg overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#141422]">
              <div className="min-w-0">
                <div className="text-xs text-[#00F0FF] font-semibold">
                  Video · {activeVideo.city}
                </div>
                <h2
                  id="video-modal-title"
                  className="font-display text-base font-bold text-white truncate"
                >
                  {activeVideo.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video player"
                className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto">
              <div className="aspect-video bg-black">
                {(() => {
                  if (isMuxPlaybackId(activeVideo.mediaUrl)) {
                    return (
                      <MuxPlayer
                        playbackId={activeVideo.mediaUrl.trim()}
                        streamType="on-demand"
                        accentColor="#C8FF00"
                        primaryColor="#FFFFFF"
                        secondaryColor="#09090F"
                        metadata={{ video_title: activeVideo.title }}
                        style={{ width: '100%', height: '100%', display: 'block' }}
                      />
                    );
                  }
                  const yt = getYouTubeEmbedUrl(activeVideo.mediaUrl);
                  if (yt) {
                    return (
                      <iframe
                        src={yt}
                        title={activeVideo.title}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    );
                  }
                  if (activeVideo.mediaUrl) {
                    return (
                      <video
                        src={activeVideo.mediaUrl}
                        poster={activeVideo.coverUrl}
                        controls
                        autoPlay
                        className="w-full h-full object-contain"
                      />
                    );
                  }
                  return (
                    <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                      No video stream URL configured for this drop.
                    </div>
                  );
                })()}
              </div>

              <div className="p-6 space-y-3">
                <div className="flex items-center justify-between gap-3 text-xs text-zinc-400">
                  <span>
                    {activeVideo.creator} · {activeVideo.category}
                  </span>
                  {activeVideo.mediaUrl &&
                    activeVideo.mediaUrl.startsWith('http') && (
                      <a
                        href={activeVideo.mediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#00F0FF] hover:underline"
                      >
                        <span>Open stream</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                </div>
                {activeVideo.bodyMarkdown && (
                  <div className="markdown-prose pt-2 border-t border-white/10">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {activeVideo.bodyMarkdown}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Neon Audio Deck when playing a Music drop */}
      {activeTrack && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-[#141422]/95 backdrop-blur-md border border-[#FFB800]/40 rounded-lg px-4 py-3 shadow-2xl flex items-center gap-4">
          {activeTrack.coverUrl && (
            <img
              src={activeTrack.coverUrl}
              alt={activeTrack.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded object-cover shrink-0 border border-white/10"
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-[#FFB800] shrink-0" />
              <p className="text-xs font-semibold text-white truncate">
                {activeTrack.title}
              </p>
            </div>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
              {activeTrack.creator} · {activeTrack.city}
            </p>
            <div className="mt-2 h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#FFB800] transition-all duration-150"
                style={{ width: `${audioProgress}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePlayTrack(activeTrack)}
              aria-label={isPlayingAudio ? 'Pause track' : 'Play track'}
              className="w-9 h-9 rounded-full bg-[#FFB800] hover:bg-[#ffc838] text-[#09090F] flex items-center justify-center transition-colors cursor-pointer"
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
                setActiveTrack(null);
              }}
              aria-label="Close music player"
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
