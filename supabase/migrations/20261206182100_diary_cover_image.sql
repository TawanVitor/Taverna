alter table public.campaign_diaries
  add column if not exists cover_image_path text;

create or replace function public.diary_can_access_file(p_diary_id text, p_page_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.campaign_diaries d
    where d.id::text = p_diary_id
      and (
        (
          p_page_id = 'covers'
          and (
            d.master_id = auth.uid()
            or exists (
              select 1
              from public.diary_members m
              where m.diary_id = d.id and m.user_id = auth.uid()
            )
          )
        )
        or exists (
          select 1
          from public.diary_pages p
          where p.diary_id = d.id
            and p.id::text = p_page_id
            and (
              d.master_id = auth.uid()
              or (
                p.published
                and exists (
                  select 1
                  from public.diary_members m
                  where m.diary_id = d.id and m.user_id = auth.uid()
                )
              )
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
    from public.campaign_diaries d
    where d.id::text = p_diary_id
      and d.master_id = auth.uid()
      and (
        p_page_id = 'covers'
        or exists (
          select 1
          from public.diary_pages p
          where p.diary_id = d.id and p.id::text = p_page_id
        )
      )
  );
$$;
