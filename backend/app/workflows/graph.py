import logging
import os
from typing import TypedDict, Literal
from langgraph.graph import StateGraph, END

from app.workflows.state import PriorAuthGraphState
from app.workflows.nodes import (
    intake_node, policy_node, evidence_node, packet_node, 
    submission_node, status_appeal_node, cost_estimator_node,
    appeal_submission_node, MAX_APPEAL_CYCLES,
    human_evidence_gate, human_packet_review_gate, human_submission_gate,
    wait_for_insurer_gate, human_appeal_review_gate, human_cost_review_gate,
)

logger = logging.getLogger(__name__)


def _is_appeal_in_progress(state: PriorAuthGraphState) -> bool:
    """True once the payer has returned a non-approval and an appeal is running."""
    return state.get("insurer_decision_status") in ("DENIED", "MORE_INFORMATION_REQUIRED")


def route_after_intake(state: PriorAuthGraphState) -> str:
    # A failed extraction or unresolved metadata conflict must not flow into policy retrieval.
    if state.get("intake_status") == "FAILED" or state.get("intake_conflicts"):
        return END
    return "policy_node"


def route_after_policy(state: PriorAuthGraphState) -> str:
    policy_status = state.get("policy_status")
    reqs = state.get("policy_requirements", [])
    if policy_status in ("POLICY_NOT_FOUND", "POLICY_UNCERTAIN", "FAILED") or not reqs:
        logger.warning(
            "Policy retrieval failed or returned no requirements for %s (status=%s). Ending workflow.",
            state.get("case_id"), policy_status
        )
        return END
    return "evidence_node"


# --- Routing Functions ---
def route_after_evidence(state: PriorAuthGraphState) -> str:
    status = state.get("evidence_status")
    if status == "FAILED":
        return END
    if status == "COMPLETE":
        if _is_appeal_in_progress(state):
            return "status_appeal_node"
        return "packet_node"
    return "human_evidence_gate"

def route_after_packet_review(state: PriorAuthGraphState) -> str:
    status = state.get("human_review_status")
    if status == "APPROVED":
        return "human_submission_gate"
    if status == "REJECTED":
        return "packet_node"
    # Edited or still pending: keep the case with the reviewer.
    return "human_packet_review_gate"

def route_after_status(state: PriorAuthGraphState) -> str:
    dec = state.get("insurer_decision_status")
    app_status = state.get("appeal_status")
    cycles = state.get("appeal_cycle_count", 0)
    limit = state.get("appeal_cycle_limit") or MAX_APPEAL_CYCLES
    logger.info(
        "route_after_status: decision=%s appeal_status=%s cycles=%s/%s",
        dec, app_status, cycles, limit,
    )

    if dec == "APPROVED":
        return "cost_estimator_node"

    # Controlled limit so the appeal loop cannot run indefinitely.
    if cycles >= limit:
        logger.warning(f"Appeal cycle limit reached for {state.get('case_id')}. Ending workflow.")
        return END

    # All non-approvals route directly to the Appeal Review Gate where supplemental documents
    # can be attached directly without returning to the Evidence agent.
    return "human_appeal_review_gate"

def route_after_appeal_review(state: PriorAuthGraphState) -> str:
    status = state.get("appeal_review_status")
    if status == "APPROVED":
        return "appeal_submission_node"
    if status == "REJECTED":
        return END
    # Edited or still pending: keep the case with the reviewer.
    return "human_appeal_review_gate"

def route_after_cost_estimate(state: PriorAuthGraphState) -> str:
    # An unavailable estimate still needs a human: plan data has to be supplied.
    if state.get("cost_status") in ("NOT_ELIGIBLE", None):
        return END
    return "human_cost_review_gate"

def route_after_cost_review(state: PriorAuthGraphState) -> str:
    status = state.get("cost_review_status")
    if status in ("APPROVED", "REJECTED"):
        return END
    # Still pending or edited: keep the case with the reviewer.
    return "human_cost_review_gate"

