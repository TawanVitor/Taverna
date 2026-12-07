alter table public.diary_pages
  add column if not exists content_blocks jsonb;
