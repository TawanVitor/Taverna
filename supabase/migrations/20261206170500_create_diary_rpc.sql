create or replace function public.create_campaign_diary(
  p_name text,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  created_diary public.campaign_diaries%rowtype;
begin
  if current_user_id is null then
    raise exception 'Sua sessão expirou. Entre novamente e tente criar o diário.';
  end if;

  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Informe um nome para o diário.';
  end if;

  insert into public.campaign_diaries (name, description, master_id)
  values (trim(p_name), nullif(trim(coalesce(p_description, '')), ''), current_user_id)
  returning * into created_diary;

  return to_jsonb(created_diary);
end;
$$;

revoke all on function public.create_campaign_diary(text, text) from public, anon;
grant execute on function public.create_campaign_diary(text, text) to authenticated;
