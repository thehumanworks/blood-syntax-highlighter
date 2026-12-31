"""Explore two callers of createHighlighter in one JavaScript realm.

Each caller can start once, await initialization, and use its own parser
twice before disposal. Calls share the immutable query definition. A failed initialization rejects its waiters and
allows the other caller to retry. Startup may interleave at await points.
Each synchronous highlight runs to completion without reentrancy.

An initialization can replace the binding's global Wasm runtime. A cancelled
parser resumes its old input unless reset. These assumptions come from the
Web Tree-sitter probes in docs/architecture.md. The checks below exercise a
finite model of those two effects. They do not verify the binding or allocator.

Run with python3 spec/runtime.py. The two negative controls must each produce
a trace that uses a stale runtime handle or resumes an interrupted document.
"""

from collections import deque
from typing import NamedTuple


class Client(NamedTuple):
    phase: str = "idle"
    runtime: int = 0
    calls: int = 0
    interrupted: bool = False


class State(NamedTuple):
    clients: tuple = (Client(), Client())
    # Each caller can initiate at most one load, so its index + 1 is a unique
    # runtime ID. Zero means there is no active or pending runtime.
    active: int = 0
    pending: int = 0

    def update(self, index, client, **changes):
        clients = list(self.clients)
        clients[index] = client
        return self._replace(clients=tuple(clients), **changes)


def successors(state, share_startup, reset_on_failure):
    for index, client in enumerate(state.clients):
        caller = index + 1
        if client.phase == "idle":
            if state.active:
                ready = Client("ready", state.active)
                yield f"{caller} reuse runtime", state.update(index, ready)
            elif state.pending:
                waiting = Client("waiting", state.pending)
                yield f"{caller} await load", state.update(index, waiting)
            else:
                pending = caller if share_startup else 0
                loading = Client("loading", caller)
                yield (
                    f"{caller} begin load",
                    state.update(index, loading, pending=pending),
                )
        elif client.phase == "loading":
            # Settling a single promise releases all and only its waiters.
            for outcome in ("ready", "rejected"):
                clients = tuple(
                    Client(outcome, caller) if other.runtime == caller else other
                    for other in state.clients
                )
                active = caller if outcome == "ready" else state.active
                yield f"{caller} load {outcome}", State(clients, active)
        elif client.phase == "ready":
            if client.calls == 2:
                yield f"{caller} dispose", state.update(index, Client("disposed"))
            else:
                next_call = client._replace(calls=client.calls + 1)
                cancelled = next_call._replace(interrupted=not reset_on_failure)
                yield f"{caller} parse", state.update(index, next_call)
                yield f"{caller} cancel", state.update(index, cancelled)


def explore(*, share_startup=True, reset_on_failure=True):
    """Breadth-first search returns the shortest violating trace, if any."""
    initial = State()
    queue = deque([(initial, ())])
    seen = {initial}
    edges = 0
    while queue:
        state, trace = queue.popleft()
        for caller, client in enumerate(state.clients, start=1):
            if client.phase != "ready":
                continue
            if client.runtime != state.active:
                return "stale runtime", trace + (f"{caller} use old handles",)
            if client.calls < 2 and client.interrupted:
                return "stale input", trace + (f"{caller} parse next document",)

        steps = list(successors(state, share_startup, reset_on_failure))
        if not steps and any(
            c.phase not in ("disposed", "rejected") for c in state.clients
        ):
            return "stalled client", trace
        for action, successor in steps:
            edges += 1
            if successor not in seen:
                seen.add(successor)
                queue.append((successor, trace + (action,)))
    return "safe", (len(seen), edges)


if __name__ == "__main__":
    for expected, options in (
        ("safe", {}),
        ("stale runtime", {"share_startup": False}),
        ("stale input", {"reset_on_failure": False}),
    ):
        outcome, evidence = explore(**options)
        if outcome != expected:
            raise AssertionError((options, outcome, evidence))
        if outcome == "safe":
            print(f"checked {evidence[0]} runtime states and {evidence[1]} transitions")
        else:
            print(f"detected {outcome} in negative control", " -> ".join(evidence))
