-- UPC and ISRC are no longer required by LINK-TO-MIDAMA release creation.
-- Keep legacy columns for backward compatibility with existing releases.
alter table public.releases alter column identifier drop not null;
alter table public.releases alter column identifier_type set default 'UPC';
alter table public.releases alter column identifier_type drop not null;
