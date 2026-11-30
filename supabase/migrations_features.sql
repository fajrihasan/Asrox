-- =============================================================================
-- Asrox / Koneksi — Tambahan Fitur:
-- 1. Hapus pesan untuk semua orang (aturan maks. 48 jam)
-- 2. Pengelolaan anggota grup (ubah role admin/member, keluarkan anggota)
-- 3. Keluar dari grup (otomatis alihkan owner bila perlu)
-- 4. Policy & Realtime untuk tanda baca (message_reads) & anggota grup
-- Jalankan script ini di Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Hapus pesan untuk semua orang (maksimal 48 jam sejak dikirim)
-- -----------------------------------------------------------------------------
create or replace function public.delete_message_for_everyone(
  target_message_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  msg record;
begin
  if caller_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select id, conversation_id, sender_id, created_at, deleted_at
  into msg
  from public.messages
  where id = target_message_id;

  if not found then
    raise exception 'Pesan tidak ditemukan.' using errcode = '22023';
  end if;

  if msg.sender_id is distinct from caller_id then
    raise exception 'Kamu hanya dapat menghapus pesan milikmu sendiri.' using errcode = '42501';
  end if;

  if not public.is_conversation_participant(msg.conversation_id) then
    raise exception 'Kamu bukan anggota percakapan ini.' using errcode = '42501';
  end if;

  if msg.deleted_at is not null then
    return;
  end if;

  if now() - msg.created_at > interval '48 hours' then
    raise exception 'Pesan yang sudah dikirim lebih dari 48 jam tidak dapat dihapus untuk semua orang.' using errcode = '22023';
  end if;

  update public.messages
  set deleted_at = now(),
      content = 'Pesan ini telah dihapus',
      updated_at = now()
  where id = target_message_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Ubah role anggota grup (khusus Owner -> jadikan Admin / Anggota)
-- -----------------------------------------------------------------------------
create or replace function public.update_group_member_role(
  target_conversation_id uuid,
  target_user_id uuid,
  new_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  conv_type text;
  caller_role text;
  target_role text;
begin
  if caller_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if new_role not in ('admin', 'member') then
    raise exception 'Role tidak valid.' using errcode = '22023';
  end if;

  if target_user_id = caller_id then
    raise exception 'Tidak dapat mengubah role milik sendiri.' using errcode = '22023';
  end if;

  select type into conv_type
  from public.conversations
  where id = target_conversation_id;

  if conv_type is distinct from 'group' then
    raise exception 'Hanya berlaku untuk percakapan grup.' using errcode = '22023';
  end if;

  select role into caller_role
  from public.conversation_participants
  where conversation_id = target_conversation_id and user_id = caller_id;

  if caller_role is distinct from 'owner' then
    raise exception 'Hanya pemilik grup yang dapat mengubah peran anggota.' using errcode = '42501';
  end if;

  select role into target_role
  from public.conversation_participants
  where conversation_id = target_conversation_id and user_id = target_user_id;

  if target_role is null then
    raise exception 'Anggota tidak ditemukan di grup ini.' using errcode = '22023';
  end if;

  if target_role = 'owner' then
    raise exception 'Peran pemilik grup tidak dapat diubah.' using errcode = '42501';
  end if;

  update public.conversation_participants
  set role = new_role
  where conversation_id = target_conversation_id
    and user_id = target_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Keluarkan anggota dari grup (Owner -> admin/member; Admin -> member)
-- -----------------------------------------------------------------------------
create or replace function public.remove_group_participant(
  target_conversation_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  conv_type text;
  caller_role text;
  target_role text;
begin
  if caller_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if target_user_id = caller_id then
    raise exception 'Gunakan tombol keluar grup untuk keluar sendiri.' using errcode = '22023';
  end if;

  select type into conv_type
  from public.conversations
  where id = target_conversation_id;

  if conv_type is distinct from 'group' then
    raise exception 'Hanya berlaku untuk percakapan grup.' using errcode = '22023';
  end if;

  select role into caller_role
  from public.conversation_participants
  where conversation_id = target_conversation_id and user_id = caller_id;

  if caller_role not in ('owner', 'admin') then
    raise exception 'Hanya pemilik atau admin grup yang dapat mengeluarkan anggota.' using errcode = '42501';
  end if;

  select role into target_role
  from public.conversation_participants
  where conversation_id = target_conversation_id and user_id = target_user_id;

  if target_role is null then
    raise exception 'Anggota tidak ditemukan di grup ini.' using errcode = '22023';
  end if;

  if target_role = 'owner' or (caller_role = 'admin' and target_role = 'admin') then
    raise exception 'Kamu tidak memiliki izin untuk mengeluarkan anggota ini.' using errcode = '42501';
  end if;

  delete from public.conversation_participants
  where conversation_id = target_conversation_id
    and user_id = target_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Keluar dari grup (alihkan owner bila perlu, hapus grup jika kosong)
-- -----------------------------------------------------------------------------
create or replace function public.leave_group(
  target_conversation_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  conv_type text;
  caller_role text;
  next_owner_id uuid;
begin
  if caller_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select type into conv_type
  from public.conversations
  where id = target_conversation_id;

  if conv_type is distinct from 'group' then
    raise exception 'Hanya dapat keluar dari percakapan grup.' using errcode = '22023';
  end if;

  select role into caller_role
  from public.conversation_participants
  where conversation_id = target_conversation_id and user_id = caller_id;

  if caller_role is null then
    raise exception 'Kamu bukan anggota grup ini.' using errcode = '42501';
  end if;

  delete from public.conversation_participants
  where conversation_id = target_conversation_id
    and user_id = caller_id;

  if caller_role = 'owner' then
    select user_id into next_owner_id
    from public.conversation_participants
    where conversation_id = target_conversation_id
    order by case role when 'admin' then 0 else 1 end, joined_at asc
    limit 1;

    if next_owner_id is not null then
      update public.conversation_participants
      set role = 'owner'
      where conversation_id = target_conversation_id
        and user_id = next_owner_id;
    else
      delete from public.conversations
      where id = target_conversation_id;
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. RLS Policy untuk message_reads & profiles update
-- -----------------------------------------------------------------------------
alter table public.message_reads enable row level security;

drop policy if exists "message_reads_select_participant" on public.message_reads;
create policy "message_reads_select_participant"
  on public.message_reads for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = message_id
        and public.is_conversation_participant(m.conversation_id)
    )
  );

drop policy if exists "message_reads_insert_own" on public.message_reads;
create policy "message_reads_insert_own"
  on public.message_reads for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and public.is_conversation_participant(m.conversation_id)
    )
  );

drop policy if exists "message_reads_update_own" on public.message_reads;
create policy "message_reads_update_own"
  on public.message_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

grant select, insert, update on public.message_reads to authenticated;
grant select, update on public.profiles to authenticated;

revoke all on function public.delete_message_for_everyone(uuid) from public;
revoke all on function public.update_group_member_role(uuid, uuid, text) from public;
revoke all on function public.remove_group_participant(uuid, uuid) from public;
revoke all on function public.leave_group(uuid) from public;

grant execute on function public.delete_message_for_everyone(uuid) to authenticated;
grant execute on function public.update_group_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_group_participant(uuid, uuid) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Realtime Publication
-- -----------------------------------------------------------------------------
alter table public.conversation_participants replica identity full;
alter table public.messages replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_participants'
    ) then
      alter publication supabase_realtime add table public.conversation_participants;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
    ) then
      alter publication supabase_realtime add table public.conversations;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reads'
    ) then
      alter publication supabase_realtime add table public.message_reads;
    end if;
  end if;
end;
$$;
