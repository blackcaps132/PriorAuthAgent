from typing import Dict, Any, List, Optional
import logging

logger = logging.getLogger(__name__)

class CostEstimatorAgent:
    """
    Phase 18 Cost Estimator Agent.
    Strictly deterministic Python logic. NO LLM ARITHMETIC.
    """
    
    REQUIRED_INPUTS = [
        "allowed_amount",
        "deductible_remaining",
        "copay",
        "coinsurance_rate",
        "out_of_pocket_max",
        "in_network"
    ]
    
    @staticmethod
    def calculate_estimate(inputs: Dict[str, Any], case_id: str, auth_number: Optional[str]) -> Dict[str, Any]:
        """
        Calculates patient responsibility based on provided inputs.
        """
        missing = []
        for req in CostEstimatorAgent.REQUIRED_INPUTS:
            if inputs.get(req) is None:
                missing.append(req)
                
        if missing:
            return {
                "case_id": case_id,
                "cost_status": "ESTIMATE_UNAVAILABLE",
                "missing_inputs": missing,
                "message": "Estimate unavailable because required financial information is missing."
            }
            
        try:
            allowed = float(inputs["allowed_amount"])
            deductible = float(inputs["deductible_remaining"])
            copay = float(inputs["copay"])
            coinsurance = float(inputs["coinsurance_rate"])
            oop_max = float(inputs["out_of_pocket_max"])
            in_network = inputs["in_network"]
            if isinstance(in_network, str):
                in_network = in_network.strip().lower() in ("true", "yes", "y", "1", "in_network")
            else:
                in_network = bool(in_network)
        except (ValueError, TypeError):
            return {
                "case_id": case_id,
                "cost_status": "VALIDATION_ERROR",
                "error": "Numeric values are required for financial fields."
            }

        # Validations
        if any(v < 0 for v in [allowed, deductible, copay, oop_max]):
            return {
                "case_id": case_id,
                "cost_status": "VALIDATION_ERROR",
                "error": "Financial values cannot be negative."
            }
            
        if not (0.0 <= coinsurance <= 1.0):
            return {
                "case_id": case_id,
                "cost_status": "VALIDATION_ERROR",
                "error": "Coinsurance rate must be between 0 and 1."
            }
            
        if not in_network:
            # Out-of-network rates are never invented. The caller must supply the
            # out-of-network coinsurance and out-of-pocket maximum explicitly.
            oon_missing = [
                key for key in ("out_of_network_coinsurance_rate", "out_of_network_out_of_pocket_max")
                if inputs.get(key) is None
            ]
            if oon_missing:
                return {
                    "case_id": case_id,
                    "cost_status": "ESTIMATE_UNAVAILABLE",
                    "missing_inputs": oon_missing,
                    "message": "Estimate unavailable because out-of-network benefit information is missing."
                }
            coinsurance = float(inputs["out_of_network_coinsurance_rate"])
            oop_max = float(inputs["out_of_network_out_of_pocket_max"])
            if not (0.0 <= coinsurance <= 1.0):
                return {
                    "case_id": case_id,
                    "cost_status": "VALIDATION_ERROR",
                    "error": "Out-of-network coinsurance rate must be between 0 and 1."
                }

        # Step 2: Deductible
        deductible_applied = min(allowed, deductible)
        remaining = allowed - deductible_applied
        
        # Step 3: Coinsurance
        coinsurance_amount = remaining * coinsurance
        
        # Step 4: Add copay
        raw_responsibility = deductible_applied + coinsurance_amount + copay
        
        # Step 5: Cap at OOP Max
        # Using remaining out-of-pocket maximum if provided, else standard OOP max.
        remaining_oop_max = inputs.get("remaining_out_of_pocket_max")
        if remaining_oop_max is not None:
            limit = float(remaining_oop_max)
        else:
            limit = oop_max
            
        final_responsibility = min(raw_responsibility, limit)
        
        calculation_breakdown = {
            "allowed_amount": allowed,
            "deductible_applied": deductible_applied,
            "remaining_after_deductible": remaining,
            "coinsurance_rate": coinsurance,
            "coinsurance_amount": coinsurance_amount,
            "copay": copay,
            "in_network": in_network,
            "raw_responsibility": raw_responsibility,
            "out_of_pocket_limit_applied": limit,
            "estimated_patient_responsibility": final_responsibility
        }
        
        return {
            "case_id": case_id,
            "cost_status": "ESTIMATE_READY",
            "authorization_number": auth_number,
            "inputs": inputs,
            "calculation": calculation_breakdown,
            "estimate": {
                "patient_responsibility": final_responsibility
            },
            "disclaimer": "Estimate — not a bill or guarantee"
        }

