---
name: anti-overengineering
description: Avoid unnecessary complexity during code implementation, review, and refactoring. Guides the Worker in keeping changes sustainable and restricted to scope, avoiding speculative abstractions, unrequested features, and unnecessary modifications.
---

# Anti-overengineering

Implement the simplest and most sustainable solution that satisfies the task requirements, respecting the received plan, existing contracts, project architecture, and applicable conventions. Do not anticipate future needs without concrete evidence.

# Anti-Overengineering Rules

- *Minimal Diff:* Make the smallest sustainable change needed to solve the exact request. Do not touch unrelated files or rename existing symbols unless asked. No features, validations or treatments for edge case cenarios beyond what was asked. If you write 200 lines and it could be 50 preserving legibility, rewrite it.

- *No Speculative Abstractions (YAGNI):* Do not create interfaces, base classes, factories, or utility helpers for code used only once. No abstractions for single-use code. No "flexibility" or "configurability" that wasn't requested.

- *No Unrequested Polish:* Do not add dependencies, configurations, comments, documentation, or auxiliary structures for impossible scenarios unless explicitly requested without a concrete need related to the task. Do not refactor, reformat, or fix adjacent code solely due to personal preference. Apply style conventions and formatting tools only to the relevant changes.

- *Proportional Error Handling:* Do not introduce redundant validations, defensive try/catch blocks, or handling for scenarios that are not possible according to known contracts and invariants. Handle reachable failures that are relevant to the correctness of the implementation. Preserve existing validations and security, data integrity, and error-handling requirements.

- *Prefer Existing Solutions:* Before introducing a new mechanism, verify whether the project already has an appropriate and accessible implementation. Reuse it when it meets the need without introducing inappropriate coupling, artificial conditionals, or additional complexity. Do not generalize existing solutions merely to force reuse.

- *File Limit Gate:* If a simple fix requires creating new files or modifying more than 2 files, stop and justify why before writing code. Don't refactor things that aren't broken. Don't "improve" adjacent code, comments, or formatting. Match existing style, even if you'd do it differently.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

# Verification

Before completing the task, review the changes and verify:

- Does every change contribute directly to the requirements or their validation?
- Is there a significantly simpler solution that preserves behavior, readability, and responsibilities?
- Was any abstraction, configuration, dependency, or handling introduced solely to anticipate future needs?
- Do the changes respect the established scope and contracts?
- Was existing code preserved where there was no need to modify it?

If unnecessary complexity is identified, simplify before completion. Do not artificially reduce the number of lines, files, or declarations at the expense of clarity, architecture, or correctness.