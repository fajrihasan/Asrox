"use client";

import {
  Bell,
  ChevronDown,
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
import type { ThemeMode, UserPreferences } from "@/lib/chat-types";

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

const tabs: { id: SettingsTab; label: string; icon: typeof Sun }[] = [
  { id: "account", label: "Akun", icon: UserCog },
  { id: "profile", label: "Profil", icon: User },
  { id: "appearance", label: "Tampilan", icon: Sun },
  { id: "notifications", label: "Notifikasi", icon: Bell },
  { id: "privacy", label: "Privasi", icon: Shield },
  { id: "security", label: "Keamanan", icon: Lock },
];

function formatDateLabel(value: string | null) {
  if (!value) return "Belum tersedia";
  return new Intl.DateTimeFormat("id-ID", {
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
      showToast("Kata sandi berhasil diperbarui.");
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
          showToast("Izin notifikasi browser ditolak.");
          return;
        }
      } else if (Notification.permission === "denied") {
        showToast("Notifikasi browser diblokir di pengaturan browser Anda.");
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
      nextValue ? "Notifikasi browser diaktifkan." : "Notifikasi browser dinonaktifkan.",
    );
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
          <span className="eyebrow">Sesuai gayamu</span>
          <h1>Pengaturan</h1>
          <p>Atur ruang, privasi, notifikasi, dan keamanan akunmu.</p>
        </div>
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
                  <h2>Akun</h2>
                  <p>Kelola alamat email dan informasi dasar akunmu.</p>
                </div>
                <span className="settings-heading-icon"><UserCog size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>ID Pengguna</strong>
                  <span>{userId}</span>
                </div>
                <span className="soft-count">{accountInfo.emailConfirmed ? "Terverifikasi" : "Menunggu verifikasi"}</span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Tanggal bergabung</strong>
                  <span>{formatDateLabel(accountInfo.createdAt)}</span>
                </div>
              </div>
              <form className="settings-form" onSubmit={handleEmailSubmit}>
                <label>
                  Email akun
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(event) => setEmailInput(event.target.value)}
                    placeholder="nama@email.com"
                    required
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingEmail || !emailInput.trim()}>
                    {savingEmail ? "Menyimpan..." : "Perbarui email"}
                  </button>
                  <button type="button" className="secondary-button" onClick={() => void onSignOut()}>
                    <LogOut size={15} /> Keluar
                  </button>
                </div>
              </form>
            </>
          )}

          {activeTab === "profile" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>Profil</h2>
                  <p>Ubah nama tampilan, username, dan bio yang dilihat orang lain.</p>
                </div>
                <span className="settings-heading-icon"><User size={19} /></span>
              </div>
              <form className="settings-form" onSubmit={handleProfileSubmit}>
                <label>
                  Nama tampilan
                  <input
                    value={nameInput}
                    onChange={(event) => setNameInput(event.target.value)}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  Username
                  <input
                    value={usernameInput}
                    onChange={(event) => setUsernameInput(event.target.value.toLowerCase())}
                    minLength={3}
                    maxLength={24}
                    pattern="[a-z0-9_]+"
                    title="Hanya huruf kecil, angka, dan garis bawah"
                    required
                  />
                </label>
                <label>
                  Bio singkat
                  <input
                    value={bioInput}
                    onChange={(event) => setBioInput(event.target.value)}
                    maxLength={160}
                    placeholder="Ceritakan sedikit tentang dirimu"
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingProfile}>
                    {savingProfile ? "Menyimpan..." : "Simpan profil"}
                  </button>
                </div>
              </form>
            </>
          )}

          {activeTab === "appearance" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>Tampilan</h2>
                  <p>Pilih tampilan Koneksi yang paling nyaman.</p>
                </div>
                <span className="settings-heading-icon"><Sun size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Tema warna</strong>
                  <span>Ubah tampilan kapan saja.</span>
                </div>
                <div className="theme-options">
                  {(["dark", "light", "system"] as ThemeMode[]).map((option) => (
                    <button
                      key={option}
                      className={theme === option ? "active" : ""}
                      onClick={() => setTheme(option)}
                    >
                      {option === "dark" ? <Moon size={15} /> : option === "light" ? <Sun size={15} /> : <span className="system-theme-icon">◐</span>}
                      {option === "dark" ? "Gelap" : option === "light" ? "Terang" : "Sistem"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Pratinjau pesan</strong>
                  <span>Tampilkan isi pesan pada daftar dan notifikasi.</span>
                </div>
                <button
                  className={`toggle-switch${preferences.notifications.messagePreview ? " on" : ""}`}
                  aria-label={`Pratinjau pesan ${preferences.notifications.messagePreview ? "aktif" : "nonaktif"}`}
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
                      "Pengaturan pratinjau disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Efek gerakan</strong>
                  <span>Transisi halus dan animasi ringan.</span>
                </div>
                <button
                  className={`toggle-switch${preferences.motionEnabled ? " on" : ""}`}
                  aria-label={`Efek gerakan ${preferences.motionEnabled ? "aktif" : "nonaktif"}`}
                  aria-pressed={preferences.motionEnabled}
                  onClick={() =>
                    void onUpdatePreferences(
                      { ...preferences, motionEnabled: !preferences.motionEnabled },
                      "Pengaturan gerakan disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="settings-note"><span>✦</span> Pilihan tema disimpan di perangkat ini dan preferensi lainnya tersinkron ke akunmu.</div>
            </>
          )}

          {activeTab === "notifications" && (
            <>
              <div className="settings-card-heading">
                <div>
                  <h2>Notifikasi</h2>
                  <p>Atur cara kamu menerima pemberitahuan pesan dan pertemanan.</p>
                </div>
                <span className="settings-heading-icon"><Bell size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Notifikasi dalam aplikasi</strong>
                  <span>Catat pesan baru dan pembaruan pertemanan di tab Notifikasi.</span>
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
                      "Pengaturan notifikasi dalam aplikasi disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Notifikasi desktop browser</strong>
                  <span>Tampilkan popup browser saat ada pesan masuk di latar belakang.</span>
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
                  <strong>Suara notifikasi</strong>
                  <span>Putar nada lembut saat pesan baru diterima.</span>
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
                      "Pengaturan suara notifikasi disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Tampilkan isi pesan di notifikasi</strong>
                  <span>Nonaktifkan untuk menyembunyikan isi teks pesan pada notifikasi.</span>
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
                      "Pengaturan pratinjau notifikasi disimpan.",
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
                  <h2>Privasi</h2>
                  <p>Kendalikan siapa yang dapat melihat aktivitas dan menghubungimu.</p>
                </div>
                <span className="settings-heading-icon"><Shield size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Status online &amp; offline</strong>
                  <span>Tampilkan saat kamu sedang aktif kepada pengguna lain.</span>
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
                      "Pengaturan status online disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Tanda baca (centang dua biru)</strong>
                  <span>Beri tahu pengirim saat kamu membaca pesannya.</span>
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
                      "Pengaturan tanda baca disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Terima permintaan pertemanan</strong>
                  <span>Izinkan pengguna lain mengirim permintaan pertemanan kepadamu.</span>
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
                      "Pengaturan permintaan pertemanan disimpan.",
                    )
                  }
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Izinkan ditambahkan ke grup</strong>
                  <span>Preferensi undangan masuk ke percakapan grup.</span>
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
                      "Pengaturan undangan grup disimpan.",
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
                  <h2>Keamanan</h2>
                  <p>Perbarui kata sandi dan kelola sesi aktif di semua perangkat.</p>
                </div>
                <span className="settings-heading-icon"><Lock size={19} /></span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Login terakhir</strong>
                  <span>{formatDateLabel(accountInfo.lastSignInAt)}</span>
                </div>
                <span className="soft-count">Sesi aktif</span>
              </div>
              <form className="settings-form" onSubmit={handlePasswordSubmit}>
                <label>
                  Kata sandi saat ini
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="Masukkan kata sandi saat ini"
                    required
                  />
                </label>
                <label>
                  Kata sandi baru
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    placeholder="Minimal 8 karakter"
                    required
                  />
                </label>
                <label>
                  Konfirmasi kata sandi baru
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    placeholder="Ulangi kata sandi baru"
                    required
                  />
                </label>
                <div className="settings-form-actions">
                  <button type="submit" className="primary-button" disabled={savingPassword}>
                    <KeyRound size={15} />
                    {savingPassword ? "Memperbarui..." : "Ubah kata sandi"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button danger-button"
                    disabled={signingOutAll}
                    onClick={() => void handleGlobalSignOut()}
                  >
                    <LogOut size={15} />
                    {signingOutAll ? "Memproses..." : "Keluar dari semua perangkat"}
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
