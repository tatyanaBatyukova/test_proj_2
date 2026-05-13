from datetime import UTC, datetime
from typing import Any, Literal, TypedDict
import re
import uuid

from langchain.messages import ToolMessage
from langchain.tools import ToolRuntime, tool
from langgraph.types import Command

from src.document_store import DocumentStore


DocumentSource = Literal["agent", "user", "system"]


class DocumentSelectionRange(TypedDict):
    blockId: str
    startIndex: int
    endIndex: int


class DocumentSelection(TypedDict):
    selectedText: str
    ranges: list[DocumentSelectionRange]
    updatedAt: str


class DocumentState(TypedDict):
    id: str
    title: str
    activeVersionId: str
    versionNumber: int
    blocks: list[dict[str, Any]]
    markdown: str
    selection: DocumentSelection | None
    syncRevision: int
    lastUpdatedAt: str
    lastUpdatedBy: DocumentSource
    status: Literal["idle", "syncing", "saving", "error"] | None
    error: str | None


STORE = DocumentStore()


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _thread_id_from_runtime(runtime: ToolRuntime) -> str:
    configurable = runtime.config.get("configurable", {}) if runtime.config else {}
    thread_id = configurable.get("thread_id")
    if isinstance(thread_id, str) and thread_id.strip():
        return thread_id
    return "default-thread"


def _default_blocks_from_markdown(markdown: str) -> list[dict[str, Any]]:
    if not markdown.strip():
        return []

    blocks: list[dict[str, Any]] = []
    paragraph_lines: list[str] = []

    def flush_paragraph():
        if not paragraph_lines:
            return
        text = " ".join(line.strip() for line in paragraph_lines).strip()
        if text:
            blocks.append({"type": "paragraph", "content": text})
        paragraph_lines.clear()

    for raw_line in markdown.replace("\r\n", "\n").split("\n"):
        line = raw_line.rstrip()
        stripped = line.strip()

        if not stripped:
            flush_paragraph()
            continue

        heading_match = re.match(r"^(#{1,3})\s+(.+)$", stripped)
        if heading_match:
            flush_paragraph()
            level = len(heading_match.group(1))
            text = heading_match.group(2).strip()
            blocks.append(
                {
                    "type": "heading",
                    "props": {"level": level},
                    "content": text,
                }
            )
            continue

        bullet_match = re.match(r"^[-*]\s+(.+)$", stripped)
        if bullet_match:
            flush_paragraph()
            blocks.append(
                {
                    "type": "bulletListItem",
                    "content": bullet_match.group(1).strip(),
                }
            )
            continue

        numbered_match = re.match(r"^\d+\.\s+(.+)$", stripped)
        if numbered_match:
            flush_paragraph()
            blocks.append(
                {
                    "type": "numberedListItem",
                    "content": numbered_match.group(1).strip(),
                }
            )
            continue

        paragraph_lines.append(line)

    flush_paragraph()
    return blocks


def _normalize_markdown_for_parsing(title: str, markdown: str) -> str:
    text = (markdown or "").strip()
    if not text:
        return text

    # Common model output: "# Title Body..." in a single line.
    # If title is known, split it into heading + paragraph for block parsing.
    if title:
        heading_prefix = f"# {title}"
        if text.startswith(heading_prefix):
            suffix = text[len(heading_prefix) :].lstrip()
            if suffix and not suffix.startswith("\n"):
                return f"{heading_prefix}\n\n{suffix}"
    return text


def _replace_selected_text(
    markdown: str, selected_text: str, replacement_markdown: str
) -> str | None:
    if not selected_text:
        return markdown

    # Exact fast path first.
    if selected_text in markdown:
        return markdown.replace(selected_text, replacement_markdown, 1)

    # Fallback: tolerate whitespace/newline formatting differences.
    # Escape selected text and let all whitespace run as \s+.
    pattern = re.escape(selected_text.strip())
    pattern = re.sub(r"\s+", r"\\s+", pattern)
    match = re.search(pattern, markdown, flags=re.MULTILINE)
    if not match:
        return None

    start, end = match.span()
    return f"{markdown[:start]}{replacement_markdown}{markdown[end:]}"


def _replace_selected_text_in_blocks(
    blocks: list[dict[str, Any]],
    selected_text: str,
    replacement_text: str,
) -> tuple[list[dict[str, Any]], bool]:
    replaced = False
    next_blocks: list[dict[str, Any]] = []

    for block in blocks:
        next_block = dict(block)
        content = next_block.get("content")
        children = next_block.get("children")

        if (
            not replaced
            and isinstance(content, str)
            and selected_text
            and selected_text in content
        ):
            next_block["content"] = content.replace(selected_text, replacement_text, 1)
            replaced = True

        if isinstance(children, list):
            patched_children, child_replaced = _replace_selected_text_in_blocks(
                children, selected_text, replacement_text
            )
            next_block["children"] = patched_children
            replaced = replaced or child_replaced

        next_blocks.append(next_block)

    return next_blocks, replaced


