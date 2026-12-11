import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  Bold,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code,
  Copy,
  ExternalLink,
  FileText,
  Heading2,
  Italic,
  List,
  Quote,
  Save,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CalendarEventSlot,
  MarkdownMeetingNote,
} from '../types/calendar';
import { formatDuration, formatTimeShort } from '../lib/scheduleAnalyzer';
import { SCHEMA_LIMITS } from '../lib/firestoreContent';

interface MeetingPrepDrawerProps {
  eventSlot: CalendarEventSlot | null;
  savedNote: MarkdownMeetingNote | undefined;
  isSaving: boolean;
  onClose: () => void;
  onSaveNote: (params: {
    eventSlot: CalendarEventSlot;
    objective: string;
    markdownBody: string;
  }) => Promise<void>;
  onDeleteNote: (eventId: string) => Promise<void>;
  onRequestAppendToCalendar: (
    eventSlot: CalendarEventSlot,
    formattedMarkdown: string
  ) => void;
}

const PREP_TEMPLATE = `## Key Agenda
- Review priorities and blockers
- Align on milestones and owners

## Questions to Raise
- What needs a decision today?
- Any dependencies risking this week's timeline?

## Action Items
- [ ] Capture follow-ups and owners
- [ ] Share summary notes after the call`;

function stripBasicHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function responseLabel(status?: string): string {
  switch (status) {
    case 'accepted':
      return 'Accepted';
    case 'tentative':
      return 'Tentative';
    case 'declined':
      return 'Declined';
    default:
      return 'Awaiting';
  }
}

