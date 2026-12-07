alter table public.diary_folders
  add column if not exists sort_order integer not null default 2147483647;

alter table public.diary_pages
  add column if not exists sort_order integer not null default 2147483647;

with tree_items as (
  select
    id,
    parent_id as folder_id,
    'folder'::text as kind,
    name as item_name,
    created_at as sort_time
  from public.diary_folders
  union all
  select
    id,
    folder_id,
    'page'::text as kind,
    title as item_name,
    coalesce(published_at, updated_at, created_at) as sort_time
  from public.diary_pages
),
ranked_items as (
  select
    id,
    kind,
    (row_number() over (
      partition by folder_id
      order by
        case when kind = 'folder' then 0 else 1 end,
        case when kind = 'folder' then item_name end asc nulls last,
        case when kind = 'page' then sort_time end desc nulls last,
        item_name asc,
        id
    ) - 1)::integer as sort_order
  from tree_items
)
update public.diary_folders f
set sort_order = ranked_items.sort_order
from ranked_items
where ranked_items.kind = 'folder'
  and ranked_items.id = f.id;

with tree_items as (
  select
    id,
    parent_id as folder_id,
    'folder'::text as kind,
    name as item_name,
    created_at as sort_time
  from public.diary_folders
  union all
  select
    id,
    folder_id,
    'page'::text as kind,
    title as item_name,
    coalesce(published_at, updated_at, created_at) as sort_time
  from public.diary_pages
),
ranked_items as (
  select
    id,
    kind,
    (row_number() over (
      partition by folder_id
      order by
        case when kind = 'folder' then 0 else 1 end,
        case when kind = 'folder' then item_name end asc nulls last,
        case when kind = 'page' then sort_time end desc nulls last,
        item_name asc,
        id
    ) - 1)::integer as sort_order
  from tree_items
)
update public.diary_pages p
set sort_order = ranked_items.sort_order
from ranked_items
where ranked_items.kind = 'page'
  and ranked_items.id = p.id;
