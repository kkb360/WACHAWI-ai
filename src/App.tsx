import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import type {
  CalendarConfirmationRequest,
  CalendarEventSlot,
  ContentItem,
  DeepWorkSuggestionItem,
  FeaturedStreamConfig,
  FocusBlockItem,
  GoogleCalendarEvent,
  MarkdownMeetingNote,
  PlannerPreferences,
} from './types/calendar';
import {
  clearAccessToken,
  emailSignIn,
  emailSignUp,
  EMPTY_STAFF_PROFILE,
  getAccessToken,
  getStaffAccessProfile,
  googleSignIn,
  initAuth,
  logout,
  reloadCurrentUser,
  resetEmailPassword,
  type StaffAccessProfile,
} from './lib/googleAuth';
import {
  appendPrepNotesToEvent,
  CalendarAuthError,
  createFocusBlockEvent,
  deleteCalendarEvent,
  fetchDayEvents,
} from './lib/googleCalendarApi';
import {
  analyzeDailySchedule,
  formatDayHeading,
  formatDuration,
  formatTimeShort,
  isSameCalendarDay,
} from './lib/scheduleAnalyzer';
import { loadPreferences, savePreferences } from './lib/prepStorage';
import {
  DEFAULT_FEATURED_STREAM,
  deleteUserMeetingNote,
  fetchFeaturedStreamFresh,
  fetchHeroAdvertFresh,
  fetchPublishedContentFresh,
  hasMarkdownNoteContent,
  loadUserMeetingNotes,
  saveUserMeetingNote,
  subscribeFeaturedStream,
  subscribeHeroAdvert,
  subscribePublishedContent,
} from './lib/firestoreContent';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { ConnectCalendarScreen } from './components/ConnectCalendarScreen';
import { ScheduleTimeline } from './components/ScheduleTimeline';
import { FocusSuggestionsPanel } from './components/FocusSuggestionsPanel';
import { MeetingPrepDrawer } from './components/MeetingPrepDrawer';
import { CultureHub } from './components/CultureHub';
import { CommunityHub } from './components/CommunityHub';
import { WachawiStreamStage } from './components/WachawiStreamStage';
import { WachawiSplashPage } from './components/WachawiSplashPage';
import { UbuntuAdminStudio } from './components/UbuntuAdminStudio';
import { ConfirmCalendarActionModal } from './components/ConfirmCalendarActionModal';

const WORK_HOURS = Array.from({ length: 18 }, (_, i) => i + 5); // 05:00 to 22:00

