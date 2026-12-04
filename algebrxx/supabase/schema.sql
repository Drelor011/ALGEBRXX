-- ALGEBRXX — схема базы данных Supabase.
-- Выполните файл целиком в SQL Editor проекта (SQL Editor → New query → Run).
-- Повторный запуск безопасен: политики и функции пересоздаются, данные не трогаются.
--
-- Принцип доступа: каждая операция разрешена только тем, кто имеет на неё право.
-- Читать сообщение может лишь участник беседы, отправлять — только от своего имени
-- и только в своей беседе, менять профиль — только его владелец. Анонимный ключ
-- без входа в аккаунт не получает ничего.

-- ============================================================================
-- [profiles] Профили: создаются триггером при регистрации, редактируются самим пользователем
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null constraint profiles_username_check check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default '',
  avatar_url text,
  about text not null default '',
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke update on public.profiles from authenticated;
grant update (username, display_name, avatar_url, about, last_seen_at) on public.profiles to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (true);

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles for insert to authenticated with check (auth.uid() = id);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- ============================================================================
-- [conversations] Беседы (личные и группы) и участники
-- ============================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('dm', 'group')),
  title text not null default '',
  avatar_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

-- Проверка участия для политик самой таблицы участников. Запрос к таблице из её
-- же политики PostgreSQL считает бесконечной рекурсией, поэтому функция
-- выполняется с правами владельца (внутри неё RLS не применяется), а вызывать
-- её может только вошедший пользователь.
create or replace function public.is_conversation_member_id(p_conversation_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = p_conversation_id and m.user_id = auth.uid()
  );
$$;

revoke execute on function public.is_conversation_member_id(uuid) from public, anon;
grant execute on function public.is_conversation_member_id(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;

-- Создавать беседы напрямую нельзя: только через функции start_dm и create_group.
-- Изменять можно лишь название и аватар, и только участникам.
revoke update on public.conversations from authenticated;
grant update (title, avatar_url) on public.conversations to authenticated;
revoke update on public.conversation_members from authenticated;

drop policy if exists conversations_select_members on public.conversations;
create policy conversations_select_members on public.conversations for select to authenticated
  using (public.is_conversation_member_id(id));

drop policy if exists conversations_update_members on public.conversations;
create policy conversations_update_members on public.conversations for update to authenticated
  using (public.is_conversation_member_id(id))
  with check (public.is_conversation_member_id(id));

-- Видеть состав участников могут только сами участники этой беседы.
drop policy if exists members_select on public.conversation_members;
create policy members_select on public.conversation_members for select to authenticated using (
  auth.uid() = user_id or public.is_conversation_member_id(conversation_id)
);

-- Добавлять участников может только участник этой беседы, и только от своего имени.
drop policy if exists members_insert on public.conversation_members;
create policy members_insert on public.conversation_members for insert to authenticated with check (
  added_by = auth.uid() and public.is_conversation_member_id(conversation_id)
);

-- Выйти из беседы может любой её участник; удалять других — только создатель группы.
drop policy if exists members_delete on public.conversation_members;
create policy members_delete on public.conversation_members for delete to authenticated using (
  auth.uid() = user_id
  or exists (
    select 1 from public.conversations c
    where c.id = conversation_members.conversation_id and c.created_by = auth.uid()
  )
);

-- ============================================================================
-- [messages] Сообщения и реакции
-- ============================================================================
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('text', 'image', 'voice', 'sticker')),
  body text not null default '',
  media_url text,
  mime_type text,
  meta jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_body_check check (deleted or (
    (type = 'text' and char_length(btrim(body)) between 1 and 4000)
    or (type = 'sticker' and char_length(body) between 1 and 40)
    or (type in ('image', 'voice') and media_url is not null)
  ))
);

create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);

create table if not exists public.reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists reactions_message_idx on public.reactions (message_id);

alter table public.messages enable row level security;
alter table public.reactions enable row level security;

-- Сообщение нельзя переписать: разрешено только пометить своё как удалённое.
revoke update on public.messages from authenticated;
grant update (deleted, body, media_url, mime_type, meta) on public.messages to authenticated;
revoke update on public.reactions from authenticated;

drop policy if exists messages_select_members on public.messages;
create policy messages_select_members on public.messages for select to authenticated using (
  exists (select 1 from public.conversation_members m where m.conversation_id = messages.conversation_id and m.user_id = auth.uid())
);

drop policy if exists messages_insert_members on public.messages;
create policy messages_insert_members on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and deleted = false
  and exists (select 1 from public.conversation_members m where m.conversation_id = messages.conversation_id and m.user_id = auth.uid())
);

drop policy if exists messages_update_own on public.messages;
create policy messages_update_own on public.messages for update to authenticated
  using (sender_id = auth.uid()) with check (sender_id = auth.uid());

drop policy if exists reactions_select_members on public.reactions;
create policy reactions_select_members on public.reactions for select to authenticated using (
  exists (
    select 1
    from public.messages mm
    join public.conversation_members m on m.conversation_id = mm.conversation_id and m.user_id = auth.uid()
    where mm.id = reactions.message_id
  )
);

drop policy if exists reactions_insert_self on public.reactions;
create policy reactions_insert_self on public.reactions for insert to authenticated with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.messages mm
    join public.conversation_members m on m.conversation_id = mm.conversation_id and m.user_id = auth.uid()
    where mm.id = reactions.message_id and mm.deleted = false
  )
);

