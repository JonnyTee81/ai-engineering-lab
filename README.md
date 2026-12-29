# AI Engineering Lab

AI Engineering Lab is a public, MIT-licensed collection of reusable engineering assets for building software with AI assistance. It starts with OpenAI Codex and focuses on practical, repeatable delivery practices that keep people accountable for product decisions and evidence accountable for technical claims.

## Who it is for

This repository is for software engineers and engineering leaders who want to build applications independently, experiment with agentic engineering, and make AI-assisted delivery more reliable and repeatable.

## What it is intended to solve

The lab is intended to make useful engineering practices easier to reuse, inspect, test, and improve. It addresses fragmented prompts and configuration, unclear delegation boundaries, hard-to-reproduce workflows, and weak evidence for claims about AI-assisted tools.

The repository currently contains its foundation documentation. The capabilities below are planned unless a directory contains a real, reviewed asset.

## Core concepts

- **Skills** are focused procedures that teach an agent how to perform a class of work.
- **Agents** are role-specific definitions that combine responsibilities, boundaries, and operating context.
- **Instructions** are durable rules for a repository, project, or task context.
- **Workflows** describe repeatable sequences for engineering work.
- **Integrations** connect assets to tools or runtime environments; no integration is implemented yet.
- **Evaluations** define tests, scenarios, and evidence used to assess behavior; no evaluation suite is implemented yet.

These concepts are related but intentionally kept distinct so that an asset can be reused without importing an entire runtime configuration.

## Architecture

```mermaid
flowchart LR
    A[Version-controlled assets] --> B[Review and verification]
    B --> C[Optional installation or synchronization]
    C --> D[Active Codex configuration]
    D --> E[Application repositories]
    E --> F[Tests and evaluations]
    F --> B
    G[Third-party dependencies] --> B
```

The repository is the source of truth for maintained assets. Active machine-local configuration and application repositories remain separate concerns. See [Architecture](docs/ARCHITECTURE.md) for the proposed boundaries and trade-offs.

## Repository guide

| Directory | Purpose |
| --- | --- |
| [skills](skills/README.md) | Reusable task procedures |
| [agents](agents/README.md) | Specialized agent definitions |
| [instructions](instructions/README.md) | Durable operating rules |
| [workflows](workflows/README.md) | Repeatable engineering sequences |
| [experiments](experiments/README.md) | Bounded explorations and prototypes |
| [evaluations](evaluations/README.md) | Scenarios and verification evidence |
| [examples](examples/README.md) | Sanitized, self-contained examples |
| [scripts](scripts/README.md) | Maintained repository automation |
| [docs](docs/README.md) | Project philosophy, architecture, and roadmap |

## Getting started

The current repository is documentation-only and has no installation command or runtime dependency. Clone it, read [AGENTS.md](AGENTS.md), then review the [philosophy](docs/PHILOSOPHY.md), [architecture](docs/ARCHITECTURE.md), and [contribution guide](CONTRIBUTING.md) before adding an asset.

## Development status

The repository foundation is established. Skills, agent definitions, installation and synchronization, evaluations, and application examples are planned work, not currently available features.

## Roadmap

The high-level sequence is documented in [ROADMAP.md](docs/ROADMAP.md): curate existing skills, add specialized agents, establish safe synchronization, introduce evaluations, document workflows, demonstrate sanitized application delivery, and prepare the first public release.

## Contributing

Contributions should be small, reviewable, reproducible, privacy-safe, properly attributed, and verified. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a change.

## License

Released under the [MIT License](LICENSE).