export const MeetingPrepDrawer: React.FC<MeetingPrepDrawerProps> = ({
  eventSlot,
  savedNote,
  isSaving,
  onClose,
  onSaveNote,
  onDeleteNote,
  onRequestAppendToCalendar,
}) => {
  const [objective, setObjective] = useState('');
  const [markdownBody, setMarkdownBody] = useState('');
  const [editorMode, setEditorMode] = useState<'write' | 'split' | 'preview'>(
    'split'
  );
  const [showInviteDetails, setShowInviteDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!eventSlot) return;
    setObjective(savedNote?.objective ?? '');
    setMarkdownBody(savedNote?.markdownBody ?? '');
    setShowInviteDetails(false);
    setConfirmClear(false);
  }, [eventSlot?.id, savedNote?.eventId, savedNote?.updatedAtIso]);

  const isDirty =
    objective !== (savedNote?.objective ?? '') ||
    markdownBody !== (savedNote?.markdownBody ?? '');

  useEffect(() => {
    if (!eventSlot) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isDirty && !isSaving) {
          void onSaveNote({ eventSlot, objective, markdownBody });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [eventSlot, isDirty, isSaving, objective, markdownBody, onClose, onSaveNote]);

  if (!eventSlot) return null;

  const isMeeting = eventSlot.kind === 'meeting';
  const attendees = eventSlot.event.attendees ?? [];
  const videoLink = isMeeting ? eventSlot.videoLink : undefined;
  const precedingGap = isMeeting ? eventSlot.precedingGap : undefined;
  const cleanDescription = eventSlot.event.description
    ? stripBasicHtml(eventSlot.event.description)
    : '';
  const hasContent = Boolean(objective.trim() || markdownBody.trim());

  const insertSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      setMarkdownBody((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = markdownBody.slice(start, end) || placeholder;
    const next =
      markdownBody.slice(0, start) +
      before +
      selected +
      after +
      markdownBody.slice(end);
    setMarkdownBody(next.slice(0, SCHEMA_LIMITS.NOTE_BODY_MAX));
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = start + before.length + selected.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const buildCombinedMarkdown = () => {
    const parts: string[] = [];
    if (objective.trim()) {
      parts.push(`**Objective:** ${objective.trim()}`);
    }
    if (markdownBody.trim()) {
      parts.push(markdownBody.trim());
    }
    return parts.join('\n\n');
  };

  const handleCopyMarkdown = async () => {
    const content = `# ${eventSlot.title}\n_${formatTimeShort(eventSlot.start)} – ${formatTimeShort(eventSlot.end)}_\n\n${buildCombinedMarkdown()}`;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prep-drawer-title"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl h-full bg-[#10101A] border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Drawer Header */}
        <div className="px-6 py-4 border-b border-white/10 bg-[#141422] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums text-xs text-zinc-400">
              <span
                className={
                  isMeeting ? 'text-[#FF2A85] font-medium' : 'text-[#C8FF00] font-medium'
                }
              >
                {isMeeting ? 'Meeting Prep Drawer' : 'Focus Session Notes'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {formatTimeShort(eventSlot.start)} –{' '}
                {formatTimeShort(eventSlot.end)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(eventSlot.durationMinutes)}</span>
            </div>
            <h2
              id="prep-drawer-title"
              className="font-display text-xl font-bold text-white mt-1 leading-tight truncate"
            >
              {eventSlot.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {videoLink && (
              <a
                href={videoLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#09090F] bg-[#00F0FF] hover:bg-[#5df6ff] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <span>Join Call</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {eventSlot.event.htmlLink && (
              <a
                href={eventSlot.event.htmlLink}
                target="_blank"
                rel="noopener noreferrer"
                title="Open in Google Calendar"
                aria-label="Open in Google Calendar"
                className="inline-flex items-center justify-center w-8 h-8 text-zinc-300 hover:text-white border border-white/15 hover:bg-white/5 rounded-md transition-colors shrink-0"
              >
                <Calendar className="w-4 h-4" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meeting prep drawer"
              className="inline-flex items-center justify-center w-8 h-8 text-zinc-400 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Preceding fragmented gap hint */}
          {precedingGap && (
            <div className="px-4 py-2.5 bg-[#FFB800]/10 border border-[#FFB800]/30 rounded-md flex items-center gap-2.5 text-xs text-[#FFD76A]">
              <AlertTriangle className="w-4 h-4 text-[#FFB800] shrink-0" />
              <span>
                Use your{' '}
                <strong className="font-mono tabular-nums">
                  {formatDuration(precedingGap.durationMinutes)}
                </strong>{' '}
                fragmented gap at{' '}
                <strong className="font-mono tabular-nums">
                  {formatTimeShort(precedingGap.start)}
                </strong>{' '}
                to finish these prep notes before joining.
              </span>
            </div>
          )}

          {/* Attendees & Calendar Description */}
          {(attendees.length > 0 || cleanDescription) && (
            <div className="bg-[#151524] border border-white/10 rounded-lg p-4 space-y-3">
              {attendees.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 mb-1.5">
                    <Users className="w-3.5 h-3.5 text-[#00F0FF]" />
                    <span className="tabular-nums">
                      Attendees ({attendees.length})
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-300">
                    {attendees.slice(0, 10).map((att) => (
                      <span key={att.email} className="truncate max-w-[240px]">
                        <span className="text-zinc-100">
                          {att.displayName || att.email}
                        </span>{' '}
                        <span className="text-zinc-500">
                          ({responseLabel(att.responseStatus)})
                        </span>
                      </span>
                    ))}
                    {attendees.length > 10 && (
                      <span className="text-zinc-500">
                        +{attendees.length - 10} more
                      </span>
                    )}
                  </div>
                </div>
              )}

              {cleanDescription && (
                <div className={attendees.length > 0 ? 'pt-2.5 border-t border-white/10' : ''}>
                  <button
                    type="button"
                    onClick={() => setShowInviteDetails((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showInviteDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showInviteDetails
                        ? 'Hide calendar invite description'
                        : 'Show calendar invite description'}
                    </span>
                  </button>
                  {showInviteDetails && (
                    <div className="mt-2 p-3 bg-[#0C0C14] border border-white/10 rounded text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                      {cleanDescription}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Objective Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="drawer-prep-objective"
                className="text-xs font-medium text-zinc-300"
              >
                Meeting Objective / Outcome
              </label>
              <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                {objective.length}/{SCHEMA_LIMITS.NOTE_OBJECTIVE_MAX}
              </span>
            </div>
            <input
              id="drawer-prep-objective"
              type="text"
              maxLength={SCHEMA_LIMITS.NOTE_OBJECTIVE_MAX}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="What decision, update, or output do you need from this session?"
              className="w-full px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 bg-[#151524] border border-white/15 rounded-md focus:border-[#C8FF00] focus:ring-1 focus:ring-[#C8FF00]"
            />
          </div>

          {/* Markdown Editor & Live Preview */}
          <div className="border border-white/15 rounded-lg overflow-hidden bg-[#151524]">
            {/* Toolbar + Mode Switcher */}
            <div className="px-3 py-2 border-b border-white/10 bg-[#1A1A2D] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  title="Heading"
                  aria-label="Insert heading"
                  onClick={() => insertSnippet('\n## ', '\n', 'Section heading')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Bold"
                  aria-label="Insert bold text"
                  onClick={() => insertSnippet('**', '**', 'bold text')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Italic"
                  aria-label="Insert italic text"
                  onClick={() => insertSnippet('*', '*', 'emphasis')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Bullet list"
                  aria-label="Insert bullet list"
                  onClick={() => insertSnippet('\n- ', '', 'Talking point')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Task checklist"
                  aria-label="Insert task checklist"
                  onClick={() => insertSnippet('\n- [ ] ', '', 'Action item')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Blockquote"
                  aria-label="Insert quote"
                  onClick={() => insertSnippet('\n> ', '\n', 'Key context')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <Quote className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Inline code"
                  aria-label="Insert code"
                  onClick={() => insertSnippet('`', '`', 'code')}
                  className="p-1.5 text-zinc-300 hover:text-[#C8FF00] hover:bg-white/5 rounded cursor-pointer"
                >
                  <Code className="w-3.5 h-3.5" />
                </button>
                <span className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() =>
                    setMarkdownBody((prev) =>
                      prev.trim()
                        ? `${prev.trim()}\n\n${PREP_TEMPLATE}`
                        : PREP_TEMPLATE
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#00F0FF] hover:bg-[#00F0FF]/10 rounded transition-colors cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Insert Template</span>
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Markdown editor mode"
                className="inline-flex items-center p-0.5 bg-[#0D0D16] rounded border border-white/10"
              >
                {(['write', 'split', 'preview'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={editorMode === mode}
                    onClick={() => setEditorMode(mode)}
                    className={`px-2.5 py-1 text-[11px] font-medium capitalize rounded transition-colors cursor-pointer ${
                      editorMode === mode
                        ? 'bg-[#C8FF00] text-[#09090F]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Editor & Preview Panes */}
            <div
              className={`grid ${
                editorMode === 'split'
                  ? 'grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10'
                  : 'grid-cols-1'
              }`}
            >
              {(editorMode === 'write' || editorMode === 'split') && (
                <div className="flex flex-col">
                  <textarea
                    ref={textareaRef}
                    aria-label="Markdown meeting prep notes"
                    rows={13}
                    maxLength={SCHEMA_LIMITS.NOTE_BODY_MAX}
                    value={markdownBody}
                    onChange={(e) => setMarkdownBody(e.target.value)}
                    placeholder={`Write Markdown prep notes for "${eventSlot.title}"...\n\n## Agenda\n- [ ] Point 1\n- [ ] Point 2`}
                    className="w-full flex-1 min-h-[280px] p-4 font-mono text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 bg-[#0D0D16] focus:outline-none resize-y"
                  />
                </div>
              )}

              {(editorMode === 'preview' || editorMode === 'split') && (
                <div className="min-h-[280px] max-h-[420px] overflow-y-auto p-4 bg-[#12121F]">
                  {markdownBody.trim() ? (
                    <div className="markdown-prose">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {markdownBody}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 italic">
                      Markdown preview appears here. Supports headings, GFM task
                      lists (- [ ]), tables, code blocks, and quotes.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Drawer Footer */}
        <div className="px-6 py-4 bg-[#141422] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs">
            <span
              className={
                isDirty
                  ? 'text-[#FFB800] font-medium'
                  : savedNote
                    ? 'text-[#C8FF00]'
                    : 'text-zinc-500'
              }
            >
              {isSaving
                ? 'Saving to cloud...'
                : isDirty
                  ? 'Unsaved edits · Ctrl+S to save'
                  : savedNote
                    ? 'Saved to your private notes'
                    : 'Markdown supported'}
            </span>

            {savedNote && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 text-zinc-500 hover:text-[#FF2A85] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
            {confirmClear && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onDeleteNote(eventSlot.id);
                    setObjective('');
                    setMarkdownBody('');
                    setConfirmClear(false);
                  }}
                  className="text-[#FF2A85] font-semibold hover:underline cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              disabled={!hasContent}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-white/5 hover:bg-white/10 border border-white/15 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#C8FF00]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy MD</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                onRequestAppendToCalendar(eventSlot, buildCombinedMarkdown())
              }
              disabled={!hasContent}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#00F0FF] bg-[#00F0FF]/10 hover:bg-[#00F0FF]/20 border border-[#00F0FF]/30 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Append to Event</span>
            </button>

            <button
              type="button"
              onClick={() =>
                void onSaveNote({ eventSlot, objective, markdownBody })
              }
              disabled={isSaving || !isDirty}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#09090F] bg-[#C8FF00] hover:bg-[#d7ff45] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save Notes'}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