def route_evidence_resume(state: PriorAuthGraphState) -> str:
    status = state.get("evidence_status")
    if status == "COMPLETE":
        if _is_appeal_in_progress(state):
            return "status_appeal_node"
        return "packet_node"
    return "evidence_node"


# --- Graph Construction ---
workflow = StateGraph(PriorAuthGraphState)

# Add standard nodes
workflow.add_node("intake_node", intake_node)
workflow.add_node("policy_node", policy_node)
workflow.add_node("evidence_node", evidence_node)
workflow.add_node("packet_node", packet_node)
workflow.add_node("submission_node", submission_node)
workflow.add_node("status_appeal_node", status_appeal_node)
workflow.add_node("appeal_submission_node", appeal_submission_node)
workflow.add_node("cost_estimator_node", cost_estimator_node)

# Add human gate nodes
workflow.add_node("human_evidence_gate", human_evidence_gate)
workflow.add_node("human_packet_review_gate", human_packet_review_gate)
workflow.add_node("human_submission_gate", human_submission_gate)
workflow.add_node("wait_for_insurer_gate", wait_for_insurer_gate)
workflow.add_node("human_appeal_review_gate", human_appeal_review_gate)
workflow.add_node("human_cost_review_gate", human_cost_review_gate)

# Define Edges
workflow.set_entry_point("intake_node")
workflow.add_conditional_edges("intake_node", route_after_intake)
workflow.add_conditional_edges("policy_node", route_after_policy)

workflow.add_conditional_edges("evidence_node", route_after_evidence)
workflow.add_conditional_edges("human_evidence_gate", route_evidence_resume)

workflow.add_edge("packet_node", "human_packet_review_gate")
workflow.add_conditional_edges("human_packet_review_gate", route_after_packet_review)

workflow.add_edge("human_submission_gate", "submission_node")
workflow.add_edge("submission_node", "wait_for_insurer_gate")
workflow.add_edge("wait_for_insurer_gate", "status_appeal_node")

workflow.add_conditional_edges("status_appeal_node", route_after_status)

workflow.add_conditional_edges("human_appeal_review_gate", route_after_appeal_review)
workflow.add_edge("appeal_submission_node", "wait_for_insurer_gate")

workflow.add_conditional_edges("cost_estimator_node", route_after_cost_estimate)
workflow.add_conditional_edges("human_cost_review_gate", route_after_cost_review)

# Configure Interrupts
def _build_checkpointer():
    """Persist workflow checkpoints to SQLite so a restart does not lose state."""
    db_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "workflow_checkpoints.db",
    )
    try:
        from langgraph.checkpoint.sqlite import SqliteSaver
        import sqlite3

        conn = sqlite3.connect(db_path, check_same_thread=False)
        saver = SqliteSaver(conn)
        saver.setup()
        logger.info("LangGraph checkpoints persisted at %s", db_path)
        return saver
    except Exception as exc:  # pragma: no cover - depends on optional package
        from langgraph.checkpoint.memory import MemorySaver

        logger.warning(
            "SQLite checkpointer unavailable (%s); falling back to in-memory state. "
            "Install 'langgraph-checkpoint-sqlite' for durable workflows.",
            exc,
        )
        return MemorySaver()


checkpointer = _build_checkpointer()
app_graph = workflow.compile(
    checkpointer=checkpointer,
    interrupt_before=[
        "human_evidence_gate",
        "human_packet_review_gate",
        "human_submission_gate",
        "wait_for_insurer_gate",
        "human_appeal_review_gate",
        "human_cost_review_gate"
    ]
)


def resume_graph(case_id: str):
    """Resume a workflow paused at a static interrupt gate.

    Static ``interrupt_before`` gates are resumed by streaming ``None``; passing
    a ``Command(resume=...)`` only applies to dynamic ``interrupt()`` calls.
    """
    config = {"configurable": {"thread_id": case_id}}
    snapshot = app_graph.get_state(config)
    if not snapshot.next:
        return snapshot
    for _ in app_graph.stream(None, config):
        pass
    return app_graph.get_state(config)
