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
