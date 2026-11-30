"use server";

import { z } from "zod";
import type { ChatConversation, ChatMessage, Person } from "@/lib/chat-types";
import { getConversationSummaries } from "@/lib/services/conversations";
import { createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();
const messageSchema = z.string().trim().min(1).max(4000);
const groupNameSchema = z.string().trim().min(1).max(80);

type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function searchUsersAction(query: string): Promise<ActionResult<Person[]>> {
  const username = query.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{2,24}$/.test(username)) return { ok: true, data: [] };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, full_name, avatar_url, bio")
    .ilike("username", `${username}%`)
    .neq("id", user.id)
    .limit(10);

  if (error) return { ok: false, error: "Pencarian pengguna belum dapat dilakukan." };

  return {
    ok: true,
    data: data.map((profile) => ({
      id: profile.id,
      name: profile.full_name ?? profile.username,
      username: profile.username,
      avatar: profile.avatar_url ?? "",
      online: false,
      bio: profile.bio ?? undefined,
    })),
  };
}

export async function loadConversationsAction(): Promise<ActionResult<ChatConversation[]>> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  return getConversationSummaries(supabase, user.id);
}

export async function openDirectConversationAction(
  targetUserId: string,
): Promise<ActionResult<string>> {
  if (!uuidSchema.safeParse(targetUserId).success) {
    return { ok: false, error: "Pengguna yang dipilih tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
  if (targetUserId === user.id) return { ok: false, error: "Kamu tidak dapat memulai chat dengan akun sendiri." };

  const { data: target, error: targetError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", targetUserId)
    .maybeSingle();

  if (targetError || !target) return { ok: false, error: "Pengguna tidak ditemukan." };

  const { data: memberships, error: membershipsError } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", user.id);

  if (membershipsError) return { ok: false, error: "Percakapan belum dapat dibuka." };

  const conversationIds = memberships.map((membership) => membership.conversation_id);
  if (conversationIds.length > 0) {
    const { data: directChats, error: directChatsError } = await supabase
      .from("conversations")
      .select("id, conversation_participants(user_id)")
      .eq("type", "direct")
      .in("id", conversationIds);

    if (directChatsError) return { ok: false, error: "Percakapan belum dapat dibuka." };

    const existing = directChats.find((conversation) =>
      conversation.conversation_participants.some(
        (participant) => participant.user_id === targetUserId,
      ),
    );

    if (existing) return { ok: true, data: existing.id };
  }

  const { data: conversationId, error: createError } = await supabase.rpc(
    "create_conversation",
    { conversation_type: "direct" },
  );

  if (createError || !conversationId) {
    return { ok: false, error: "Percakapan belum dapat dibuat." };
  }

  const { error: participantError } = await supabase.rpc(
    "add_conversation_participant",
    {
      target_conversation_id: conversationId,
      target_user_id: targetUserId,
    },
  );

  if (participantError) {
    return {
      ok: false,
      error: "Ruang percakapan dibuat, tetapi pengguna belum dapat ditambahkan.",
    };
  }

  return { ok: true, data: conversationId };
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function formatParticipantRpcError(error: { code?: string; message?: string }) {
  if (error.code === "23505") {
    return "Pengguna yang dipilih sudah menjadi anggota grup.";
  }
  if (error.code === "42501") {
    return "Kamu tidak memiliki izin untuk menambahkan anggota ke grup ini.";
  }
  if (error.code === "23503") {
    return "Pengguna yang dipilih tidak ditemukan.";
  }
  const detail = error.message?.trim();
  return detail
    ? `Sebagian anggota belum dapat ditambahkan: ${detail}`
    : "Sebagian anggota belum dapat ditambahkan.";
}

async function addParticipantsToConversation(
  supabase: SupabaseServerClient,
  conversationId: string,
  memberIds: string[],
): Promise<{ ok: true; addedCount: number } | { ok: false; error: string }> {
  let addedCount = 0;

  for (const memberId of memberIds) {
    const { error } = await supabase.rpc("add_conversation_participant", {
      target_conversation_id: conversationId,
      target_user_id: memberId,
    });

    if (error) {
      if (error.code === "23505") {
        continue;
      }
      console.error("[add_conversation_participant]", {
        conversationId,
        memberId,
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return { ok: false, error: formatParticipantRpcError(error) };
    }

    addedCount += 1;
  }

  return { ok: true, addedCount };
}

export async function createGroupAction(
  name: string,
  memberIds: string[],
): Promise<ActionResult<string>> {
  const validName = groupNameSchema.safeParse(name);
  const validMembers = z.array(uuidSchema).max(100).safeParse(memberIds);
  if (!validName.success || !validMembers.success) {
    return { ok: false, error: "Nama grup atau daftar anggota tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const uniqueMemberIds = [...new Set(validMembers.data)].filter((id) => id !== user.id);
  const { data: conversationId, error: createError } = await supabase.rpc(
    "create_conversation",
    { conversation_type: "group", conversation_name: validName.data },
  );

  if (createError || !conversationId) return { ok: false, error: "Grup belum dapat dibuat." };

  const added = await addParticipantsToConversation(supabase, conversationId, uniqueMemberIds);
  if (!added.ok) {
    return {
      ok: false,
      error: `Grup dibuat, tetapi ${added.error.charAt(0).toLowerCase()}${added.error.slice(1)}`,
    };
  }

  return { ok: true, data: conversationId };
}

export async function addConversationParticipantsAction(
  conversationId: string,
  memberIds: string[],
): Promise<ActionResult<undefined>> {
  if (!uuidSchema.safeParse(conversationId).success) {
    return { ok: false, error: "Percakapan yang dipilih tidak valid." };
  }
  const validMembers = z.array(uuidSchema).max(100).safeParse(memberIds);
  if (!validMembers.success) return { ok: false, error: "Daftar anggota tidak valid." };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("id, type, conversation_participants(user_id, role)")
    .eq("id", conversationId)
    .maybeSingle();

  if (conversationError) {
    console.error("[addConversationParticipantsAction] load conversation failed:", conversationError);
    return { ok: false, error: "Data grup belum dapat diperiksa." };
  }
  if (!conversation) {
    return { ok: false, error: "Grup tidak ditemukan." };
  }
  if (conversation.type !== "group") {
    return { ok: false, error: "Anggota hanya dapat ditambahkan ke percakapan grup." };
  }

  const callerMembership = conversation.conversation_participants.find(
    (participant) => participant.user_id === user.id,
  );
  if (
    !callerMembership ||
    (callerMembership.role !== "owner" && callerMembership.role !== "admin")
  ) {
    return { ok: false, error: "Hanya pemilik atau admin grup yang dapat menambahkan anggota." };
  }

  const existingIds = new Set(
    conversation.conversation_participants.map((participant) => participant.user_id),
  );
  const membersToAdd = [...new Set(validMembers.data)].filter(
    (id) => id !== user.id && !existingIds.has(id),
  );

  if (membersToAdd.length === 0) {
    return { ok: false, error: "Pengguna yang dipilih sudah menjadi anggota grup." };
  }

  const added = await addParticipantsToConversation(supabase, conversationId, membersToAdd);
  if (!added.ok) return added;
  if (added.addedCount === 0) {
    return { ok: false, error: "Pengguna yang dipilih sudah menjadi anggota grup." };
  }

  return { ok: true, data: undefined };
}

export async function sendMessageAction(
  conversationId: string,
  content: string,
): Promise<ActionResult<ChatMessage>> {
  if (!uuidSchema.safeParse(conversationId).success) {
    return { ok: false, error: "Percakapan yang dipilih tidak valid." };
  }
  const validContent = messageSchema.safeParse(content);
  if (!validContent.success) return { ok: false, error: "Pesan harus berisi 1–4000 karakter." };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: validContent.data,
      message_type: "text",
    })
    .select("id, content, created_at, sender_id")
    .single();

  if (error) return { ok: false, error: "Pesan belum dapat dikirim. Coba lagi." };

  const metadata = user.user_metadata;
  const author =
    typeof metadata.full_name === "string" && metadata.full_name
      ? metadata.full_name
      : typeof metadata.username === "string" && metadata.username
        ? metadata.username
        : "Kamu";

  return {
    ok: true,
    data: {
      id: data.id,
      author,
      senderId: user.id,
      text: data.content,
      time: new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(data.created_at)),
      createdAt: data.created_at,
      mine: true,
      read: false,
      deleted: false,
    },
  };
}

export async function editMessageAction(
  messageId: string,
  content: string,
): Promise<ActionResult<ChatMessage>> {
  if (!uuidSchema.safeParse(messageId).success) return { ok: false, error: "Pesan tidak valid." };
  const validContent = messageSchema.safeParse(content);
  if (!validContent.success) return { ok: false, error: "Pesan harus berisi 1–4000 karakter." };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { data, error } = await supabase
    .from("messages")
    .update({ content: validContent.data })
    .eq("id", messageId)
    .eq("sender_id", user.id)
    .is("deleted_at", null)
    .select("id, content, created_at, sender_id, deleted_at")
    .maybeSingle();

  if (error || !data) return { ok: false, error: "Pesan tidak dapat diedit." };

  const metadata = user.user_metadata;
  const author =
    typeof metadata.full_name === "string" && metadata.full_name
      ? metadata.full_name
      : typeof metadata.username === "string" && metadata.username
        ? metadata.username
        : "Kamu";

  return {
    ok: true,
    data: {
      id: data.id,
      author,
      senderId: user.id,
      text: data.content,
      time: new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(data.created_at)),
      createdAt: data.created_at,
      mine: true,
      deleted: Boolean(data.deleted_at),
    },
  };
}

const DELETE_FOR_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;

export async function deleteMessageForEveryoneAction(
  messageId: string,
): Promise<ActionResult<{ id: string; conversationId: string }>> {
  if (!uuidSchema.safeParse(messageId).success) {
    return { ok: false, error: "Pesan tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { data: existing, error: fetchError } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, created_at, deleted_at")
    .eq("id", messageId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Pesan tidak ditemukan." };
  }
  if (existing.sender_id !== user.id) {
    return { ok: false, error: "Kamu hanya dapat menghapus pesan milikmu sendiri." };
  }
  if (existing.deleted_at) {
    return { ok: true, data: { id: existing.id, conversationId: existing.conversation_id } };
  }

  const ageMs = Date.now() - new Date(existing.created_at).getTime();
  if (Number.isNaN(ageMs) || ageMs > DELETE_FOR_EVERYONE_WINDOW_MS) {
    return {
      ok: false,
      error: "Pesan yang sudah dikirim lebih dari 48 jam tidak dapat dihapus untuk semua orang.",
    };
  }

  const { error: rpcError } = await supabase.rpc("delete_message_for_everyone", {
    target_message_id: messageId,
  });

  if (rpcError) {
    // Fallback jika fungsi RPC belum dijalankan di SQL Editor (menggunakan policy update_own yang ada)
    if (rpcError.code === "PGRST202") {
      const { error: updateError } = await supabase
        .from("messages")
        .update({
          deleted_at: new Date().toISOString(),
          content: "Pesan ini telah dihapus",
        })
        .eq("id", messageId)
        .eq("sender_id", user.id)
        .is("deleted_at", null);

      if (updateError) {
        return { ok: false, error: `Pesan belum dapat dihapus: ${updateError.message}` };
      }
      return { ok: true, data: { id: existing.id, conversationId: existing.conversation_id } };
    }

    return { ok: false, error: rpcError.message || "Pesan belum dapat dihapus." };
  }

  return { ok: true, data: { id: existing.id, conversationId: existing.conversation_id } };
}

export async function markMessagesReadAction(
  conversationId: string,
  messageIds: string[],
): Promise<ActionResult<string[]>> {
  if (!uuidSchema.safeParse(conversationId).success) {
    return { ok: false, error: "Percakapan tidak valid." };
  }
  const validIds = z.array(uuidSchema).max(100).safeParse(messageIds);
  if (!validIds.success || validIds.data.length === 0) {
    return { ok: true, data: [] };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const uniqueIds = [...new Set(validIds.data)];
  const rows = uniqueIds.map((messageId) => ({
    message_id: messageId,
    user_id: user.id,
  }));

  const { error } = await supabase
    .from("message_reads")
    .upsert(rows, { onConflict: "message_id,user_id", ignoreDuplicates: true });

  if (error) {
    console.error("[markMessagesReadAction]", error);
    return { ok: false, error: "Status baca belum dapat disimpan." };
  }

  return { ok: true, data: uniqueIds };
}

export async function updateGroupMemberRoleAction(
  conversationId: string,
  targetUserId: string,
  role: "admin" | "member",
): Promise<ActionResult<undefined>> {
  if (!uuidSchema.safeParse(conversationId).success || !uuidSchema.safeParse(targetUserId).success) {
    return { ok: false, error: "Data grup atau anggota tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { error } = await supabase.rpc("update_group_member_role", {
    target_conversation_id: conversationId,
    target_user_id: targetUserId,
    new_role: role,
  });

  if (error) {
    if (error.code === "PGRST202") {
      return {
        ok: false,
        error: "Fungsi update_group_member_role belum ada di database. Jalankan supabase/migrations_features.sql di Supabase SQL Editor.",
      };
    }
    return { ok: false, error: error.message || "Peran anggota belum dapat diubah." };
  }

  return { ok: true, data: undefined };
}

export async function removeGroupParticipantAction(
  conversationId: string,
  targetUserId: string,
): Promise<ActionResult<undefined>> {
  if (!uuidSchema.safeParse(conversationId).success || !uuidSchema.safeParse(targetUserId).success) {
    return { ok: false, error: "Data grup atau anggota tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { error } = await supabase.rpc("remove_group_participant", {
    target_conversation_id: conversationId,
    target_user_id: targetUserId,
  });

  if (error) {
    if (error.code === "PGRST202") {
      return {
        ok: false,
        error: "Fungsi remove_group_participant belum ada di database. Jalankan supabase/migrations_features.sql di Supabase SQL Editor.",
      };
    }
    return { ok: false, error: error.message || "Anggota belum dapat dikeluarkan." };
  }

  return { ok: true, data: undefined };
}

export async function leaveGroupAction(
  conversationId: string,
): Promise<ActionResult<undefined>> {
  if (!uuidSchema.safeParse(conversationId).success) {
    return { ok: false, error: "Grup tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { error } = await supabase.rpc("leave_group", {
    target_conversation_id: conversationId,
  });

  if (error) {
    if (error.code === "PGRST202") {
      return {
        ok: false,
        error: "Fungsi leave_group belum ada di database. Jalankan supabase/migrations_features.sql di Supabase SQL Editor.",
      };
    }
    return { ok: false, error: error.message || "Belum dapat keluar dari grup." };
  }

  return { ok: true, data: undefined };
}
