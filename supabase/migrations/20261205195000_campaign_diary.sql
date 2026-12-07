create table if not exists public.campaign_diaries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  master_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.space_invites (
  code text primary key,
  space_type text not null check (space_type in ('session', 'diary')),
  session_id uuid references public.sessions(id) on delete cascade,
  diary_id uuid references public.campaign_diaries(id) on delete cascade,
  constraint space_invites_one_target check (
    (space_type = 'session' and session_id is not null and diary_id is null)
    or (space_type = 'diary' and diary_id is not null and session_id is null)
  )
);

insert into public.space_invites (code, space_type, session_id)
select invite_code, 'session', id
from public.sessions
where invite_code is not null
on conflict (code) do nothing;

create table if not exists public.diary_members (
  diary_id uuid not null references public.campaign_diaries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (diary_id, user_id)
);

create table if not exists public.diary_folders (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.campaign_diaries(id) on delete cascade,
  parent_id uuid references public.diary_folders(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.diary_pages (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.campaign_diaries(id) on delete cascade,
  folder_id uuid references public.diary_folders(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 180),
  content_html text not null default '',
  image_paths text[] not null default '{}',
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page_id uuid not null references public.diary_pages(id) on delete cascade,
  content text not null check (length(trim(content)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  diary_id uuid not null references public.campaign_diaries(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (user_id, diary_id, name)
);

create table if not exists public.diary_page_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  page_id uuid not null references public.diary_pages(id) on delete cascade,
  tag_id uuid not null references public.diary_tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, page_id, tag_id)
);

create table if not exists public.diary_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page_id uuid not null references public.diary_pages(id) on delete cascade,
  start_offset integer not null check (start_offset >= 0),
  end_offset integer not null check (end_offset > start_offset),
  selected_text text not null check (length(selected_text) > 0),
  color text not null default '#f0d95c'
    check (color in ('#f0d95c', '#8dd8a5', '#91c9ef', '#e9a1ce')),
  created_at timestamptz not null default now()
);

create index if not exists diary_folders_diary_parent_idx
  on public.diary_folders (diary_id, parent_id);
create index if not exists diary_pages_diary_folder_idx
  on public.diary_pages (diary_id, folder_id, published, published_at desc);
create index if not exists diary_notes_page_user_idx
  on public.diary_notes (page_id, user_id);
create index if not exists diary_highlights_page_user_idx
  on public.diary_highlights (page_id, user_id, start_offset);

create or replace function public.generate_diary_invite_code()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
begin
  loop
    select string_agg(substr(alphabet, floor(random() * length(alphabet) + 1)::integer, 1), '')
      into candidate
      from generate_series(1, 5);

    exit when not exists (
      select 1 from public.space_invites where code = candidate
    );
  end loop;

  return candidate;
end;
$$;

create or replace function public.set_diary_invite_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.invite_code is null or trim(new.invite_code) = '' then
    new.invite_code := public.generate_diary_invite_code();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_diary_invite_code on public.campaign_diaries;
create trigger trg_set_diary_invite_code
before insert on public.campaign_diaries
for each row execute function public.set_diary_invite_code();

create or replace function public.register_diary_invite()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.space_invites (code, space_type, diary_id)
  values (new.invite_code, 'diary', new.id);
  return new;
end;
$$;

drop trigger if exists trg_register_diary_invite on public.campaign_diaries;
create trigger trg_register_diary_invite
after insert on public.campaign_diaries
for each row execute function public.register_diary_invite();

create or replace function public.ensure_session_invite_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  candidate text;
begin
  if new.invite_code is null
     or exists (
       select 1 from public.space_invites
       where code = new.invite_code
         and session_id is distinct from new.id
     ) then
    loop
      candidate := upper(substr(md5(random()::text), 1, 3))
        || '-' || floor(random() * 900 + 100)::integer::text;
      exit when not exists (
        select 1 from public.space_invites where code = candidate
      );
    end loop;
    new.invite_code := candidate;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ensure_session_invite_code on public.sessions;
create trigger trg_ensure_session_invite_code
before insert or update of invite_code on public.sessions
for each row execute function public.ensure_session_invite_code();

create or replace function public.sync_session_invite()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and old.invite_code is not distinct from new.invite_code then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.invite_code is distinct from new.invite_code then
    delete from public.space_invites
    where code = old.invite_code and session_id = old.id;
  end if;

  insert into public.space_invites (code, space_type, session_id)
  values (new.invite_code, 'session', new.id);
  return new;
end;
$$;

drop trigger if exists trg_sync_session_invite on public.sessions;
create trigger trg_sync_session_invite
after insert or update of invite_code on public.sessions
for each row execute function public.sync_session_invite();

create or replace function public.diary_is_master(p_diary_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.campaign_diaries d
    where d.id = p_diary_id and d.master_id = auth.uid()
  );
$$;

create or replace function public.diary_can_read(p_diary_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.campaign_diaries d
    where d.id = p_diary_id
      and (
        d.master_id = auth.uid()
        or exists (
          select 1 from public.diary_members m
          where m.diary_id = d.id and m.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.diary_can_read_page(p_page_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.diary_pages p
    join public.campaign_diaries d on d.id = p.diary_id
    where p.id = p_page_id
      and (
        d.master_id = auth.uid()
        or (
          p.published
          and exists (
            select 1 from public.diary_members m
            where m.diary_id = d.id and m.user_id = auth.uid()
          )
        )
      )
  );
$$;

create or replace function public.diary_can_read_folder(p_folder_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with recursive descendants(id) as (
    select f.id from public.diary_folders f where f.id = p_folder_id
    union all
    select child.id
    from public.diary_folders child
    join descendants parent on child.parent_id = parent.id
  )
  select exists (
    select 1
    from public.diary_folders f
    join public.campaign_diaries d on d.id = f.diary_id
    where f.id = p_folder_id
      and (
        d.master_id = auth.uid()
        or (
          exists (
            select 1 from public.diary_members m
            where m.diary_id = d.id and m.user_id = auth.uid()
          )
          and exists (
            select 1 from public.diary_pages p
            join descendants child_folder on child_folder.id = p.folder_id
            where p.diary_id = d.id and p.published
          )
        )
      )
  );
$$;

create or replace function public.diary_can_access_file(p_diary_id text, p_page_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.diary_pages p
    join public.campaign_diaries d on d.id = p.diary_id
    where d.id::text = p_diary_id
      and p.id::text = p_page_id
      and (
        d.master_id = auth.uid()
        or (
          p.published
          and exists (
            select 1 from public.diary_members m
            where m.diary_id = d.id and m.user_id = auth.uid()
          )
        )
      )
  );
$$;

create or replace function public.diary_can_manage_file(p_diary_id text, p_page_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.diary_pages p
    join public.campaign_diaries d on d.id = p.diary_id
    where d.id::text = p_diary_id
      and p.id::text = p_page_id
      and d.master_id = auth.uid()
  );
$$;

create or replace function public.diary_can_use_tag(p_tag_id uuid, p_page_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.diary_tags t
    join public.diary_pages p on p.diary_id = t.diary_id
    where t.id = p_tag_id
      and p.id = p_page_id
      and t.user_id = auth.uid()
      and public.diary_can_read_page(p.id)
  );
$$;

create or replace function public.validate_diary_folder()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  parent_diary_id uuid;
begin
  if new.parent_id is not null then
    select diary_id into parent_diary_id
    from public.diary_folders where id = new.parent_id;

    if parent_diary_id is null or parent_diary_id <> new.diary_id then
      raise exception 'A pasta pai precisa pertencer ao mesmo diário.';
    end if;

    if tg_op = 'UPDATE' and exists (
      with recursive ancestors(id, parent_id) as (
        select f.id, f.parent_id
        from public.diary_folders f
        where f.id = new.parent_id
        union all
        select parent.id, parent.parent_id
        from public.diary_folders parent
        join ancestors child on parent.id = child.parent_id
      )
      select 1 from ancestors where id = new.id
    ) then
      raise exception 'Uma pasta não pode ser movida para dentro de si mesma.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_diary_folder on public.diary_folders;
create trigger trg_validate_diary_folder
before insert or update of diary_id, parent_id on public.diary_folders
for each row execute function public.validate_diary_folder();

create or replace function public.validate_diary_page_folder()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.folder_id is not null and not exists (
    select 1 from public.diary_folders f
    where f.id = new.folder_id and f.diary_id = new.diary_id
  ) then
    raise exception 'A pasta precisa pertencer ao mesmo diário da página.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_diary_page_folder on public.diary_pages;
create trigger trg_validate_diary_page_folder
before insert or update of diary_id, folder_id on public.diary_pages
for each row execute function public.validate_diary_page_folder();

create or replace function public.set_diary_page_timestamps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if new.published then
    if tg_op = 'INSERT' then
      new.published_at := now();
    elsif not old.published then
      new.published_at := now();
    end if;
  else
    new.published_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_diary_page_timestamps on public.diary_pages;
create trigger trg_set_diary_page_timestamps
before insert or update on public.diary_pages
for each row execute function public.set_diary_page_timestamps();

create or replace function public.join_space_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  invite public.space_invites%rowtype;
  result jsonb;
  target_name text;
  target_description text;
  target_master_id uuid;
  target_id uuid;
  is_master boolean := false;
begin
  if current_user_id is null then
    raise exception 'Entre na sua conta antes de usar um código.';
  end if;

  select * into invite
  from public.space_invites
  where code = upper(trim(p_code));

  if not found then
    raise exception 'Código não encontrado. Confira o código e tente novamente.';
  end if;

  if invite.space_type = 'diary' then
    select d.id, d.name, d.description, d.master_id
      into target_id, target_name, target_description, target_master_id
    from public.campaign_diaries d
    where d.id = invite.diary_id;

    if target_id is null then
      raise exception 'Este diário não está mais disponível.';
    end if;

    is_master := target_master_id = current_user_id;
    if not is_master then
      insert into public.diary_members (diary_id, user_id)
      values (target_id, current_user_id)
      on conflict (diary_id, user_id) do nothing;
    end if;

    result := jsonb_build_object(
      'space_type', 'diary',
      'id', target_id,
      'name', target_name,
      'description', target_description,
      'master_id', target_master_id,
      'is_master', is_master,
      'invite_code', invite.code
    );
  else
    select s.id, s.name, s.description, s.master_id
      into target_id, target_name, target_description, target_master_id
    from public.sessions s
    where s.id = invite.session_id;

    if target_id is null then
      raise exception 'Esta mesa não está mais disponível.';
    end if;

    is_master := target_master_id = current_user_id;
    result := jsonb_build_object(
      'space_type', 'session',
      'id', target_id,
      'name', target_name,
      'description', target_description,
      'master_id', target_master_id,
      'is_master', is_master,
      'invite_code', invite.code
    );
  end if;

  return result;
end;
$$;

alter table public.campaign_diaries enable row level security;
alter table public.space_invites enable row level security;
alter table public.diary_members enable row level security;
alter table public.diary_folders enable row level security;
alter table public.diary_pages enable row level security;
alter table public.diary_notes enable row level security;
alter table public.diary_tags enable row level security;
alter table public.diary_page_tags enable row level security;
alter table public.diary_highlights enable row level security;

drop policy if exists diary_read on public.campaign_diaries;
create policy diary_read on public.campaign_diaries
for select to authenticated using (public.diary_can_read(id));
drop policy if exists diary_create on public.campaign_diaries;
create policy diary_create on public.campaign_diaries
for insert to authenticated with check (master_id = auth.uid());
drop policy if exists diary_update on public.campaign_diaries;
create policy diary_update on public.campaign_diaries
for update to authenticated using (public.diary_is_master(id))
with check (public.diary_is_master(id));
drop policy if exists diary_delete on public.campaign_diaries;
create policy diary_delete on public.campaign_diaries
for delete to authenticated using (public.diary_is_master(id));

drop policy if exists diary_member_read on public.diary_members;
create policy diary_member_read on public.diary_members
for select to authenticated
using (user_id = auth.uid() or public.diary_is_master(diary_id));

drop policy if exists diary_folder_read on public.diary_folders;
create policy diary_folder_read on public.diary_folders
for select to authenticated using (public.diary_can_read_folder(id));
drop policy if exists diary_folder_create on public.diary_folders;
create policy diary_folder_create on public.diary_folders
for insert to authenticated with check (public.diary_is_master(diary_id));
drop policy if exists diary_folder_update on public.diary_folders;
create policy diary_folder_update on public.diary_folders
for update to authenticated using (public.diary_is_master(diary_id))
with check (public.diary_is_master(diary_id));
drop policy if exists diary_folder_delete on public.diary_folders;
create policy diary_folder_delete on public.diary_folders
for delete to authenticated using (public.diary_is_master(diary_id));

drop policy if exists diary_page_read on public.diary_pages;
create policy diary_page_read on public.diary_pages
for select to authenticated using (public.diary_can_read_page(id));
drop policy if exists diary_page_create on public.diary_pages;
create policy diary_page_create on public.diary_pages
for insert to authenticated with check (public.diary_is_master(diary_id));
drop policy if exists diary_page_update on public.diary_pages;
create policy diary_page_update on public.diary_pages
for update to authenticated using (public.diary_is_master(diary_id))
with check (public.diary_is_master(diary_id));
drop policy if exists diary_page_delete on public.diary_pages;
create policy diary_page_delete on public.diary_pages
for delete to authenticated using (public.diary_is_master(diary_id));

drop policy if exists diary_note_read on public.diary_notes;
create policy diary_note_read on public.diary_notes
for select to authenticated
using (user_id = auth.uid() and public.diary_can_read_page(page_id));
drop policy if exists diary_note_create on public.diary_notes;
create policy diary_note_create on public.diary_notes
for insert to authenticated
with check (user_id = auth.uid() and public.diary_can_read_page(page_id));
drop policy if exists diary_note_update on public.diary_notes;
create policy diary_note_update on public.diary_notes
for update to authenticated
using (user_id = auth.uid() and public.diary_can_read_page(page_id))
with check (user_id = auth.uid() and public.diary_can_read_page(page_id));
drop policy if exists diary_note_delete on public.diary_notes;
create policy diary_note_delete on public.diary_notes
for delete to authenticated
using (user_id = auth.uid() and public.diary_can_read_page(page_id));

drop policy if exists diary_tag_read on public.diary_tags;
create policy diary_tag_read on public.diary_tags
for select to authenticated
using (user_id = auth.uid() and public.diary_can_read(diary_id));
drop policy if exists diary_tag_create on public.diary_tags;
create policy diary_tag_create on public.diary_tags
for insert to authenticated
with check (user_id = auth.uid() and public.diary_can_read(diary_id));
drop policy if exists diary_tag_update on public.diary_tags;
create policy diary_tag_update on public.diary_tags
for update to authenticated
using (user_id = auth.uid() and public.diary_can_read(diary_id))
with check (user_id = auth.uid() and public.diary_can_read(diary_id));
drop policy if exists diary_tag_delete on public.diary_tags;
create policy diary_tag_delete on public.diary_tags
for delete to authenticated
using (user_id = auth.uid() and public.diary_can_read(diary_id));

drop policy if exists diary_page_tag_read on public.diary_page_tags;
create policy diary_page_tag_read on public.diary_page_tags
for select to authenticated
using (
  user_id = auth.uid()
  and public.diary_can_read_page(page_id)
  and public.diary_can_use_tag(tag_id, page_id)
);
drop policy if exists diary_page_tag_create on public.diary_page_tags;
create policy diary_page_tag_create on public.diary_page_tags
for insert to authenticated
with check (
  user_id = auth.uid()
  and public.diary_can_read_page(page_id)
  and public.diary_can_use_tag(tag_id, page_id)
);
drop policy if exists diary_page_tag_delete on public.diary_page_tags;
create policy diary_page_tag_delete on public.diary_page_tags
for delete to authenticated
using (
  user_id = auth.uid()
  and public.diary_can_read_page(page_id)
  and public.diary_can_use_tag(tag_id, page_id)
);

drop policy if exists diary_highlight_read on public.diary_highlights;
create policy diary_highlight_read on public.diary_highlights
for select to authenticated
using (user_id = auth.uid() and public.diary_can_read_page(page_id));
drop policy if exists diary_highlight_create on public.diary_highlights;
create policy diary_highlight_create on public.diary_highlights
for insert to authenticated
with check (user_id = auth.uid() and public.diary_can_read_page(page_id));
drop policy if exists diary_highlight_delete on public.diary_highlights;
create policy diary_highlight_delete on public.diary_highlights
for delete to authenticated
using (user_id = auth.uid() and public.diary_can_read_page(page_id));

grant select, insert, update, delete on public.campaign_diaries to authenticated;
grant select on public.diary_members to authenticated;
grant select, insert, update, delete on public.diary_folders to authenticated;
grant select, insert, update, delete on public.diary_pages to authenticated;
grant select, insert, update, delete on public.diary_notes to authenticated;
grant select, insert, update, delete on public.diary_tags to authenticated;
grant select, insert, delete on public.diary_page_tags to authenticated;
grant select, insert, delete on public.diary_highlights to authenticated;

revoke all on public.space_invites from anon, authenticated;
revoke all on function public.generate_diary_invite_code() from public, anon, authenticated;
revoke all on function public.set_diary_invite_code() from public, anon, authenticated;
revoke all on function public.register_diary_invite() from public, anon, authenticated;
revoke all on function public.ensure_session_invite_code() from public, anon, authenticated;
revoke all on function public.sync_session_invite() from public, anon, authenticated;
revoke all on function public.validate_diary_folder() from public, anon, authenticated;
revoke all on function public.validate_diary_page_folder() from public, anon, authenticated;
revoke all on function public.set_diary_page_timestamps() from public, anon, authenticated;

revoke all on function public.diary_is_master(uuid) from public, anon;
revoke all on function public.diary_can_read(uuid) from public, anon;
revoke all on function public.diary_can_read_page(uuid) from public, anon;
revoke all on function public.diary_can_read_folder(uuid) from public, anon;
revoke all on function public.diary_can_access_file(text, text) from public, anon;
revoke all on function public.diary_can_manage_file(text, text) from public, anon;
revoke all on function public.diary_can_use_tag(uuid, uuid) from public, anon;
grant execute on function public.diary_is_master(uuid) to authenticated;
grant execute on function public.diary_can_read(uuid) to authenticated;
grant execute on function public.diary_can_read_page(uuid) to authenticated;
grant execute on function public.diary_can_read_folder(uuid) to authenticated;
grant execute on function public.diary_can_access_file(text, text) to authenticated;
grant execute on function public.diary_can_manage_file(text, text) to authenticated;
grant execute on function public.diary_can_use_tag(uuid, uuid) to authenticated;

revoke all on function public.join_space_by_code(text) from public, anon;
grant execute on function public.join_space_by_code(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campaign-diary-images',
  'campaign-diary-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists diary_image_read on storage.objects;
create policy diary_image_read on storage.objects
for select to authenticated
using (
  bucket_id = 'campaign-diary-images'
  and public.diary_can_access_file(
    split_part(name, '/', 1),
    split_part(name, '/', 2)
  )
);
drop policy if exists diary_image_create on storage.objects;
create policy diary_image_create on storage.objects
for insert to authenticated
with check (
  bucket_id = 'campaign-diary-images'
  and public.diary_can_manage_file(
    split_part(name, '/', 1),
    split_part(name, '/', 2)
  )
);
drop policy if exists diary_image_update on storage.objects;
create policy diary_image_update on storage.objects
for update to authenticated
using (
  bucket_id = 'campaign-diary-images'
  and public.diary_can_manage_file(
    split_part(name, '/', 1),
    split_part(name, '/', 2)
  )
)
with check (
  bucket_id = 'campaign-diary-images'
  and public.diary_can_manage_file(
    split_part(name, '/', 1),
    split_part(name, '/', 2)
  )
);
drop policy if exists diary_image_delete on storage.objects;
create policy diary_image_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'campaign-diary-images'
  and public.diary_can_manage_file(
    split_part(name, '/', 1),
    split_part(name, '/', 2)
  )
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'diary_pages'
  ) then
    execute 'alter publication supabase_realtime add table public.diary_pages';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'diary_folders'
  ) then
    execute 'alter publication supabase_realtime add table public.diary_folders';
  end if;
end;
$$;
