# AIK-MVP-02 — Language and Framework Packs

Extend the accepted AI Kit MVP with TypeScript, Angular, Java, Spring Boot,
Python and FastAPI packs using the existing installation pipeline.

It supports six bundled packs:

- `language/typescript`
- `language/java`
- `language/python`
- `framework/angular` (requires `language/typescript`)
- `framework/spring-boot` (requires `language/java`)
- `framework/fastapi` (requires `language/python`)

It does not generate application source code or modify global OpenCode
configuration. Shared agents discover and load technology-specific skills
dynamically.
