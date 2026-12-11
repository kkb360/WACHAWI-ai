import React from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ExternalLink,
  FileText,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CalendarEventSlot,
  DailyScheduleAnalysis,
  DeepWorkSuggestionItem,
  FocusBlockItem,
  MarkdownMeetingNote,
} from '../types/calendar';
import { formatDuration, formatTimeShort } from '../lib/scheduleAnalyzer';
import { hasMarkdownNoteContent } from '../lib/firestoreContent';

interface ScheduleTimelineProps {
  analysis: DailyScheduleAnalysis | null;
  isLoading: boolean;
  activeDrawerEventId: string | null;
  selectedSuggestionId: string | null;
  notesByEventId: Record<string, MarkdownMeetingNote>;
  filterMode: 'all' | 'meetings' | 'gaps' | 'focus';
  onFilterModeChange: (mode: 'all' | 'meetings' | 'gaps' | 'focus') => void;
  onOpenEventDrawer: (eventSlot: CalendarEventSlot) => void;
  onSelectSuggestion: (suggestion: DeepWorkSuggestionItem) => void;
  onRequestDeleteFocusBlock: (block: FocusBlockItem) => void;
}

export const ScheduleTimeline: React.FC<ScheduleTimelineProps> = ({
  analysis,
  isLoading,
  activeDrawerEventId,
  selectedSuggestionId,
  notesByEventId,
  filterMode,
  onFilterModeChange,
  onOpenEventDrawer,
  onSelectSuggestion,
  onRequestDeleteFocusBlock,
}) => {
  if (isLoading) {
    return (
      <section
        aria-label="Loading schedule"
        className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="h-5 w-44 bg-white/10 rounded animate-pulse" />
          <div className="h-8 w-56 bg-white/5 rounded animate-pulse" />
        </div>
        <div className="p-5 border-b border-white/10">
          <div className="h-3 w-full bg-white/5 rounded animate-pulse" />
        </div>
        <div className="divide-y divide-white/10">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="px-5 py-4 flex items-start gap-5">
              <div className="w-28 shrink-0 space-y-1.5">
                <div className="h-3.5 w-24 bg-white/10 rounded animate-pulse" />
                <div className="h-3 w-12 bg-white/5 rounded animate-pulse" />
              </div>
              <div className="flex-1 space-y-2">
                <div className="h-4 w-56 bg-white/10 rounded animate-pulse" />
                <div className="h-3 w-72 bg-white/5 rounded animate-pulse" />
              </div>
              <div className="h-8 w-24 bg-white/5 rounded animate-pulse shrink-0" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!analysis) {
    return null;
  }

  const totalWorkMinutes = Math.max(
    1,
    Math.round(
      (analysis.workEnd.getTime() - analysis.workStart.getTime()) / 60_000
    )
  );

  const filteredSlots = analysis.timelineSlots.filter((slot) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'meetings') return slot.kind === 'meeting';
    if (filterMode === 'gaps') return slot.kind === 'fragmented_gap';
    if (filterMode === 'focus') {
      return (
        slot.kind === 'focus_block' || slot.kind === 'deep_work_suggestion'
      );
    }
    return true;
  });

  const filterOptions: {
    id: 'all' | 'meetings' | 'gaps' | 'focus';
    label: string;
    count: number;
  }[] = [
    { id: 'all', label: 'All', count: analysis.timelineSlots.length },
    { id: 'meetings', label: 'Meetings', count: analysis.meetings.length },
    {
      id: 'gaps',
      label: 'Fragmented',
      count: analysis.fragmentedGaps.length,
    },
    {
      id: 'focus',
      label: 'Deep Work',
      count:
        analysis.focusBlocks.length + analysis.deepWorkSuggestions.length,
    },
  ];

  return (
    <section className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden">
      {/* Header + Filter Controls */}
      <div className="px-5 py-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            Daily Timeline &amp; Gap Map
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
            Click any calendar event to open its Markdown prep drawer ·{' '}
            {formatTimeShort(analysis.workStart)} –{' '}
            {formatTimeShort(analysis.workEnd)}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter timeline slots"
          className="inline-flex items-center p-1 bg-[#09090F] border border-white/10 rounded-md self-start sm:self-auto"
        >
          {filterOptions.map((opt) => {
            const active = filterMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterModeChange(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-[#C8FF00] text-[#09090F] font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt.label} ({opt.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* All-day events banner */}
      {analysis.allDayEvents.length > 0 && (
        <div className="px-5 py-2.5 bg-[#181828] border-b border-white/10 text-xs text-zinc-300 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[#00F0FF]">All-day:</span>
          {analysis.allDayEvents.map((ev, idx) => (
            <React.Fragment key={ev.id}>
              <span>{ev.summary || '(Untitled event)'}</span>
              {idx < analysis.allDayEvents.length - 1 && (
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Neon Day Rhythm Allocation Bar */}
      <div className="px-5 py-3.5 border-b border-white/10 bg-[#0E0E18]">
        <div className="h-3 w-full bg-[#1B1B2B] rounded-sm overflow-hidden flex relative border border-white/10">
          {analysis.timelineSlots.map((slot) => {
            const slotStart =
              slot.kind === 'deep_work_suggestion'
                ? slot.windowStart
                : slot.start;
            const slotEnd =
              slot.kind === 'deep_work_suggestion'
                ? slot.windowEnd
                : slot.end;

            const clampedStart = Math.max(
              analysis.workStart.getTime(),
              slotStart.getTime()
            );
            const clampedEnd = Math.min(
              analysis.workEnd.getTime(),
              slotEnd.getTime()
            );
            if (clampedEnd <= clampedStart) return null;

            const leftPct =
              ((clampedStart - analysis.workStart.getTime()) /
                60_000 /
                totalWorkMinutes) *
              100;
            const widthPct =
              ((clampedEnd - clampedStart) / 60_000 / totalWorkMinutes) * 100;

            let bg = 'bg-zinc-500';
            if (slot.kind === 'meeting') {
              bg = slot.isSelfDeclined ? 'bg-zinc-700' : 'bg-[#FF2A85]';
            } else if (slot.kind === 'focus_block') {
              bg = 'bg-[#00F0FF]';
            } else if (slot.kind === 'fragmented_gap') {
              bg = 'bg-[#FFB800]';
            } else if (slot.kind === 'deep_work_suggestion') {
              bg = 'bg-[#C8FF00]/75';
            }

            return (
              <div
                key={`bar-${slot.id}`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`absolute top-0 bottom-0 ${bg}`}
                title={`${
                  slot.kind === 'meeting'
                    ? slot.title
                    : slot.kind === 'focus_block'
                      ? slot.title
                      : slot.kind === 'fragmented_gap'
                        ? `Fragmented gap (${formatDuration(slot.durationMinutes)})`
                        : `Open deep-work window (${formatDuration(slot.windowDurationMinutes)})`
                }`}
              />
            );
          })}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FF2A85] inline-block" />
            Meetings
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#00F0FF] inline-block" />
            Protected Focus
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#C8FF00] inline-block" />
            Suggested Deep Work
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FFB800] inline-block" />
            Fragmented Gap
          </span>
        </div>
      </div>

      {/* Chronological Timeline Rows */}
      {filteredSlots.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-semibold text-white">
            No items match this filter for the selected day.
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Switch back to All to inspect the complete workday schedule.
          </p>
          {filterMode !== 'all' && (
            <button
              type="button"
              onClick={() => onFilterModeChange('all')}
              className="mt-4 px-3.5 py-2 text-xs font-semibold text-[#09090F] bg-[#C8FF00] hover:bg-[#d8ff4a] rounded-md transition-colors cursor-pointer"
            >
              Show Full Day
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {filteredSlots.map((slot) => {
            if (slot.kind === 'meeting') {
              const isOpen = activeDrawerEventId === slot.id;
              const prepped = hasMarkdownNoteContent(notesByEventId[slot.id]);

              return (
                <div
                  key={slot.id}
                  onClick={() => onOpenEventDrawer(slot)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenEventDrawer(slot);
                    }
                  }}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 transition-colors cursor-pointer ${
                    isOpen
                      ? 'bg-[#FF2A85]/15'
                      : 'bg-[#12121E] hover:bg-white/[0.04]'
                  } ${slot.isSelfDeclined ? 'opacity-55' : ''}`}
                >
                  <div className="sm:w-32 shrink-0">
                    <div className="font-mono tabular-nums text-xs font-medium text-white">
                      {formatTimeShort(slot.start)} – {formatTimeShort(slot.end)}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-zinc-500 mt-0.5">
                      {formatDuration(slot.durationMinutes)}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3
                      className={`text-sm font-semibold truncate ${
                        slot.isSelfDeclined
                          ? 'line-through text-zinc-500'
                          : 'text-white'
                      }`}
                    >
                      {slot.title}
                    </h3>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                      <span className="text-[#FF2A85] font-medium">Meeting</span>
                      {slot.attendeeCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {slot.attendeeCount}{' '}
                            {slot.attendeeCount === 1
                              ? 'attendee'
                              : 'attendees'}
                          </span>
                        </>
                      )}
                      {slot.isSelfDeclined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Declined</span>
                        </>
                      )}
                      {(slot.isBackToBackBefore || slot.isBackToBackAfter) &&
                        !slot.isSelfDeclined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#FFB800] font-medium">
                              Back-to-back
                            </span>
                          </>
                        )}
                      {prepped && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#C8FF00] font-medium">
                            <Check className="w-3 h-3" />
                            Markdown notes saved
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {slot.videoLink && (
                      <a
                        href={slot.videoLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#00F0FF] bg-[#00F0FF]/10 border border-[#00F0FF]/30 hover:bg-[#00F0FF]/20 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Join</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEventDrawer(slot);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isOpen
                          ? 'bg-[#FF2A85] text-white'
                          : 'bg-white/10 text-white hover:bg-white/15'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{prepped ? 'Open Notes' : 'Prep Notes'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            if (slot.kind === 'focus_block') {
              const isOpen = activeDrawerEventId === slot.id;
              const hasNotes = hasMarkdownNoteContent(notesByEventId[slot.id]);

              return (
                <div
                  key={slot.id}
                  onClick={() => onOpenEventDrawer(slot)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenEventDrawer(slot);
                    }
                  }}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 transition-colors cursor-pointer ${
                    isOpen
                      ? 'bg-[#00F0FF]/15'
                      : 'bg-[#00F0FF]/[0.06] hover:bg-[#00F0FF]/10'
                  }`}
                >
                  <div className="sm:w-32 shrink-0">
                    <div className="font-mono tabular-nums text-xs font-medium text-[#00F0FF]">
                      {formatTimeShort(slot.start)} – {formatTimeShort(slot.end)}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-zinc-400 mt-0.5">
                      {formatDuration(slot.durationMinutes)}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-white truncate">
                      {slot.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                      <span className="text-[#00F0FF] font-medium">
                        Protected Focus Block
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Google Calendar</span>
                      {hasNotes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#C8FF00] font-medium">
                            Session notes saved
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEventDrawer(slot);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-100 bg-white/10 hover:bg-white/15 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Notes</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteFocusBlock(slot);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-[#FF2A85] bg-white/5 hover:bg-[#FF2A85]/15 border border-white/10 hover:border-[#FF2A85]/40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            }

            if (slot.kind === 'fragmented_gap') {
              const targetMeeting = slot.afterEventId
                ? analysis.meetings.find((m) => m.id === slot.afterEventId)
                : undefined;

              return (
                <div
                  key={slot.id}
                  className="px-5 py-3.5 bg-[#FFB800]/[0.08] flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5"
                >
                  <div className="sm:w-32 shrink-0">
                    <div className="font-mono tabular-nums text-xs font-medium text-[#FFD76A]">
                      {formatTimeShort(slot.start)} – {formatTimeShort(slot.end)}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-[#FFB800] mt-0.5">
                      {formatDuration(slot.durationMinutes)} gap
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FFB800]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Fragmented Gap
                        {slot.severity === 'sliver'
                          ? ' · Tight sliver'
                          : ' · Below focus threshold'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 mt-1">
                      {slot.recommendation}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {targetMeeting ? (
                      <button
                        type="button"
                        onClick={() => onOpenEventDrawer(targetMeeting)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#09090F] bg-[#FFB800] hover:bg-[#ffc838] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Use for Prep</span>
                      </button>
                    ) : (
                      <span className="text-xs text-[#FFD76A] whitespace-nowrap">
                        Async triage
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            // deep_work_suggestion
            const isSelected = selectedSuggestionId === slot.id;
            return (
              <div
                key={slot.id}
                onClick={() => onSelectSuggestion(slot)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSuggestion(slot);
                  }
                }}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#C8FF00]/15'
                    : 'bg-[#C8FF00]/[0.05] hover:bg-[#C8FF00]/10'
                }`}
              >
                <div className="sm:w-32 shrink-0">
                  <div className="font-mono tabular-nums text-xs font-medium text-[#C8FF00]">
                    {formatTimeShort(slot.suggestedStart)} –{' '}
                    {formatTimeShort(slot.suggestedEnd)}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-zinc-400 mt-0.5">
                    {formatDuration(slot.suggestedDurationMinutes)} open
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C8FF00]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Suggested Deep Work · {slot.qualityLabel}</span>
                  </div>
                  <p className="text-xs text-zinc-300 mt-1">{slot.reason}</p>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectSuggestion(slot);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#C8FF00] text-[#09090F]'
                        : 'bg-[#C8FF00]/15 text-[#C8FF00] border border-[#C8FF00]/35 hover:bg-[#C8FF00] hover:text-[#09090F]'
                    }`}
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Schedule Block</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
