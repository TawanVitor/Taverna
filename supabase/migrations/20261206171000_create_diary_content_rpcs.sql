create or replace function public.create_diary_folder(
  p_diary_id uuid,
  p_parent_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  created_folder public.diary_folders%rowtype;
begin
  if current_user_id is null then
    raise exception 'Sua sessão expirou. Entre novamente e tente criar a pasta.';
  end if;

  if not public.diary_is_master(p_diary_id) then
    raise exception 'Somente o mestre deste diário pode criar pastas.';
  end if;

  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Informe um nome para a pasta.';
  end if;

  insert into public.diary_folders (diary_id, parent_id, name)
  values (p_diary_id, p_parent_id, trim(p_name))
  returning * into created_folder;

  return to_jsonb(created_folder);
end;
$$;

create or replace function public.create_diary_page(
  p_diary_id uuid,
  p_folder_id uuid,
  p_title text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  created_page public.diary_pages%rowtype;
begin
  if current_user_id is null then
    raise exception 'Sua sessão expirou. Entre novamente e tente criar a página.';
  end if;

  if not public.diary_is_master(p_diary_id) then
    raise exception 'Somente o mestre deste diário pode criar páginas.';
  end if;

  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'Informe um título para a página.';
  end if;

  insert into public.diary_pages (diary_id, folder_id, title)
  values (p_diary_id, p_folder_id, trim(p_title))
  returning * into created_page;

  return to_jsonb(created_page);
end;
$$;

revoke all on function public.create_diary_folder(uuid, uuid, text) from public, anon;
revoke all on function public.create_diary_page(uuid, uuid, text) from public, anon;
grant execute on function public.create_diary_folder(uuid, uuid, text) to authenticated;
grant execute on function public.create_diary_page(uuid, uuid, text) to authenticated;
