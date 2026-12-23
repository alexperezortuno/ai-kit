# Roadmap

All items below are planned unless explicitly marked complete.

1. **AIK-000: Project Foundation** — complete implementation scope; human acceptance pending.
2. **AIK-001: CLI Foundation** — accepted; AIK-001-DEF-001 closed. GitHub-based
   installation and registry publication remain unverified.
3. **AIK-002: Pack Schema and Registry** — accepted; 81/81 automated tests and
   5/5 human validation checks passed.
4. **AIK-003: Pack Dependency Resolution** — accepted. Implementation PASS, 91/91 automated tests, 10/10 resolver tests, owner decision ACCEPTED. Independent audit result: NOT_VERIFIED.
5. **AIK-004: Safe Installation and Template Composition** — implementation complete; human acceptance pending.
6. **AIK-005: Manifest, Ownership and Idempotency** — implementation complete; owner acceptance pending.
7. **AIK-MVP-01: First Working OpenCode Kit** — implementation delivered; human acceptance pending.
   Combines AIK-006, AIK-007, and AIK-008 for `ai-kit -l go`.
8. **AIK-MVP-02: Language and Framework Packs** — accepted.
   Extends MVP-01 with TypeScript, Angular, Java, Spring Boot, Python, and FastAPI packs.
   Supports `-l typescript`, `-l angular`, `-l typescript -f angular`, `-l java`, `-l java -f spring-boot`, `-l python`, `-l python -f fastapi`.
9. **AIK-MVP-03: Local AI Workflows and LARM Integration** — implementation delivered; owner acceptance pending.
   Adds `workflow/simple`, `workflow/audited`, `workflow/multi-agent`, and `provider/larm`.
   Supports `--workflow <workflow>` and `--provider larm`.
   Extends `documenter` and core docs with project knowledge sections.
10. **AIK-014: Pack Management Commands** — planned.
11. **AIK-015: Diagnostics and Inspection** — planned.
12. **AIK-016: Distribution and Release** — planned.
13. **AIK-017: LLM Benchkit Integration** — planned.

Work never advances automatically to next requirement.