def _create_document_state(
    *,
    title: str = "Untitled document",
    blocks: list[dict[str, Any]] | None = None,
    markdown: str = "",
    source: DocumentSource = "system",
) -> DocumentState:
    now = _now_iso()
    return {
        "id": str(uuid.uuid4()),
        "title": title,
        "activeVersionId": str(uuid.uuid4()),
        "versionNumber": 1,
        "blocks": blocks or [],
        "markdown": markdown,
        "selection": None,
        "syncRevision": 0,
        "lastUpdatedAt": now,
        "lastUpdatedBy": source,
        "status": "idle",
        "error": None,
    }


def _normalize_document(document: dict[str, Any] | None) -> DocumentState:
    if not document:
        return _create_document_state()
    now = _now_iso()
    return {
        "id": str(document.get("id", str(uuid.uuid4()))),
        "title": str(document.get("title", "Untitled document")),
        "activeVersionId": str(document.get("activeVersionId", str(uuid.uuid4()))),
        "versionNumber": int(document.get("versionNumber", 1)),
        "blocks": document.get("blocks")
        if isinstance(document.get("blocks"), list)
        else [],
        "markdown": str(document.get("markdown", "")),
        "selection": document.get("selection")
        if isinstance(document.get("selection"), dict)
        else None,
        "syncRevision": int(document.get("syncRevision", 0)),
        "lastUpdatedAt": str(document.get("lastUpdatedAt", now)),
        "lastUpdatedBy": document.get("lastUpdatedBy")
        if document.get("lastUpdatedBy") in ("agent", "user", "system")
        else "system",
        "status": document.get("status")
        if document.get("status") in ("idle", "syncing", "saving", "error")
        else "idle",
        "error": str(document.get("error")) if document.get("error") else None,
    }


def _ensure_document(runtime: ToolRuntime) -> DocumentState:
    state_document = _normalize_document(runtime.state.get("document"))
    if state_document.get("markdown") or state_document.get("blocks"):
        return state_document

    if STORE.enabled:
        persisted = STORE.get_active_document(_thread_id_from_runtime(runtime))
        if persisted:
            return _normalize_document(
                {
                    "id": persisted["document_id"],
                    "title": persisted["title"],
                    "activeVersionId": persisted["active_version_id"],
                    "versionNumber": persisted["version_number"],
                    "blocks": persisted["blocks"],
                    "markdown": persisted["markdown"],
                    "selection": None,
                    "syncRevision": state_document.get("syncRevision", 0),
                    "lastUpdatedAt": persisted["created_at"],
                    "lastUpdatedBy": persisted["source"],
                    "status": "idle",
                    "error": None,
                }
            )
    return state_document


def _tool_message(runtime: ToolRuntime, content: str) -> list[ToolMessage]:
    return [ToolMessage(content=content, tool_call_id=runtime.tool_call_id)]


def _persist_new_document(
    runtime: ToolRuntime,
    *,
    title: str,
    blocks: list[dict[str, Any]],
    markdown: str,
    source: DocumentSource,
    summary: str | None = None,
) -> dict[str, Any] | None:
    if not STORE.enabled:
        return None
    return STORE.create_document(
        thread_id=_thread_id_from_runtime(runtime),
        title=title,
        blocks=blocks,
        markdown=markdown,
        source=source,
        summary=summary,
    )


def _persist_new_version(
    document: DocumentState,
    *,
    blocks: list[dict[str, Any]],
    markdown: str,
    source: DocumentSource,
    summary: str | None = None,
) -> dict[str, Any] | None:
    if not STORE.enabled:
        return None
    try:
        return STORE.add_document_version(
            document_id=document["id"],
            blocks=blocks,
            markdown=markdown,
            source=source,
            summary=summary,
        )
    except ValueError:
        return None


@tool
def get_current_document(runtime: ToolRuntime):
    """
    Return current shared-state document. If state is empty, load the active document for this thread from Postgres.
    """
    return _ensure_document(runtime)


