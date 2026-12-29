-- Vexline Supabase PostgreSQL Schema (prefixed with vexline_* to safely share an existing Supabase project)

create extension if not exists "pgcrypto";

create table if not exists public.vexline_scans (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  repo text not null,
  commit_sha text not null,
  status text not null check (status in ('queued', 'running', 'done', 'failed')),
  raw_vuln_count integer not null default 0,
  reachable_vuln_count integer not null default 0,
  pruned_vuln_count integer not null default 0,
  kev_count integer not null default 0,
  bsi_score integer not null default 0,
  report_json jsonb not null,
  summary_json jsonb,
  sbom_json jsonb,
  vex_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists vexline_scans_owner_repo_created_idx
  on public.vexline_scans (owner, repo, created_at desc);

create index if not exists vexline_scans_created_idx
  on public.vexline_scans (created_at desc);

create table if not exists public.vexline_benchmark_repos (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  repo text not null,
  category text not null,
  stars integer not null default 0,
  latest_scan_id uuid references public.vexline_scans(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (owner, repo)
);

create index if not exists vexline_benchmark_repos_latest_scan_idx
  on public.vexline_benchmark_repos (latest_scan_id);

create table if not exists public.vexline_waitlist_leads (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  repo_url text,
  source text not null default 'report',
  created_at timestamptz not null default now()
);

-- Enable RLS on all exposed public tables (server-side API routes use SUPABASE_SERVICE_ROLE_KEY)
alter table public.vexline_scans enable row level security;
alter table public.vexline_benchmark_repos enable row level security;
alter table public.vexline_waitlist_leads enable row level security;


-- ============================================================================
-- Vexline Cloud Beta Schema (Phases A, B, C)
-- Zero-Source-Code 10-Year Immutable Release Vault & Daily 24h ENISA KEV Watch
-- ============================================================================

create table if not exists public.vexline_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.vexline_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.vexline_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists vexline_sessions_user_idx on public.vexline_sessions (user_id);
create index if not exists vexline_sessions_expires_idx on public.vexline_sessions (expires_at);

create table if not exists public.vexline_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  plan text not null default 'starter_beta' check (plan in ('free', 'starter_beta', 'starter', 'growth', 'enterprise')),
  max_projects integer not null default 5,
  slack_webhook_url text,
  alert_emails text[] not null default '{}',
  trust_portal_enabled boolean not null default false,
  trust_portal_headline text,
  created_at timestamptz not null default now()
);

create table if not exists public.vexline_org_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  user_id uuid not null references public.vexline_users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index if not exists vexline_org_members_user_idx on public.vexline_org_members (user_id);

create table if not exists public.vexline_org_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  email text,
  role text not null default 'member' check (role in ('admin', 'member')),
  token_hash text not null unique,
  invited_by uuid references public.vexline_users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists vexline_org_invites_org_idx on public.vexline_org_invites (org_id);
create index if not exists vexline_org_invites_invited_by_idx on public.vexline_org_invites (invited_by);

create table if not exists public.vexline_api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  created_by uuid references public.vexline_users(id) on delete set null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists vexline_api_keys_org_idx on public.vexline_api_keys (org_id);
create index if not exists vexline_api_keys_created_by_idx on public.vexline_api_keys (created_by);

create table if not exists public.vexline_projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  slug text not null,
  display_name text not null,
  repo_provider text not null default 'ci-sync' check (repo_provider in ('github', 'gitlab', 'bitbucket', 'on-prem', 'ci-sync')),
  paths_redacted boolean not null default false,
  created_at timestamptz not null default now(),
  unique (org_id, slug)
);
create index if not exists vexline_projects_org_idx on public.vexline_projects (org_id);

create table if not exists public.vexline_releases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  project_id uuid not null references public.vexline_projects(id) on delete restrict,
  tag_name text not null,
  commit_sha text not null,
  ecosystems text[] not null default '{}',
  paths_redacted boolean not null default false,
  total_deps integer not null default 0,
  reachable_deps integer not null default 0,
  raw_vuln_count integer not null default 0,
  reachable_vuln_count integer not null default 0,
  pruned_vuln_count integer not null default 0,
  kev_count integer not null default 0,
  bsi_score integer not null default 0,
  sbom_sha256 text not null,
  vex_sha256 text not null,
  annex_sha256 text not null,
  storage_prefix text not null,
  reachable_purls jsonb not null default '[]'::jsonb,
  summary_json jsonb not null default '{}'::jsonb,
  locked_at timestamptz not null default now(),
  retain_until timestamptz not null default (now() + interval '10 years'),
  unique (project_id, tag_name)
);
create index if not exists vexline_releases_org_locked_idx on public.vexline_releases (org_id, locked_at desc);
create index if not exists vexline_releases_project_locked_idx on public.vexline_releases (project_id, locked_at desc);

create or replace function public.vexline_enforce_release_immutability()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.retain_until > now() then
      raise exception 'Vexline 10-Year Release Vault record % is legally locked until % (EU CRA Art. 13.13)', old.id, old.retain_until;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Vexline 10-Year Release Vault record % is immutable; publish a new release tag instead', old.id;
  end if;

  return new;
end;
$$;

drop trigger if exists vexline_releases_immutable_trg on public.vexline_releases;
create trigger vexline_releases_immutable_trg
before update or delete on public.vexline_releases
for each row execute function public.vexline_enforce_release_immutability();

create table if not exists public.vexline_kev_alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.vexline_orgs(id) on delete cascade,
  project_id uuid not null references public.vexline_projects(id) on delete cascade,
  release_id uuid not null references public.vexline_releases(id) on delete cascade,
  vuln_id text not null,
  package_name text not null,
  package_version text not null,
  purl text not null,
  severity text not null default 'CRITICAL',
  is_kev boolean not null default false,
  summary text not null,
  call_sites text[] not null default '{}',
  enisa_deadline_at timestamptz,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'filed_enisa', 'resolved')),
  slack_notified_at timestamptz,
  email_notified_at timestamptz,
  detected_at timestamptz not null default now(),
  unique (release_id, vuln_id)
);
create index if not exists vexline_kev_alerts_org_detected_idx on public.vexline_kev_alerts (org_id, detected_at desc);
create index if not exists vexline_kev_alerts_project_idx on public.vexline_kev_alerts (project_id);
create index if not exists vexline_kev_alerts_release_idx on public.vexline_kev_alerts (release_id);

alter table public.vexline_users enable row level security;
alter table public.vexline_sessions enable row level security;
alter table public.vexline_orgs enable row level security;
alter table public.vexline_org_members enable row level security;
alter table public.vexline_org_invites enable row level security;
alter table public.vexline_api_keys enable row level security;
alter table public.vexline_projects enable row level security;
alter table public.vexline_releases enable row level security;
alter table public.vexline_kev_alerts enable row level security;
