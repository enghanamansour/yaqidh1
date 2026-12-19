# البوابة: تحدد هل الـ PR جاهز للإطلاق.
from backend.security.gate.gate import GateInput, GateResult, GateState, check_gate

__all__ = ["GateInput", "GateResult", "GateState", "check_gate"]