@tool
def create_document(
    title: str,
    blocks: list[dict[str, Any]] | None,
    markdown: str | None,
    runtime: ToolRuntime,
) -> Command:
    """
    Create a new document and initial version.
    """
    next_markdown = _normalize_markdown_for_parsing(title, markdown or "")
    next_blocks = blocks or _default_blocks_from_markdown(next_markdown)
    current_state_document = _normalize_document(runtime.state.get("document"))
    next_sync_revision = current_state_document.get("syncRevision", 0) + 1
    persisted = _persist_new_document(
        runtime,
        title=title,
        blocks=next_blocks,
        markdown=next_markdown,
        source="agent",
    )
    now = _now_iso()
    next_document = _normalize_document(
        {
            "id": persisted["document_id"] if persisted else str(uuid.uuid4()),
            "title": title,
            "activeVersionId": persisted["active_version_id"]
            if persisted
            else str(uuid.uuid4()),
            "versionNumber": persisted["version_number"] if persisted else 1,
            "blocks": next_blocks,
            "markdown": next_markdown,
            "selection": None,
            "syncRevision": next_sync_revision,
            "lastUpdatedAt": now,
            "lastUpdatedBy": "agent",
            "status": "idle",
            "error": None,
        }
    )
    return Command(
        update={
            "document": next_document,
            "messages": _tool_message(runtime, f"Created document '{title}'."),
        }
    )


@tool
def replace_document(
    blocks: list[dict[str, Any]] | None,
    markdown: str,
    summary: str | None,
    runtime: ToolRuntime,
) -> Command:
    """
    Replace the full current document with a new version.
    """
    document = _ensure_document(runtime)
    normalized_markdown = _normalize_markdown_for_parsing(document.get("title", ""), markdown)
    next_blocks = blocks or _default_blocks_from_markdown(normalized_markdown)

    if STORE.enabled:
        persisted = _persist_new_version(
            document, blocks=next_blocks, markdown=markdown, source="agent", summary=summary
        )
    else:
        persisted = None

    next_document = _normalize_document(
        {
            **document,
            "blocks": next_blocks,
            "markdown": normalized_markdown,
            "selection": None,
            "activeVersionId": persisted["active_version_id"]
            if persisted
            else str(uuid.uuid4()),
            "versionNumber": persisted["version_number"]
            if persisted
            else document.get("versionNumber", 1) + 1,
            "syncRevision": document.get("syncRevision", 0) + 1,
            "lastUpdatedAt": _now_iso(),
            "lastUpdatedBy": "agent",
            "status": "idle",
            "error": None,
        }
    )
    return Command(
        update={
            "document": next_document,
            "messages": _tool_message(runtime, "Replaced document with a new version."),
        }
    )


@tool
def rewrite_selection(
    instruction: str,
    replacement_markdown: str,
    runtime: ToolRuntime,
) -> Command:
    """
    Rewrite the current selection and save as a new document version.
    """
    document = _ensure_document(runtime)
    selection = document.get("selection")
    if not selection or not selection.get("selectedText"):
        return Command(
            update={
                "messages": _tool_message(
                    runtime, "No active selection. Ask the user to select text first."
                )
            }
        )

    selected_text = selection["selectedText"]
    next_markdown = _replace_selected_text(
        document["markdown"], selected_text, replacement_markdown
    )
    if next_markdown is None:
        return Command(
            update={
                "messages": _tool_message(
                    runtime,
                    "Не удалось применить правку: выделенный фрагмент не найден в текущей версии документа.",
                )
            }
        )

    next_blocks = _default_blocks_from_markdown(next_markdown)
    if next_markdown == document.get("markdown", "") and document.get("blocks"):
        patched_blocks, replaced_in_blocks = _replace_selected_text_in_blocks(
            document.get("blocks", []),
            selected_text,
            replacement_markdown,
        )
        if replaced_in_blocks:
            next_blocks = patched_blocks
    persisted = _persist_new_version(
        document,
        blocks=next_blocks,
        markdown=next_markdown,
        source="agent",
        summary=instruction,
    )
    next_document = _normalize_document(
        {
            **document,
            "blocks": next_blocks,
            "markdown": next_markdown,
            "selection": {
                "selectedText": replacement_markdown,
                "ranges": selection.get("ranges", []),
                "updatedAt": _now_iso(),
            },
            "activeVersionId": persisted["active_version_id"]
            if persisted
            else str(uuid.uuid4()),
            "versionNumber": persisted["version_number"]
            if persisted
            else document.get("versionNumber", 1) + 1,
            "syncRevision": document.get("syncRevision", 0) + 1,
            "lastUpdatedAt": _now_iso(),
            "lastUpdatedBy": "agent",
        }
    )
    return Command(
        update={
            "document": next_document,
            "messages": _tool_message(runtime, "Rewrote selected text."),
        }
    )


