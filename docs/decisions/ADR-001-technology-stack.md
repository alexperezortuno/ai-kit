# ADR-001: Technology Stack

- **Status:** Accepted for AIK-000 foundation
- **Date:** 2026-12-22

## Context

AI Kit needs a small, reproducible foundation for a TypeScript ESM CLI that can later compose local resources and document decisions.

## Decision

Use Node.js 22+, TypeScript strict mode, pnpm, ECMAScript modules, Vitest, ESLint, Prettier, MkDocs, uv, and GitHub Actions. Keep Commander.js and Zod out until their requirements need argument parsing or schema validation.

Use OpenCode as initial runtime, while keeping future runtime-specific rendering at an explicit architecture boundary.

## Consequences

The foundation supports reproducible JavaScript and documentation validation without implementing product behavior. Separate lockfiles make dependency installation deterministic. npm package availability remains unverified, and the package stays private until publication is approved.
