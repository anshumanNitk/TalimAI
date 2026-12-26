"""LangGraph workflow for Talim.

Explicit, inspectable graph:

    START -> load_context -> route_event
        -> learning_designer -> finalize -> END
        -> teacher -> (execute_tool -> teacher)* -> finalize -> END
        -> evaluator -> progression -> finalize -> END

The controller (deterministic routing) invokes the role that matches the
product event. Agents do not call each other freely. The tool loop is bounded
by ``MAX_TOOL_ITERATIONS``. LangGraph checkpoints are separate from PostgreSQL
learner memory.
"""

from __future__ import annotations

from typing import Any

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.graph.nodes import GraphNodes
from app.graph.state import GraphState


def build_workflow(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    checkpointer: Any | None = None,
    nodes: GraphNodes | None = None,
):
    """Build and compile the Talim orchestration graph."""
    n = nodes or GraphNodes(session_factory)

    graph = StateGraph(GraphState)

    graph.add_node("load_context", n.load_context)
    graph.add_node("learning_designer", n.learning_designer)
    graph.add_node("teacher", n.teacher)
    graph.add_node("execute_tool", n.execute_tool)
    graph.add_node("evaluator", n.evaluator)
    graph.add_node("progression", n.progression)
    graph.add_node("finalize", n.finalize)

    graph.add_edge(START, "load_context")

    # Deterministic routing by product event.
    graph.add_conditional_edges(
        "load_context",
        n.route_event,
        {
            "learning_designer": "learning_designer",
            "teacher": "teacher",
            "evaluator": "evaluator",
            "finalize": "finalize",
        },
    )

    graph.add_edge("learning_designer", "finalize")

    # Teacher -> optional bounded tool loop -> finalize.
    graph.add_conditional_edges(
        "teacher",
        n.after_teacher,
        {"execute_tool": "execute_tool", "finalize": "finalize"},
    )
    graph.add_conditional_edges(
        "execute_tool",
        n.after_tool,
        {"teacher": "teacher", "finalize": "finalize"},
    )

    # Evaluator -> deterministic progression -> finalize.
    graph.add_edge("evaluator", "progression")
    graph.add_edge("progression", "finalize")

    graph.add_edge("finalize", END)

    return graph.compile(checkpointer=checkpointer or MemorySaver())


async def run_event(
    session_factory: async_sessionmaker[AsyncSession],
    payload: dict[str, Any],
    *,
    thread_id: str | None = None,
    checkpointer: Any | None = None,
) -> dict[str, Any]:
    """Convenience runner: invoke the workflow for one product event."""
    app = build_workflow(session_factory, checkpointer=checkpointer)
    config = {"configurable": {"thread_id": thread_id or payload.get("session_id", "default")}}
    final_state = await app.ainvoke(payload, config=config)
    return final_state.get("response") or {"kind": "noop"}
