# Starting and watching work

Start skills with Minions' launch form, on the work item's checkout. Don't type the command into a terminal: the
form fills in the ticket, branch, and pull request.

## Before you start one

1. Find the skill in the form by its command, such as `minions:implement-ticket`. The user chooses the labels, so
   names vary. If no skill runs that command, say so and stop. Don't use a different one instead.
2. Check that the checkout, branch, and signed-in GitHub account are right, and that no session is already doing this
   step. `implement-ticket` uses the checkout's **primary** ticket, so make sure it's this one.
3. Fill in only what the form asks for. Leave extra instructions empty. Read the **Preview**.
4. For `implement-ticket`, `review-and-fix`, and `run-bot-reviews`, ask the user which agent, model, and effort to
   use, even if they already approved the step. For reviews, ask both when requesting them and when they're back:
   - Read the choices from the open form without starting it. The API doesn't list them.
   - Recommend one combination first, with a short reason based on the ticket, then one or two others.
   - For `review-and-fix`, go by the size and risk of the changes in the checkout. That session runs the reviewers,
     checks their findings, and makes the fixes.
   - Choose carefully for `run-bot-reviews`. That session checks each finding against the code, proposes fixes, and may
     make them. Go by the pull request's size and risk and the feedback so far, not by how easy the request is to send.
   - Wait for their answer, then set exactly what they chose. Don't ask again if they already chose all three.
   - **Never click the launch button yourself**, even if they told you to go ahead. It says **Start**, or **YOLO** when
     that box is ticked. Leave the box alone; it's their choice. Leave the form open, say it's ready and what's in it,
     and ask them to click **Start** or **YOLO**. If they can't see your browser tab, give them the values to enter in theirs.
   - Once they say they started it, renew the claim and check that the session is running before you change any status.
5. For other skills, keep the agent, model, and effort the form suggests, unless the user asked for others.
6. Keep the approval settings the form suggests. Turn on **YOLO** only if the user said to; it lets the agent act
   without asking.

| Skill | Give it |
|---|---|
| `implement-ticket` | Nothing; it takes the ticket from the checkout |
| `review-and-fix` | Nothing; it reviews the local work in the checkout |
| `run-bot-reviews`, first time | Only reviewers the user approved. Check the default channel |
| `run-bot-reviews`, reviews are back | That reviews were already requested. It finds the thread itself |
| `create-release-candidate` | The approved name and the branches in order |
| `manage-release` | `deploy <environment> <version>`, or `create-and-deploy <environment> <branch>` for beta |

Use a **Shell** session in the same checkout for development servers and local tests.

## While it runs

- Look at both the **Inbox** and the session's terminal. "Running" can mean that it's waiting for an answer.
- Answer a question only if the user has already decided it. That includes design or build, if they left it to you.
  When `implement-ticket` offers its local review, say no: you start `review-and-fix` as its own step, after the first test.
- Leave the choice of fixes in `review-and-fix` to the user. Don't start it again for the same code unless they ask.
- Allow a tool once if it's part of the approved step, after checking the command, folder, branch, and recipients.
  Leave permanent permissions, trust prompts, and anything outside the step to the user.
- A finished reply isn't a finished step. Check the branch, pull request, message, or deployment itself.
- To continue a session, open that exact one. Don't change its settings.
