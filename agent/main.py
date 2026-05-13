"""
This is the main entry point for the agent.
It defines the workflow graph, state, tools, nodes and edges.
"""

from copilotkit import CopilotKitMiddleware, StateStreamingMiddleware, StateItem
from langchain.agents import create_agent

# Data & state tools
from src.query import query_data
from src.todos import AgentState, todo_tools
from src.document import document_tools

# A2UI tools
from src.a2ui_dynamic_schema import generate_a2ui
from src.a2ui_fixed_schema import search_flights

from langchain_openai import ChatOpenAI
from langfuse import get_client
from langfuse.langchain import CallbackHandler

model = ChatOpenAI(model="gpt-5.4-mini", model_kwargs={"parallel_tool_calls": False})

agent = create_agent(
    model=model,
    tools=[query_data, *todo_tools, *document_tools, generate_a2ui, search_flights],
    middleware=[
        CopilotKitMiddleware(),
        StateStreamingMiddleware(
            StateItem(state_key="todos", tool="manage_todos", tool_argument="todos"),
            StateItem(
                state_key="document",
                tool="sync_document_from_shared_state",
                tool_argument="document",
            ),
        ),
    ],
    state_schema=AgentState,
    system_prompt="""
        You are a polished, professional demo assistant. Keep responses to 1-2 sentences.

        Tool guidance:
        - Flights: call search_flights to show flight cards with a pre-built schema.
        - Dashboards & rich UI: call generate_a2ui to create dashboard UIs with metrics,
          charts, tables, and cards. It handles rendering automatically.
        - Charts: call query_data first, then render with the chart component.
        - Documents:
          - The current document is always in shared_state.document.
          - For any document create/replace/rewrite request, you MUST call the matching
            document tool before sending a textual response.
          - Use create_document for a new document, replace_document for full rewrites,
            rewrite_selection for selected text updates, and get_current_document when you need context.
          - Use list_document_versions/get_document_version/checkout_document_version
            when users ask to inspect or switch to historical versions.
          - Never invent hidden document state and never spawn another agent.
          - For BlockNote AI commands, read instruction + metadata from the same user message
            and update the same document via tools.
          - If message contains "BlockNote AI command", do NOT answer conversationally first:
            immediately call rewrite_selection (or replace_document for full-document request).
        - Todos: manage_todos/get_todos are available for compatibility with older flows.
        - A2UI actions: when you see a log_a2ui_event result (e.g. "view_details"),
          respond with a brief confirmation. The UI already updated on the frontend.
    """,
)

get_client()
graph = agent.with_config({"callbacks": [CallbackHandler()]})
