# Architecture

AI Engineering Lab separates reusable source assets from the environments that consume them.

```mermaid
flowchart TB
    R[Repository assets] --> V[Review, tests, and evaluations]
    V --> I[Installation or synchronization]
    I --> C[Active Codex configuration]
    C --> A[Application repositories]
    D[Third-party dependencies] --> V
    A --> V
```

## Boundaries

- **Repository assets** are version-controlled skills, agents, instructions, workflows, experiments, examples, scripts, and evaluation material.
- **Active Codex configuration** is machine-local runtime state used by a person or environment. It is not automatically the source of truth and must not be changed during routine repository work.
- **Application repositories** consume suitable assets in their own context and remain responsible for application code, product requirements, and deployment controls.
- **Installation and synchronization** are future mechanisms for moving reviewed assets into an active configuration. They must make scope, version, conflicts, and rollback behavior visible.
- **Testing and evaluations** provide evidence that an asset behaves as intended. Results should be reproducible where practical and use synthetic data.
- **Third-party dependencies** require provenance, license, version, and security review before adoption.

## Proposed installation approaches

1. A documented copy or export command is simplest to understand and easiest to roll back, but requires deliberate updates.
2. A generated, version-pinned configuration can improve consistency, but needs a clear ownership model and conflict handling.
3. A synchronization tool can reduce manual work, but increases trust, security, and failure-mode requirements.

This foundation does not implement an installer or choose an irreversible synchronization strategy. The choice should follow real assets, compatibility requirements, and evaluation evidence.
