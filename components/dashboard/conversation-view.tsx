"use client";

import {
  ArrowDown,
  CheckCheck,
  ChevronLeft,
  Clock,
  Info,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { ChatConversation, ChatMessage } from "@/lib/chat-types";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";
import { Avatar } from "@/components/ui/avatar";

interface ConversationViewProps {
  conversation: ChatConversation;
  loading?: boolean;
  onToggleDetails: () => void;
  onBack: () => void;
  onSend: (text: string) => Promise<boolean>;
  onDelete: (message: ChatMessage) => void;
  onEdit: (messageId: string, text: string) => Promise<boolean>;
}

const URL_PATTERN = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
const TRAILING_PUNCTUATION = /[.,!?;:)\]]+$/;

function renderMessageText(text: string) {
  const parts: Array<{ type: "text" | "link"; value: string; href?: string }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const rawMatch = match[0];
    if (start > lastIndex) {
      parts.push({ type: "text", value: text.slice(lastIndex, start) });
    }

    const trimmedUrl = rawMatch.replace(TRAILING_PUNCTUATION, "");
    const trailing = rawMatch.slice(trimmedUrl.length);
    const candidateHref = trimmedUrl.toLowerCase().startsWith("www.")
      ? `https://${trimmedUrl}`
      : trimmedUrl;

    let safeHref: string | undefined;
    try {
      const parsed = new URL(candidateHref);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        safeHref = parsed.href;
      }
    } catch {
      safeHref = undefined;
    }

    if (safeHref) {
      parts.push({ type: "link", value: trimmedUrl, href: safeHref });
    } else {
      parts.push({ type: "text", value: trimmedUrl });
    }

    if (trailing) {
      parts.push({ type: "text", value: trailing });
    }
    lastIndex = start + rawMatch.length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", value: text.slice(lastIndex) });
  }

  if (parts.length === 0) return text;

  return parts.map((part, index) =>
    part.type === "link" && part.href ? (
      <a
        key={`${part.href}-${index}`}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="message-link"
      >
        {part.value}
      </a>
    ) : (
      <Fragment key={index}>{part.value}</Fragment>
    ),
  );
}

