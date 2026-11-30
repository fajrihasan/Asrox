import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell } from "@/components/dashboard/app-shell";
import { DEFAULT_USER_PREFERENCES, type UserPreferences } from "@/lib/chat-types";
import { createClient } from "@/lib/supabase/server";
import { getConversationSummaries } from "@/lib/services/conversations";

function resolveUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_USER_PREFERENCES;
  const record = raw as Record<string, unknown>;
  const notifications =
    record.notifications && typeof record.notifications === "object"
      ? (record.notifications as Record<string, unknown>)
      : {};
  const privacy =
    record.privacy && typeof record.privacy === "object"
      ? (record.privacy as Record<string, unknown>)
      : {};

  return {
    notifications: {
      inAppAlerts:
        typeof notifications.inAppAlerts === "boolean"
          ? notifications.inAppAlerts
          : DEFAULT_USER_PREFERENCES.notifications.inAppAlerts,
      browserNotifications:
        typeof notifications.browserNotifications === "boolean"
          ? notifications.browserNotifications
          : DEFAULT_USER_PREFERENCES.notifications.browserNotifications,
      soundEnabled:
        typeof notifications.soundEnabled === "boolean"
          ? notifications.soundEnabled
          : DEFAULT_USER_PREFERENCES.notifications.soundEnabled,
      messagePreview:
        typeof notifications.messagePreview === "boolean"
          ? notifications.messagePreview
          : DEFAULT_USER_PREFERENCES.notifications.messagePreview,
    },
    privacy: {
      showOnlineStatus:
        typeof privacy.showOnlineStatus === "boolean"
          ? privacy.showOnlineStatus
          : DEFAULT_USER_PREFERENCES.privacy.showOnlineStatus,
      readReceipts:
        typeof privacy.readReceipts === "boolean"
          ? privacy.readReceipts
          : DEFAULT_USER_PREFERENCES.privacy.readReceipts,
      allowFriendRequests:
        typeof privacy.allowFriendRequests === "boolean"
          ? privacy.allowFriendRequests
          : DEFAULT_USER_PREFERENCES.privacy.allowFriendRequests,
      allowGroupInvites:
        typeof privacy.allowGroupInvites === "boolean"
          ? privacy.allowGroupInvites
          : DEFAULT_USER_PREFERENCES.privacy.allowGroupInvites,
    },
    motionEnabled:
      typeof record.motionEnabled === "boolean"
        ? record.motionEnabled
        : DEFAULT_USER_PREFERENCES.motionEnabled,
  };
}

export default function Home() {
  return (
    <Suspense fallback={<main className="auth-page">Memuat sesi...</main>}>
      <AuthenticatedHome />
    </Suspense>
  );
}

async function AuthenticatedHome() {
  await connection();

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error && error.name !== "AuthSessionMissingError") throw error;
  if (!user) redirect("/login");

  const metadata = user.user_metadata;
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, username, full_name, avatar_url, bio")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) throw profileError;
  const conversationResult = await getConversationSummaries(supabase, user.id);
  if (!conversationResult.ok) throw new Error(conversationResult.error);
  const displayName =
    profile?.full_name?.trim() ||
    (typeof metadata.full_name === "string" && metadata.full_name.trim()
      ? metadata.full_name
      : user.email ?? "Pengguna");
  const username = profile?.username ??
    (typeof metadata.username === "string" ? metadata.username : "");
  const avatarUrl =
    profile?.avatar_url ??
    (typeof metadata.avatar_url === "string" ? metadata.avatar_url : null);

  return (
    <AppShell
      userId={user.id}
      initialConversations={conversationResult.data}
      displayName={displayName}
      username={username}
      bio={profile?.bio ?? ""}
      avatarUrl={avatarUrl}
      accountInfo={{
        email: user.email ?? "",
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
        emailConfirmed: Boolean(user.email_confirmed_at),
      }}
      initialPreferences={resolveUserPreferences(metadata.preferences)}
    />
  );
}
