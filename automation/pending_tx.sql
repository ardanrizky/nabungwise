create table if not exists pending_tx (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  type text not null check (type in ('in', 'out')),
  amount bigint not null check (amount > 0),
  date text not null,
  cat text not null default 'Lainnya',
  note text,
  source_msg_id text not null,
  ts bigint,
  created_at timestamptz default now(),
  unique (user_id, source_msg_id)
);

alter table pending_tx enable row level security;

create policy "User can manage own pending_tx"
on pending_tx for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