@tool
def list_document_versions(document_id: str | None, runtime: ToolRuntime):
    """
    List versions for current or provided document id.
    """
    if not STORE.enabled:
        return []
    current_document = _ensure_document(runtime)
    target_document_id = document_id or current_document["id"]
    return STORE.list_versions(target_document_id)


@tool
def get_document_version(version_id: str, runtime: ToolRuntime):
    """
    Return specific document version details.
    """
    if not STORE.enabled:
        return None
    return STORE.get_version(version_id)


@tool
def checkout_document_version(version_id: str, runtime: ToolRuntime) -> Command:
    """
    Set a historic version as current active version for this document.
    """
    document = _ensure_document(runtime)
    if not STORE.enabled:
        return Command(
            update={
                "messages": _tool_message(
                    runtime,
                    "Postgres document store is not configured (DOCUMENT_DATABASE_URL missing).",
                )
            }
        )

    version = STORE.get_version(version_id)
    if not version:
        return Command(
            update={
                "messages": _tool_message(runtime, "Requested version was not found."),
            }
        )
    if version["document_id"] != document["id"]:
        return Command(
            update={
                "messages": _tool_message(
                    runtime, "Requested version belongs to another document."
                ),
            }
        )

    STORE.checkout_version(document_id=document["id"], version_id=version_id)
    next_document = _normalize_document(
        {
            **document,
            "activeVersionId": version["id"],
            "versionNumber": version["version_number"],
            "blocks": version["blocks"],
            "markdown": version["markdown"],
            "syncRevision": document.get("syncRevision", 0) + 1,
            "lastUpdatedAt": _now_iso(),
            "lastUpdatedBy": "agent",
            "status": "idle",
        }
    )
    return Command(
        update={
            "document": next_document,
            "messages": _tool_message(runtime, "Checked out selected document version."),
        }
    )


@tool
def sync_document_from_shared_state(document: DocumentState, runtime: ToolRuntime) -> Command:
    """
    Sync frontend shared_state document into agent state and persist a version snapshot.
    """
    normalized = _normalize_document(document)
    thread_id = _thread_id_from_runtime(runtime)
    if STORE.enabled:
        if normalized.get("id"):
            active_persisted_document = STORE.get_active_document(thread_id)
            has_same_active_version = (
                bool(active_persisted_document)
                and active_persisted_document["document_id"] == normalized["id"]
                and active_persisted_document["active_version_id"]
                == normalized.get("activeVersionId")
                and active_persisted_document["version_number"]
                >= normalized.get("versionNumber", 0)
            )
            if has_same_active_version:
                updated = STORE.update_active_version(
                    document_id=normalized["id"],
                    blocks=normalized["blocks"],
                    markdown=normalized["markdown"],
                    source="user",
                )
                if updated:
                    normalized["activeVersionId"] = active_persisted_document[
                        "active_version_id"
                    ]
                    normalized["versionNumber"] = active_persisted_document["version_number"]
                else:
                    persisted = _persist_new_version(
                        normalized,
                        blocks=normalized["blocks"],
                        markdown=normalized["markdown"],
                        source="user",
                        summary="synced from shared_state",
                    )
                    if persisted:
                        normalized["activeVersionId"] = persisted["active_version_id"]
                        normalized["versionNumber"] = persisted["version_number"]
            else:
                persisted = _persist_new_version(
                    normalized,
                    blocks=normalized["blocks"],
                    markdown=normalized["markdown"],
                    source="user",
                    summary="synced from shared_state",
                )
                if not persisted:
                    created = _persist_new_document(
                        runtime,
                        title=normalized["title"],
                        blocks=normalized["blocks"],
                        markdown=normalized["markdown"],
                        source="user",
                        summary="synced from shared_state",
                    )
                    if created:
                        normalized["id"] = created["document_id"]
                        normalized["activeVersionId"] = created["active_version_id"]
                        normalized["versionNumber"] = created["version_number"]
                else:
                    normalized["activeVersionId"] = persisted["active_version_id"]
                    normalized["versionNumber"] = persisted["version_number"]
        else:
            persisted = _persist_new_document(
                runtime,
                title=normalized["title"],
                blocks=normalized["blocks"],
                markdown=normalized["markdown"],
                source="user",
                summary="synced from shared_state",
            )
            if persisted:
                normalized["id"] = persisted["document_id"]
                normalized["activeVersionId"] = persisted["active_version_id"]
                normalized["versionNumber"] = persisted["version_number"]

    return Command(
        update={
            "document": normalized,
            "messages": _tool_message(runtime, "Document state synced."),
        }
    )


document_tools = [
    sync_document_from_shared_state,
    get_current_document,
    create_document,
    replace_document,
    rewrite_selection,
    list_document_versions,
    get_document_version,
    checkout_document_version,
]