export function ConversationView({
  conversation,
  loading = false,
  onToggleDetails,
  onBack,
  onSend,
  onDelete,
  onEdit,
}: ConversationViewProps) {
  const [draft, setDraft] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const lastConversationIdRef = useRef<string | null>(null);
  const lastMessageCountRef = useRef<number>(0);
  const [language] = useLanguagePreference();
  const t = getTranslations(language);

  const filteredMessages = useMemo(() => {
    const query = messageSearch.trim().toLocaleLowerCase();
    return conversation.messages.filter((message) =>
      message.text.toLocaleLowerCase().includes(query),
    );
  }, [conversation.messages, messageSearch]);

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    const feed = feedRef.current;
    if (!feed) return;
    feed.scrollTo({ top: feed.scrollHeight, behavior });
  };

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;

    const conversationChanged = lastConversationIdRef.current !== conversation.id;
    const messageCountChanged = lastMessageCountRef.current !== filteredMessages.length;
    const distanceFromBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
    const nearBottom = distanceFromBottom < 140;

    if (conversationChanged || (messageCountChanged && nearBottom)) {
      feed.scrollTo({
        top: feed.scrollHeight,
        behavior: conversationChanged ? "auto" : "smooth",
      });
    }

    lastConversationIdRef.current = conversation.id;
    lastMessageCountRef.current = filteredMessages.length;
  }, [conversation.id, filteredMessages.length, loading]);

  function handleFeedScroll() {
    const feed = feedRef.current;
    if (!feed) return;
    const distanceFromBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
    setShowScrollBottom(distanceFromBottom > 120);
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const saved = editing
      ? await onEdit(editing, text)
      : await onSend(text);
    if (!saved) return;

    if (editing) {
      setEditing(null);
    }
    setDraft("");
    setShowEmoji(false);
    window.requestAnimationFrame(() => scrollToBottom("smooth"));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <main className="conversation-panel">
      <header className="conversation-header">
        <button className="mobile-back" onClick={onBack} aria-label={t.conversation.backAria}><ChevronLeft size={18} /></button>
        <Avatar
          src={conversation.avatar}
          name={conversation.name}
          online={conversation.online}
          group={conversation.kind === "group"}
        />
        <button className="conversation-identity" onClick={onToggleDetails}>
          <strong>{conversation.name}</strong>
          <span className={conversation.kind === "personal" && conversation.online === false ? "offline-status-text" : undefined}>
            {conversation.kind === "group"
              ? t.conversation.membersCount(conversation.members ?? 0)
              : conversation.online === undefined
                ? t.conversation.onlineHidden
                : conversation.online
                  ? t.conversation.onlineNow
                  : t.conversation.offline}
          </span>
        </button>
        <div className="header-actions">
          <button
            className={`icon-button header-icon${searchOpen ? " selected" : ""}`}
            onClick={() => setSearchOpen((value) => !value)}
            aria-label={t.conversation.searchInChat}
            title={t.conversation.searchInChat}
          >
            {searchOpen ? <X size={19} /> : <Search size={19} />}
          </button>
          <button className="icon-button header-icon hide-small" aria-label={t.conversation.voiceCallSoon} title={t.conversation.voiceCallSoon} disabled>
            <Phone size={18} />
          </button>
          <button className="icon-button header-icon hide-small" aria-label={t.conversation.videoCallSoon} title={t.conversation.videoCallSoon} disabled>
            <Video size={19} />
          </button>
          <span className="header-divider" />
          <button
            className="icon-button header-icon info-toggle"
            onClick={onToggleDetails}
            aria-label={t.conversation.chatDetails}
            title={t.conversation.chatDetails}
          >
            <Info size={19} />
          </button>
          <button className="icon-button header-icon hide-small" aria-label={t.conversation.more} onClick={onToggleDetails}>
            <MoreHorizontal size={20} />
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="message-search-bar">
          <Search size={16} />
          <input
            autoFocus
            value={messageSearch}
            onChange={(event) => setMessageSearch(event.target.value)}
            placeholder={t.conversation.searchPlaceholder}
            aria-label={t.conversation.searchPlaceholder}
          />
          <span>{t.conversation.resultsCount(filteredMessages.length)}</span>
          <button className="icon-button" onClick={() => { setMessageSearch(""); setSearchOpen(false); }}>
            <X size={16} />
          </button>
        </div>
      )}

      <div ref={feedRef} onScroll={handleFeedScroll} className="message-feed" aria-live="polite">
        {loading && <div className="message-no-results">{t.conversation.loadingHistory}</div>}
        {filteredMessages.map((message, index) => {
          const previous = filteredMessages[index - 1];
          const showAuthor = conversation.kind === "group" && (!previous || previous.author !== message.author);
          const participantAvatar = conversation.participants?.find(
            (participant) => participant.id === message.senderId,
          )?.avatar;
          return (
            <div key={message.id} className={`message-row ${message.mine ? "mine" : "theirs"}`}>
              {!message.mine && conversation.kind === "group" && (
                <Avatar src={participantAvatar ?? conversation.avatar} name={message.author} size="sm" />
              )}
              <div className="message-stack">
                {showAuthor && <span className="message-author">{message.author}</span>}
                <div className="message-with-actions">
                  <div className={`message-bubble ${message.mine ? "mine-bubble" : "theirs-bubble"}${message.deleted ? " deleted-message" : ""}`}>
                    {message.deleted ? t.deletedMessageText : renderMessageText(message.text)}
                  </div>
                  <div className="message-actions">
                    {message.mine && !message.deleted && (
                      <button
                        title={t.conversation.edit}
                        aria-label={t.conversation.editAria}
                        onClick={() => { setDraft(message.text); setEditing(message.id); }}
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                    <button
                      title={t.conversation.delete}
                      aria-label={t.conversation.deleteAria}
                      onClick={() => onDelete(message)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <span className="message-meta">
                  {message.time}
                  {message.mine && !message.deleted && (
                    (() => {
                      if (message.status === "pending") return <Clock size={13} className="msg-status-pending" />;
                      if (message.read) return <CheckCheck size={14} className="read-check" />;
                      return <CheckCheck size={14} className="msg-status-sent" />;
                    })()
                  )}
                </span>
              </div>
            </div>
          );
        })}
        {!loading && filteredMessages.length === 0 && (messageSearch.trim()
          ? <div className="message-no-results">{t.conversation.noSearchMatch}</div>
          : <div className="conversation-empty"><span><MessageCircle size={21} /></span><strong>{t.conversation.emptyTitle}</strong><p>{t.conversation.emptyCopy}</p></div>)}
      </div>

      <div className="composer-wrap">
        {editing && (
          <div className="editing-hint">
            <span>{t.conversation.editingHint}</span>
            <button onClick={() => { setEditing(null); setDraft(""); }}>{t.conversation.cancel}</button>
          </div>
        )}
        {showEmoji && (
          <div className="emoji-popover">
            {["😊", "😂", "❤️", "🙌", "✨", "👋", "🥹", "🎉"].map((emoji) => (
              <button key={emoji} onClick={() => setDraft((value) => `${value}${emoji}`)}>{emoji}</button>
            ))}
          </div>
        )}
        <form className="message-composer" onSubmit={submitMessage}>
          <button type="button" className="icon-button composer-tool" aria-label={t.conversation.attachmentUnavailable} title={t.conversation.attachmentHint} disabled>
            <Paperclip size={19} />
          </button>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.conversation.writeMessagePlaceholder}
            aria-label={t.conversation.writeMessageAria}
            rows={1}
          />
          <div className="composer-tools">
            <button type="button" className={`icon-button composer-tool${showEmoji ? " selected" : ""}`} onClick={() => setShowEmoji((value) => !value)} aria-label={t.conversation.addEmojiAria}>
              <Smile size={19} />
            </button>
            <button type="submit" className="send-button" disabled={!draft.trim()} aria-label={t.conversation.sendAria}>
              <Send size={17} />
            </button>
          </div>
        </form>
        <div className="composer-caption">{t.conversation.composerHintLeft} <span>·</span> {t.conversation.composerHintRight}</div>
      </div>
      <button
        type="button"
        className={`scroll-bottom${showScrollBottom ? " visible" : ""}`}
        onClick={() => scrollToBottom("smooth")}
        aria-label={t.conversation.scrollToBottomAria}
      >
        <ArrowDown size={16} />
      </button>
    </main>
  );
}
