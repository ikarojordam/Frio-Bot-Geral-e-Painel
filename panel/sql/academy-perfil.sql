-- Frio Academy: perfil (bio, capa, perfil público) e preferências de cada conta.
-- Só acrescenta uma tabela nova; pode rodar mais de uma vez.
create table if not exists academy_profiles (
  user_id uuid primary key,
  code text not null unique,
  bio text,
  cover_path text,
  cover_style text not null default 'frio',
  is_public boolean not null default false,
  show_progress boolean not null default true,
  show_achievements boolean not null default true,
  prefs jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table academy_profiles enable row level security;
