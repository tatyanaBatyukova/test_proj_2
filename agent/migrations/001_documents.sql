create table if not exists documents (
  id uuid primary key,
  thread_id text not null,
  title text not null,
  active_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists document_versions (
  id uuid primary key,
  document_id uuid not null references documents(id) on delete cascade,
  version_number integer not null,
  blocks jsonb not null,
  markdown text not null default '',
  source text not null check (source in ('agent', 'user', 'system')),
  parent_version_id uuid null,
  summary text null,
  created_at timestamptz not null default now(),
  unique(document_id, version_number)
);

create index if not exists idx_documents_thread_id on documents(thread_id);
create index if not exists idx_document_versions_document_id_created_at
  on document_versions(document_id, created_at desc);
