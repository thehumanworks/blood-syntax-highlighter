"""Search for induction-step counterexamples over arbitrary mathematical integers."""

from z3 import And, If, Implies, Ints, Not, Or, Solver, sat, unsat


def prove(name, assumptions, consequence):
    solver = Solver()
    solver.add(*assumptions)
    if solver.check() != sat:
        raise AssertionError(f"Inconsistent hypotheses for {name}")
    solver.add(Not(consequence))
    result = solver.check()
    if result != unsat:
        witness = solver.model() if result == sat else result
        raise AssertionError(f"{name} counterexample {witness}")
    print(f"proved {name}")


def precedes(a, b, p, c, d, q):
    """Sort by increasing start, decreasing end, then increasing pattern."""
    return Or(a < c, And(a == c, b > d), And(a == c, b == d, p <= q))


def wins(a, b, p, c, d, q):
    """Capture [a,b) beats or equals [c,d) under the pointwise rule."""
    return Or(b - a < d - c, And(b - a == d - c, p >= q))


n, x, y, i = Ints("length cursor next_start i")
a, b, p, c, d, q, e, f, r = Ints("a b p c d q e f r")
# Fix an arbitrary active ancestor [a,b). The incoming [c,d) follows it in
# sort order. By assumption any two non-empty syntax tree spans are laminar.
laminar = Or(b <= c, d <= a, And(a <= c, d <= b), And(c <= a, b <= d))
push = [
    0 <= a, a <= c, c < b, b <= n, c < d, d <= n,
    laminar, precedes(a, b, p, c, d, q),
]
prove("new capture nests and wins", push, And(d <= b, wins(c, d, q, a, b, p)))
prove(
    "winner dominance is transitive",
    [wins(a, b, p, c, d, q), wins(c, d, q, e, f, r)],
    wins(a, b, p, e, f, r),
)
# b is the top end or n when the stack is empty. y is the next start or n.
emit = [0 <= x, x < b, b <= n, x < y, y <= n]
z = If(b < y, b, y)
prove("emit makes bounded progress", emit, And(x < z, z <= n, Or(z == b, z == y)))
prove(
    "unchanged active set within an emission",
    emit + [x <= i, i < z, a <= x, b <= d, y <= e, f <= x],
    And(a <= i, i < d, i < e, f <= i),
)
prove(
    "prefix plus emitted slice covers exactly the longer prefix",
    emit,
    And(
        (And(0 <= i, i < x) != And(x <= i, i < z)) == And(0 <= i, i < z),
        Not(And(0 <= i, i < x, x <= i, i < z)),
    ),
)
prove(
    "popping all equal ends is safe",
    [a <= x, b == x, x <= i],
    Not(And(a <= i, i < b)),
)
# At least one of the two quantities decreases on a push, pop or emission.
# Measure = 2 * remaining captures + stack depth + remaining code units.
m, k = Ints("remaining depth")
rank = 2 * m + k + (n - x)
prove(
    "nonnegative decreasing termination measure",
    [0 <= x, x <= n, m >= 0, k >= 0],
    And(
        rank >= 0,
        Implies(m > 0, 2 * (m - 1) + (k + 1) + n - x < rank),
        Implies(k > 0, 2 * m + (k - 1) + n - x < rank),
        Implies(x < y, 2 * m + k + n - y < rank),
    ),
)
