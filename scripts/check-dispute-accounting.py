"""Prove algebraic escrow transitions. This model does not execute Solidity."""
import json

from z3 import Ints, Not, Solver, unsat, get_version_string


def prove(name, assumptions, conclusion):
    solver = Solver()
    solver.set(timeout=5000)
    solver.add(*assumptions, Not(conclusion))
    result = solver.check()
    return {"property": name, "negation": str(result), "proved": result == unsat}


gross, reserve, withdrawable, refunded, withdrawn, amount = Ints(
    "gross reserve withdrawable refunded withdrawn amount"
)
current = [reserve >= 0, withdrawable >= 0, refunded >= 0, withdrawn >= 0,
           gross == reserve + withdrawable + refunded + withdrawn]
checks = [
    prove("allocation never releases the reserved portion", [gross >= 0, reserve >= 0, reserve <= gross],
          gross - reserve >= 0),
    prove("claim conserves event funds", [*current, amount >= 0, amount <= reserve],
          gross == (reserve - amount) + withdrawable + (refunded + amount) + withdrawn),
    prove("withdrawal conserves event funds", [*current, amount >= 0, amount <= withdrawable],
          gross == reserve + (withdrawable - amount) + refunded + (withdrawn + amount)),
]
balance, liability = Ints("balance liability")
checks.append(prove("paired payment and liability decrease preserve solvency",
                    [balance >= liability, liability >= amount, amount >= 0],
                    balance - amount >= liability - amount))
print(json.dumps({"scope": "Abstract unbounded integer accounting only", "z3": get_version_string(), "checks": checks}, indent=2))
raise SystemExit(0 if all(check["proved"] for check in checks) else 1)