drop policy if exists reactions_delete_self on public.reactions;
create policy reactions_delete_self on public.reactions for delete to authenticated using (user_id = auth.uid());

-- ============================================================================
-- [functions] Действия из нескольких шагов: выполняются атомарно от имени БД
-- ============================================================================
-- Проверка участия в беседе по текстовому идентификатору (нужна политикам хранилища).
-- Выполняется с правами вызывающего, поэтому видит только собственные строки участника.
create or replace function public.is_conversation_member(p_conversation_id text) returns boolean
language sql stable as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id::text = p_conversation_id and m.user_id = auth.uid()
  );
$$;

drop function if exists public.start_dm(uuid);
drop function if exists public.create_group(text, uuid[], text);
drop function if exists public.mark_read(uuid);

-- Личный чат: находит существующий или создаёт новый ровно с двумя участниками.
create function public.start_dm(target_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  existing uuid;
  new_id uuid;
begin
  if me is null then raise exception 'Требуется вход в аккаунт'; end if;
  if target_id is null or target_id = me then raise exception 'Нельзя начать чат с самим собой'; end if;
  if not exists (select 1 from public.profiles where id = target_id) then raise exception 'Пользователь не найден'; end if;

  -- Замок не даёт двум одновременным запросам создать два личных чата с одной парой.
  perform pg_advisory_xact_lock(hashtextextended(least(me::text, target_id::text) || greatest(me::text, target_id::text), 0));

  select c.id into existing
  from public.conversations c
  where c.type = 'dm'
    and exists (select 1 from public.conversation_members a where a.conversation_id = c.id and a.user_id = me)
    and exists (select 1 from public.conversation_members b where b.conversation_id = c.id and b.user_id = target_id);
  if existing is not null then return existing; end if;

  insert into public.conversations (id, type, title, created_by)
  values (gen_random_uuid(), 'dm', '', me) returning id into new_id;
  insert into public.conversation_members (conversation_id, user_id, added_by)
  values (new_id, me, me), (new_id, target_id, me);
  return new_id;
end $$;

-- Групповой чат: беседа и список участников создаются одной транзакцией.
create function public.create_group(p_title text, p_member_ids uuid[], p_avatar_url text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  new_id uuid;
begin
  if me is null then raise exception 'Требуется вход в аккаунт'; end if;
  p_title := btrim(coalesce(p_title, ''));
  if char_length(p_title) not between 1 and 40 then raise exception 'Название группы: от 1 до 40 символов'; end if;

  select array_agg(distinct x) into p_member_ids
  from unnest(coalesce(p_member_ids, '{}')) x
  where x is not null and x <> me and exists (select 1 from public.profiles where id = x);
  if cardinality(coalesce(p_member_ids, '{}')) > 50 then raise exception 'В группе не больше 50 участников'; end if;

  insert into public.conversations (id, type, title, avatar_url, created_by)
  values (gen_random_uuid(), 'group', p_title, p_avatar_url, me) returning id into new_id;
  insert into public.conversation_members (conversation_id, user_id, added_by)
  select new_id, x, me from unnest(coalesce(p_member_ids, '{}') || me) x;
  return new_id;
end $$;

-- Отметка прочтения: обновляет только собственную строку участника.
create function public.mark_read(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Требуется вход в аккаунт'; end if;
  update public.conversation_members
  set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid();
end $$;

revoke execute on function public.start_dm(uuid) from public, anon;
revoke execute on function public.create_group(text, uuid[], text) from public, anon;
revoke execute on function public.mark_read(uuid) from public, anon;
grant execute on function public.start_dm(uuid) to authenticated;
grant execute on function public.create_group(text, uuid[], text) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;

-- ============================================================================
-- [trigger] Профиль создаётся автоматически при регистрации
-- ============================================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text;
  n integer := 0;
begin
  v_username := lower(coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), 'user_' || left(new.id::text, 8)));
  v_username := regexp_replace(v_username, '[^a-z0-9_]', '', 'g');
  if v_username !~ '^[a-z0-9_]{3,24}$' then v_username := 'user_' || left(new.id::text, 8); end if;
  while exists (select 1 from public.profiles where username = v_username) loop
    n := n + 1;
    v_username := left(v_username, 20) || '_' || n;
  end loop;
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 32));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- [storage] Файлы: аватары публичные, вложения доступны только участникам беседы
-- ============================================================================
insert into storage.buckets (id, name, public) values
  ('avatars', 'avatars', true),
  ('media', 'media', false)
on conflict (id) do update set public = excluded.public;

-- Аватары: читать могут вошедшие, загружать и заменять — только в свою папку.
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated using (bucket_id = 'avatars');

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Вложения лежат в папках вида «<id беседы>/<файл>». Работа с файлом (в том числе
-- получение подписанной ссылки) разрешена только участникам этой беседы.
drop policy if exists media_select_members on storage.objects;
create policy media_select_members on storage.objects for select to authenticated using (
  bucket_id = 'media' and public.is_conversation_member((storage.foldername(name))[1])
);

drop policy if exists media_insert_members on storage.objects;
create policy media_insert_members on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_conversation_member((storage.foldername(name))[1]));

drop policy if exists media_update_members on storage.objects;
create policy media_update_members on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_conversation_member((storage.foldername(name))[1]))
  with check (bucket_id = 'media' and public.is_conversation_member((storage.foldername(name))[1]));

-- ============================================================================
-- [realtime] Таблицы, изменения которых клиенты получают мгновенно
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array['conversations', 'conversation_members', 'messages', 'reactions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
