-- Add match abandoned fields to fixtures
alter table fixtures add column if not exists match_abandoned boolean not null default false;
alter table fixtures add column if not exists abandonment_notes text;
