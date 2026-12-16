-- Run once in Supabase SQL Editor to enable storing both identifiers.
alter table public.releases add column if not exists isrc text;
alter table public.releases add column if not exists upc text;

-- Backfill the existing single identifier into its matching new column.
update public.releases
set isrc = case when identifier_type = 'ISRC' then identifier else isrc end,
    upc  = case when identifier_type = 'UPC'  then identifier else upc  end
where isrc is null or upc is null;
