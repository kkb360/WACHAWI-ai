import React, { useEffect, useState } from 'react';
import { CalendarPlus, Clock, Sparkles, Trash2 } from 'lucide-react';
import type {
  DailyScheduleAnalysis,
  DeepWorkSuggestionItem,
  FocusBlockItem,
} from '../types/calendar';
import {
  formatDuration,
  formatTime24,
  formatTimeShort,
} from '../lib/scheduleAnalyzer';

interface FocusSuggestionsPanelProps {
  analysis: DailyScheduleAnalysis | null;
  selectedSuggestion: DeepWorkSuggestionItem | null;
  onSelectSuggestion: (suggestion: DeepWorkSuggestionItem) => void;
  onRequestBookBlock: (params: {
    title: string;
    start: Date;
    end: Date;
    description: string;
  }) => void;
  onRequestDeleteFocusBlock: (block: FocusBlockItem) => void;
  fullWidth?: boolean;
}

function parseTimeOnDate(baseDate: Date, timeStr: string): Date | null {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    h,
    m,
    0,
    0
  );
}

export const FocusSuggestionsPanel: React.FC<FocusSuggestionsPanelProps> = ({
  analysis,
  selectedSuggestion,
  onSelectSuggestion,
  onRequestBookBlock,
  onRequestDeleteFocusBlock,
  fullWidth = false,
}) => {
  const [title, setTitle] = useState('Deep Work: Focused Execution');
  const [startTimeStr, setStartTimeStr] = useState('09:00');
  const [endTimeStr, setEndTimeStr] = useState('10:30');
  const [goalNote, setGoalNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedSuggestion) {
      setTitle(selectedSuggestion.suggestedTitle);
      setStartTimeStr(formatTime24(selectedSuggestion.suggestedStart));
      setEndTimeStr(formatTime24(selectedSuggestion.suggestedEnd));
      setGoalNote('');
      setValidationError(null);
    } else if (analysis) {
      const first = analysis.deepWorkSuggestions[0];
      if (first) {
        setTitle(first.suggestedTitle);
        setStartTimeStr(formatTime24(first.suggestedStart));
        setEndTimeStr(formatTime24(first.suggestedEnd));
      } else {
        setStartTimeStr(formatTime24(analysis.workStart));
        const fallbackEnd = new Date(
          analysis.workStart.getTime() + 60 * 60_000
        );
        setEndTimeStr(formatTime24(fallbackEnd));
      }
      setValidationError(null);
    }
  }, [selectedSuggestion, analysis]);

  if (!analysis) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const startDate = parseTimeOnDate(analysis.date, startTimeStr);
    const endDate = parseTimeOnDate(analysis.date, endTimeStr);

    if (!startDate || !endDate) {
      setValidationError('Enter valid start and end times.');
      return;
    }

    const mins = Math.round((endDate.getTime() - startDate.getTime()) / 60_000);
    if (mins < 15) {
      setValidationError('Focus blocks must be at least 15 minutes long.');
      return;
    }

    setValidationError(null);
    onRequestBookBlock({
      title: title.trim() || 'Deep Work',
      start: startDate,
      end: endDate,
      description: goalNote.trim(),
    });
  };

  return (
    <div
      className={
        fullWidth
          ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
          : 'space-y-5'
      }
    >
      {/* Booking composer */}
      <section
        className={`bg-[#12121E] border border-white/10 rounded-lg overflow-hidden ${
          fullWidth ? 'lg:col-span-5' : ''
        }`}
      >
        <div className="px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C8FF00] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {selectedSuggestion
                ? selectedSuggestion.qualityLabel
                : 'Schedule Focus Time'}
            </span>
          </div>
          <h2 className="font-display text-base font-bold text-white">
            Book Deep-Work Block
          </h2>
          {selectedSuggestion && (
            <p className="text-xs text-zinc-400 mt-1">
              {selectedSuggestion.reason}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="focus-title"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Block Title
            </label>
            <input
              id="focus-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Deep Work: Studio Mix / Product Spec"
              className="w-full px-3 py-2 text-sm text-white placeholder-zinc-500 bg-[#0B0B14] border border-white/15 rounded-md focus:border-[#C8FF00] focus:ring-1 focus:ring-[#C8FF00]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="focus-start"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Start Time
              </label>
              <input
                id="focus-start"
                type="time"
                value={startTimeStr}
                onChange={(e) => setStartTimeStr(e.target.value)}
                className="w-full px-3 py-2 font-mono tabular-nums text-sm text-white bg-[#0B0B14] border border-white/15 rounded-md focus:border-[#C8FF00] focus:ring-1 focus:ring-[#C8FF00]"
              />
            </div>
            <div>
              <label
                htmlFor="focus-end"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                End Time
              </label>
              <input
                id="focus-end"
                type="time"
                value={endTimeStr}
                onChange={(e) => setEndTimeStr(e.target.value)}
                className="w-full px-3 py-2 font-mono tabular-nums text-sm text-white bg-[#0B0B14] border border-white/15 rounded-md focus:border-[#C8FF00] focus:ring-1 focus:ring-[#C8FF00]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="focus-goal"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Session Goal (optional)
            </label>
            <textarea
              id="focus-goal"
              rows={3}
              value={goalNote}
              onChange={(e) => setGoalNote(e.target.value)}
              placeholder="What deliverable will make this session a win?"
              className="w-full px-3 py-2 text-sm text-white placeholder-zinc-500 bg-[#0B0B14] border border-white/15 rounded-md focus:border-[#C8FF00] focus:ring-1 focus:ring-[#C8FF00] resize-y"
            />
          </div>

          {validationError && (
            <p role="alert" className="text-xs text-[#FF2A85]">
              {validationError}
            </p>
          )}

          <div className="pt-1 flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              Confirms before adding to Google Calendar
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090F] bg-[#C8FF00] hover:bg-[#d8ff48] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Add to Calendar</span>
            </button>
          </div>
        </form>
      </section>

      {/* Recommended windows + existing protected focus blocks */}
      <div className={`space-y-5 ${fullWidth ? 'lg:col-span-7' : ''}`}>
        <section className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-white">
              Suggested Deep-Work Windows ({analysis.deepWorkSuggestions.length})
            </h3>
            <span className="font-mono tabular-nums text-xs text-[#C8FF00]">
              {formatDuration(analysis.metrics.availableDeepWorkMinutes)} open
            </span>
          </div>

          {analysis.deepWorkSuggestions.length === 0 ? (
            <div className="p-5 text-xs text-zinc-400 leading-relaxed">
              No uninterrupted open windows meet your current focus minimum
              today. Lower the minimum duration in the toolbar above to reveal
              shorter blocks.
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {analysis.deepWorkSuggestions.map((s) => {
                const isSelected = selectedSuggestion?.id === s.id;
                return (
                  <div
                    key={s.id}
                    className={`px-5 py-3.5 flex items-center justify-between gap-4 ${
                      isSelected ? 'bg-[#C8FF00]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono tabular-nums text-xs font-medium text-white">
                        <Clock className="w-3.5 h-3.5 text-[#C8FF00] shrink-0" />
                        <span>
                          {formatTimeShort(s.suggestedStart)} –{' '}
                          {formatTimeShort(s.suggestedEnd)}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="text-[#C8FF00]">
                          {formatDuration(s.suggestedDurationMinutes)}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1 truncate">
                        {s.qualityLabel} · {s.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectSuggestion(s)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-[#C8FF00] text-[#09090F]'
                          : 'bg-white/10 text-white hover:bg-white/15'
                      }`}
                    >
                      {isSelected ? 'Selected' : 'Customize'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {analysis.focusBlocks.length > 0 && (
          <section className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">
                Already Protected Today ({analysis.focusBlocks.length})
              </h3>
              <span className="font-mono tabular-nums text-xs text-[#00F0FF]">
                {formatDuration(analysis.metrics.protectedFocusMinutes)}
              </span>
            </div>
            <div className="divide-y divide-white/10">
              {analysis.focusBlocks.map((block) => (
                <div
                  key={block.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {block.title}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-zinc-400 mt-0.5">
                      {formatTimeShort(block.start)} –{' '}
                      {formatTimeShort(block.end)} ·{' '}
                      {formatDuration(block.durationMinutes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteFocusBlock(block)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-[#FF2A85] bg-white/5 hover:bg-[#FF2A85]/15 border border-white/10 hover:border-[#FF2A85]/40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