function formatHourOption(hour: number): string {
  const d = new Date(2026, 0, 1, hour, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function toIsoDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  // Split App Mode: 'audience' (WACHAWI Neon SA Youth) vs 'admin' (Hidden Ubuntu Linux Studio)
  const [appMode, setAppMode] = useState<'audience' | 'admin'>('audience');
  const [showSplash, setShowSplash] = useState(true);

  // Auth state
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [staffProfile, setStaffProfile] =
    useState<StaffAccessProfile>(EMPTY_STAFF_PROFILE);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(false);
  const isAdmin = staffProfile.isStaff;

  // Calendar & planner state
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [preferences, setPreferences] = useState<PlannerPreferences>(() =>
    loadPreferences()
  );
  const [events, setEvents] = useState<GoogleCalendarEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);

  // Audience navigation — opens directly onto the WACHAWI Streaming Platform
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('stream');
  const [timelineFilter, setTimelineFilter] = useState<
    'all' | 'meetings' | 'gaps' | 'focus'
  >('all');
  const [drawerEventSlot, setDrawerEventSlot] =
    useState<CalendarEventSlot | null>(null);
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<
    string | null
  >(null);

  // Cloud-backed Markdown meeting prep notes keyed by Google Calendar eventId
  const [notesByEventId, setNotesByEventId] = useState<
    Record<string, MarkdownMeetingNote>
  >({});
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Live Firestore Audience Culture Hub items (Tabloids, Music, Videos)
  const [firestoreDrops, setFirestoreDrops] = useState<ContentItem[]>([]);
  const [isLoadingCulture, setIsLoadingCulture] = useState(true);
  const [featuredStream, setFeaturedStream] = useState<FeaturedStreamConfig>(
    DEFAULT_FEATURED_STREAM
  );
  const [heroAdvert, setHeroAdvert] = useState<FeaturedStreamConfig | null>(null);

  // Logo-triggered page & content refresh state
  const [pageRefreshKey, setPageRefreshKey] = useState(0);
  const [isRefreshingApp, setIsRefreshingApp] = useState(false);

  // Explicit confirmation modal for Google Calendar writes
  const [pendingAction, setPendingAction] =
    useState<CalendarConfirmationRequest | null>(null);
  const [isMutatingCalendar, setIsMutatingCalendar] = useState(false);

  // Transient toast feedback
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, accessToken) => {
        setUser(authedUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setSessionExpired(false);
        setShowSplash(false);
        setIsAuthReady(true);
      },
      (existingUser) => {
        setUser(existingUser);
        setToken(null);
        setNeedsAuth(true);
        if (existingUser) {
          setShowSplash(false);
        }
        setIsAuthReady(true);
      }
    );
    return () => unsubscribe();
  }, []);

  // Verify Admin & Developer role profile whenever user changes
  const refreshStaffProfile = useCallback(async (targetUser: User | null) => {
    if (!targetUser) {
      setStaffProfile(EMPTY_STAFF_PROFILE);
      setIsCheckingAdmin(false);
      return;
    }
    setIsCheckingAdmin(true);
    try {
      const profile = await getStaffAccessProfile(targetUser);
      setStaffProfile(profile);
    } finally {
      setIsCheckingAdmin(false);
    }
  }, []);

  useEffect(() => {
    void refreshStaffProfile(user);
  }, [user, refreshStaffProfile]);

  const handleRefreshStaffAccess = useCallback(async () => {
    const reloaded = await reloadCurrentUser();
    setUser(reloaded);
    await refreshStaffProfile(reloaded);
  }, [refreshStaffProfile]);

  // Subscribe to published Audience Culture Hub drops (Tabloids, Music, Videos)
  useEffect(() => {
    const unsub = subscribePublishedContent(
      (items) => {
        setFirestoreDrops(items);
        setIsLoadingCulture(false);
      },
      () => {
        setIsLoadingCulture(false);
      }
    );
    return unsub;
  }, []);

  // Subscribe to backend-managed Featured Quickstart Stream clip
  useEffect(() => {
    const unsub = subscribeFeaturedStream(
      (config) => {
        setFeaturedStream(config);
      },
      () => {
        setFeaturedStream(DEFAULT_FEATURED_STREAM);
      }
    );
    return unsub;
  }, []);

  // Subscribe to backend-managed "What's Hot Now" hero advert video
  useEffect(() => {
    const unsub = subscribeHeroAdvert(
      (config) => setHeroAdvert(config),
      () => setHeroAdvert(null)
    );
    return unsub;
  }, []);

  // Strictly serve real Admin/Developer uploads from Firestore (no fake starter data)
  const audienceCultureItems: ContentItem[] = firestoreDrops;

  // Load user's private Markdown meeting prep notes from Firestore once signed in
  useEffect(() => {
    let active = true;
    const uid = user?.uid;
    if (!uid) {
      setNotesByEventId({});
      return;
    }
    void loadUserMeetingNotes(uid)
      .then((map) => {
        if (active) setNotesByEventId(map);
      })
      .catch((err) => {
        console.error('Could not load cloud meeting notes:', err);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Fetch Google Calendar events for selectedDate
  const loadEvents = useCallback(
    async (targetDate: Date, activeToken?: string | null) => {
      const accessToken = activeToken ?? token ?? getAccessToken();
      if (!accessToken) {
        setNeedsAuth(true);
        return;
      }

      setIsLoadingEvents(true);
      setCalendarError(null);
      try {
        const items = await fetchDayEvents(targetDate, accessToken);
        setEvents(items);
      } catch (err) {
        if (err instanceof CalendarAuthError) {
          clearAccessToken();
          setToken(null);
          setNeedsAuth(true);
          setSessionExpired(true);
          setAuthError(err.message);
        } else {
          setCalendarError(
            err instanceof Error
              ? err.message
              : 'Unable to load Google Calendar events.'
          );
        }
      } finally {
        setIsLoadingEvents(false);
      }
    },
    [token]
  );

  // Logo press handler inside the app: refreshes page UI state + reloads fresh live content
  const handleLogoRefresh = useCallback(async () => {
    if (isRefreshingApp) return;
    setIsRefreshingApp(true);
    setIsLoadingCulture(true);
    setDrawerEventSlot(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const tasks: Promise<unknown>[] = [
        fetchPublishedContentFresh().then((items) => {
          setFirestoreDrops(items);
        }),
        fetchFeaturedStreamFresh().then((config) => {
          setFeaturedStream(config);
        }),
        fetchHeroAdvertFresh().then((config) => {
          setHeroAdvert(config);
        }),
      ];

      if (user?.uid) {
        tasks.push(
          loadUserMeetingNotes(user.uid).then((map) => {
            setNotesByEventId(map);
          })
        );
      }

      const activeToken = token ?? getAccessToken();
      if (activeToken && !needsAuth) {
        tasks.push(loadEvents(selectedDate, activeToken));
      }

      await Promise.allSettled(tasks);
      setPageRefreshKey((prev) => prev + 1);
      showToast('WACHAWI refreshed — latest content loaded.');
    } catch {
      showToast('Unable to refresh content right now.', 'error');
    } finally {
      setIsLoadingCulture(false);
      setIsRefreshingApp(false);
    }
  }, [
    isRefreshingApp,
    user?.uid,
    token,
    needsAuth,
    selectedDate,
    loadEvents,
    showToast,
  ]);

  const handleSplashLogoRefresh = useCallback(() => {
    window.location.reload();
  }, []);

  useEffect(() => {
    if (!needsAuth && token) {
      void loadEvents(selectedDate, token);
    }
  }, [needsAuth, token, selectedDate, loadEvents]);

  const analysis = useMemo(() => {
    if (needsAuth) return null;
    return analyzeDailySchedule(selectedDate, events, preferences);
  }, [needsAuth, selectedDate, events, preferences]);

  useEffect(() => {
    if (!analysis) return;
    if (
      selectedSuggestionId &&
      !analysis.deepWorkSuggestions.some((s) => s.id === selectedSuggestionId)
    ) {
      setSelectedSuggestionId(analysis.deepWorkSuggestions[0]?.id ?? null);
    } else if (
      !selectedSuggestionId &&
      analysis.deepWorkSuggestions.length > 0
    ) {
      setSelectedSuggestionId(analysis.deepWorkSuggestions[0].id);
    }
  }, [analysis, selectedSuggestionId]);

  const selectedSuggestion: DeepWorkSuggestionItem | null = useMemo(() => {
    if (!analysis || !selectedSuggestionId) return null;
    return (
      analysis.deepWorkSuggestions.find((s) => s.id === selectedSuggestionId) ??
      null
    );
  }, [analysis, selectedSuggestionId]);

  const preppedMeetingCount = useMemo(() => {
    if (!analysis) return 0;
    return analysis.meetings.filter(
      (m) => !m.isSelfDeclined && hasMarkdownNoteContent(notesByEventId[m.id])
    ).length;
  }, [analysis, notesByEventId]);

  // Auth handlers
  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      setSessionExpired(false);
      setShowSplash(false);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed. Please try again.';
      setAuthError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthError(null);
    const authedUser = await emailSignIn(email, password);
    setUser(authedUser);
    setShowSplash(false);
    showToast(`Welcome back to WACHAWI, ${authedUser.displayName || authedUser.email}.`);
  };

  const handleEmailSignUp = async (
    email: string,
    password: string,
    displayName: string
  ) => {
    setAuthError(null);
    const authedUser = await emailSignUp(email, password, displayName);
    setUser(authedUser);
    setShowSplash(false);
    showToast(`Welcome to WACHAWI, ${displayName || authedUser.email}!`);
  };

  const handleForgotPassword = async (email: string) => {
    setAuthError(null);
    await resetEmailPassword(email);
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setEvents([]);
    setDrawerEventSlot(null);
    setNeedsAuth(true);
    setSessionExpired(false);
    setAuthError(null);
    setShowSplash(true);
  };

  // Date & preference handlers
  const shiftDate = (deltaDays: number) => {
    setSelectedDate(
      (prev) =>
        new Date(
          prev.getFullYear(),
          prev.getMonth(),
          prev.getDate() + deltaDays
        )
    );
  };

  const updatePreferences = (partial: Partial<PlannerPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...partial };
      if (next.workEndHour <= next.workStartHour) {
        next.workEndHour = Math.min(23, next.workStartHour + 1);
      }
      savePreferences(next);
      return next;
    });
  };

  // Markdown Meeting Prep Drawer save/delete handlers (Firestore)
  const handleSaveDrawerNote = async (params: {
    eventSlot: CalendarEventSlot;
    objective: string;
    markdownBody: string;
  }) => {
    if (!user?.uid) {
      showToast('Please sign in to save Markdown notes.', 'error');
      return;
    }
    setIsSavingNote(true);
    try {
      const existingNote = notesByEventId[params.eventSlot.id];
      const saved = await saveUserMeetingNote(user.uid, {
        eventId: params.eventSlot.id,
        eventTitle: params.eventSlot.title,
        eventDate: toIsoDateKey(params.eventSlot.start),
        objective: params.objective,
        markdownBody: params.markdownBody,
        existsInCloud: Boolean(existingNote),
      });
      setNotesByEventId((prev) => ({
        ...prev,
        [saved.eventId]: saved,
      }));
      showToast(`Saved Markdown notes for "${params.eventSlot.title}".`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save meeting notes.',
        'error'
      );
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteDrawerNote = async (eventId: string) => {
    if (!user?.uid) return;
    try {
      await deleteUserMeetingNote(user.uid, eventId);
      setNotesByEventId((prev) => {
        const next = { ...prev };
        delete next[eventId];
        return next;
      });
      showToast('Deleted meeting prep notes.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete notes.',
        'error'
      );
    }
  };

  // Calendar mutation request handlers (always open explicit confirmation modal)
  const handleRequestBookFocusBlock = (params: {
    title: string;
    start: Date;
    end: Date;
    description: string;
  }) => {
    setPendingAction({
      type: 'create_focus_block',
      ...params,
    });
  };

  const handleRequestDeleteFocusBlock = (block: FocusBlockItem) => {
    setPendingAction({
      type: 'delete_event',
      eventId: block.id,
      title: block.title,
      start: block.start,
      end: block.end,
    });
  };

  const handleRequestAppendPrepNotes = (
    eventSlot: CalendarEventSlot,
    formattedNotes: string
  ) => {
    const externalAttendees = (eventSlot.event.attendees ?? []).filter(
      (a) => !a.self
    );
    setPendingAction({
      type: 'append_prep_notes',
      eventId: eventSlot.id,
      title: eventSlot.title,
      existingDescription: eventSlot.event.description,
      formattedNotes,
      hasExternalAttendees: externalAttendees.length > 0,
      attendeeCount: eventSlot.event.attendees?.length ?? 0,
    });
  };

  const handleConfirmCalendarAction = async () => {
    if (!pendingAction) return;
    const accessToken = token ?? getAccessToken();
    if (!accessToken) {
      setPendingAction(null);
      setNeedsAuth(true);
      setSessionExpired(true);
      return;
    }

    setIsMutatingCalendar(true);
    try {
      if (pendingAction.type === 'create_focus_block') {
        await createFocusBlockEvent(
          {
            title: pendingAction.title,
            start: pendingAction.start,
            end: pendingAction.end,
            description: pendingAction.description,
          },
          accessToken
        );
        showToast(
          `Scheduled "${pendingAction.title}" (${formatTimeShort(pendingAction.start)} – ${formatTimeShort(pendingAction.end)}).`
        );
      } else if (pendingAction.type === 'delete_event') {
        await deleteCalendarEvent(pendingAction.eventId, accessToken);
        if (drawerEventSlot?.id === pendingAction.eventId) {
          setDrawerEventSlot(null);
        }
        showToast(`Removed "${pendingAction.title}" from Google Calendar.`);
      } else if (pendingAction.type === 'append_prep_notes') {
        await appendPrepNotesToEvent(
          pendingAction.eventId,
          pendingAction.existingDescription,
          pendingAction.formattedNotes,
          accessToken
        );
        showToast(`Appended Markdown notes to "${pendingAction.title}".`);
      }

      setPendingAction(null);
      await loadEvents(selectedDate, accessToken);
    } catch (err) {
      if (err instanceof CalendarAuthError) {
        clearAccessToken();
        setToken(null);
        setPendingAction(null);
        setNeedsAuth(true);
        setSessionExpired(true);
        setAuthError(err.message);
      } else {
        showToast(
          err instanceof Error
            ? err.message
            : 'Unable to update Google Calendar.',
          'error'
        );
        setPendingAction(null);
      }
    } finally {
      setIsMutatingCalendar(false);
    }
  };

  // Hidden Admin & Developer Page (Authentic Ubuntu Linux Desktop & Terminal Studio)
  if (appMode === 'admin') {
    return (
      <UbuntuAdminStudio
        user={user}
        staffProfile={staffProfile}
        isAdmin={isAdmin}
        isCheckingAdmin={isCheckingAdmin}
        isSigningIn={isSigningIn}
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onForgotPassword={handleForgotPassword}
        onRefreshAccess={handleRefreshStaffAccess}
        onExitToAudience={() => setAppMode('audience')}
      />
    );
  }

  // Initial WACHAWI Sign In / Sign Up Splash Page
  if (showSplash && isAuthReady) {
    return (
      <WachawiSplashPage
        onGoogleSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onForgotPassword={handleForgotPassword}
        onEnterApp={(tab) => {
          setActiveTab(tab);
          setShowSplash(false);
        }}
        onLogoRefresh={handleSplashLogoRefresh}
        onOpenAdminConsole={() => setAppMode('admin')}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  const isToday = isSameCalendarDay(selectedDate, new Date());
  const showCalendarAuthGate =
    needsAuth && (activeTab === 'plan' || activeTab === 'focus');

  return (
    <div className="min-h-screen bg-[#09090F] text-zinc-100 flex flex-col">
      <TopBar
        isSignedIn={Boolean(user)}
        hasCalendarToken={!needsAuth && Boolean(token)}
        userEmail={user?.email}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogoRefresh={() => void handleLogoRefresh()}
        onOpenSplash={() => setShowSplash(true)}
        onConnectCalendar={handleSignIn}
        onSignOut={handleSignOut}
        onRefresh={() => void loadEvents(selectedDate)}
        isSigningIn={isSigningIn}
        isSyncing={isLoadingEvents}
        isRefreshingApp={isRefreshingApp}
      />

      {!isAuthReady ? (
        <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-20 flex justify-center flex-1">
          <p className="text-sm text-zinc-400">Loading WACHAWI...</p>
        </main>
      ) : activeTab === 'stream' ? (
        <main
          key={`stream-${pageRefreshKey}`}
          className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1"
        >
          <WachawiStreamStage
            featuredStream={featuredStream}
            heroAdvert={heroAdvert}
            allItems={audienceCultureItems}
            isLoadingContent={isLoadingCulture}
            isAdmin={isAdmin}
            onOpenAdminConsole={() => setAppMode('admin')}
            onNavigateToCulture={() => setActiveTab('culture')}
            onNavigateToPlanner={() => setActiveTab('plan')}
          />
        </main>
      ) : activeTab === 'culture' ? (
        <main
          key={`culture-${pageRefreshKey}`}
          className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1"
        >
          <CultureHub
            items={audienceCultureItems}
            isLoading={isLoadingCulture}
          />
        </main>
      ) : activeTab === 'community' ? (
        <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
          <CommunityHub
            user={user}
            isStaff={isAdmin}
            onOpenSplash={() => setShowSplash(true)}
            onRefreshAccess={handleRefreshStaffAccess}
            onToast={showToast}
          />
        </main>
      ) : showCalendarAuthGate ? (
        <ConnectCalendarScreen
          key={`gate-${pageRefreshKey}`}
          onSignIn={handleSignIn}
          onOpenAdminConsole={() => setAppMode('admin')}
          onBrowseCulture={() => setActiveTab('culture')}
          isSigningIn={isSigningIn}
          errorMessage={authError}
          sessionExpired={sessionExpired}
          cultureCount={audienceCultureItems.length}
        />
      ) : (
        <main
          key={`planner-${pageRefreshKey}`}
          className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 flex-1"
        >
          {/* Workspace Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center bg-[#12121E] border border-white/10 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => shiftDate(-1)}
                  aria-label="Previous day"
                  className="p-2 text-zinc-400 hover:text-white hover:bg-white/5 border-r border-white/10 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="px-3.5 py-1.5 font-display text-sm font-bold text-white whitespace-nowrap">
                  {formatDayHeading(selectedDate)}
                </div>
                <button
                  type="button"
                  onClick={() => shiftDate(1)}
                  aria-label="Next day"
                  className="p-2 text-zinc-400 hover:text-white hover:bg-white/5 border-l border-white/10 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {!isToday && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(new Date())}
                  className="px-3 py-2 text-xs font-semibold text-[#C8FF00] bg-[#12121E] border border-[#C8FF00]/30 hover:bg-[#C8FF00]/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Jump to Today
                </button>
              )}
            </div>

            {/* Working Hours & Focus Threshold Controls */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-400">
              <div className="inline-flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#00F0FF] shrink-0" />
                <label htmlFor="work-start-select" className="text-zinc-400">
                  Hours
                </label>
                <select
                  id="work-start-select"
                  value={preferences.workStartHour}
                  onChange={(e) =>
                    updatePreferences({ workStartHour: Number(e.target.value) })
                  }
                  className="px-2 py-1.5 bg-[#12121E] border border-white/15 rounded-md text-xs font-mono tabular-nums text-white cursor-pointer"
                >
                  {WORK_HOURS.filter((h) => h <= 14).map((h) => (
                    <option key={h} value={h}>
                      {formatHourOption(h)}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">–</span>
                <select
                  aria-label="Work end hour"
                  value={preferences.workEndHour}
                  onChange={(e) =>
                    updatePreferences({ workEndHour: Number(e.target.value) })
                  }
                  className="px-2 py-1.5 bg-[#12121E] border border-white/15 rounded-md text-xs font-mono tabular-nums text-white cursor-pointer"
                >
                  {WORK_HOURS.filter((h) => h > preferences.workStartHour).map(
                    (h) => (
                      <option key={h} value={h}>
                        {formatHourOption(h)}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="inline-flex items-center gap-2">
                <label htmlFor="min-focus-select" className="text-zinc-400">
                  Min Deep Work
                </label>
                <select
                  id="min-focus-select"
                  value={preferences.minFocusMinutes}
                  onChange={(e) =>
                    updatePreferences({
                      minFocusMinutes: Number(e.target.value) as 45 | 60 | 90,
                    })
                  }
                  className="px-2 py-1.5 bg-[#12121E] border border-white/15 rounded-md text-xs font-mono tabular-nums text-white cursor-pointer"
                >
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                </select>
              </div>
            </div>
          </div>

          {/* Calendar Error Banner */}
          {calendarError && (
            <div
              role="alert"
              className="p-4 bg-[#FF2A85]/15 border border-[#FF2A85]/40 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-pink-100"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#FF2A85] mt-0.5 shrink-0" />
                <span>{calendarError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadEvents(selectedDate)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF2A85] hover:bg-[#ff4a97] rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Retry Sync
              </button>
            </div>
          )}

          {/* 4-Column Tabular Daily Metrics Strip */}
          {analysis && (
            <section
              aria-label="Daily schedule summary"
              className="bg-[#12121E] border border-white/10 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-white/10"
            >
              <div className="px-5 py-4">
                <div className="text-xs font-medium text-zinc-400">
                  Meetings Scheduled
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#FF2A85]">
                    {formatDuration(analysis.metrics.meetingMinutes)}
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {analysis.metrics.meetingCount}{' '}
                    {analysis.metrics.meetingCount === 1
                      ? 'meeting'
                      : 'meetings'}
                  </span>
                </div>
                {analysis.metrics.backToBackTransitions > 0 && (
                  <p className="mt-1 text-xs text-[#FFB800] tabular-nums">
                    {analysis.metrics.backToBackTransitions} back-to-back{' '}
                    {analysis.metrics.backToBackTransitions === 1
                      ? 'transition'
                      : 'transitions'}
                  </p>
                )}
              </div>

              <div className="px-5 py-4">
                <div className="text-xs font-medium text-zinc-400">
                  Fragmented Gaps
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span
                    className={`font-mono tabular-nums text-2xl font-semibold ${
                      analysis.metrics.fragmentedGapCount > 0
                        ? 'text-[#FFB800]'
                        : 'text-white'
                    }`}
                  >
                    {formatDuration(analysis.metrics.fragmentedMinutes)}
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {analysis.metrics.fragmentedGapCount}{' '}
                    {analysis.metrics.fragmentedGapCount === 1
                      ? 'sliver'
                      : 'slivers'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                  Gaps under {preferences.minFocusMinutes}m
                </p>
              </div>

              <div className="px-5 py-4">
                <div className="text-xs font-medium text-zinc-400">
                  Deep-Work Capacity
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#C8FF00]">
                    {formatDuration(
                      analysis.metrics.availableDeepWorkMinutes +
                        analysis.metrics.protectedFocusMinutes
                    )}
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {analysis.metrics.availableDeepWorkCount} open
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                  {analysis.metrics.protectedFocusMinutes > 0
                    ? `${formatDuration(analysis.metrics.protectedFocusMinutes)} already protected`
                    : 'Ready to book on calendar'}
                </p>
              </div>

              <div className="px-5 py-4">
                <div className="text-xs font-medium text-zinc-400">
                  Markdown Prep Readiness
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#00F0FF]">
                    {preppedMeetingCount} / {analysis.metrics.meetingCount}
                  </span>
                  <span className="text-xs text-zinc-400">prepped</span>
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  Click any event to open notes drawer
                </p>
              </div>
            </section>
          )}

          {/* Active Planner View */}
          {activeTab === 'plan' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <ScheduleTimeline
                  analysis={analysis}
                  isLoading={isLoadingEvents}
                  activeDrawerEventId={drawerEventSlot?.id ?? null}
                  selectedSuggestionId={selectedSuggestionId}
                  notesByEventId={notesByEventId}
                  filterMode={timelineFilter}
                  onFilterModeChange={setTimelineFilter}
                  onOpenEventDrawer={(slot) => setDrawerEventSlot(slot)}
                  onSelectSuggestion={(s) => setSelectedSuggestionId(s.id)}
                  onRequestDeleteFocusBlock={handleRequestDeleteFocusBlock}
                />
              </div>

              <div className="lg:col-span-5">
                <FocusSuggestionsPanel
                  analysis={analysis}
                  selectedSuggestion={selectedSuggestion}
                  onSelectSuggestion={(s) => setSelectedSuggestionId(s.id)}
                  onRequestBookBlock={handleRequestBookFocusBlock}
                  onRequestDeleteFocusBlock={handleRequestDeleteFocusBlock}
                />
              </div>
            </div>
          )}

          {activeTab === 'focus' && (
            <FocusSuggestionsPanel
              analysis={analysis}
              selectedSuggestion={selectedSuggestion}
              onSelectSuggestion={(s) => setSelectedSuggestionId(s.id)}
              onRequestBookBlock={handleRequestBookFocusBlock}
              onRequestDeleteFocusBlock={handleRequestDeleteFocusBlock}
              fullWidth
            />
          )}
        </main>
      )}

      {/* Quiet Audience Footer (when ConnectCalendarScreen footer isn't already rendered) */}
      {!showCalendarAuthGate && (
        <footer className="border-t border-white/10 bg-[#07070C] mt-auto">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4 text-xs text-zinc-500">
            <span>WACHAWI · South African Youth Streaming, Culture &amp; Focus</span>
            <button
              type="button"
              onClick={() => setAppMode('admin')}
              title="Ubuntu Admin Console"
              aria-label="Open hidden Ubuntu admin console"
              className="w-6 h-6 rounded-sm bg-[#6B21A8]/35 hover:bg-[#9333EA] border border-[#9333EA]/45 hover:border-[#C084FC] text-[#C084FC]/70 hover:text-white flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7]"
            >
              <Terminal className="w-3 h-3" />
            </button>
          </div>
        </footer>
      )}

      {/* Slide-Over Markdown Meeting Preparation Notes Drawer */}
      <MeetingPrepDrawer
        eventSlot={drawerEventSlot}
        savedNote={
          drawerEventSlot ? notesByEventId[drawerEventSlot.id] : undefined
        }
        isSaving={isSavingNote}
        onClose={() => setDrawerEventSlot(null)}
        onSaveNote={handleSaveDrawerNote}
        onDeleteNote={handleDeleteDrawerNote}
        onRequestAppendToCalendar={handleRequestAppendPrepNotes}
      />

      {/* Explicit Confirmation Modal for all Google Calendar writes */}
      <ConfirmCalendarActionModal
        request={pendingAction}
        isSubmitting={isMutatingCalendar}
        onConfirm={() => void handleConfirmCalendarAction()}
        onCancel={() => {
          if (!isMutatingCalendar) setPendingAction(null);
        }}
      />

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-md border shadow-xl flex items-center gap-3 text-xs font-medium ${
            toast.tone === 'error'
              ? 'bg-[#2A0E1B] border-[#FF2A85]/50 text-pink-100'
              : 'bg-[#161B0D] border-[#C8FF00]/50 text-[#E8FF99]'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
