import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  FileText,
  Music,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ConnectCalendarScreenProps {
  onSignIn: () => void;
  onOpenAdminConsole: () => void;
  onBrowseCulture: () => void;
  isSigningIn: boolean;
  errorMessage?: string | null;
  sessionExpired?: boolean;
  cultureCount: number;
}

export const ConnectCalendarScreen: React.FC<ConnectCalendarScreenProps> = ({
  onSignIn,
  onOpenAdminConsole,
  onBrowseCulture,
  isSigningIn,
  errorMessage,
  sessionExpired,
  cultureCount,
}) => {
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');

  return (
    <div className="flex-1 flex flex-col justify-between">
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Left: Sign In / Sign Up Panel */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#C8FF00] tracking-wide mb-3">
              Mzansi Focus Planner · Calendar + Culture Hub
            </p>
            <h1
              className="font-display text-3xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight text-white leading-[1.1] max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Lock in your deep work. Stay plugged into the culture.
            </h1>
            <p className="mt-4 text-base text-zinc-300 leading-relaxed max-w-xl">
              Connect Google Calendar to spot fragmented gaps, book buffered
              focus blocks, and open a Markdown prep notes drawer on any event —
              paired with fresh South African tabloids, music, and videos.
            </p>

            {/* Sign In / Sign Up Card */}
            <div className="mt-7 bg-[#12121E] border border-white/10 rounded-lg p-6 max-w-xl space-y-5">
              <div
                role="tablist"
                aria-label="Account mode"
                className="inline-flex items-center p-1 bg-[#09090F] border border-white/10 rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'signin'}
                  onClick={() => setAuthTab('signin')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    authTab === 'signin'
                      ? 'bg-[#C8FF00] text-[#09090F]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'signup'}
                  onClick={() => setAuthTab('signup')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    authTab === 'signup'
                      ? 'bg-[#FF2A85] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {authTab === 'signin'
                    ? 'Welcome back — connect Google Calendar'
                    : 'Create your Cadence account with Google'}
                </h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {authTab === 'signin'
                    ? 'Resume today’s timeline, synced Markdown prep notes, and focus blocks.'
                    : 'One tap with Google sets up your private cloud Markdown notes and syncs your primary calendar.'}
                </p>
              </div>

              {sessionExpired && !errorMessage && (
                <div
                  role="status"
                  className="p-3.5 bg-[#FFB800]/10 border border-[#FFB800]/30 rounded-md text-xs text-[#FFD76A]"
                >
                  Your Google Calendar session expired. Sign in again to reload
                  today&apos;s schedule.
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3.5 bg-[#FF2A85]/15 border border-[#FF2A85]/40 rounded-md text-xs text-pink-200"
                >
                  {errorMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  label={
                    isSigningIn
                      ? 'Connecting Google...'
                      : authTab === 'signin'
                        ? 'Sign in with Google'
                        : 'Sign up with Google'
                  }
                />
                <button
                  type="button"
                  onClick={onBrowseCulture}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#00F0FF] bg-[#00F0FF]/10 hover:bg-[#00F0FF]/20 border border-[#00F0FF]/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Explore Tabloids, Music &amp; Videos ({cultureCount})</span>
                </button>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-start gap-2.5 text-xs text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                <span>
                  Every Google Calendar creation or edit asks for your explicit
                  confirmation first. Your Markdown prep notes stay private to
                  your account.
                </span>
              </div>
            </div>
          </div>

          {/* Right: Vibrant South African Youth Visual & Feature Breakdown */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="bg-[#12121E] border border-white/10 rounded-lg overflow-hidden flex-1 flex flex-col">
              <div className="relative h-64 sm:h-72 overflow-hidden bg-[#181828]">
                <img
                  src="/src/assets/images/sa_culture_banner_1797000280404.jpg"
                  alt="Johannesburg twilight rooftop creative gathering"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#12121E] via-[#12121E]/35 to-transparent" />
                <div className="absolute bottom-5 left-6 right-6">
                  <div className="text-xs font-semibold text-[#00F0FF]">
                    Johannesburg · Cape Town · Pretoria · Durban
                  </div>
                  <p className="font-display text-xl font-bold text-white mt-1">
                    Daytime deep work meets Mzansi youth culture.
                  </p>
                </div>
              </div>

              <div className="p-6 divide-y divide-white/10 flex-1 flex flex-col justify-between">
                <div className="pb-4 flex items-start gap-3.5">
                  <Clock className="w-4 h-4 text-[#FFB800] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Fragmented Gap Detection
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Instantly flags tight 15–45 min slivers between calls and
                      turns them into intentional meeting prep windows.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <FileText className="w-4 h-4 text-[#FF2A85] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Click-Any-Event Markdown Prep Drawer
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Click any event on your calendar to slide open a
                      split-pane Markdown editor synced privately to your
                      account.
                    </p>
                  </div>
                </div>

                <div className="pt-4 flex items-start gap-3.5">
                  <Calendar className="w-4 h-4 text-[#C8FF00] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Suggested Deep-Work Blocks &amp; Culture Drops
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Book buffered deep-work blocks to Google Calendar and
                      unwind with live Tabloids, Amapiano mixes, and studio
                      videos.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Sign-in / Sign-up Footer with Small Hidden Purple Admin Access Button */}
      <footer className="border-t border-white/10 bg-[#07070C]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4 text-xs text-zinc-500">
          <span>Cadence · Daily Focus &amp; Mzansi Culture</span>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBrowseCulture}
              className="hover:text-zinc-300 transition-colors cursor-pointer"
            >
              Tabloids &amp; Media
            </button>

            {/* Small hidden purple access button for Ubuntu Linux Admin Console */}
            <button
              type="button"
              onClick={onOpenAdminConsole}
              title="Ubuntu Admin Console"
              aria-label="Open hidden Ubuntu admin console"
              className="w-6 h-6 rounded-sm bg-[#6B21A8]/35 hover:bg-[#9333EA] border border-[#9333EA]/45 hover:border-[#C084FC] text-[#C084FC]/70 hover:text-white flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7]"
            >
              <Terminal className="w-3 h-3" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
