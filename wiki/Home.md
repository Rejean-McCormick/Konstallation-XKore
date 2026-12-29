# Konstallation XKore

**Development release: 0.2.1-alpha.1**

Konstallation XKore is a local, read-only knowledge graph explorer derived from Konstellation Full. It replaces the single-center exploration with a polycentric workspace: one to four cores, one graph of their documented direct neighbors, and an exact membership view for comparison.

A **core** is an entity selected as a focal point. A **satellite** is a distinct entity directly connected to at least one core by an authorized relation. A **Kristal** is the selected knowledge dataset. A node, relation, or count is always understood within the current authorized Kristal and Reader Policy.

## Find your way

| I want to… | Read |
| --- | --- |
| Run a clean demonstration or an authorized local installation | [Getting Started](Getting-Started) |
| Explore, compare, filter, and inspect four cores | [Explorer Guide](Explorer-Guide) |
| Understand the graph projection and UI | [Architecture](Architecture) |
| Integrate a tool using the local JSON API | [API Reference](API-Reference) |
| Understand permissions, privacy, and limits | [Security and Data Boundaries](Security-and-Data-Boundaries) |
| Contribute changes, test, or work with an AI agent | [Development and Validation](Development-and-Validation) |
| Diagnose a startup, projection, or evidence problem | [Troubleshooting](Troubleshooting) |

## What XKore does not do

XKore does not create new assertions, infer missing links, combine private Kristals, extend permissions, or replace the Kristal Manager. A displayed graph is a projection of documented assertions, not a semantic qualification of the dataset. This alpha is not a production-qualified release.

The software can be demonstrated with its synthetic data. A private installation, its data, and its authorization remain separate from the source repository.
