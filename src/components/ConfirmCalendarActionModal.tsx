import React, { useEffect } from 'react';
import { AlertTriangle, CalendarPlus, Send, Trash2, X } from 'lucide-react';
import type { CalendarConfirmationRequest } from '../types/calendar';
import {
  formatDayHeading,
  formatDuration,
  formatTimeShort,
} from '../lib/scheduleAnalyzer';

interface ConfirmCalendarActionModalProps {
  request: CalendarConfirmationRequest | null;
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmCalendarActionModal: React.FC<
  ConfirmCalendarActionModalProps
> = ({ request, isSubmitting, onConfirm, onCancel }) => {
  useEffect(() => {
    if (!request) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [request, isSubmitting, onCancel]);

  if (!request) return null;

  const isDestructive = request.type === 'delete_event';

  let heading = '';
  let confirmLabel = '';
  if (request.type === 'create_focus_block') {
    heading = 'Add deep-work block to Google Calendar?';
    confirmLabel = isSubmitting ? 'Adding event...' : 'Confirm & Add Event';
  } else if (request.type === 'delete_event') {
    heading = 'Delete focus block from Google Calendar?';
    confirmLabel = isSubmitting ? 'Deleting...' : 'Confirm Delete';
  } else {
    heading = 'Append Markdown notes to Google Calendar event?';
    confirmLabel = isSubmitting ? 'Updating event...' : 'Confirm & Update Event';
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        className="w-full max-w-lg bg-[#12121E] border border-white/15 rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 bg-[#171726] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {request.type === 'create_focus_block' && (
              <CalendarPlus className="w-5 h-5 text-[#C8FF00] shrink-0" />
            )}
            {request.type === 'delete_event' && (
              <Trash2 className="w-5 h-5 text-[#FF2A85] shrink-0" />
            )}
            {request.type === 'append_prep_notes' && (
              <Send className="w-5 h-5 text-[#00F0FF] shrink-0" />
            )}
            <h2
              id="confirm-modal-title"
              className="font-display text-base font-bold text-white"
            >
              {heading}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 text-sm text-zinc-300">
          {request.type === 'create_focus_block' && (
            <>
              <p className="text-zinc-400">
                This will create a new busy event on your primary Google
                Calendar.
              </p>
              <dl className="bg-[#0B0B14] border border-white/10 rounded-md p-4 space-y-2 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Event Title</dt>
                  <dd className="font-semibold text-white text-right">
                    {request.title}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Date</dt>
                  <dd className="font-medium text-zinc-200 text-right">
                    {formatDayHeading(request.start)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Time</dt>
                  <dd className="font-mono tabular-nums font-medium text-[#C8FF00] text-right">
                    {formatTimeShort(request.start)} –{' '}
                    {formatTimeShort(request.end)} (
                    {formatDuration(
                      Math.round(
                        (request.end.getTime() - request.start.getTime()) /
                          60_000
                      )
                    )}
                    )
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Status</dt>
                  <dd className="font-medium text-zinc-200 text-right">
                    Busy (Opaque)
                  </dd>
                </div>
                {request.description && (
                  <div className="pt-2 border-t border-white/10">
                    <dt className="text-zinc-500 mb-1">Session Goal</dt>
                    <dd className="text-zinc-200 whitespace-pre-wrap">
                      {request.description}
                    </dd>
                  </div>
                )}
              </dl>
            </>
          )}

          {request.type === 'delete_event' && (
            <>
              <p className="text-zinc-400">
                This will permanently remove the following event from your
                primary Google Calendar. This action cannot be undone.
              </p>
              <div className="bg-[#FF2A85]/10 border border-[#FF2A85]/35 rounded-md p-4 space-y-1">
                <div className="font-semibold text-white text-sm">
                  {request.title}
                </div>
                <div className="font-mono tabular-nums text-xs text-pink-200">
                  {formatDayHeading(request.start)} ·{' '}
                  {formatTimeShort(request.start)} –{' '}
                  {formatTimeShort(request.end)}
                </div>
              </div>
            </>
          )}

          {request.type === 'append_prep_notes' && (
            <>
              <p className="text-zinc-400">
                Your Markdown prep notes will be appended to the description of{' '}
                <span className="font-semibold text-white">
                  {request.title}
                </span>{' '}
                on Google Calendar.
              </p>

              {request.hasExternalAttendees && (
                <div className="p-3 bg-[#FFB800]/10 border border-[#FFB800]/35 rounded-md flex items-start gap-2.5 text-xs text-[#FFD76A]">
                  <AlertTriangle className="w-4 h-4 text-[#FFB800] shrink-0 mt-0.5" />
                  <span>
                    This meeting has{' '}
                    <strong className="tabular-nums">
                      {request.attendeeCount}
                    </strong>{' '}
                    attendees. Updating the event description may make these
                    notes visible to invited attendees if you are the organizer.
                  </span>
                </div>
              )}

              <div className="bg-[#0B0B14] border border-white/10 rounded-md p-3.5 text-xs text-zinc-200 whitespace-pre-wrap max-h-44 overflow-y-auto font-mono">
                {request.formattedNotes}
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-[#171726] border-t border-white/10 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-medium text-zinc-200 bg-white/5 border border-white/15 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              isDestructive
                ? 'bg-[#FF2A85] hover:bg-[#ff4b98] text-white'
                : 'bg-[#C8FF00] hover:bg-[#d8ff48] text-[#09090F]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
