from fastapi import APIRouter
from app.api.v1.endpoints import health, patients, cases, documents, intake, policy, evidence, packet, review, submission, simulator

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(patients.router, prefix="/patients", tags=["patients"])
api_router.include_router(cases.router, prefix="/cases", tags=["cases"])
api_router.include_router(documents.router, tags=["documents"])
api_router.include_router(intake.router, tags=["intake"])
api_router.include_router(policy.router, tags=["policy"])
api_router.include_router(evidence.router, tags=["evidence"])
api_router.include_router(packet.router, tags=["packet"])
api_router.include_router(review.router, tags=["review"])
api_router.include_router(submission.router, tags=["submission"])
api_router.include_router(simulator.router, tags=["simulator"])
from app.api.v1.endpoints import insurer_response, appeal, cost, workflow, audit
api_router.include_router(insurer_response.router, tags=["insurer_response"])
api_router.include_router(appeal.router, tags=["appeal"])
api_router.include_router(cost.router, tags=["cost"])
api_router.include_router(workflow.router, tags=["workflow"])
api_router.include_router(audit.router, tags=["audit"])
