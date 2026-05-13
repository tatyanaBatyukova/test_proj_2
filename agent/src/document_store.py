import json
import os
import uuid
from contextlib import contextmanager
from typing import Any

import psycopg


CREATE_DOCUMENTS_TABLE_SQL = """
create table if not exists documents (
  id uuid primary key,
  thread_id text not null,
  title text not null,
  active_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
"""

CREATE_DOCUMENT_VERSIONS_TABLE_SQL = """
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
"""

CREATE_INDEXES_SQL = """
create index if not exists idx_documents_thread_id on documents(thread_id);
create index if not exists idx_document_versions_document_id_created_at
  on document_versions(document_id, created_at desc);
"""


class DocumentStore:
    def __init__(self):
        self.database_url = os.getenv("DOCUMENT_DATABASE_URL")
        self._is_setup = False

    @property
    def enabled(self) -> bool:
        return bool(self.database_url)

    @contextmanager
    def _connection(self):
        if not self.database_url:
            raise RuntimeError("DOCUMENT_DATABASE_URL is not configured.")
        with psycopg.connect(self.database_url) as conn:
            yield conn

    def setup(self):
        if not self.enabled or self._is_setup:
            return
        with self._connection() as conn:
            with conn.cursor() as cur:
                cur.execute(CREATE_DOCUMENTS_TABLE_SQL)
                cur.execute(CREATE_DOCUMENT_VERSIONS_TABLE_SQL)
                cur.execute(CREATE_INDEXES_SQL)
            conn.commit()
        self._is_setup = True

    def create_document(
        self,
        *,
        thread_id: str,
        title: str,
        blocks: list[dict[str, Any]],
        markdown: str,
        source: str,
        summary: str | None = None,
    ) -> dict[str, Any]:
        self.setup()
        document_id = str(uuid.uuid4())
        version_id = str(uuid.uuid4())
        version_number = 1
        with self._connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    insert into documents (id, thread_id, title, active_version_id)
                    values (%s, %s, %s, %s)
                    """,
                    (document_id, thread_id, title, version_id),
                )
                cur.execute(
                    """
                    insert into document_versions
                    (id, document_id, version_number, blocks, markdown, source, parent_version_id, summary)
                    values (%s, %s, %s, %s::jsonb, %s, %s, %s, %s)
                    """,
                    (
                        version_id,
                        document_id,
                        version_number,
                        json.dumps(blocks),
                        markdown,
                        source,
                        None,
                        summary,
                    ),
                )
            conn.commit()
        return {
            "document_id": document_id,
            "active_version_id": version_id,
            "version_number": version_number,
        }

    def get_active_document(self, thread_id: str) -> dict[str, Any] | None:
        self.setup()
        with self._connection() as conn:
            with conn.cursor(row_factory=psycopg.rows.dict_row) as cur:
                cur.execute(
                    """
                    select d.id as document_id,
                           d.title as title,
                           d.active_version_id as active_version_id,
                           v.version_number as version_number,
                           v.blocks as blocks,
                           v.markdown as markdown,
                           v.source as source,
                           v.created_at as created_at
                    from documents d
                    join document_versions v on v.id = d.active_version_id
                    where d.thread_id = %s
                    order by d.updated_at desc
                    limit 1
                    """,
                    (thread_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return {
                    "document_id": str(row["document_id"]),
                    "title": row["title"],
                    "active_version_id": str(row["active_version_id"]),
                    "version_number": int(row["version_number"]),
                    "blocks": row["blocks"] if isinstance(row["blocks"], list) else [],
                    "markdown": row["markdown"] or "",
                    "source": row["source"],
                    "created_at": row["created_at"].isoformat(),
                }

    def add_document_version(
        self,
        *,
        document_id: str,
        blocks: list[dict[str, Any]],
        markdown: str,
        source: str,
        summary: str | None = None,
    ) -> dict[str, Any]:
        self.setup()
        with self._connection() as conn:
            with conn.cursor(row_factory=psycopg.rows.dict_row) as cur:
                cur.execute(
                    """
                    select active_version_id
                    from documents
                    where id = %s
                    """,
                    (document_id,),
                )
                existing_document = cur.fetchone()
                if not existing_document:
                    raise ValueError("Document not found.")

                cur.execute(
                    """
                    select coalesce(max(version_number), 0) as max_version
                    from document_versions
                    where document_id = %s
                    """,
                    (document_id,),
                )
                version_row = cur.fetchone()
                next_version_number = int(version_row["max_version"]) + 1
                next_version_id = str(uuid.uuid4())
                parent_version_id = str(existing_document["active_version_id"])
                cur.execute(
                    """
                    insert into document_versions
                    (id, document_id, version_number, blocks, markdown, source, parent_version_id, summary)
                    values (%s, %s, %s, %s::jsonb, %s, %s, %s, %s)
                    """,
                    (
                        next_version_id,
                        document_id,
                        next_version_number,
                        json.dumps(blocks),
                        markdown,
                        source,
                        parent_version_id,
                        summary,
                    ),
                )
                cur.execute(
                    """
                    update documents
                    set active_version_id = %s, updated_at = now()
                    where id = %s
                    """,
                    (next_version_id, document_id),
                )
            conn.commit()
        return {
            "active_version_id": next_version_id,
            "version_number": next_version_number,
            "parent_version_id": parent_version_id,
        }

    def update_active_version(
        self,
        *,
        document_id: str,
        blocks: list[dict[str, Any]],
        markdown: str,
        source: str,
    ) -> bool:
        self.setup()
        with self._connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    update document_versions
                    set blocks = %s::jsonb,
                        markdown = %s,
                        source = %s
                    where id = (
                        select active_version_id
                        from documents
                        where id = %s
                    )
                    """,
                    (json.dumps(blocks), markdown, source, document_id),
                )
                updated_versions = cur.rowcount
                cur.execute(
                    """
                    update documents
                    set updated_at = now()
                    where id = %s
                    """,
                    (document_id,),
                )
            conn.commit()
        return updated_versions > 0

    def list_versions(self, document_id: str) -> list[dict[str, Any]]:
        self.setup()
        with self._connection() as conn:
            with conn.cursor(row_factory=psycopg.rows.dict_row) as cur:
                cur.execute(
                    """
                    select id, document_id, version_number, blocks, markdown, source,
                           parent_version_id, summary, created_at
                    from document_versions
                    where document_id = %s
                    order by version_number desc
                    """,
                    (document_id,),
                )
                rows = cur.fetchall()
                return [
                    {
                        "id": str(row["id"]),
                        "document_id": str(row["document_id"]),
                        "version_number": int(row["version_number"]),
                        "blocks": row["blocks"] if isinstance(row["blocks"], list) else [],
                        "markdown": row["markdown"] or "",
                        "source": row["source"],
                        "parent_version_id": (
                            str(row["parent_version_id"])
                            if row["parent_version_id"]
                            else None
                        ),
                        "summary": row["summary"],
                        "created_at": row["created_at"].isoformat(),
                    }
                    for row in rows
                ]

    def get_version(self, version_id: str) -> dict[str, Any] | None:
        self.setup()
        with self._connection() as conn:
            with conn.cursor(row_factory=psycopg.rows.dict_row) as cur:
                cur.execute(
                    """
                    select id, document_id, version_number, blocks, markdown, source,
                           parent_version_id, summary, created_at
                    from document_versions
                    where id = %s
                    limit 1
                    """,
                    (version_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return {
                    "id": str(row["id"]),
                    "document_id": str(row["document_id"]),
                    "version_number": int(row["version_number"]),
                    "blocks": row["blocks"] if isinstance(row["blocks"], list) else [],
                    "markdown": row["markdown"] or "",
                    "source": row["source"],
                    "parent_version_id": (
                        str(row["parent_version_id"]) if row["parent_version_id"] else None
                    ),
                    "summary": row["summary"],
                    "created_at": row["created_at"].isoformat(),
                }

    def checkout_version(self, *, document_id: str, version_id: str):
        self.setup()
        with self._connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    update documents
                    set active_version_id = %s, updated_at = now()
                    where id = %s
                    """,
                    (version_id, document_id),
                )
            conn.commit()
