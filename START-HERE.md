# Current draft

Read [the agent handoff](docs/agent-handoff/START_HERE.md) and [synthetic demo guide](docs/agent-handoff/DEMO_ACCESS.md) first. Older instructions below describe a separate emulator study. Its media and prior evidence may be available only locally.

# Coach Core AI · Local coaching demo

**December 13, 2026 · Motion and contact study.** After installing packages below, run
`node scripts/build-rehearsal-sample.mjs artifacts/Coach-Core-Contact.html`. Open the resulting HTML
file in desktop Chrome. The standalone file contains only synthetic plays and works offline.

1. At the handoff, press **,** to step back and **.** to return. Check who has the ball.
2. Use **Play walkthrough** to see the line, quarterback, exchange and aiming point at quarter speed.
   Select **Illustrative fit** for a possible defensive response. The saved defense stays unchanged.
3. Select **RG → My assignment** in the player filter. Switch to **2D**, select **Snap** and
   use **Draw** to mark the shared target. Add a teaching point, then **Pin frame** or **Save PNG**.
4. Select **Record walkthrough** in a supported browser. Keep the tab visible, then **Save video**.
   These are private, silent files. The app sends nothing. Save any pins you need before closing rehearsal.
5. Under **Examples → Change a route** switch revisions. Select **Y break** in Film study, then
   **Route spacing**. Gold shows the selected path and dashed teal shows the other revision.
6. In 3D, choose **Footwork** from the camera menu with a moving player selected.
   Use **Previous plant** and **Next plant** to inspect both cleats. Turn **Paths** on to see the assignment.
   Use **Clean view** for an unobstructed look. Try **RG** at the line and **Y** on the route example.

The [motion and contact report](docs/evidence/v4-contact/README.md) includes actual frames, the comparison
to the previous version and [motion sources](scripts/mocap/README.md). The running, receiving and pushing trials
influence movement. Paired blocks and handoffs are generated for each play.

See the [studio report](docs/evidence/v4-studio/README.md) and [previous motion report](docs/evidence/v4-motion/README.md).
The examples have not been approved for teaching.

For the full connected demo, follow the steps below. Choose **Try Inside Zone** in Smart Playbook,
close the rehearsal to edit and save, then pin a revision to practice. Use **Compare with playbook**
from the saved plan after revising the play. See the [earlier rehearsal report](docs/evidence/v4-rehearsal/README.md)
and the [competitive review](docs/smart-playbook/COMPETITIVE_RESEARCH_2026-12-13.md).

This source snapshot contains the local owner-only v4 integration built on GitHub PR #137.
Use fictional test data. No Firebase credentials or paid model are needed.

Use Node 24, npm 10 and Java 21. Open a terminal in this folder and run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo:v4
```

Open [the local demo](http://127.0.0.1:4187), create a fictional account and team, then open
**Smart Playbook**. Create and save a play, choose **Plan practice**, pick a goal and save.
Reopen the practice plan after revising the play to see the pinned version.

Stopping the process with Ctrl+C clears emulator accounts and team records. Browser drafts may
remain under the original test account. This setup does not connect to a live team.

See [the capability register and test evidence](docs/evidence/v4-recovery/README.md) before
reviewing the changes. Use the explicit demo command for this build. The normal application
configuration and release workflows remain separate.
