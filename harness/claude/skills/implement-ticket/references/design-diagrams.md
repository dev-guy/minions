# Design diagrams

Show how the change works, so someone can follow it without opening the code.

## Choose

| Draw | Mermaid | When |
|---|---|---|
| **Flow** | `flowchart` | Nearly always: the steps and the decisions |
| **Sequence** | `sequenceDiagram` | Two or more parts send each other requests or messages |
| **Data** | `erDiagram` | Stored records or their links are added, changed, or central to the work |
| **States** | `stateDiagram-v2` | The set of statuses changes |

Skip any that don't apply. If nothing does, as with a wording fix, skip them all and say so in the report.

Each diagram answers one question. If one is getting crowded, split it, for example into where it runs, how the
outcome is decided, and what happens on a retry.

Draw how it **will** work. If something works another way today, also draw that, from the code rather than the
ticket. Keep names and direction the same in both, so the differences stand out.

## Make them readable

- Write a sentence above each one with the point, such as "A saved choice always wins."
- Aim for about ten boxes. Leave out helpers and logging.
- Label boxes in plain words. Add the real function or file on a second line when it helps.
- Label every branch, and end each one somewhere definite, failures included.
- Decisions run top to bottom. Short paths between systems run left to right.
- Mark what's new or changed in words as well as color, and set the text color so it reads in dark mode.
- Quote labels with punctuation: `A["Save (once)"]`. Don't name a box `end`.
- Show only the fields that matter in a data diagram.
- Use no real people, credentials, or record IDs.

## Example

````markdown
## Design diagrams

Green boxes are new.

### How a version is chosen

A saved choice always wins. Only a new file gets a fresh pick.

```mermaid
flowchart TD
    start([File uploaded]) --> saved{Choice already saved?}
    saved -- Yes --> reuse[Use the saved version]
    saved -- No --> pick["New: pick a version<br/>choose_version"]
    pick --> store[("New: save the choice")]
    reuse --> run([Start processing])
    store --> run

    classDef new fill:#DDF3E4,stroke:#2F855A,color:#123D27
    class pick,store new
```

### Who talks to whom

```mermaid
sequenceDiagram
    actor User
    participant Upload
    participant Store as Saved choices
    User->>Upload: Send file
    Upload->>Store: New: look up choice
    alt Found
        Store-->>Upload: Saved version
    else Not found
        Upload->>Store: New: save chosen version
    end
```
````

## Put them on the ticket

- **Up to three:** a `## Design diagrams` section at the end of the description.
- **More, or a design with rollout steps:** a document attached to the ticket, linked from the description.

Read the ticket again first; it may have changed. If the section or document is already there, update it. Change
only that part, with a partial edit if the tool has one, so nobody's text, images, or mentions are lost. Read
it back and compare.

Running this skill allows that section or document, and nothing else on the ticket. If saving fails, put the
Markdown in the chat, carry on, and mention it in the report. If you can't tell whether it saved, look before
trying again.
