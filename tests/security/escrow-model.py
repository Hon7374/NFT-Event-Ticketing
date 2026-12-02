"""Check the abstract V2 accounting transitions with unbounded integer arithmetic."""
import json

from z3 import And, If, Int, Not, Solver, get_version_string, unsat

OPEN, CANCELLED, FINALIZED = 0, 1, 2
phase, gross, refunded, withdrawn = (Int(name) for name in ('phase', 'gross', 'refunded', 'withdrawn'))
amount, other_events, balance = (Int(name) for name in ('amount', 'other_events', 'balance'))


def accounting(kind, sales, refunds, revenue):
    return And(kind >= OPEN, kind <= FINALIZED,
               sales >= 0, refunds >= 0, revenue >= 0, refunds + revenue <= sales,
               If(kind == CANCELLED, revenue == 0, refunds == 0),
               If(kind == FINALIZED, refunds == 0, revenue == 0))


def liability(sales, refunds, revenue):
    return sales - refunds - revenue


invariant = And(accounting(phase, gross, refunded, withdrawn), amount >= 0, other_events >= 0,
                balance >= liability(gross, refunded, withdrawn) + other_events)
transitions = {
    'purchase': (phase == OPEN, phase, gross + amount, refunded, withdrawn, balance + amount),
    'cancel': (phase == OPEN, CANCELLED, gross, refunded, withdrawn, balance),
    'refund': (And(phase == CANCELLED, amount <= gross - refunded), phase, gross, refunded + amount, withdrawn, balance - amount),
    'finalize': (phase == OPEN, FINALIZED, gross, refunded, withdrawn, balance),
    'withdraw': (And(phase == FINALIZED, amount == gross - withdrawn), phase, gross, refunded, withdrawn + amount, balance - amount),
}

results = {}
for name, (allowed, new_phase, new_gross, new_refunds, new_withdrawn, new_balance) in transitions.items():
    solver = Solver()
    solver.add(invariant, allowed, Not(And(
        accounting(new_phase, new_gross, new_refunds, new_withdrawn),
        new_balance >= liability(new_gross, new_refunds, new_withdrawn) + other_events,
        liability(new_gross, new_refunds, new_withdrawn) >= 0,
    )))
    result = solver.check()
    results[name] = str(result)
    assert result == unsat, f'Accounting transition {name} failed'

print(json.dumps({'solver': get_version_string(), 'model': 'V2 abstract financial transitions',
                  'meaning': 'UNSAT for a violation of the transition invariants under model assumptions',
                  'assumptions': ['authorized state transitions', 'refund amount at most event liability',
                                  'reverted transfers leave state unchanged', 'other events held constant'],
                  'results': results}, indent=2))
