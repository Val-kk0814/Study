create table folders(id uuid primary key default gen_random_uuid(), parent_id uuid references folders on delete cascade, name text not null);
create table cards(id uuid primary key default gen_random_uuid(), folder_id uuid references folders on delete cascade, front text, back text, source text, starred bool default false, ease real default 2.5, interval int default 0, reps int default 0, due timestamptz default now(), created_at timestamptz default now());
create table reviews(id bigserial primary key, card_id uuid references cards on delete cascade, folder_id uuid references folders on delete cascade, correct bool, at timestamptz default now());
alter table folders enable row level security; alter table cards enable row level security; alter table reviews enable row level security;
create policy "auth" on folders for all to authenticated using(true) with check(true);
create policy "auth" on cards for all to authenticated using(true) with check(true);
create policy "auth" on reviews for all to authenticated using(true) with check(true);
