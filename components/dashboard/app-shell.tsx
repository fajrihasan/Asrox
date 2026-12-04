"use client";

import {
  Bell,
  Check,
  ChevronDown,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { updateProfileAction, updateUserPreferencesAction } from "@/app/actions/account";
import { logoutAction } from "@/app/actions/auth";
import {
  loadFriendshipsAction,
  respondFriendRequestAction,
  sendFriendRequestAction,
  type FriendRequest,
} from "@/app/actions/friendships";
import {
  addConversationParticipantsAction,
  createGroupAction,
  deleteMessageForEveryoneAction,
  editMessageAction,
  leaveGroupAction,
  loadConversationsAction,
  markMessagesReadAction,
  openDirectConversationAction,
  removeGroupParticipantAction,
  searchUsersAction,
  sendMessageAction,
  updateGroupMemberRoleAction,
} from "@/app/actions/messaging";
import { BrandMark } from "@/components/brand-mark";
import { ChatList } from "@/components/dashboard/chat-list";
import { ConversationView } from "@/components/dashboard/conversation-view";
import { InfoPanel } from "@/components/dashboard/info-panel";
import { SettingsPage, type AccountDetails } from "@/components/dashboard/settings-page";
import { Avatar } from "@/components/ui/avatar";
import type {
  AppSection,
  ChatConversation,
  ChatMessage,
  Person,
  UserPreferences,
} from "@/lib/chat-types";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";
import { useThemePreference } from "@/lib/theme-store";

type ActivityNotification = {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  initials: string;
  color: string;
  unread: boolean;
};

type DeleteModalState = {
  message: ChatMessage;
  windowExpired: boolean;
};

const DELETE_FOR_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;

const hiddenMsgSubscribers = new Set<() => void>();
let cachedHiddenKey = "";
let cachedHiddenRaw: string | null = null;
let cachedHiddenList: string[] = [];
const EMPTY_HIDDEN_LIST: string[] = [];

function subscribeHiddenMessages(callback: () => void) {
  hiddenMsgSubscribers.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    hiddenMsgSubscribers.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function getHiddenMessagesSnapshot(userId: string): string[] {
  const key = `asrox:hidden-messages:${userId}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (key === cachedHiddenKey && raw === cachedHiddenRaw) {
      return cachedHiddenList;
    }
    cachedHiddenKey = key;
    cachedHiddenRaw = raw;
    if (!raw) {
      cachedHiddenList = EMPTY_HIDDEN_LIST;
      return cachedHiddenList;
    }
    const parsed = JSON.parse(raw);
    cachedHiddenList = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : EMPTY_HIDDEN_LIST;
    return cachedHiddenList;
  } catch {
    return EMPTY_HIDDEN_LIST;
  }
}

function addHiddenMessageToStorage(userId: string, messageId: string) {
  const key = `asrox:hidden-messages:${userId}`;
  const current = getHiddenMessagesSnapshot(userId);
  if (current.includes(messageId)) return;
  const next = [...current, messageId];
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(key, raw);
    cachedHiddenKey = key;
    cachedHiddenRaw = raw;
    cachedHiddenList = next;
  } catch {
    // Ignore localStorage error
  }
  hiddenMsgSubscribers.forEach((callback) => callback());
}

function formatMessageTime(value: string, locale = "id-ID") {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const context = new AudioCtx();
    const now = context.currentTime;
    const notes = [587.33, 880];

    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.08);
      gain.gain.setValueAtTime(0.0001, now + index * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.05, now + index * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.08 + 0.16);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + index * 0.08);
      oscillator.stop(now + index * 0.08 + 0.17);
    });

    window.setTimeout(() => {
      void context.close();
    }, 450);
  } catch {
    // Abaikan error AudioContext bila diblokir kebijakan autoplay browser
  }
}

export function AppShell({
  userId,
  initialConversations,
  displayName,
  username,
  bio,
  avatarUrl,
  accountInfo,
  initialPreferences,
}: {
  userId: string;
  initialConversations: ChatConversation[];
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
  accountInfo: AccountDetails;
  initialPreferences: UserPreferences;
}) {
  const [chats, setChats] = useState(initialConversations);
  const [people, setPeople] = useState<Person[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [requestTab, setRequestTab] = useState<"incoming" | "outgoing">("incoming");
  const [friendshipsLoading, setFriendshipsLoading] = useState(true);
  const [section, setSection] = useState<AppSection>("chats");
  const [selectedId, setSelectedId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [searchResults, setSearchResults] = useState<Person[]>([]);
  const [searchResultsQuery, setSearchResultsQuery] = useState("");
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [loadedConversationId, setLoadedConversationId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [theme, setTheme] = useThemePreference();
  const [language] = useLanguagePreference();
  const t = getTranslations(language);
  const [preferences, setPreferences] = useState<UserPreferences>(initialPreferences);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const hiddenMessageIds = useSyncExternalStore(
    subscribeHiddenMessages,
    () => getHiddenMessagesSnapshot(userId),
    () => EMPTY_HIDDEN_LIST,
  );
  const [deleteTarget, setDeleteTarget] = useState<DeleteModalState | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [modal, setModal] = useState<
    "group" | "new-chat" | "add-members" | "edit-group" | "leave-group" | null
  >(null);
  const [submittingModal, setSubmittingModal] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimeoutRef = useRef<number | null>(null);
  const syncInFlightRef = useRef<Promise<boolean> | null>(null);
  const syncQueuedRef = useRef(false);
  const presenceChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const preferencesRef = useRef(preferences);
  const selectedIdRef = useRef(selectedId);
  const tRef = useRef(t);
  const markedReadIdsRef = useRef<Set<string>>(new Set());

  const [peopleQuery, setPeopleQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [profileEdit, setProfileEdit] = useState(false);
  const [profileName, setProfileName] = useState(displayName);
  const [profileUsername, setProfileUsername] = useState(username);
  const [profileBio, setProfileBio] = useState(bio);
  const [savingProfile, setSavingProfile] = useState(false);
  const [notifications, setNotifications] = useState<ActivityNotification[]>([]);
  const [profilePreview, setProfilePreview] = useState<Person | null>(null);

  const navigation: { id: AppSection; label: string; icon: typeof MessageCircle }[] = [
    { id: "chats", label: t.nav.chats, icon: MessageCircle },
    { id: "friends", label: t.nav.friends, icon: UsersRound },
    { id: "requests", label: t.nav.requests, icon: UserPlus },
    { id: "notifications", label: t.nav.notifications, icon: Bell },
  ];

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    tRef.current = t;
    document.documentElement.lang = language;
  }, [language, t]);

  const hiddenMessageSet = useMemo(() => new Set(hiddenMessageIds), [hiddenMessageIds]);

  const signedInUser = {
    id: userId,
    name: profileName,
    username: profileUsername,
    avatar: avatarUrl ?? "",
    bio: profileBio,
    online: preferences.privacy.showOnlineStatus,
  };

  const decoratedChats = useMemo(
    () =>
      chats.map((chat) => ({
        ...chat,
        online:
          chat.kind === "personal" && chat.peerId
            ? onlineUserIds.has(chat.peerId)
            : undefined,
        participants: chat.participants?.map((participant) => ({
          ...participant,
          online: onlineUserIds.has(participant.id),
        })),
        messages: chat.messages.filter((message) => !hiddenMessageSet.has(message.id)),
      })),
    [chats, hiddenMessageSet, onlineUserIds],
  );

  const decoratedPeople = useMemo(
    () =>
      people.map((person) => ({
        ...person,
        online: onlineUserIds.has(person.id),
      })),
    [onlineUserIds, people],
  );

  const selectedChat = decoratedChats.find((chat) => chat.id === selectedId) ?? null;
  const normalizedPeopleQuery = peopleQuery.trim().replace(/^@/, "").toLowerCase();
  const currentSearchResults =
    normalizedPeopleQuery === searchResultsQuery
      ? searchResults.map((person) => ({
          ...person,
          online: onlineUserIds.has(person.id),
        }))
      : [];
  const existingParticipantIds = new Set(
    selectedChat?.participants?.map((participant) => participant.id) ?? [],
  );
  const groupPickerPeople =
    normalizedPeopleQuery.length >= 2
      ? currentSearchResults
      : modal === "add-members"
        ? decoratedPeople.filter((person) => !existingParticipantIds.has(person.id))
        : decoratedPeople;

  const showToast = useCallback((message: string) => {
    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    setToast(message);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToast("");
      toastTimeoutRef.current = null;
    }, 4500);
  }, []);

  const syncConversations = useCallback(async (): Promise<boolean> => {
    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return syncInFlightRef.current;
    }

    const run = (async () => {
      let ok = true;
      do {
        syncQueuedRef.current = false;
        const conversations = await loadConversationsAction();
        if (!conversations.ok) {
          showToast(conversations.error);
          ok = false;
        } else {
          setChats((current) =>
            conversations.data.map((chat) => ({
              ...chat,
              messages: current.find((item) => item.id === chat.id)?.messages ?? [],
            })),
          );
          ok = true;
        }
      } while (syncQueuedRef.current);
      return ok;
    })();

    syncInFlightRef.current = run;
    try {
      return await run;
    } finally {
      syncInFlightRef.current = null;
    }
  }, [showToast]);

  const sendRealtimeEvent = useCallback(
    async (targetUserIds: string[], eventName: string, payload: Record<string, unknown> = {}) => {
      const recipientIds = [...new Set(targetUserIds)].filter((id) => id && id !== userId);
      if (recipientIds.length === 0) return;

      const supabase = createClient();
      await Promise.allSettled(
        recipientIds.map(async (recipientId) => {
          const channel = supabase.channel(`user-sync:${recipientId}`);
          try {
            await channel.httpSend(eventName, payload);
          } finally {
            await supabase.removeChannel(channel);
          }
        }),
      );
    },
    [userId],
  );

  const notifyConversationSync = useCallback(
    async (targetUserIds: string[]) => {
      await sendRealtimeEvent(targetUserIds, "conversations-updated", {});
    },
    [sendRealtimeEvent],
  );

  const markMessagesAsReadIfAllowed = useCallback(
    async (conversationId: string, messages: ChatMessage[]) => {
      if (!preferencesRef.current.privacy.readReceipts) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;

      const unreadFromOthers = messages.filter(
        (message) =>
          !message.mine &&
          !message.read &&
          !markedReadIdsRef.current.has(message.id),
      );
      if (unreadFromOthers.length === 0) return;

      const messageIds = unreadFromOthers.map((message) => message.id);
      messageIds.forEach((id) => markedReadIdsRef.current.add(id));

      const result = await markMessagesReadAction(conversationId, messageIds);
      if (!result.ok) {
        messageIds.forEach((id) => markedReadIdsRef.current.delete(id));
        return;
      }

      const senderIds = unreadFromOthers
        .map((message) => message.senderId)
        .filter((id): id is string => Boolean(id && id !== userId));
      if (senderIds.length > 0) {
        void sendRealtimeEvent(senderIds, "messages-read", {
          conversationId,
          messageIds,
          readerId: userId,
        });
      }
    },
    [sendRealtimeEvent, userId],
  );

  const refreshFriendships = useCallback(async () => {
    const result = await loadFriendshipsAction();
    if (!result.ok) {
      setToast(result.error);
      setFriendshipsLoading(false);
      return null;
    }

    setPeople(result.data.friends);
    setRequests(result.data.incomingRequests);
    setOutgoingRequests(result.data.outgoingRequests);
    setFriendshipsLoading(false);
    return result.data;
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: light)");
    const applyTheme = () => {
      document.documentElement.dataset.theme = theme === "system"
        ? preference.matches ? "light" : "dark"
        : theme;
    };
    applyTheme();
    if (theme === "system") {
      preference.addEventListener("change", applyTheme);
      return () => preference.removeEventListener("change", applyTheme);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.motion = preferences.motionEnabled ? "on" : "off";
  }, [preferences.motionEnabled]);

  // Realtime Presence: status online / offline
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("online-presence", {
      config: { presence: { key: userId } },
    });
    presenceChannelRef.current = channel;

    const syncPresenceState = () => {
      const state = channel.presenceState<{ user_id?: string; online?: boolean }>();
      const online = new Set<string>();
      for (const [key, entries] of Object.entries(state)) {
        if (entries.some((entry) => entry.online !== false)) {
          online.add(key);
        }
      }
      setOnlineUserIds(online);
    };

    channel
      .on("presence", { event: "sync" }, syncPresenceState)
      .on("presence", { event: "join" }, syncPresenceState)
      .on("presence", { event: "leave" }, syncPresenceState)
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && preferencesRef.current.privacy.showOnlineStatus) {
          void channel.track({ user_id: userId, online: true });
        }
      });

    return () => {
      presenceChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    const channel = presenceChannelRef.current;
    if (!channel) return;

    if (preferences.privacy.showOnlineStatus) {
      void channel.track({ user_id: userId, online: true });
    } else {
      void channel.untrack();
    }
  }, [preferences.privacy.showOnlineStatus, userId]);

  useEffect(() => {
    const query = peopleQuery.trim().replace(/^@/, "");
    if (modal !== "new-chat" && modal !== "group" && modal !== "add-members") return;
    if (query.length < 2) return;

    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      setSearchingUsers(true);
      const result = await searchUsersAction(query);
      if (cancelled) return;
      setSearchingUsers(false);
      if (!result.ok) {
        setSearchResults([]);
        setSearchResultsQuery(query.toLowerCase());
        setToast(result.error);
        return;
      }
      setSearchResults(result.data);
      setSearchResultsQuery(query.toLowerCase());
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [modal, peopleQuery]);

  const loadConversationMessages = useCallback(
    async (conversationId: string): Promise<ChatMessage[] | null> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("messages")
        .select(
          "id, content, sender_id, created_at, deleted_at, profiles:profiles!messages_sender_id_fkey(full_name, username), message_reads(user_id, read_at)",
        )
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) return null;

      return [...data].reverse().map((message) => {
        const deleted = Boolean(message.deleted_at);
        const mine = message.sender_id === userId;
        const read = mine
          ? message.message_reads.some((receipt) => receipt.user_id !== userId)
          : message.message_reads.some((receipt) => receipt.user_id === userId);

        return {
          id: message.id,
          author: message.profiles?.full_name ?? message.profiles?.username ?? tRef.current.userFallback,
          senderId: message.sender_id ?? undefined,
          text: deleted ? tRef.current.deletedMessageText : message.content,
          time: formatMessageTime(message.created_at, tRef.current.locale),
          createdAt: message.created_at,
          mine,
          read,
          deleted,
          status: mine ? (read ? "read" : "sent") : undefined,
        };
      });
    },
    [userId],
  );

  useEffect(() => {
    if (!selectedId) return;

    let cancelled = false;
    async function load() {
      const messages = await loadConversationMessages(selectedId!);
      if (cancelled) return;
      setLoadedConversationId(selectedId!);
      if (!messages) {
        setToast(tRef.current.toasts.historyLoadError);
        return;
      }

      setChats((current) =>
        current.map((chat) => (chat.id === selectedId ? { ...chat, messages } : chat)),
      );
      void markMessagesAsReadIfAllowed(selectedId!, messages);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [loadConversationMessages, markMessagesAsReadIfAllowed, selectedId]);

  // Tandai pesan sudah dibaca saat tab kembali aktif atau setting readReceipts diaktifkan
  useEffect(() => {
    if (!selectedId || !preferences.privacy.readReceipts) return;

    const triggerMarkRead = () => {
      const chat = chats.find((item) => item.id === selectedId);
      if (chat) {
        void markMessagesAsReadIfAllowed(selectedId, chat.messages);
      }
    };

    triggerMarkRead();
    window.addEventListener("focus", triggerMarkRead);
    document.addEventListener("visibilitychange", triggerMarkRead);
    return () => {
      window.removeEventListener("focus", triggerMarkRead);
      document.removeEventListener("visibilitychange", triggerMarkRead);
    };
  }, [chats, markMessagesAsReadIfAllowed, preferences.privacy.readReceipts, selectedId]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`user-sync:${userId}`)
      .on("broadcast", { event: "conversations-updated" }, () => {
        void syncConversations();
      })
      .on("broadcast", { event: "messages-read" }, (event) => {
        const payload = event.payload as {
          conversationId?: string;
          messageIds?: string[];
          readerId?: string;
        };
        if (
          !payload?.conversationId ||
          !Array.isArray(payload.messageIds) ||
          payload.readerId === userId
        ) {
          return;
        }
        const readSet = new Set(payload.messageIds);
        setChats((current) =>
          current.map((chat) =>
            chat.id === payload.conversationId
              ? {
                  ...chat,
                  messages: chat.messages.map((message) =>
                    message.mine && readSet.has(message.id)
                      ? { ...message, read: true }
                      : message,
                  ),
                }
              : chat,
          ),
        );
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversation_participants" },
        () => {
          void syncConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          void syncConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reads" },
        (payload) => {
          const row = payload.new as { message_id?: string; user_id?: string };
          if (!row?.message_id || row.user_id === userId) return;
          setChats((current) =>
            current.map((chat) => ({
              ...chat,
              messages: chat.messages.map((message) =>
                message.id === row.message_id && message.mine
                  ? { ...message, read: true }
                  : message,
              ),
            })),
          );
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [syncConversations, userId]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`user-messages:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        async (payload) => {
          const row = payload.eventType === "DELETE" ? payload.old : payload.new;
          const conversationId =
            typeof row.conversation_id === "string" ? row.conversation_id : null;

          if (
            payload.eventType === "INSERT" &&
            row.sender_id !== userId &&
            typeof row.id === "string"
          ) {
            const notifPrefs = preferencesRef.current.notifications;
            const strings = tRef.current;
            const previewText =
              notifPrefs.messagePreview && typeof row.content === "string"
                ? row.content
                : strings.notifications.newMessageHidden;

            if (notifPrefs.inAppAlerts) {
              setNotifications((current) => [
                {
                  id: `message:${row.id}`,
                  title: strings.notifications.newMessageTitle,
                  text: previewText,
                  createdAt: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
                  initials: "P",
                  color: "lavender",
                  unread: true,
                },
                ...current.filter((item) => item.id !== `message:${row.id}`),
              ].slice(0, 30));
            }

            if (notifPrefs.soundEnabled) {
              playNotificationChime();
            }

            if (
              notifPrefs.browserNotifications &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted" &&
              (document.visibilityState !== "visible" || conversationId !== selectedIdRef.current)
            ) {
              try {
                new Notification(strings.notifications.newMessageNotificationTitle, { body: previewText });
              } catch {
                // Abaikan jika browser memblokir Notification constructor
              }
            }
          }

          if (selectedId && conversationId === selectedId) {
            const messages = await loadConversationMessages(selectedId);
            if (!messages) {
              setToast(tRef.current.toasts.latestLoadError);
            } else {
              setChats((current) =>
                current.map((chat) => (chat.id === selectedId ? { ...chat, messages } : chat)),
              );
              void markMessagesAsReadIfAllowed(selectedId, messages);
            }
          }

          await syncConversations();
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setToast(tRef.current.toasts.realtimeDisconnected);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadConversationMessages, markMessagesAsReadIfAllowed, selectedId, syncConversations, userId]);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const refresh = async () => {
      const snapshot = await refreshFriendships();
      if (!active || !snapshot) return;
    };

    void refresh();
    const channel = supabase
      .channel(`user-friendships:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friendships" },
        async (payload) => {
          const row = payload.eventType === "DELETE" ? payload.old : payload.new;
          const snapshot = await refreshFriendships();
          if (!active || !snapshot || typeof row.id !== "string") return;

          let person: Person | undefined;
          let title = "";
          let text = "";

          if (payload.eventType === "INSERT" && row.addressee_id === userId) {
            person = snapshot.incomingRequests.find(
              (request) => request.friendshipId === row.id,
            )?.person;
            title = tRef.current.notifications.newRequestTitle;
            text = tRef.current.notifications.newRequestBody(person?.name);
          } else if (payload.eventType === "UPDATE" && row.status === "accepted") {
            person = snapshot.friends.find((friend) =>
              friend.id === (row.requester_id === userId ? row.addressee_id : row.requester_id),
            );
            title = tRef.current.notifications.acceptedRequestTitle;
            text = tRef.current.notifications.acceptedRequestBody(person?.name);
          }

          if (title && preferencesRef.current.notifications.inAppAlerts) {
            setNotifications((current) => [
              {
                id: `friendship:${row.id}:${row.status}`,
                title,
                text,
                createdAt: typeof row.updated_at === "string" ? row.updated_at : new Date().toISOString(),
                initials: person?.name.slice(0, 1).toUpperCase() ?? "K",
                color: "mint",
                unread: true,
              },
              ...current,
            ].slice(0, 30));
          }
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setToast(tRef.current.toasts.friendRealtimeUnavailable);
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [refreshFriendships, userId]);

  function openModal(nextModal: "group" | "new-chat" | "add-members" | "leave-group") {
    setPeopleQuery("");
    setSearchResults([]);
    setSearchResultsQuery("");
    setGroupMembers([]);
    if (nextModal === "group") setGroupName("");
    setModal(nextModal);
  }

  async function signOut() {
    const result = await logoutAction();
    if (result.error) showToast(result.error);
  }

  async function sendMessage(text: string): Promise<boolean> {
    if (!selectedChat) return false;

    // Optimistically add a pending message
    const tempId = `temp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const tempMessage: ChatMessage = {
      id: tempId,
      author: t.youPrefix,
      senderId: userId ?? undefined,
      text,
      time: formatMessageTime(now, t.locale),
      createdAt: now,
      mine: true,
      read: false,
      deleted: false,
      status: "pending",
    };

    setChats((current) =>
      current.map((chat) =>
        chat.id === selectedChat.id
          ? { ...chat, messages: [...chat.messages, tempMessage] }
          : chat,
      ),
    );

    const result = await sendMessageAction(selectedChat.id, text);

    if (!result.ok) {
      showToast(result.error ?? t.toasts.sendFailed);
      // Keep the pending message in state so user sees it failed
      return false;
    }

    // Replace temp message with real one (status: "sent")
    setChats((current) =>
      current.map((chat) => {
        if (chat.id !== selectedChat.id) return chat;
        const realMsg: ChatMessage = { ...result.data, status: "sent" };
        return {
          ...chat,
          preview: chat.kind === "group" ? `${t.youPrefix}: ${realMsg.text}` : realMsg.text,
          time: realMsg.time,
          messages: chat.messages.map((m) => (m.id === tempId ? realMsg : m)),
        };
      }),
    );
    return true;
  }

  async function editMessage(messageId: string, text: string): Promise<boolean> {
    const result = await editMessageAction(messageId, text);
    if (!result.ok) {
      showToast(result.error);
      return false;
    }

    if (!selectedChat) return false;
    setChats((current) =>
      current.map((chat) =>
        chat.id === selectedChat.id
          ? {
              ...chat,
              messages: chat.messages.map((message) =>
                message.id === result.data.id
                  ? { ...result.data, read: message.read }
                  : message,
              ),
            }
          : chat,
      ),
    );
    return true;
  }

  function openDeleteModal(message: ChatMessage) {
    const windowExpired = Boolean(
      message.createdAt &&
        Date.now() - new Date(message.createdAt).getTime() > DELETE_FOR_EVERYONE_WINDOW_MS,
    );
    setDeleteTarget({ message, windowExpired });
  }

  async function confirmDeleteForEveryone() {
    if (!deleteTarget || deletingMessage) return;
    setDeletingMessage(true);
    try {
      const result = await deleteMessageForEveryoneAction(deleteTarget.message.id);
      if (!result.ok) {
        showToast(result.error);
        return;
      }

      const targetId = deleteTarget.message.id;
      const conversationId = result.data.conversationId;
      setChats((current) =>
        current.map((chat) => {
          if (chat.id !== conversationId) return chat;
          const updatedMessages = chat.messages.map((message) =>
            message.id === targetId
              ? { ...message, deleted: true, text: t.deletedMessageText }
              : message,
          );
          const last = updatedMessages[updatedMessages.length - 1];
          return {
            ...chat,
            preview: last?.id === targetId ? t.deletedMessageText : chat.preview,
            messages: updatedMessages,
          };
        }),
      );

      const recipientIds =
        selectedChat?.participants?.map((participant) => participant.id) ??
        (selectedChat?.peerId ? [selectedChat.peerId] : []);
      void notifyConversationSync(recipientIds);
      setDeleteTarget(null);
      showToast(t.toasts.deletedForEveryone);
    } finally {
      setDeletingMessage(false);
    }
  }

  function confirmDeleteForMe() {
    if (!deleteTarget) return;
    addHiddenMessageToStorage(userId, deleteTarget.message.id);
    setDeleteTarget(null);
    showToast(t.toasts.deletedForMe);
  }

  function selectChat(id: string) {
    setSelectedId(id);
    setSection("chats");
    setChats((current) => current.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)));
  }

  function toggleDetails() {
    if (window.matchMedia("(max-width: 760px)").matches) {
      setDetailsOpen(true);
      setMobileDetailsOpen((value) => !value);
    } else {
      setDetailsOpen((value) => !value);
    }
  }

  function closeDetails() {
    if (window.matchMedia("(max-width: 760px)").matches) {
      setMobileDetailsOpen(false);
    } else {
      setDetailsOpen(false);
    }
  }

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingModal) return;
    const name = groupName.trim();
    if (!name) return;

    setSubmittingModal(true);
    try {
      const result = await createGroupAction(name, groupMembers);
      if (!result.ok) {
        showToast(result.error);
        return;
      }

      if (!(await syncConversations())) return;
      void notifyConversationSync(groupMembers);
      setSelectedId(result.data);
      setSection("chats");
      setModal(null);
      setGroupName("");
      setGroupMembers([]);
      showToast(t.toasts.groupCreated);
    } finally {
      setSubmittingModal(false);
    }
  }

  async function addMembersToChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submittingModal ||
      !selectedChat ||
      selectedChat.kind !== "group" ||
      groupMembers.length === 0
    ) {
      return;
    }

    const existingMemberIds =
      selectedChat.participants?.map((participant) => participant.id) ?? [];

    setSubmittingModal(true);
    try {
      const result = await addConversationParticipantsAction(selectedChat.id, groupMembers);
      if (!result.ok) {
        showToast(result.error);
        void syncConversations();
        return;
      }
      if (!(await syncConversations())) return;
      void notifyConversationSync([...groupMembers, ...existingMemberIds]);
      setModal(null);
      showToast(t.toasts.membersAdded);
      setGroupMembers([]);
    } finally {
      setSubmittingModal(false);
    }
  }

  async function handleChangeMemberRole(memberId: string, role: "admin" | "member") {
    if (!selectedChat || selectedChat.kind !== "group") return;
    const result = await updateGroupMemberRoleAction(selectedChat.id, memberId, role);
    if (!result.ok) {
      showToast(result.error);
      return;
    }
    const existingIds = selectedChat.participants?.map((participant) => participant.id) ?? [];
    await syncConversations();
    void notifyConversationSync(existingIds);
    showToast(role === "admin" ? t.toasts.promotedAdmin : t.toasts.demotedMember);
  }

  async function handleRemoveMember(memberId: string) {
    if (!selectedChat || selectedChat.kind !== "group") return;
    const existingIds = selectedChat.participants?.map((participant) => participant.id) ?? [];
    const result = await removeGroupParticipantAction(selectedChat.id, memberId);
    if (!result.ok) {
      showToast(result.error);
      return;
    }
    await syncConversations();
    void notifyConversationSync([...existingIds, memberId]);
    showToast(t.toasts.memberRemoved);
  }

  async function confirmLeaveGroup() {
    if (!selectedChat || selectedChat.kind !== "group" || leavingGroup) return;
    const targetId = selectedChat.id;
    const remainingIds =
      selectedChat.participants?.map((participant) => participant.id).filter((id) => id !== userId) ?? [];

    setLeavingGroup(true);
    try {
      const result = await leaveGroupAction(targetId);
      if (!result.ok) {
        showToast(result.error);
        return;
      }

      setChats((current) => current.filter((chat) => chat.id !== targetId));
      if (selectedId === targetId) {
        setSelectedId(null);
      }
      setModal(null);
      void notifyConversationSync(remainingIds);
      showToast(t.toasts.leftGroup);
    } finally {
      setLeavingGroup(false);
    }
  }

  function openGroupEditor() {
    if (!selectedChat || selectedChat.kind !== "group") return;
    setGroupName(selectedChat.name);
    setModal("edit-group");
  }

  function saveGroupEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    showToast(t.toasts.groupEditPolicyError);
  }

  async function openConversation(person: Person) {
    const result = await openDirectConversationAction(person.id);
    if (!result.ok) {
      showToast(result.error);
      return;
    }

    if (!(await syncConversations())) return;
    void notifyConversationSync([person.id]);
    selectChat(result.data);
    setModal(null);
    setProfilePreview(null);
    setPeopleQuery("");
  }

  async function sendFriendRequest(person: Person) {
    const result = await sendFriendRequestAction(person.id);
    if (!result.ok) {
      showToast(result.error);
      return;
    }

    const snapshot = await refreshFriendships();
    if (!snapshot) return;
    showToast(t.toasts.friendRequestSent(person.name));
  }

  async function decideRequest(request: FriendRequest, accepted: boolean) {
    const result = await respondFriendRequestAction(
      request.friendshipId,
      accepted ? "accepted" : "rejected",
    );
    if (!result.ok) {
      showToast(result.error);
      return;
    }

    const snapshot = await refreshFriendships();
    if (!snapshot) return;
    showToast(accepted ? t.toasts.friendAccepted(request.person.name) : t.toasts.friendRejected);
  }

  function markNotificationsRead() {
    setNotifications((current) => current.map((item) => ({ ...item, unread: false })));
    showToast(t.notifications.markedReadToast);
  }

  async function saveProfileChanges(input: {
    fullName: string;
    username: string;
    bio: string;
  }): Promise<boolean> {
    setSavingProfile(true);
    try {
      const result = await updateProfileAction(input);
      if (!result.ok) {
        showToast(result.error);
        return false;
      }

      setProfileName(result.data.fullName);
      setProfileUsername(result.data.username);
      setProfileBio(result.data.bio);
      setProfileEdit(false);
      showToast(t.toasts.profileSaved);
      return true;
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUpdatePreferences(next: UserPreferences, message?: string) {
    const previous = preferences;
    setPreferences(next);
    const result = await updateUserPreferencesAction(next);
    if (!result.ok) {
      setPreferences(previous);
      showToast(result.error);
      return;
    }
    if (message) showToast(message);
  }

  const deleteWindowExpired = Boolean(deleteTarget?.windowExpired);
  const canDeleteForEveryone = Boolean(
    deleteTarget?.message.mine && !deleteTarget.message.deleted && !deleteWindowExpired,
  );

  function renderSection() {
    switch (section) {
      case "friends":
        return (
          <section className="workspace-page">
            <div className="workspace-title-row">
              <div><span className="eyebrow">{t.friends.eyebrow}</span><h1>{t.friends.title}</h1><p>{t.friends.subtitle}</p></div>
              <button className="primary-button" onClick={() => openModal("new-chat")}><Plus size={17} /> {t.friends.findPeople}</button>
            </div>
            <label className="search-field workspace-search"><Search size={16} /><input value={peopleQuery} onChange={(event) => setPeopleQuery(event.target.value)} placeholder={t.friends.searchPlaceholder} aria-label={t.friends.searchAria} /></label>
            <div className="people-grid">
              {decoratedPeople.filter((person) => !peopleQuery || person.name.toLowerCase().includes(peopleQuery.toLowerCase()) || person.username.toLowerCase().includes(peopleQuery.toLowerCase().replace("@", ""))).map((person) => (
                <article className="person-card" key={person.id}>
                  <div className="person-card-top"><Avatar src={person.avatar} name={person.name} size="lg" online={person.online} /><button className="icon-button" onClick={() => setProfilePreview(person)} aria-label={t.friends.viewProfileAria(person.name)}><ChevronDown size={17} /></button></div>
                  <strong>{person.name}</strong><span>@{person.username}</span>
                  <p>{person.bio ?? t.friends.defaultBio}</p>
                  <div className="person-card-actions"><button className="secondary-button" onClick={() => openConversation(person)}><MessageCircle size={16} /> {t.friends.message}</button><button className="icon-button profile-action" onClick={() => setProfilePreview(person)} aria-label={t.friends.viewProfileAria(person.name)}>↗</button></div>
                </article>
              ))}
            </div>
            {friendshipsLoading && <div className="search-empty">{t.friends.loading}</div>}
            {!friendshipsLoading && decoratedPeople.length === 0 && <EmptyPanel title={t.friends.emptyTitle} copy={t.friends.emptyCopy} action={t.friends.findPeople} onAction={() => openModal("new-chat")} />}
            {!friendshipsLoading && decoratedPeople.length > 0 && peopleQuery && !decoratedPeople.some((person) => person.name.toLowerCase().includes(peopleQuery.toLowerCase()) || person.username.toLowerCase().includes(peopleQuery.toLowerCase().replace("@", ""))) && <EmptyPanel title={t.friends.notFoundTitle} copy={t.friends.notFoundCopy} />}
          </section>
        );
      case "requests":
        return (
          <section className="workspace-page">
            <div className="workspace-title-row"><div><span className="eyebrow">{t.requests.eyebrow}</span><h1>{t.requests.title}</h1><p>{t.requests.subtitle}</p></div><span className="soft-count">{t.requests.newCount(requests.length)}</span></div>
            <div className="request-tabs">
              <button className={requestTab === "incoming" ? "active" : ""} onClick={() => setRequestTab("incoming")}>{t.requests.incoming} <span>{requests.length}</span></button>
              <button className={requestTab === "outgoing" ? "active" : ""} onClick={() => setRequestTab("outgoing")}>{t.requests.outgoing} <span>{outgoingRequests.length}</span></button>
            </div>
            {friendshipsLoading ? <div className="search-empty">{t.requests.loading}</div> : requestTab === "incoming" ? (
              requests.length ? <div className="request-list">{requests.map((request) => <article className="request-row" key={request.friendshipId}><Avatar src={request.person.avatar} name={request.person.name} online={onlineUserIds.has(request.person.id)} /><div className="request-person"><strong>{request.person.name}</strong><span>@{request.person.username} · {t.requests.wantsToConnect}</span></div><button className="icon-button request-reject" onClick={() => void decideRequest(request, false)} aria-label={t.requests.rejectAria(request.person.name)}><X size={17} /></button><button className="primary-button small-primary" onClick={() => void decideRequest(request, true)}><Check size={16} /> {t.requests.accept}</button></article>)}</div> : <EmptyPanel title={t.requests.noIncomingTitle} copy={t.requests.noIncomingCopy} />
            ) : outgoingRequests.length ? (
              <div className="request-list">{outgoingRequests.map((request) => <article className="request-row" key={request.friendshipId}><Avatar src={request.person.avatar} name={request.person.name} online={onlineUserIds.has(request.person.id)} /><div className="request-person"><strong>{request.person.name}</strong><span>@{request.person.username} · {t.requests.waitingResponse}</span></div><span className="soft-count">{t.requests.waitingBadge}</span></article>)}</div>
            ) : <EmptyPanel title={t.requests.noOutgoingTitle} copy={t.requests.noOutgoingCopy} />}
          </section>
        );
      case "notifications":
        return (
          <section className="workspace-page">
            <div className="workspace-title-row"><div><span className="eyebrow">{t.notifications.eyebrow}</span><h1>{t.notifications.title}</h1><p>{t.notifications.subtitle}</p></div><button className="secondary-button" onClick={markNotificationsRead} disabled={!notifications.some((item) => item.unread)}><Check size={16} /> {t.notifications.markRead}</button></div>
            {notifications.length ? (
              <div className="notification-list">
                {notifications.map((item) => <article className={`notification-row${item.unread ? " unread" : ""}`} key={item.id}><span className={`notification-avatar ${item.color}`}>{item.initials}</span><div><strong>{item.title}</strong><p>{item.text}</p><small>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}</small></div>{item.unread && <span className="notification-dot" />}</article>)}
              </div>
            ) : <EmptyPanel title={t.notifications.emptyTitle} copy={t.notifications.emptyCopy} />}
          </section>
        );
      case "profile":
        return (
          <section className="workspace-page profile-page">
            <div className="workspace-title-row">
              <div><span className="eyebrow">{t.profile.eyebrow}</span><h1>{t.profile.title}</h1><p>{t.profile.subtitle}</p></div>
              <div className="workspace-title-actions">
                <button
                  className="primary-button"
                  disabled={savingProfile}
                  onClick={() => {
                    if (profileEdit) {
                      void saveProfileChanges({
                        fullName: profileName,
                        username: profileUsername,
                        bio: profileBio,
                      });
                    } else {
                      setProfileEdit(true);
                    }
                  }}
                >
                  <Settings size={16} /> {profileEdit ? (savingProfile ? t.profile.saving : t.profile.save) : t.profile.editProfile}
                </button>
                <button type="button" className="secondary-button" onClick={() => void signOut()}>
                  <LogOut size={16} /> {t.settings.logout}
                </button>
              </div>
            </div>
            <article className="profile-card">
              <div className="profile-cover"><span className="cover-orb orb-one" /><span className="cover-orb orb-two" /></div>
              <div className="profile-card-body">
                <Avatar src={signedInUser.avatar} name={profileName} size="xl" online={signedInUser.online} />
                <div className="profile-name-block"><h2>{profileName}</h2><span>@{profileUsername}</span></div>
                <p>{profileBio || t.profile.noBio}</p>
                <div className="profile-stat-row">
                  <div><strong>{people.length}</strong><span>{t.profile.friendsStat}</span></div>
                  <div><strong>{chats.length}</strong><span>{t.profile.chatsStat}</span></div>
                  <div><strong>{new Date(accountInfo.createdAt).getFullYear()}</strong><span>{t.profile.joinedStat}</span></div>
                </div>
                {profileEdit && (
                  <div className="profile-edit-form">
                    <label>{t.profile.nameLabel}<input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={80} /></label>
                    <label>{t.profile.usernameLabel}<input value={profileUsername} onChange={(event) => setProfileUsername(event.target.value.toLowerCase())} maxLength={24} /></label>
                    <label>{t.profile.bioLabel}<input value={profileBio} onChange={(event) => setProfileBio(event.target.value)} maxLength={160} /></label>
                  </div>
                )}
              </div>
            </article>
          </section>
        );
      case "settings":
        return (
          <SettingsPage
            userId={userId}
            accountInfo={accountInfo}
            profileName={profileName}
            profileUsername={profileUsername}
            profileBio={profileBio}
            theme={theme}
            preferences={preferences}
            setTheme={setTheme}
            onUpdatePreferences={handleUpdatePreferences}
            onSaveProfile={saveProfileChanges}
            onSignOut={signOut}
            showToast={showToast}
          />
        );
      default:
        return null;
    }
  }

  return (
    <div className="app-shell">
      <nav className="nav-rail" aria-label={t.nav.mainAria}>
        <button className="rail-brand" onClick={() => { setSection("chats"); setSelectedId(null); }} aria-label={t.nav.homeAria}><BrandMark compact /></button>
        <div className="rail-nav">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`rail-button${section === id ? " active" : ""}`} onClick={() => setSection(id)} aria-label={label} title={label}>
              <Icon size={20} strokeWidth={1.8} />
              {id === "requests" && requests.length > 0 && <span className="rail-badge">{requests.length}</span>}
              {id === "notifications" && notifications.some((item) => item.unread) && <span className="rail-notification-dot" />}
              <span className="rail-tooltip">{label}</span>
            </button>
          ))}
          <button className={`rail-button mobile-settings${section === "settings" ? " active" : ""}`} onClick={() => setSection("settings")} aria-label={t.nav.settings} title={t.nav.settings}><Settings size={19} /></button>
        </div>
        <div className="rail-bottom">
          <button className={`rail-button desktop-only-rail${section === "settings" ? " active" : ""}`} onClick={() => setSection("settings")} aria-label={t.nav.settings} title={t.nav.settings}><Settings size={19} /><span className="rail-tooltip">{t.nav.settings}</span></button>
          <button className="rail-button danger-rail" onClick={() => void signOut()} aria-label={t.nav.logout} title={t.nav.logout}><LogOut size={18} /><span className="rail-tooltip">{t.nav.logout}</span></button>
          <button className={`rail-avatar${section === "profile" ? " active" : ""}`} onClick={() => setSection("profile")} aria-label={t.nav.profile}><Avatar src={signedInUser.avatar} name={signedInUser.name} size="sm" online={signedInUser.online} /></button>
          <span className="rail-user-status"><span /></span>
        </div>
      </nav>

      {section === "chats" ? (
        <div className={`chat-workspace${selectedId ? " has-conversation" : ""}${detailsOpen ? " has-details" : ""}${mobileDetailsOpen ? " mobile-details-open" : ""}`}>
          <ChatList chats={decoratedChats} selectedId={selectedId} onSelect={selectChat} onCreateChat={() => openModal("new-chat")} onCreateGroup={() => openModal("group")} onSearchPeople={() => openModal("new-chat")} />
          {selectedChat ? (
            <ConversationView
              conversation={selectedChat}
              loading={Boolean(selectedId && loadedConversationId !== selectedId)}
              onToggleDetails={toggleDetails}
              onBack={() => setSelectedId(null)}
              onSend={sendMessage}
              onDelete={openDeleteModal}
              onEdit={editMessage}
            />
          ) : <WelcomeEmpty onCreate={() => openModal("new-chat")} />}
          {detailsOpen && selectedChat && (
            <InfoPanel
              conversation={selectedChat}
              currentUserId={userId}
              onClose={closeDetails}
              onAction={showToast}
              onAddMembers={() => openModal("add-members")}
              onEditGroup={openGroupEditor}
              onLeaveGroup={() => openModal("leave-group")}
              onChangeMemberRole={handleChangeMemberRole}
              onRemoveMember={handleRemoveMember}
            />
          )}
        </div>
      ) : (
        <div className="section-workspace">
          <aside className="section-sidebar">
            <div className="section-brand"><BrandMark /><span>{t.nav.personalSpace}</span></div>
            <div className="section-side-label">{t.nav.workspaceSection}</div>
            {navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`section-nav-item${section === id ? " active" : ""}`} onClick={() => setSection(id)}><Icon size={17} />{label}{id === "requests" && requests.length > 0 && <span>{requests.length}</span>}</button>)}
            <div className="section-side-label section-side-label-spaced">{t.nav.personalSection}</div>
            <button className={`section-nav-item${section === "profile" ? " active" : ""}`} onClick={() => setSection("profile")}><Avatar src={signedInUser.avatar} name={signedInUser.name} size="sm" />{t.nav.profile}</button>
            <button className={`section-nav-item${section === "settings" ? " active" : ""}`} onClick={() => setSection("settings")}><Settings size={17} />{t.nav.settings}</button>
            <button className="section-nav-item danger-nav" onClick={() => void signOut()}><LogOut size={17} />{t.nav.logout}</button>
            <div className="section-sidebar-bottom"><Avatar src={signedInUser.avatar} name={signedInUser.name} size="sm" online={signedInUser.online} /><div><strong>{signedInUser.name}</strong><span>{signedInUser.online ? t.nav.activeStatus : t.nav.hiddenStatus}</span></div><button className="icon-button" aria-label={t.nav.logout} title={t.nav.logout} onClick={() => void signOut()}><LogOut size={15} /></button></div>
          </aside>
          <div className="section-content">{renderSection()}</div>
        </div>
      )}

      {modal === "leave-group" && selectedChat && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="leave-group-title">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">{t.modals.confirmEyebrow}</span>
                <h2 id="leave-group-title">{t.modals.leaveGroupTitle}</h2>
              </div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label={t.modals.closeAria}><X size={18} /></button>
            </div>
            <div className="modal-form">
              <p className="modal-description">{t.modals.leaveGroupCopyPrefix}<strong>{selectedChat.name}</strong>{t.modals.leaveGroupCopySuffix}</p>
              <div className="modal-footer">
                <button type="button" className="secondary-button" onClick={() => setModal(null)}>{t.modals.cancel}</button>
                <button type="button" className="primary-button danger-button" disabled={leavingGroup} onClick={() => void confirmLeaveGroup()}>
                  <LogOut size={15} /> {leavingGroup ? t.modals.processing : t.modals.confirmLeaveGroup}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modal && modal !== "leave-group" && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading"><div><span className="eyebrow">{modal === "group" || modal === "add-members" || modal === "edit-group" ? t.modals.groupEyebrow : t.modals.peopleEyebrow}</span><h2 id="modal-title">{modal === "group" ? t.modals.createGroupTitle : modal === "edit-group" ? t.modals.editGroupTitle : modal === "add-members" ? t.modals.addMembersTitle : t.modals.findPeopleTitle}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label={t.modals.closeAria}><X size={18} /></button></div>
            {modal === "group" || modal === "add-members" || modal === "edit-group" ? (
              <form className="modal-form" onSubmit={modal === "group" ? createGroup : modal === "edit-group" ? saveGroupEdits : addMembersToChat}>
                {modal !== "add-members" && <p className="modal-description">{t.modals.groupPhotoHint}</p>}
                {modal !== "add-members" && <label>{t.modals.groupNameLabel}<input value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder={t.modals.groupNamePlaceholder} autoFocus required /></label>}
                {modal !== "edit-group" && (
                  <>
                    <label className="search-field"><Search size={16} /><input value={peopleQuery} onChange={(event) => setPeopleQuery(event.target.value)} placeholder={t.modals.searchMemberPlaceholder} /></label>
                    <div className="member-picker">
                      {groupPickerPeople.map((person) => {
                        const alreadyMember =
                          modal === "add-members" && existingParticipantIds.has(person.id);
                        return (
                          <button
                            type="button"
                            className={`member-option${groupMembers.includes(person.id) ? " selected" : ""}`}
                            key={person.id}
                            disabled={alreadyMember}
                            onClick={() => setGroupMembers((current) =>
                              current.includes(person.id)
                                ? current.filter((id) => id !== person.id)
                                : [...current, person.id],
                            )}
                          >
                            <Avatar src={person.avatar} name={person.name} size="sm" online={person.online} />
                            <span>{person.name}<small>@{person.username}</small></span>
                            {alreadyMember ? (
                              <span className="search-result-status">{t.modals.alreadyJoined}</span>
                            ) : (
                              groupMembers.includes(person.id) && <Check size={15} />
                            )}
                          </button>
                        );
                      })}
                      {searchingUsers && <div className="search-empty">{t.modals.searchingUsers}</div>}
                      {!searchingUsers && normalizedPeopleQuery.length >= 2 && groupPickerPeople.length === 0 && (
                        <div className="search-empty">{t.modals.userNotFound}</div>
                      )}
                      {!searchingUsers && normalizedPeopleQuery.length < 2 && groupPickerPeople.length === 0 && (
                        <div className="search-empty">{t.modals.minCharsHint}</div>
                      )}
                    </div>
                  </>
                )}
                <div className="modal-footer"><span>{modal === "group" || modal === "add-members" ? t.modals.selectedMembersCount(groupMembers.length) : t.modals.groupEditsUnavailable}</span><button type="submit" className="primary-button" disabled={submittingModal || (modal === "add-members" ? groupMembers.length === 0 : !groupName.trim())}>{modal === "group" ? <><UsersRound size={16} /> {t.modals.createGroupBtn}</> : modal === "add-members" ? <><UserPlus size={16} /> {submittingModal ? t.modals.addingBtn : t.modals.addBtn}</> : t.modals.saveChangesBtn}</button></div>
              </form>
            ) : (
              <div className="modal-form">
                <label className="search-field"><Search size={16} /><input value={peopleQuery} onChange={(event) => setPeopleQuery(event.target.value)} placeholder={t.modals.searchUsernamePlaceholder} autoFocus /></label>
                <div className="member-picker search-results">{currentSearchResults.map((person) => {
                  const isFriend = people.some((friend) => friend.id === person.id);
                  const isIncoming = requests.some((request) => request.person.id === person.id);
                  const isOutgoing = outgoingRequests.some((request) => request.person.id === person.id);
                  return (
                    <div className="search-result-row" key={person.id}>
                      <button className="member-option" onClick={() => void openConversation(person)}><Avatar src={person.avatar} name={person.name} size="sm" online={person.online} /><span>{person.name}<small>@{person.username}</small></span><MessageCircle size={16} /></button>
                      {isFriend ? <span className="search-result-status">{t.modals.friendBadge}</span> : isIncoming ? <span className="search-result-status">{t.modals.incomingBadge}</span> : isOutgoing ? <span className="search-result-status">{t.modals.waitingBadge}</span> : <button className="icon-button search-result-add" onClick={() => void sendFriendRequest(person)} aria-label={t.modals.sendRequestAria(person.name)}><UserPlus size={16} /></button>}
                    </div>
                  );
                })}</div>
                {searchingUsers && <div className="search-empty">{t.modals.searchingUsers}</div>}
                {!searchingUsers && peopleQuery.trim().length >= 2 && currentSearchResults.length === 0 && <div className="search-empty">{t.modals.userNotFound}</div>}
                {peopleQuery.trim().length < 2 && <div className="search-empty">{t.modals.minCharsHint}</div>}
                <div className="search-privacy-note">{t.modals.directChatPrivacyNote}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteTarget(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-message-title">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">{t.modals.deleteMessageEyebrow}</span>
                <h2 id="delete-message-title">{t.modals.deleteMessageTitle}</h2>
              </div>
              <button className="icon-button" onClick={() => setDeleteTarget(null)} aria-label={t.modals.closeAria}><X size={18} /></button>
            </div>
            <div className="modal-form">
              {deleteTarget.message.mine && !deleteTarget.message.deleted && deleteWindowExpired && (
                <div className="search-privacy-note">
                  {t.modals.deleteWindowExpiredNote}
                </div>
              )}
              <div className="delete-options">
                {deleteTarget.message.mine && !deleteTarget.message.deleted && (
                  <button
                    type="button"
                    className="primary-button danger-button"
                    disabled={!canDeleteForEveryone || deletingMessage}
                    onClick={() => void confirmDeleteForEveryone()}
                  >
                    <Trash2 size={15} />
                    {deletingMessage ? t.modals.deleting : t.modals.deleteForEveryone}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  disabled={deletingMessage}
                  onClick={confirmDeleteForMe}
                >
                  <Trash2 size={15} />
                  {t.modals.deleteForMe}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setDeleteTarget(null)}
                >
                  {t.modals.cancel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {profilePreview && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfilePreview(null); }}>
          <div className="modal-card profile-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-preview-title">
            <button className="icon-button profile-preview-close" onClick={() => setProfilePreview(null)} aria-label={t.modals.closeProfileAria}><X size={18} /></button>
            <Avatar src={profilePreview.avatar} name={profilePreview.name} size="lg" online={onlineUserIds.has(profilePreview.id)} />
            <span className="eyebrow">{t.modals.userProfileEyebrow}</span>
            <h2 id="profile-preview-title">{profilePreview.name}</h2>
            <span className="profile-preview-username">@{profilePreview.username}</span>
            <p>{profilePreview.bio ?? t.friends.defaultBio}</p>
            <div className="profile-preview-status">
              <span className={`status-dot${onlineUserIds.has(profilePreview.id) ? "" : " offline"}`} />
              {onlineUserIds.has(profilePreview.id) ? t.conversation.onlineNow : t.conversation.offline}
            </div>
            <button className="primary-button profile-preview-message" onClick={() => openConversation(profilePreview)}><MessageCircle size={16} /> {t.modals.startConversationBtn}</button>
          </div>
        </div>
      )}
      {toast && <div className="toast-message"><Check size={16} />{toast}<button onClick={() => setToast("")} aria-label={t.modals.closeToastAria}><X size={14} /></button></div>}
    </div>
  );
}

function WelcomeEmpty({ onCreate }: { onCreate: () => void }) {
  const [language] = useLanguagePreference();
  const t = getTranslations(language);
  return (
    <main className="welcome-empty">
      <div className="empty-art">
        <div className="empty-orbit orbit-a" /><div className="empty-orbit orbit-b" />
        <div className="empty-chat-icon"><MessageCircle size={40} strokeWidth={1.4} /><span /></div>
        <span className="floating-bubble bubble-a">{t.auth.sideBubbleOne}</span><span className="floating-bubble bubble-b">✨</span><span className="floating-bubble bubble-c">•••</span>
      </div>
      <span className="eyebrow">{t.welcome.eyebrow}</span>
      <h2>{t.welcome.titleTop}<br />{t.welcome.titleBottomPrefix}<span>{t.welcome.titleBottomAccent}</span></h2>
      <p>{t.welcome.copyLine1}<br />{t.welcome.copyLine2}</p>
      <button className="primary-button" onClick={onCreate}><Plus size={17} /> {t.welcome.cta}</button>
      <div className="empty-encryption"><span /> {t.welcome.footer}</div>
    </main>
  );
}

function EmptyPanel({ title, copy, action, onAction }: { title: string; copy: string; action?: string; onAction?: () => void }) {
  return <div className="empty-panel"><span className="empty-panel-icon"><UsersRound size={22} /></span><strong>{title}</strong><p>{copy}</p>{action && onAction && <button className="secondary-button" onClick={onAction}>{action}</button>}</div>;
}
