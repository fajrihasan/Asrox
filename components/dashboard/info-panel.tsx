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
        <strong>Detail</strong>
        <button className="icon-button" onClick={onClose} aria-label="Tutup detail"><X size={18} /></button>
      </header>
      <div className="profile-summary">
        <Avatar src={conversation.avatar} name={conversation.name} size="xl" group={conversation.kind === "group"} online={conversation.online} />
        <h2>{conversation.name}</h2>
        <p>{conversation.kind === "group" ? `${conversation.members ?? 0} anggota` : `@${conversation.username ?? "teman"}`}</p>
        <div className="profile-status">
          {conversation.online !== undefined && <span className={`status-dot${conversation.online ? "" : " offline"}`} />}
          {conversation.kind === "group"
            ? `${conversation.participants?.filter((p) => p.online).length ?? 0} sedang online`
            : conversation.online === undefined
              ? "Status online disembunyikan"
              : conversation.online
                ? "Sedang online"
                : "Offline"}
        </div>
        <p className="profile-bio">{conversation.bio ?? "Menciptakan kenangan baik bersama."}</p>
        <div className="profile-actions">
          <button onClick={() => { setSearching((value) => !value); onAction("Gunakan tombol pencarian di bagian atas untuk mencari pesan."); }}><Search size={16} /> {searching ? "Cari pesan" : "Cari"}</button>
          <button onClick={() => setMuted((value) => !value)}><Bell size={16} /> {muted ? "Aktifkan suara" : "Bisukan"}</button>
        </div>
      </div>

      <div className="info-section">
        <div className="info-section-heading">
          <span>{conversation.kind === "group" ? "Anggota grup" : "File bersama"}</span>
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
                        {member.id === currentUserId ? " (Kamu)" : ""}
                      </strong>
                      <span>
                        {member.role === "owner" ? "Pemilik" : member.role === "admin" ? "Admin" : "Anggota"}
                        {member.online ? " · Online" : ""}
                      </span>
                    </div>
                    {manageable && (
                      <button
                        aria-label={`Opsi untuk ${member.name}`}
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
                          {member.role === "admin" ? "Jadikan anggota biasa" : "Jadikan admin"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="danger-action"
                        disabled={isBusy}
                        onClick={() => void handleRemove(member)}
                      >
                        <UserMinus size={14} />
                        Keluarkan dari grup
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!conversation.participants?.length && <p>Daftar anggota belum tersedia.</p>}
            {canManageGroup && <button className="add-member" onClick={onAddMembers}><UsersRound size={15} /> Tambah anggota</button>}
          </div>
        ) : (
          <div className="shared-grid">Belum ada media yang dibagikan.</div>
        )}
      </div>

      <div className="info-section">
        <div className="info-section-heading"><span>Pengaturan percakapan</span></div>
        <button className="info-setting" onClick={() => onAction("Belum ada pesan yang disematkan.")}><Pin size={16} /> Pesan disematkan <ChevronRight size={15} /></button>
        <button className="info-setting" onClick={() => onAction("Tautan bersama akan muncul di sini.")}><Link2 size={16} /> Tautan bersama <ChevronRight size={15} /></button>
        {conversation.kind === "group" && canManageGroup && (
          <>
            <button className="info-setting" onClick={onEditGroup}><Pencil size={16} /> Edit grup <ChevronRight size={15} /></button>
            <button className="info-setting" onClick={() => onAction("Pemilik & Admin dapat menambah dan mengelola anggota grup.")}><Shield size={16} /> Izin anggota <ChevronRight size={15} /></button>
          </>
        )}
        {conversation.kind === "group" && <button className="info-setting danger-setting" onClick={onLeaveGroup}><LogOut size={16} /> Keluar dari grup <ChevronRight size={15} /></button>}
      </div>
    </aside>
  );
}
