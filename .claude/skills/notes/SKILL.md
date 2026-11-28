---
name: notes
description: Save a passing thought from Aaryan into aaryannotes.md to come back to later, or show and tidy the saved notes. Use when he types /notes, says "note this", "remind me later", "put this in my notes", "I don't know, park this", or asks what is in his notes.
---

# Aaryan's notes

`aaryannotes.md` at the repo root holds things on Aaryan's mind that he wants to
come back to later. They are not tasks yet and have no phase.

## Adding a note (`/notes <thought>`, or "note this: ...")

1. Read `aaryannotes.md`.
2. Add one line at the top of the **Open** section, under the comment:
   `- [ ] YYYY-MM-DD: <the thought>` using today's date.
3. Keep his words. Only fix obvious typos and make it understandable on its own
   later (add the one missing piece of context, such as which page or file, if it
   is clear from the chat). Do not expand it into a plan.
4. Do not start working on the note. Saving it is the whole job.
5. Reply in one line saying it was saved. Do not commit unless he asks.

## Showing notes (`/notes` with nothing after it, or "what's in my notes")

List the open notes, oldest first, numbered, one line each. Nothing else.

## Closing a note

When he says a note is handled, or it was moved to `PHASES.md`, change `[ ]` to
`[x]`, move the line to **Done or moved**, and add where it went in brackets.

## Rules

- Never use em dashes.
- Never delete a note. Move it to Done instead.
