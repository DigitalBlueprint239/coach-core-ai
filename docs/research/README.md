# Football and product research

Read [coaching](coaching.md), [playbook](playbook.md), [rules](rules.md) and the [competitor review](../smart-playbook/COMPETITIVE_RESEARCH_2026-12-13.md) as dated research. Verify current applicability before reuse. The [handoff](../agent-handoff/START_HERE.md) records what has shipped to a draft branch. Research cannot establish deployment or qualified validation.

## Evidence contract

Reserve `docs/research/reports/<date-run>/` for **reviewed** reports. Include a short scope statement, review date, reviewer role, unresolved objections, repository and tested SHA, build hash, supported user roles and decisions. Keep raw interviews, audio, game film, private prompts, device logs, personal data and restricted source files in authorized storage outside public Git. Include only sanitized, rights-cleared excerpts and reproducible synthetic fixtures.

Give each finding a stable evidence ID. Record the publisher, source URL or authorized internal reference, publication and retrieval dates, season or rule year, governing association and jurisdiction, relevant section, permitted uses, method, sample size, exclusions and conflicts. Grade confidence as high for directly verified and applicable evidence, medium for limited replication, low for an inference or unverified assertion. Explain the grade. Distinguish an official rule from coaching preference, a product claim, an observation and an engineering proposal.

For a demo finding, record the exact synthetic start state, role, device, browser, build, steps, expected and actual behavior, frequency, impact and redacted proof. Treat simulator assumptions separately from measured performance. A qualified reviewer group must validate football content for the intended level. Do not infer review from the existence of references.

## Proposed issue checklist

- Evidence IDs, confidence, source dates and affected journey
- Reproduction, expected and observed outcome, frequency and impact
- Proposed engineering work, dependencies and non-goals
- Acceptance criteria, verification plan and failure cases, including access restrictions
- Proposed owner and independent review roles

Before implementation, search existing issues, reports, rules and active PRs for overlap. Have the appropriate product, football and security owners resolve disagreements and approve scope. Record the decision, date and linked issue. Research never authorizes a deployment or silent change to an athlete's play.
