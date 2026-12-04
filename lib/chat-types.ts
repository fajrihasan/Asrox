export type ChatKind = "personal" | "group";
export type GroupRole = "owner" | "admin" | "member";
export type ThemeMode = "dark" | "light" | "system";
export type AppLanguage = "id" | "en";
export type AppSection =
  | "chats"
  | "friends"
  | "requests"
  | "notifications"
  | "profile"
  | "settings";

export type MessageDeliveryStatus = "pending" | "sent" | "delivered" | "read";

export interface ChatMessage {
  id: string;
  author: string;
  senderId?: string;
  text: string;
  time: string;
  createdAt?: string;
  mine: boolean;
  read?: boolean;
  status?: MessageDeliveryStatus;
  deleted?: boolean;
}

export interface ChatConversation {
  id: string;
  peerId?: string;
  kind: ChatKind;
  name: string;
  username?: string;
  avatar: string;
  preview: string;
  time: string;
  unread: number;
  online?: boolean;
  members?: number;
  currentUserRole?: GroupRole;
  bio?: string;
  participants?: ChatParticipant[];
  messages: ChatMessage[];
}

export interface Person {
  id: string;
  name: string;
  username: string;
  avatar: string;
  online?: boolean;
  bio?: string;
}

export interface ChatParticipant extends Person {
  role: GroupRole;
}

export interface NotificationPreferences {
  inAppAlerts: boolean;
  browserNotifications: boolean;
  soundEnabled: boolean;
  messagePreview: boolean;
}

export interface PrivacyPreferences {
  showOnlineStatus: boolean;
  readReceipts: boolean;
  allowFriendRequests: boolean;
  allowGroupInvites: boolean;
}

export interface UserPreferences {
  notifications: NotificationPreferences;
  privacy: PrivacyPreferences;
  motionEnabled: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  notifications: {
    inAppAlerts: true,
    browserNotifications: false,
    soundEnabled: true,
    messagePreview: true,
  },
  privacy: {
    showOnlineStatus: true,
    readReceipts: true,
    allowFriendRequests: true,
    allowGroupInvites: true,
  },
  motionEnabled: true,
};
