"use client";

import { Archive, Search, SlidersHorizontal, UserRoundPlus, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import type { ChatConversation } from "@/lib/chat-types";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";
import { Avatar } from "@/components/ui/avatar";

type ChatFilter = "all" | "unread" | "personal" | "groups";

interface ChatListProps {
  chats: ChatConversation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreateChat: () => void;
  onCreateGroup: () => void;
  onSearchPeople: () => void;
}

export function ChatList({
  chats,
  selectedId,
  onSelect,
  onCreateChat,
  onCreateGroup,
  onSearchPeople,
}: ChatListProps) {
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [search, setSearch] = useState("");
  const [language] = useLanguagePreference();
  const t = getTranslations(language);

  const filters: { id: ChatFilter; label: string }[] = [
    { id: "all", label: t.chatList.filters.all },
    { id: "unread", label: t.chatList.filters.unread },
    { id: "personal", label: t.chatList.filters.personal },
    { id: "groups", label: t.chatList.filters.groups },
  ];

  const visibleChats = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return chats.filter((chat) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "unread" && chat.unread > 0) ||
        (filter === "personal" && chat.kind === "personal") ||
        (filter === "groups" && chat.kind === "group");
      const matchesSearch =
        !query ||
        chat.name.toLocaleLowerCase().includes(query) ||
        chat.preview.toLocaleLowerCase().includes(query) ||
        chat.username?.toLocaleLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [chats, filter, search]);

  return (
    <aside className="chat-list-panel">
      <div className="chat-list-heading">
        <div>
          <span className="eyebrow">{t.chatList.eyebrow}</span>
          <h1>{t.chatList.title}</h1>
        </div>
        <button
          className="icon-button subtle-button"
          aria-label={t.chatList.unreadToggleTitle}
          title={t.chatList.unreadToggleTitle}
          onClick={() => setFilter((current) => current === "unread" ? "all" : "unread")}
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>

      <label className="search-field">
        <Search size={16} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t.chatList.searchPlaceholder}
          aria-label={t.chatList.searchAria}
        />
        {search && (
          <button type="button" className="search-clear" onClick={() => setSearch("")}>
            {t.chatList.clearSearch}
          </button>
        )}
      </label>

      <div className="quick-actions">
        <button className="quick-action" onClick={onCreateChat}>
          <span className="quick-action-icon indigo-icon"><UserRoundPlus size={16} /></span>
          {t.chatList.newChat}
        </button>
        <button className="quick-action" onClick={onCreateGroup}>
          <span className="quick-action-icon cyan-icon"><UsersRound size={16} /></span>
          {t.chatList.newGroup}
        </button>
      </div>

      <div className="filter-row" role="tablist" aria-label={t.chatList.filterAria}>
        {filters.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={filter === item.id}
            className={`filter-chip${filter === item.id ? " selected" : ""}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="conversation-list">
        <div className="list-section-label">
          <span>{t.chatList.recent}</span>
          <span className="count-label">{visibleChats.length}</span>
        </div>
        {visibleChats.map((chat) => (
          <button
            key={chat.id}
            className={`conversation-item${selectedId === chat.id ? " active" : ""}`}
            onClick={() => onSelect(chat.id)}
          >
            <Avatar
              src={chat.avatar}
              name={chat.name}
              online={chat.online}
              group={chat.kind === "group"}
            />
            <span className="conversation-copy">
              <span className="conversation-title-row">
                <span className="conversation-name">{chat.name}</span>
                <span className="conversation-time">{chat.time}</span>
              </span>
              <span className="conversation-preview-row">
                <span className="conversation-preview">{chat.preview}</span>
                {chat.unread > 0 && <span className="unread-count">{chat.unread}</span>}
              </span>
            </span>
          </button>
        ))}
        {visibleChats.length === 0 && (
          <div className="list-empty">
            {chats.length === 0 ? <UsersRound size={20} /> : <Search size={20} />}
            <strong>{chats.length === 0 ? t.chatList.noConversations : t.chatList.notFound}</strong>
            <span>{chats.length === 0 ? t.chatList.noConversationsHint : t.chatList.notFoundHint}</span>
            <button onClick={onSearchPeople}>{chats.length === 0 ? t.chatList.searchUsers : t.chatList.findPeople}</button>
          </div>
        )}
        <button className="archived-link" onClick={onSearchPeople}>
          <Archive size={15} />
          {t.chatList.archivedAndNew}
        </button>
      </div>
    </aside>
  );
}
