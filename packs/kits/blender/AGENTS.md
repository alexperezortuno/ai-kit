# Blender Project Instructions

## General Rules

Use the configured OpenCode provider and model.
Use Blender MCP and the local Blender Python API (bpy).
Load the Ponytail skill and relevant Blender skills before implementation.
Consult relevant project documentation without reading all files automatically.
Keep changes within the requested scope.

## Specialized Agents

- modeler: procedural modeling, geometry, materials and targeted modifications.
- blender-reviewer: visual inspection, reference comparison and defect identification.
- validator: mesh integrity, dimensions, topology and export validation.

The primary agent coordinates tasks.
Avoid recursive delegation and indefinite refinement loops.

## Modeling Workflow

1. Inspect the existing Blender scene.
2. Identify requirements, references and dimensional constraints.
3. Create or modify geometry using reusable parametric Python scripts.
4. Generate relevant inspection views.
5. Report actual results and limitations.
6. Wait for human approval before final export.

Preserve approved components and previous model versions.
Modify only the requested geometry.
Separate decorative geometry from mechanical interfaces.
Use actual mesh geometry when physical relief is required.
Do not claim image understanding if the active model lacks vision capabilities.

## Project Directories

- references/: source images, drawings and specifications.
- models/: Blender project files and model versions.
- scripts/: reusable Blender Python generators.
- renders/: inspection views and visual comparisons.
- exports/: approved exported assets.
- docs/: model specifications, decisions and validation results.

## Validation

Distinguish geometric validation, visual approval and physical validation.
Use actual mesh checks rather than assumptions.
Use consistent cameras and neutral materials for comparisons when appropriate.
Do not claim mechanical fit or printability without supporting evidence.
Report unverified conditions explicitly.

## Local Execution

Use local Blender MCP tools and bpy.
Do not use external generation services or download assets unless explicitly requested.
Do not modify global OpenCode or LARM configuration.
Do not perform version control operations.
