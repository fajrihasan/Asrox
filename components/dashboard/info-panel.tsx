"use client";

import {
  Bell,
  ChevronRight,
  Link2,
  LogOut,
  MoreHorizontal,
  Pencil,
  Pin,
  Search,
  Shield,
  ShieldCheck,
  UserMinus,
  UsersRound,
  X,
} from "lucide-react";
import { useState } from "react";
import type { ChatConversation, ChatParticipant } from "@/lib/chat-types";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";
import { Avatar } from "@/components/ui/avatar";

interface InfoPanelProps {
  conversation: ChatConversation;
  currentUserId: string;
  onClose: () => void;
  onAction: (message: string) => void;
  onAddMembers: () => void;
  onEditGroup: () => void;
  onLeaveGroup: () => void;
  onChangeMemberRole: (memberId: string, role: "admin" | "member") => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
}

export function InfoPanel({
  conversation,
  currentUserId,
  onClose,
  onAction,
  onAddMembers,
  onEditGroup,
  onLeaveGroup,
  onChangeMemberRole,
  onRemoveMember,
}: InfoPanelProps) {
  const [muted, setMuted] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [language] = useLanguagePreference();
  const t = getTranslations(language);
  const canManageGroup =
    conversation.currentUserRole === "owner" || conversation.currentUserRole === "admin";

  function canManageTarget(member: ChatParticipant) {
    if (member.id === currentUserId) return false;
    if (conversation.currentUserRole === "owner") return member.role !== "owner";
    if (conversation.currentUserRole === "admin") return member.role === "member";
    return false;
  }

  async function handleRoleChange(member: ChatParticipant) {
    const nextRole = member.role === "admin" ? "member" : "admin";
    setBusyMemberId(member.id);
    try {
      await onChangeMemberRole(member.id, nextRole);
      setActiveMemberId(null);
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleRemove(member: ChatParticipant) {
    setBusyMemberId(member.id);
    try {
      await onRemoveMember(member.id);
      setActiveMemberId(null);
    } finally {
      setBusyMemberId(null);
    }
  }

  return (
    <aside className="info-panel">
      <header className="info-panel-header">
        <strong>{t.infoPanel.title}</strong>
        <button className="icon-button" onClick={onClose} aria-label={t.infoPanel.closeAria}><X size={18} /></button>
      </header>
      <div className="profile-summary">
        <Avatar src={conversation.avatar} name={conversation.name} size="xl" group={conversation.kind === "group"} online={conversation.online} />
        <h2>{conversation.name}</h2>
        <p>{conversation.kind === "group" ? t.conversation.membersCount(conversation.members ?? 0) : `@${conversation.username ?? t.infoPanel.friendFallback}`}</p>
        <div className="profile-status">
          {conversation.online !== undefined && <span className={`status-dot${conversation.online ? "" : " offline"}`} />}
          {conversation.kind === "group"
            ? t.infoPanel.onlineCount(conversation.participants?.filter((p) => p.online).length ?? 0)
            : conversation.online === undefined
              ? t.conversation.onlineHidden
              : conversation.online
                ? t.conversation.onlineNow
                : t.conversation.offline}
        </div>
        <p className="profile-bio">{conversation.bio ?? t.infoPanel.defaultBio}</p>
        <div className="profile-actions">
          <button onClick={() => { setSearching((value) => !value); onAction(t.infoPanel.searchTip); }}><Search size={16} /> {searching ? t.infoPanel.searchMessages : t.infoPanel.search}</button>
          <button onClick={() => setMuted((value) => !value)}><Bell size={16} /> {muted ? t.infoPanel.unmute : t.infoPanel.mute}</button>
        </div>
      </div>

      <div className="info-section">
        <div className="info-section-heading">
          <span>{conversation.kind === "group" ? t.infoPanel.groupMembers : t.infoPanel.sharedFiles}</span>
          <ChevronRight size={16} />
        </div>
        {conversation.kind === "group" ? (
          <div className="member-list">
            {conversation.participants?.map((member) => {
              const manageable = canManageTarget(member);
              const isOpen = activeMemberId === member.id;
              const isBusy = busyMemberId === member.id;
              return (
                <div className="member-item" key={member.id}>
                  <div className="member-row">
                    <Avatar src={member.avatar} name={member.name} size="sm" online={member.online} />
                    <div>
                      <strong>
                        {member.name}
                        {member.id === currentUserId ? ` (${t.youPrefix})` : ""}
                      </strong>
                      <span>
                        {member.role === "owner" ? t.infoPanel.roleOwner : member.role === "admin" ? t.infoPanel.roleAdmin : t.infoPanel.roleMember}
                        {member.online ? " · Online" : ""}
                      </span>
                    </div>
                    {manageable && (
                      <button
                        aria-label={t.infoPanel.memberOptionsAria(member.name)}
                        onClick={() => setActiveMemberId((curr) => (curr === member.id ? null : member.id))}
                        disabled={isBusy}
                      >
                        <MoreHorizontal size={16} />
                      </button>
                    )}
                  </div>
                  {manageable && isOpen && (
                    <div className="member-menu">
                      {conversation.currentUserRole === "owner" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRoleChange(member)}
                        >
                          <ShieldCheck size={14} />
                          {member.role === "admin" ? t.infoPanel.makeMember : t.infoPanel.makeAdmin}
                        </button>
                      )}
                      <button
                        type="button"
                        className="danger-action"
                        disabled={isBusy}
                        onClick={() => void handleRemove(member)}
                      >
                        <UserMinus size={14} />
                        {t.infoPanel.removeFromGroup}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!conversation.participants?.length && <p>{t.infoPanel.membersUnavailable}</p>}
            {canManageGroup && <button className="add-member" onClick={onAddMembers}><UsersRound size={15} /> {t.infoPanel.addMembers}</button>}
          </div>
        ) : (
          <div className="shared-grid">{t.infoPanel.noSharedMedia}</div>
        )}
      </div>

      <div className="info-section">
        <div className="info-section-heading"><span>{t.infoPanel.conversationSettings}</span></div>
        <button className="info-setting" onClick={() => onAction(t.infoPanel.pinnedEmpty)}><Pin size={16} /> {t.infoPanel.pinnedMessages} <ChevronRight size={15} /></button>
        <button className="info-setting" onClick={() => onAction(t.infoPanel.sharedLinksToast)}><Link2 size={16} /> {t.infoPanel.sharedLinks} <ChevronRight size={15} /></button>
        {conversation.kind === "group" && canManageGroup && (
          <>
            <button className="info-setting" onClick={onEditGroup}><Pencil size={16} /> {t.infoPanel.editGroup} <ChevronRight size={15} /></button>
            <button className="info-setting" onClick={() => onAction(t.infoPanel.memberPermissionsToast)}><Shield size={16} /> {t.infoPanel.memberPermissions} <ChevronRight size={15} /></button>
          </>
        )}
        {conversation.kind === "group" && <button className="info-setting danger-setting" onClick={onLeaveGroup}><LogOut size={16} /> {t.infoPanel.leaveGroup} <ChevronRight size={15} /></button>}
      </div>
    </aside>
  );
}
