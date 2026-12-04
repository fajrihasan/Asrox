"use client";

import {
  Bell,
  ChevronDown,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sun,
  User,
  UserCog,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  changePasswordAction,
  signOutAllDevicesAction,
  updateAccountEmailAction,
} from "@/app/actions/account";
import type { AppLanguage, ThemeMode, UserPreferences } from "@/lib/chat-types";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";

export type SettingsTab =
  | "account"
  | "profile"
  | "appearance"
  | "notifications"
  | "privacy"
  | "security";

export interface AccountDetails {
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
}

interface SettingsPageProps {
  userId: string;
  accountInfo: AccountDetails;
  profileName: string;
  profileUsername: string;
  profileBio: string;
  theme: ThemeMode;
  preferences: UserPreferences;
  setTheme: (theme: ThemeMode) => void;
  onUpdatePreferences: (next: UserPreferences, message?: string) => Promise<void>;
  onSaveProfile: (input: { fullName: string; username: string; bio: string }) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  showToast: (message: string) => void;
}

function formatDateLabel(value: string | null, locale: string, fallback: string) {
  if (!value) return fallback;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function SettingsPage({
  userId,
  accountInfo,
  profileName,
  profileUsername,
  profileBio,
  theme,
  preferences,
  setTheme,
  onUpdatePreferences,
  onSaveProfile,
  onSignOut,
  showToast,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("appearance");
  const [language, setLanguage] = useLanguagePreference();
  const t = getTranslations(language);

  const tabs: { id: SettingsTab; label: string; icon: typeof Sun }[] = [
    { id: "account", label: t.settings.tabs.account, icon: UserCog },
    { id: "profile", label: t.settings.tabs.profile, icon: User },
    { id: "appearance", label: t.settings.tabs.appearance, icon: Sun },
    { id: "notifications", label: t.settings.tabs.notifications, icon: Bell },
    { id: "privacy", label: t.settings.tabs.privacy, icon: Shield },
    { id: "security", label: t.settings.tabs.security, icon: Lock },
  ];

  // Account state
  const [emailInput, setEmailInput] = useState(accountInfo.email);
  const [savingEmail, setSavingEmail] = useState(false);

  // Profile state
  const [nameInput, setNameInput] = useState(profileName);
  const [usernameInput, setUsernameInput] = useState(profileUsername);
  const [bioInput, setBioInput] = useState(profileBio);
  const [savingProfile, setSavingProfile] = useState(false);

  // Security state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingEmail) return;
    setSavingEmail(true);
    try {
      const result = await updateAccountEmailAction(emailInput);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      showToast(result.data.message);
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      await onSaveProfile({
        fullName: nameInput,
        username: usernameInput,
        bio: bioInput,
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPassword) return;
    setSavingPassword(true);
    try {
      const result = await changePasswordAction({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast(t.settings.passwordUpdatedToast);
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleBrowserNotificationsToggle() {
    const nextValue = !preferences.notifications.browserNotifications;
    if (nextValue && typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          showToast(t.settings.browserNotifDenied);
          return;
        }
      } else if (Notification.permission === "denied") {
        showToast(t.settings.browserNotifBlocked);
        return;
      }
    }

    await onUpdatePreferences(
      {
        ...preferences,
        notifications: {
          ...preferences.notifications,
          browserNotifications: nextValue,
        },
      },
      nextValue ? t.settings.browserNotifOn : t.settings.browserNotifOff,
    );
  }

  function handleLanguageChange(nextLanguage: AppLanguage) {
    setLanguage(nextLanguage);
    showToast(getTranslations(nextLanguage).settings.languageUpdatedToast);
  }

  async function handleGlobalSignOut() {
    if (signingOutAll) return;
    setSigningOutAll(true);
    try {
      const result = await signOutAllDevicesAction();
      if (!result.ok) showToast(result.error);
    } finally {
      setSigningOutAll(false);
    }
  }

  return (
    <section className="workspace-page">
      <div className="workspace-title-row">
        <div>
          <span className="eyebrow">{t.settings.eyebrow}</span>
          <h1>{t.settings.title}</h1>
          <p>{t.settings.subtitle}</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => void onSignOut()}>
          <LogOut size={15} /> {t.settings.logout}
        </button>
      </div>

      <div className="settings-layout">
        <div className="settings-menu">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={activeTab === id ? "active" : ""}
              onClick={() => {
                setActiveTab(id);
                if (id === "profile") {
                  setNameInput(profileName);
                  setUsernameInput(profileUsername);
                  setBioInput(profileBio);
                }
              }}
            >
              <Icon size={16} />
              {label}
              {activeTab === id && <ChevronDown size={14} className="settings-current-arrow" />}
            </button>
          ))}
        </div>

        <div className="settings-card">
          {activeTab === "account" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.accountHeading}</h2>
                  <p>{t.settings.accountCopy}</p>
                </div>
                <span className="settings-heading-icon"><UserCog size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.userId}</strong>
                  <span>{userId}</span>
                </div>
                <span className="soft-count">{accountInfo.emailConfirmed ? t.settings.verified : t.settings.pendingVerification}</span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.joinedDate}</strong>
                  <span>{formatDateLabel(accountInfo.createdAt, t.locale, t.settings.notAvailable)}</span>
                </div>
              </div>
              <form className="settings-form" onSubmit={handleEmailSubmit}>
                <label>
                  {t.settings.accountEmail}
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(event) => setEmailInput(event.target.value)}
                    placeholder={t.auth.emailPlaceholder}
                    required
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingEmail || !emailInput.trim()}>
                    {savingEmail ? t.settings.saving : t.settings.updateEmail}
                  </button>
                  <button type="button" className="secondary-button" onClick={() => void onSignOut()}>
                    <LogOut size={15} /> {t.settings.logout}
                  </button>
                </div>
              </form>
            </>
          )}

          {activeTab === "profile" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.profileHeading}</h2>
                  <p>{t.settings.profileCopy}</p>
                </div>
                <span className="settings-heading-icon"><User size={19} /></span>
              </div>
              <form className="settings-form" onSubmit={handleProfileSubmit}>
                <label>
                  {t.settings.displayName}
                  <input
                    value={nameInput}
                    onChange={(event) => setNameInput(event.target.value)}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  {t.settings.username}
                  <input
                    value={usernameInput}
                    onChange={(event) => setUsernameInput(event.target.value.toLowerCase())}
                    minLength={3}
                    maxLength={24}
                    pattern="[a-z0-9_]+"
                    title={t.settings.usernameTitle}
                    required
                  />
                </label>
                <label>
                  {t.settings.shortBio}
                  <input
                    value={bioInput}
                    onChange={(event) => setBioInput(event.target.value)}
                    maxLength={160}
                    placeholder={t.settings.bioPlaceholder}
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingProfile}>
                    {savingProfile ? t.settings.saving : t.settings.saveProfile}
                  </button>
                </div>
              </form>
            </>
          )}

          {activeTab === "appearance" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.appearanceHeading}</h2>
                  <p>{t.settings.appearanceCopy}</p>
                </div>
                <span className="settings-heading-icon"><Sun size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.languageLabel}</strong>
                  <span>{t.settings.languageCopy}</span>
                </div>
                <div className="theme-options">
                  {([
                    { id: "id", label: t.settings.languageId },
                    { id: "en", label: t.settings.languageEn },
                  ] as { id: AppLanguage; label: string }[]).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={language === option.id ? "active" : ""}
                      onClick={() => handleLanguageChange(option.id)}
                    >
                      <Globe size={14} />
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.themeColor}</strong>
                  <span>{t.settings.themeColorCopy}</span>
                </div>
                <div className="theme-options">
                  {(["dark", "light", "system"] as ThemeMode[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={theme === option ? "active" : ""}
                      onClick={() => setTheme(option)}
                    >
                      {option === "dark" ? <Moon size={15} /> : option === "light" ? <Sun size={15} /> : <span className="system-theme-icon">◐</span>}
                      {option === "dark" ? t.settings.themeDark : option === "light" ? t.settings.themeLight : t.settings.themeSystem}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.messagePreview}</strong>
                  <span>{t.settings.messagePreviewCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.messagePreview ? " on" : ""}`}
                  aria-label={`${t.settings.messagePreview} ${preferences.notifications.messagePreview ? "on" : "off"}`}
                  aria-pressed={preferences.notifications.messagePreview}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        notifications: {
                          ...preferences.notifications,
                          messagePreview: !preferences.notifications.messagePreview,
                        },
                      },
                      t.settings.previewSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.motionEffects}</strong>
                  <span>{t.settings.motionEffectsCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.motionEnabled ? " on" : ""}`}
                  aria-label={`${t.settings.motionEffects} ${preferences.motionEnabled ? "on" : "off"}`}
                  aria-pressed={preferences.motionEnabled}
                  onClick={() =>
                    void onUpdatePreferences(
                      { ...preferences, motionEnabled: !preferences.motionEnabled },
                      t.settings.motionSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="settings-note"><span>✦</span> {t.settings.appearanceNote}</div>
            </>
          )}

          {activeTab === "notifications" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.notificationsHeading}</h2>
                  <p>{t.settings.notificationsCopy}</p>
                </div>
                <span className="settings-heading-icon"><Bell size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.inAppNotif}</strong>
                  <span>{t.settings.inAppNotifCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.inAppAlerts ? " on" : ""}`}
                  aria-pressed={preferences.notifications.inAppAlerts}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        notifications: {
                          ...preferences.notifications,
                          inAppAlerts: !preferences.notifications.inAppAlerts,
                        },
                      },
                      t.settings.inAppSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.browserNotif}</strong>
                  <span>{t.settings.browserNotifCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.browserNotifications ? " on" : ""}`}
                  aria-pressed={preferences.notifications.browserNotifications}
                  onClick={() => void handleBrowserNotificationsToggle()}
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.soundNotif}</strong>
                  <span>{t.settings.soundNotifCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.soundEnabled ? " on" : ""}`}
                  aria-pressed={preferences.notifications.soundEnabled}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        notifications: {
                          ...preferences.notifications,
                          soundEnabled: !preferences.notifications.soundEnabled,
                        },
                      },
                      t.settings.soundSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.showMsgInNotif}</strong>
                  <span>{t.settings.showMsgInNotifCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.messagePreview ? " on" : ""}`}
                  aria-pressed={preferences.notifications.messagePreview}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        notifications: {
                          ...preferences.notifications,
                          messagePreview: !preferences.notifications.messagePreview,
                        },
                      },
                      t.settings.notifPreviewSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
            </>
          )}

          {activeTab === "privacy" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.privacyHeading}</h2>
                  <p>{t.settings.privacyCopy}</p>
                </div>
                <span className="settings-heading-icon"><Shield size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.onlineStatus}</strong>
                  <span>{t.settings.onlineStatusCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.privacy.showOnlineStatus ? " on" : ""}`}
                  aria-pressed={preferences.privacy.showOnlineStatus}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        privacy: {
                          ...preferences.privacy,
                          showOnlineStatus: !preferences.privacy.showOnlineStatus,
                        },
                      },
                      t.settings.onlineSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.readReceipts}</strong>
                  <span>{t.settings.readReceiptsCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.privacy.readReceipts ? " on" : ""}`}
                  aria-pressed={preferences.privacy.readReceipts}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        privacy: {
                          ...preferences.privacy,
                          readReceipts: !preferences.privacy.readReceipts,
                        },
                      },
                      t.settings.readReceiptsSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.allowFriendRequests}</strong>
                  <span>{t.settings.allowFriendRequestsCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.privacy.allowFriendRequests ? " on" : ""}`}
                  aria-pressed={preferences.privacy.allowFriendRequests}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        privacy: {
                          ...preferences.privacy,
                          allowFriendRequests: !preferences.privacy.allowFriendRequests,
                        },
                      },
                      t.settings.friendRequestsSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.allowGroupInvites}</strong>
                  <span>{t.settings.allowGroupInvitesCopy}</span>
                </div>
                <button
                  className={`toggle-switch${preferences.privacy.allowGroupInvites ? " on" : ""}`}
                  aria-pressed={preferences.privacy.allowGroupInvites}
                  onClick={() =>
                    void onUpdatePreferences(
                      {
                        ...preferences,
                        privacy: {
                          ...preferences.privacy,
                          allowGroupInvites: !preferences.privacy.allowGroupInvites,
                        },
                      },
                      t.settings.groupInvitesSavedToast,
                    )
                  }
                >
                  <span />
                </button>
              </div>
            </>
          )}

          {activeTab === "security" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>{t.settings.securityHeading}</h2>
                  <p>{t.settings.securityCopy}</p>
                </div>
                <span className="settings-heading-icon"><Lock size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>{t.settings.lastSignIn}</strong>
                  <span>{formatDateLabel(accountInfo.lastSignInAt, t.locale, t.settings.notAvailable)}</span>
                </div>
                <span className="soft-count">{t.settings.activeSession}</span>
              </div>
              <form className="settings-form" onSubmit={handlePasswordSubmit}>
                <label>
                  {t.settings.currentPassword}
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder={t.settings.currentPasswordPlaceholder}
                    required
                  />
                </label>
                <label>
                  {t.settings.newPassword}
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    placeholder={t.settings.newPasswordPlaceholder}
                    required
                  />
                </label>
                <label>
                  {t.settings.confirmNewPassword}
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    placeholder={t.settings.confirmNewPasswordPlaceholder}
                    required
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingPassword}>
                    <KeyRound size={15} />
                    {savingPassword ? t.settings.updatingPassword : t.settings.changePassword}
                  </button>
                  <button
                    type="button"
                    className="secondary-button danger-button"
                    disabled={signingOutAll}
                    onClick={() => void handleGlobalSignOut()}
                  >
                    <LogOut size={15} />
                    {signingOutAll ? t.settings.processing : t.settings.signOutAllDevices}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
