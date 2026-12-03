# Working boundaries

This folder is the authoritative application source. Keep account directories, seed inputs, collection provenance, private reviewer notes, personal machine paths, production configuration, tokens and keys outside it. Use configuration files or environment variables for operator inputs and synthetic fixtures for tests. Do not import source files from the private workspace.

For routine UI and documentation changes, assume the existing browser suite still passes. Run focused checks instead. Run browser tests when changing core flows such as verification, proof generation, posting, pending recovery, identity persistence or their runtime dependencies. Report only checks actually run.

The component directories form one npm workspace with one root lockfile. Run commands from the project root. Shared protocol helpers have one owner under `protocol/`; use internal relative imports. Workspace packages are private and are not independently versioned or published. Historical research and operator-specific workflows are maintained privately.

The public repository is wakamex/aipocalypse, licensed under MIT; third-party components retain their own licenses. Development history was squashed for the initial publication, with a full backup retained privately. Do not push or publish further changes without explicit instruction.
