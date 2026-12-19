import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  type AdminRole,
  BOOTSTRAP_ADMIN_EMAIL,
  createOrUpdateUserPassword,
  FIREBASE_AUTH_PROVIDERS_URL,
  formatStaffRoleLabel,
  generateStrongPassword,
  type StaffAccessProfile,
} from '../lib/googleAuth';
import {
  grantStaffMember,
  revokeStaffMember,
  type StaffMemberRecord,
  subscribeStaffDirectory,
  updateStaffMemberRole,
} from '../lib/firestoreContent';

interface AdminSecurityPanelProps {
  user: User;
  staffProfile: StaffAccessProfile;
  onRefreshAccess: () => Promise<void>;
  onLog: (line: string) => void;
}

export const AdminSecurityPanel: React.FC<AdminSecurityPanelProps> = ({
  user,
  staffProfile,
  onRefreshAccess,
  onLog,
}) => {
  // Password creation / update state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
    showConsoleHint?: boolean;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'uid' | 'password' | null>(null);

  // Staff directory state (/admins)
  const [staffRecords, setStaffRecords] = useState<StaffMemberRecord[]>([]);
  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('developer');
  const [isSavingStaff, setIsSavingStaff] = useState(false);
  const [staffMessage, setStaffMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!staffProfile.isAdmin) return;
    const unsub = subscribeStaffDirectory(
      (members) => setStaffRecords(members),
      (err) => onLog(`[ERR] /admins roster sync failed: ${err.message}`)
    );
    return unsub;
  }, [staffProfile.isAdmin, onLog]);

  const copyToClipboard = async (value: string, key: 'uid' | 'password') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard API may be blocked in restricted iframes
    }
  };

  const handleGeneratePassword = () => {
    const generated = generateStrongPassword(16);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setPasswordMessage(null);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword.length < 8) {
      setPasswordMessage({
        tone: 'error',
        text: 'Password must be at least 8 characters long.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({
        tone: 'error',
        text: 'Passwords do not match. Confirm the exact password before saving.',
      });
      return;
    }

    setIsSavingPassword(true);
    try {
      const outcome = await createOrUpdateUserPassword(newPassword);
      await onRefreshAccess();
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      const summary =
        outcome === 'linked'
          ? `Password created and linked to ${user.email}. You can now sign in with email + password or Google.`
          : `Password updated for ${user.email}.`;
      setPasswordMessage({ tone: 'success', text: summary });
      onLog(
        `[OK] Firebase Auth password ${outcome} for ${user.email} (${staffProfile.roleLabel})`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save password.';
      const needsProviderEnable = msg
        .toLowerCase()
        .includes('not yet enabled');
      setPasswordMessage({
        tone: 'error',
        text: msg,
        showConsoleHint: needsProviderEnable,
      });
      onLog(`[ERR] Password setup failed: ${msg}`);
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffMessage(null);
    setIsSavingStaff(true);
    try {
      await grantStaffMember({
        uid: newUid,
        email: newEmail,
        role: newRole,
        grantedByUid: user.uid,
      });
      onLog(
        `[OK] PUT /admins/${newUid.trim()} (${newEmail.trim()} → ${newRole})`
      );
      setStaffMessage({
        tone: 'success',
        text: `Granted ${formatStaffRoleLabel(newRole)} role to ${newEmail.trim()}.`,
      });
      setNewUid('');
      setNewEmail('');
      setNewRole('developer');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to add staff member.';
      setStaffMessage({ tone: 'error', text: msg });
      onLog(`[ERR] Staff role grant failed: ${msg}`);
    } finally {
      setIsSavingStaff(false);
    }
  };

  const handleRoleChange = async (uid: string, role: AdminRole) => {
    setStaffMessage(null);
    try {
      await updateStaffMemberRole(uid, role);
      onLog(`[OK] PATCH /admins/${uid} role=${role}`);
      setStaffMessage({
        tone: 'success',
        text: `Updated role to ${formatStaffRoleLabel(role)}.`,
      });
    } catch (err) {
      setStaffMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to update role.',
      });
    }
  };

  const handleRevokeStaff = async (uid: string, email: string) => {
    setStaffMessage(null);
    try {
      await revokeStaffMember(uid);
      onLog(`[OK] DELETE /admins/${uid} (${email})`);
      setStaffMessage({
        tone: 'success',
        text: `Revoked staff access for ${email}.`,
      });
    } catch (err) {
      setStaffMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to revoke role.',
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-black/50">
      {/* Left: Account Role Status + Create / Update Password */}
      <section className="lg:col-span-6 p-5 sm:p-6 bg-[#1E1E1E] space-y-5">
        {/* Identity Summary Card */}
        <div className="p-4 rounded-lg bg-[#262626] border border-white/10 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#AEA79F]">
                Active Operator Identity
              </div>
              <div className="text-sm font-bold text-white truncate mt-0.5">
                {user.email}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {staffProfile.isAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-[#E95420]/20 border border-[#E95420]/50 text-[#FF9B7A]">
                  <ShieldCheck className="w-3 h-3" />
                  Admin
                </span>
              )}
              {staffProfile.isDeveloper && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-[#77216F]/45 border border-[#C084FC]/45 text-[#E9D5FF]">
                  <Code2 className="w-3 h-3" />
                  Developer
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div className="flex items-center justify-between gap-2 bg-[#1A1A1A] px-2.5 py-1.5 rounded border border-white/5">
              <span className="text-[#AEA79F]">UID</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <code className="font-mono text-[#DFDBD2] truncate max-w-[130px]">
                  {user.uid}
                </code>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(user.uid, 'uid')}
                  title="Copy UID"
                  className="text-[#AEA79F] hover:text-white cursor-pointer"
                >
                  {copiedKey === 'uid' ? (
                    <Check className="w-3 h-3 text-[#8AE234]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 bg-[#1A1A1A] px-2.5 py-1.5 rounded border border-white/5">
              <span className="text-[#AEA79F]">Sign-In Methods</span>
              <span className="font-mono text-[#DFDBD2]">
                {[
                  staffProfile.hasGoogleProvider ? 'Google' : null,
                  staffProfile.hasPasswordProvider ? 'Password' : null,
                ]
                  .filter(Boolean)
                  .join(' + ') || 'Verified'}
              </span>
            </div>
          </div>
        </div>

        {/* Create / Update Password Form */}
        <form onSubmit={(e) => void handleSavePassword(e)} className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#E95420]" />
                <span>
                  {staffProfile.hasPasswordProvider
                    ? 'Update Admin & Developer Password'
                    : 'Create Admin & Developer Password'}
                </span>
              </h2>
              <p className="text-xs text-[#AEA79F] mt-1 leading-relaxed">
                {staffProfile.hasPasswordProvider
                  ? `Rotate the Firebase Email/Password credential for ${user.email}.`
                  : `Set a dedicated password for ${user.email} so you can log into the Admin & Developer Console with email and password or Google.`}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="admin-new-password"
                className="text-xs font-medium text-[#DFDBD2]"
              >
                New Password (min. 8 characters)
              </label>
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E95420] hover:text-[#ff7c4d] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Generate Strong Password</span>
              </button>
            </div>
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id="admin-new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter or generate a strong password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  disabled={isSavingPassword}
                  className="w-full px-3 py-2 pr-10 bg-[#2C2C2C] border border-white/15 rounded-md text-xs font-mono text-white placeholder-[#8E8A84] focus:border-[#E95420] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#AEA79F] hover:text-white cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              {newPassword && (
                <button
                  type="button"
                  onClick={() => void copyToClipboard(newPassword, 'password')}
                  className="px-2.5 py-2 text-[11px] font-medium bg-[#2C2C2C] hover:bg-[#3A3A3A] border border-white/15 rounded-md text-[#DFDBD2] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedKey === 'password' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#8AE234]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-confirm-password"
              className="block text-xs font-medium text-[#DFDBD2]"
            >
              Confirm Password
            </label>
            <input
              id="admin-confirm-password"
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password to confirm"
              autoComplete="new-password"
              minLength={8}
              required
              disabled={isSavingPassword}
              className="w-full px-3 py-2 bg-[#2C2C2C] border border-white/15 rounded-md text-xs font-mono text-white placeholder-[#8E8A84] focus:border-[#E95420] focus:outline-none"
            />
          </div>

          {passwordMessage && (
            <div
              role={passwordMessage.tone === 'error' ? 'alert' : 'status'}
              className={`p-3 rounded-md border text-xs leading-relaxed space-y-2 ${
                passwordMessage.tone === 'error'
                  ? 'bg-red-950/50 border-red-500/40 text-red-200'
                  : 'bg-[#1D2D18] border-[#8AE234]/40 text-[#D7F9C4]'
              }`}
            >
              <p>{passwordMessage.text}</p>
              {passwordMessage.showConsoleHint && (
                <a
                  href={FIREBASE_AUTH_PROVIDERS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block underline font-semibold text-white hover:text-[#E95420]"
                >
                  Open Firebase Console → Authentication → Sign-in method
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSavingPassword}
            className="w-full px-4 py-2.5 text-xs font-bold bg-[#E95420] hover:bg-[#f06433] text-white rounded-md transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSavingPassword
              ? 'Saving Password in Firebase Auth...'
              : staffProfile.hasPasswordProvider
                ? 'Update Password'
                : 'Create & Link Password'}
          </button>
        </form>
      </section>

      {/* Right: Admin & Developer Role Directory (/admins) */}
      <section className="lg:col-span-6 p-5 sm:p-6 bg-[#242424] space-y-5">
        <div>
          <h2 className="text-base font-bold text-white">
            Admin &amp; Developer Roster
          </h2>
          <p className="text-xs text-[#AEA79F] mt-1">
            Firestore security rules enforce role-based access for uploads,
            stream controls, and staff management.
          </p>
        </div>

        {/* Pinned Primary Owner Row */}
        <div className="p-3.5 rounded-lg bg-[#300A24]/80 border border-[#E95420]/45 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {BOOTSTRAP_ADMIN_EMAIL}
            </div>
            <div className="text-[11px] text-[#DFDBD2] mt-0.5">
              Primary Owner · Full Admin &amp; Developer Privileges
            </div>
          </div>
          <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-[#E95420] text-white shrink-0">
            admin_developer
          </span>
        </div>

        {/* Additional Staff Records */}
        {staffProfile.isAdmin ? (
          <>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#DFDBD2]">
                Additional Authorized Staff ({staffRecords.length})
              </div>
              {staffRecords.length === 0 ? (
                <p className="text-xs text-[#AEA79F] bg-[#1E1E1E] border border-white/10 rounded-md p-3.5">
                  No additional staff accounts added yet. Only{' '}
                  <span className="text-white font-mono">
                    {BOOTSTRAP_ADMIN_EMAIL}
                  </span>{' '}
                  currently holds Admin &amp; Developer access.
                </p>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {staffRecords.map((member) => (
                    <div
                      key={member.uid}
                      className="p-3 rounded-md bg-[#1E1E1E] border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {member.email}
                        </div>
                        <div className="text-[11px] font-mono text-[#AEA79F] truncate">
                          UID: {member.uid} · Added {member.createdAtLabel}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Role for ${member.email}`}
                          value={member.role}
                          onChange={(e) =>
                            void handleRoleChange(
                              member.uid,
                              e.target.value as AdminRole
                            )
                          }
                          className="px-2 py-1 text-[11px] bg-[#2C2C2C] border border-white/15 rounded text-white cursor-pointer"
                        >
                          <option value="admin_developer">
                            Admin &amp; Developer
                          </option>
                          <option value="admin">Admin</option>
                          <option value="developer">Developer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRevokeStaff(member.uid, member.email)
                          }
                          aria-label={`Revoke access for ${member.email}`}
                          className="p-1.5 text-[#AEA79F] hover:text-red-400 hover:bg-white/10 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Grant New Admin or Developer Form */}
            <form
              onSubmit={(e) => void handleAddStaff(e)}
              className="p-4 rounded-lg bg-[#1E1E1E] border border-white/10 space-y-3"
            >
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-[#E95420]" />
                <span>Authorize Additional Admin or Developer</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newUid}
                  onChange={(e) => setNewUid(e.target.value)}
                  placeholder="Firebase User UID"
                  required
                  disabled={isSavingStaff}
                  className="px-3 py-2 bg-[#2C2C2C] border border-white/15 rounded text-xs font-mono text-white placeholder-[#8E8A84] focus:border-[#E95420] focus:outline-none"
                />
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="member@example.com"
                  required
                  disabled={isSavingStaff}
                  className="px-3 py-2 bg-[#2C2C2C] border border-white/15 rounded text-xs text-white placeholder-[#8E8A84] focus:border-[#E95420] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Staff role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  disabled={isSavingStaff}
                  className="px-3 py-2 bg-[#2C2C2C] border border-white/15 rounded text-xs text-white cursor-pointer"
                >
                  <option value="admin_developer">Admin &amp; Developer</option>
                  <option value="developer">Developer (Content &amp; Streams)</option>
                  <option value="admin">Admin (Full Console)</option>
                </select>
                <button
                  type="submit"
                  disabled={isSavingStaff}
                  className="px-4 py-2 text-xs font-semibold bg-[#3D3D3D] hover:bg-[#E95420] text-white rounded transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSavingStaff ? 'Saving...' : 'Grant Access'}
                </button>
              </div>
              {staffMessage && (
                <p
                  className={`text-xs ${
                    staffMessage.tone === 'error'
                      ? 'text-red-300'
                      : 'text-[#8AE234]'
                  }`}
                >
                  {staffMessage.text}
                </p>
              )}
            </form>
          </>
        ) : (
          <p className="text-xs text-[#AEA79F] bg-[#1E1E1E] border border-white/10 rounded-md p-3.5">
            Developer accounts can upload AI media and manage the Quickstart
            stream. Admin privileges are required to modify the staff roster.
          </p>
        )}
      </section>
    </div>
  );
};
