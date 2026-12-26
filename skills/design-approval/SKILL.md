---
name: design-approval
description: "Use before showing design work, implementing an approved prototype, or responding to a UI correction."
---

# Design approval

## Rule

Render and inspect a design before showing it. The approved prototype is the
spec. Compare the implementation at phone and desktop widths in light and dark.
An owner correction gets a written acceptance rule and a check the same day.

## Incident

A page shipped visibly different from its approved prototype. Subsequent UI
changes repeated corrections that had stayed in chat.

## Check

Attach a side-by-side review of the same states at both widths and themes.
Add a geometry assertion, screenshot comparison or interaction regression to
the consumer's verification suite. Use pstack's `create-verification-skill` for
the verification method.

## Apply

Save the approved renderable reference and pass it directly to implementers.
Exercise normal, empty, loading and error states where applicable. Record the
cause of each correction and prove the new check catches it.

## Interaction evidence

Static previews missed a transient flash and an overlay obscuring the input
needed for the next decision. Make the review surface reachable from the
reviewer's device. Keep a working alternative when a local path is inaccessible.

Test the transition itself, including interruption, rapid repeat input and
reduced motion. Exercise edge hits, scrolling, cancellation and recovery on
the relevant input devices. Assert that required controls stay visible and
usable at constrained sizes and with longer translations. For previews,
verify cancel restores prior state and confirm persists only the chosen change.
