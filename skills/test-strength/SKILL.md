---
name: test-strength
description: "Use when adding or reviewing tests, lint rules or coverage for money, saved data, permissions, server or rule logic."
---

# Test strength

## Rule

A test or lint rule counts once it has failed on broken code. Coverage shows
which lines ran, not which mistakes would be noticed.

## Incident

An app with a green suite had no test that noticed broken purchase errors, save
recovery or server entry code. In one rules module, tests caught 137 of 168
deliberate faults.

## Check

Break the code on purpose, by hand or with a mutation tool, and confirm that a
test fails for the right reason. The reviewer asks which fault each new check
catches. For a lint rule, plant one violation in every source area it covers.

## Apply

- Start with code that handles money, saved data, permissions and server input.
- Run a mutation tool on one module at a time, in a disposable copy. Check that
  the tests load the broken file, since workspace links can point back to the
  original. Not every surviving fault matters, so judge each one.
- For saved or received data, damage each field of a valid sample in turn and
  assert a safe result. A few chosen bad inputs miss fields.
- For rule logic, write the rules a second time in the test. Compare both on
  every possible action during seeded random runs, and print the seed on failure.
