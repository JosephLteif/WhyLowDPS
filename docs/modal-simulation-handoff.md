# WhyLowDps simulation offload handoff

WhyLowDps keeps running simulations locally out of the box. Users who want a faster run, or less load on their PC, can connect their own Modal account and choose it per run. **Local + Modal** is the goal: the PC does part of the work, which makes the Modal credit last longer. It is built on top of Modal-only.

## Decisions

- **Each user connects their own Modal account.** Sign-up, payment method and billing stay on Modal. WhyLowDps ships no shared token and never sees a card.
- **The cap is in dollars, $30 a month by default.** Minutes cost more at higher speeds, so the app shows minutes or runs left as an estimate only.
- **There are two speeds.** Standard is 4 × 16 cores and Fast is 8 × 32 cores. 4 × 8 takes twice as long as Standard and saves 2%, so there is no slower option.
- **The quick test of the Trinket Matrix runs on the PC.** With more than 32 trinkets, one SimC run first picks the 32 to pair. It is free there, and the forecast includes its time. The run does this after checking Modal and before its turn there. The picked trinkets are stored, so a restarted or continued run finds its paid batches again.
- **Small jobs stay local by default.** Jobs under 10 candidates have no stages and gain little from Modal. They do work there.
- **Local + Modal needs the same SimC build on both sides.** The app refuses to share a sim otherwise, because other builds give other DPS.
- **This PC is selected on every visit,** so nobody spends money without choosing to.

| Mode | Behavior |
| --- | --- |
| Local | The current SimC runner and saved CPU preset. The default, and works without Modal credentials or connectivity. |
| Modal | Opt in per run. All stages run in Modal on the existing job page. The local CPU preset is unchanged. |
| Local + Modal ("Both") | Opt in per run, at Standard or Fast speed. Each stage gives the PC one batch, sized to its learned speed so that both sides finish together. When the PC would only hold up a stage, Modal gets all of it. A hosted browser would need a paired desktop worker to use the user's PC. |

Local presets count logical processors. On the benchmark PC with 8 physical cores and 16 logical processors, Balanced requests 5 threads, Performance requests 10, Maximum requests 14, and Auto requests 16. Saved reports confirmed 10, 14, and 16. A saved 5-thread job was unavailable for end-to-end verification.

## Connecting an account

1. "Connect Modal" opens Modal in the browser. The user signs in and approves, and [the setup script](../backend/modal/setup_worker.py) receives a token for the whole account. It never uses the browser session or password. The token stays in memory, is deleted on Modal after step 3, and expires after an hour in any case.
2. WhyLowDps deploys [its worker](../backend/modal/whylowdps_modal.py) into the account. Modal's deploy tool needs Python, so [the app](../backend/core/src/modal_offload/setup.rs) first downloads a pinned version of [uv](https://github.com/astral-sh/uv), which gets Python and the packages in [requirements.txt](../backend/modal/requirements.txt). All of it is checked against known hashes, stays in a temporary folder (160 MB), and is deleted at the end. The worker shuts down when idle.
3. The script creates a proxy token for calling the worker over HTTPS, or keeps the one this PC has. The app tests the connection, then saves the address and the token in the connection file. A new token can be scoped, and Modal then refuses it until it is allowed in the worker's environment: `modal workspace proxy-tokens allow <token ID> main`. Modal has SDKs for Python, JavaScript and Go but not Rust, so the backend uses plain HTTP.
4. Setup links to Modal's budget page and asks the user to set the workspace budget to $30.
5. The app asks whether a payment method is attached. Without one, the test account got **$1** in its first month and a usage limit of **$0** in the next, so nothing runs. Modal offered **$29** more for adding one. Setup should treat a payment method as required.

### Keeping SimC the same on both sides

SimC is not part of the deployed worker. The app reads the commit of this PC's SimC and asks the worker for the same one. The worker gets it once and keeps the three newest in a Modal volume, `whylowdps-simc`. So a SimC update needs no deploy and no Python on the PC.

1. **Download:** the app also names the [whylowdps-simc-runtime](https://github.com/JosephLteif/whylowdps-simc-runtime) release that its SimC came from. When the `simc_commit` in that release's manifest is the commit of this PC, the worker downloads the Linux file, checks its SHA-256 and the commit it reports, and keeps it.
2. **Build:** otherwise the worker builds that commit from source. This happens for releases without `simc_commit`, for a SimC from elsewhere, and after a failed download.

Releases before `simc_commit` are not used because their Linux file was built from the newest source, hours after the Windows one. In 45 releases up to 2027-01-02, about 3 had the same commit in both.

- **When:** while an account is connected, opening a page with the run menu or the Modal settings starts a missing update in the background.
- **Cost:** a download uses one core for a few seconds, about $0.0002, so the app does not count it and also does it at the limit. Two builds on 16 cores took 145 s and about 90 s, $0.04 and $0.02. A build counts toward the monthly limit, and sets aside its worst case of $0.22 first. Without room for that, it does not start.
- **Meanwhile:** Modal alone keeps running its newest version. "Both" waits until the versions match. Before the first version is there, neither is offered.
- **After a failure:** the worker tries each way once a day at most, and the app shows the reason in Settings.
- **Reading the commit:** SimC only prints it when it gets a character, so the app gives it one without gear.

The worker itself still has to be deployed again when its own code changes. The app says so when the protocol number differs.

Checked on 2027-01-02 on Ubuntu with the worker's own download code and the Linux file of `weekly-202612210927`, with the commit added to its manifest: one character at 4,000 iterations got 145,777 ± 142 DPS, and 145,645 ± 138 from the Windows file. Not yet run on Modal itself.

## Limiting spend

Two limits are needed, because the app cannot see or stop everything.

**The app's cap**
- Before a run, set aside 2 × the estimate. Refuse the run if it does not fit, and offer to run it locally.
- During a run, set aside more if the estimate was too low. Cancel all remote work when the month has no room, or at 6 × the estimate.
- Money set aside for a run that disappeared counts as spent.
- Give every batch a time limit that Modal enforces, and limit the number of containers. Both still hold when WhyLowDps closes or crashes.

**Modal's workspace budget**
- It covers what the app cannot see: bugs, a leaked token, and other projects in the account. With a $30 budget and $30 of credit, the user should pay about $0.
- It limits usage before credits. A separate spend limit covers out-of-pocket charges. Storage can still add charges after either is reached.
- No way to set it from the app was found.

The app's number is an estimate. Modal documents its billing API for Team and Enterprise only, so check what a Starter token can read.

## Implementation

Start with Droptimizer. Reuse it for Top Gear after Droptimizer passes parity checks.

1. **Route the job.** Store an execution mode with the job and default older jobs to Local. Hook into the existing [staged dispatch](../backend/core/src/server/helpers.rs#L597). A cloud-only run must not need a local SimC binary or take a local simulation slot.
2. **Run the stages.** One coordinator handles Low, Medium and High. It sends small batches, so a slow or interrupted worker costs little. Modal can stop a worker at any time and start its batch again. Every candidate must return exactly once, from the same SimC build, before ranking across the whole stage with the [existing survivor rules](../backend/core/src/simc_runner.rs).
3. **Build the final report.** Use one baseline, and check that the baselines of all batches agree. Keep the full candidate data the [result parser](../backend/core/src/result_parser.rs#L925) needs, and use the [existing result assembly](../backend/core/src/server/helpers.rs#L653). Test the real Drop Finder page, which the benchmark did not.
4. **Keep the job live.** Feed the [existing job view](../frontend/src/app/sim/%5Bid%5D/SimResultClient.tsx#L1338). Count each candidate once. Show provisional rankings separately from the final report.
5. **Survive restarts.** Every batch has a key made from the job, its input and its place in the stage. The worker starts a key once and returns the same call after that. A restarted app therefore sends the same batches and gets the results that were already paid for. No batch state is stored in the app. Modal keeps results for 7 days.

### Progress

| Part | State |
| --- | --- |
| [Modal worker](../backend/modal/whylowdps_modal.py) | Deployed in the test account and tested there. |
| [Batching, cutoff, retries, resume, cancel, merge](../backend/core/src/modal_offload/coordinator.rs) | Done. |
| [Estimate, monthly cap](../backend/core/src/modal_offload/budget.rs) and [job handling](../backend/core/src/modal_offload/run.rs) | Done. The cap is stored in the database. A server built without the `web` feature, such as `npm run backend:dev`, has no database and **forgets the month's spending when it stops**. The desktop app and the Docker image have one. |
| [HTTPS client](../backend/core/src/modal_offload/client.rs) | Done. Works with a proxy token, and Modal refuses calls without a valid one. |
| Which sims | All that compare setups: Drop Finder, Top Gear, Crest Upgrades, Trinket Matrix, Tier Slot Matrix and Consumable Matrix. [`launch_staged`](../backend/core/src/server/helpers.rs) checks each start. Their requests take `"execution_mode": "modal"` or `"both"` and `"modal_speed": "standard"` or `"fast"`. |
| [Connection file](../backend/core/src/modal_offload/connection.rs) and the [Faster Sims tab in Settings](../frontend/src/app/settings/components/ModalSettingsSection.tsx) | Done. The account is in `modal.env` in the data folder of the app (`%APPDATA%\com.whylowdps` on Windows). A file from the first version, `.whylowdps-modal.env` in the home folder, moves there by itself. "Connect Modal" fills it in, and the user can still do that by hand. Environment variables with the same names win over the file. |
| [Who may use it](../backend/core/src/server/modal_handlers.rs) | Only this PC, because runs cost its owner money. Behind the Next.js server the app can only see the host a visitor asked for. Browsers cannot fake it, but other tools on the LAN can. |
| [SimC updates on Modal](../backend/core/src/modal_offload/simc_versions.rs) | Done, see above. |
| [Guided setup](../backend/core/src/modal_offload/setup.rs) from "Connect Modal" | Done. The settings page, and a window over the sim page, list the five steps and the cost beforehand, then show which one runs, with the sign-in link and code, or which one failed and why. Tested on a real account from download to connection in 52 s, with an existing sign-in and key. Modal's real sign-in page was offered, but nobody has signed in through it yet, and creating a new key was only tested with stand-ins. |
| [Choosing where to run](../frontend/src/app/components/CompareLaunchButton.tsx) | Done, on all of these pages. The right side of the launch button shows the place, time and cost, and opens one menu. `POST /api/modal/estimate` gives the numbers. Times and costs are ranges, see [Forecast](#forecast). |
| Limit reached | Done. The menu shows when the limit starts over. A stopped sim can run on this PC, or continue after raising the limit without paying for finished batches again. |
| Sims that stay on the PC | Quick Sim, Quick Weights and Stat Plot are a single sim, which cannot be split. With the default settings they took 3, 14 and 33 s on the benchmark PC. |
| Comparing the sim types | The five new types ran on the PC and through the [local stand-in](../backend/modal/local_stand_in.py), which costs nothing: same setups, and DPS differences as small as chance allows (z rms 0.45 to 0.57). Top Gear and Tier Slot Matrix also passed with "Both". Not yet run on Modal itself. |
| Matrix sims on the PC | Fixed on the way. They never dropped setups between stages, so each ran up to three times and could show twice. Like in Top Gear, the weakest setups now keep their less precise first result. |
| Modal's own limit | The worker passes Modal's reason on. Modal's exact wording is untested. |
| Top Gear and the matrix sims | Not offered yet. They share the staged dispatch but need their own parity check. |
| [Local + Modal](../backend/core/src/modal_offload/this_pc.rs) | Done. The PC is one more worker for the same coordinator. Its batches are free and are not reused after a restart. |

### Are the results right?

Checked on 2027-01-01 with SimC `75d9aed`, 10,000 iterations.

- **Batches against a normal run:** 36 heroic raid drops (48 setups), run twice each way through the real server. [The stand-in](../backend/modal/local_stand_in.py) served the worker's code from the PC. All setups came back, with the same top 5 in the same order and identical item details. Across all pairs the differences were 0.85–1.03 standard errors (RMS). Two normal runs differ by 0.99.
- **Modal's Linux machines against the PC:** the December input gave the same DPS on the PC within 0.02–0.12% for four candidates. The earlier 3% gap came from the removed Omnium line.
- **Refused results:** missing, extra, repeated or empty results make a batch run again. Different SimC builds, metrics or baselines end the run with an error.
- **Failures on the real server:** closing the app mid-run, cancelling, a full monthly cap, a wrong address and a missing connection. After a restart the run finished with 16 batches, none sent twice.

**On Modal itself**, 4 × 16. The test used the worker's own API code on the PC, which started the real workers through the signed-in Modal SDK.

| Job | Runs | Time | Compared with local runs |
| --- | ---: | ---: | --- |
| 36 raid drops, 48 setups | 3 | 54–68 s (55–63 s on the PC) | Same setups, item details and top 5 order. Finalists within 0.13%. |
| 234 candidates | 1 | 3m 56s (12m 53s on the PC) | Same setups, item details, top 5 order and top 10. Finalists within 0.19%. |

- For the raid drops, the differences were 0.69–1.04 standard errors (RMS), as between two local runs. For the 234 candidates they were 1.11, with one setup at 3.57. That is slightly more than chance suggests, from one run on each side. It did not change the top 10.
- A cancel during the last stage stopped both running batches on Modal.

**Straight from the app**, over HTTPS with a proxy token and no SDK, the 36 raid drops took 53 s. Setups, item details and the top 5 order matched both local runs, and the finalists were within 0.09%.

**PC and Modal together**, straight from the app on 2027-01-01, Standard speed, 16 threads on the PC:

| Job | Time (forecast) | Cost as the app counts it | Compared with earlier runs |
| --- | ---: | ---: | --- |
| 36 raid drops, 48 setups | 52 s (88 s) | $0.036, about $0.06 on Modal alone | Same gear and top 6 order as one Modal and two local runs. Finalists within 0.10%, 0.93-0.97 standard errors (RMS). |
| First 150 of the 234 candidates | 139 s (132 s) | $0.134, forecast $0.15 on Modal alone | Same top 8 order as the saved local run. Finalists within 0.20%, 1.11 standard errors (RMS). |

- Each job ran once. The 150 candidates have not run on Modal alone, so the saving there is a forecast.
- These runs used batches of equal size. Since then the PC gets a share that fits its speed, so its time forecast is never longer than Modal's alone.
- The gain depends on the PC. Forecasts for 234 candidates, where a PC core takes 0.8 × as long as a Modal core unless noted:

| PC | Both, Standard | Both, Fast |
| --- | ---: | ---: |
| None (Modal alone) | 214 s, $0.22 | 119 s, $0.46 |
| 4 cores, 8 threads | 200 s, $0.20 | 117 s, $0.45 |
| 8 cores, 16 threads | 179 s, $0.17 | 116 s, $0.44 |
| 8 cores, 16 threads, at 0.6 × | 168 s, $0.17 | 111 s, $0.37 |
| 16 cores, 32 threads | 154 s, $0.15 | 105 s, $0.37 |

- Continuing a stopped run reuses the paid batches of the first stage only. Later stages depend on what the PC found.
- Cancelling ends SimC on the PC too. Checked with the stand-in.

**With SimC from the volume**, the 36 raid drops took 56 s on both and cost $0.035. Same top 6 order, finalists within 0.10%.

**With the share that fits the PC**, all 234 candidates, 14 threads on the PC, one run each on 2027-01-01:

| Speed | Time (forecast) | Cost as the app counts it (forecast) | Result |
| --- | ---: | ---: | --- |
| Standard | 199 s (183 s) | $0.175 ($0.177) | Same top 5 set, with first and second swapped, and same top 10 set as the saved local run. Finalists within 0.17%, 1.02 standard errors (RMS). |
| Fast | Stopped after 110 s (71 s) | $0.44 ($0.35), with an estimate for the batches it stopped | No result. It was stopped by the test's own limit, in High with 31 of 35 candidates done. |

- Modal billed $0.546 for the hour with both runs. The app counted $0.617.
- Fast was slow because the app sent its requests one after the other. Starting 16 batches took about 10 s in each of the first two stages, and asking for the results of all took about 4 s.
- Requests now go out at the same time. With a pretend Modal that answers as slowly, a three-stage Fast run took 34 s instead of 48 s. Neither run simulated anything.
- A second Fast run with these requests was stopped after 130 s, $0.38 as the app counts it and $0.352 billed. Modal had finished every batch, and the PC was still on its last one. So Fast has no complete result yet.
- That run was slow because Modal started the workers slowly. The first one began after 19 s instead of the usual 3 to 5, and at most 3 ran at once in Low. The app cannot change that.

Still open on Modal itself: a complete Fast run, and Standard with requests at the same time.

## Forecast

The menu shows a range for the time and cost. About four out of five sims should end inside it. That share follows from assumed spreads and has not been checked with enough runs.

- **Formula:** [`budget.rs`](../backend/core/src/modal_offload/budget.rs) has the work per iteration, the iterations needed and the start time of a batch. There is one set for dungeon fights and one for the rest, both from batches of one Windwalker Monk.
- **Learning:** [`learned.rs`](../backend/core/src/modal_offload/learned.rs) keeps the last 10 finished sims for each spec and fight style, on each Modal speed and on this PC. It also keeps how much longer whole Modal runs took than expected. Stopped sims teach nothing, except how fast the PC was.
- **Threads:** a second thread on a core counts as a quarter of a core. In 14 long Windwalker sims on the 8-core benchmark PC, 16 threads were about 1.2 times as fast as 10.
- **Saved sims:** [`history.rs`](../backend/core/src/modal_offload/history.rs) reads the newest 100 once, when the server starts. The SimC report has the threads and the time of the last stage. Sims under 20 s, paused sims and sims on Modal are left out.
- **PC and Modal:** sims on the PC also say how much work a spec is on Modal. Sims of other specs tell a slow PC from a slow spec.
- **Range:** it starts at about 0.4 to 2.4 times the middle value on the PC. It narrows with more sims, and stays wide when they differ a lot. While the top is more than three times the bottom, the button shows "about 9 min" and only the menu shows the range.
- **Limits:** money is still set aside and stopped as in [Limiting spend](#limiting-spend), from the middle value.

| Real run | Time | Formula without learning |
| --- | ---: | ---: |
| 36 items, Modal, Standard | 53 to 68 s | 56 s |
| 48 setups, Both, Standard | 52 s | 49 s |
| 150 candidates, Both, Standard | 139 s, $0.134 | 134 s, $0.136 |
| 234 candidates, Both, Standard | 199 s, $0.175 | 184 s, $0.172 |
| 234 candidates, Both, Fast | More than 130 s | 117 s, range 73 to 192 s |

The formula was set from these same runs, so they do not show how well it does for other specs.

Saved sims on the PC, each left out while the app learned from the others:

| Sim on the PC | Time | Forecast |
| --- | ---: | ---: |
| Windwalker, Patchwerk, 207 setups, 14 threads | 203 s | 249 s, range 202 to 307 s |
| Windwalker, Dungeon Slice, 234 setups, 14 threads | 773 s | 911 s, range 647 to 1,287 s |
| Windwalker, Dungeon Slice, 1 setup, 10 threads | 28 s | 26 s, range 18 to 36 s |
| Frost Mage, Patchwerk, 9 setups, 10 threads | 37 s | 30 s, range 14 to 69 s |

The thread rule, the start time and the PC speed were set from this same history.

## Benchmark

The saved Droptimizer job `15cda80f-56b3-4966-a230-b0b58254fa0e` evaluated 234 candidates plus the equipped baseline, then 117 and 35. It took **12m 53s** locally with 14 SimC threads. Modal used SimC revision `75d9aed`. Each worker requested 1 GiB and ran one thread per physical core. Costs are Modal CPU and memory charges before credits. They exclude the SimC build, which cost $0.043 once. [Raw data and scripts](modal-benchmarks/2026-12-31/README.md) are in the repo.

| Workers × physical cores | End to end | Billed per job | Simulating only | Jobs per $30 |
| --- | ---: | ---: | ---: | ---: |
| 1 × 32 | 6m 32s | $0.1623 | $0.1623 | 184 |
| 4 × 8 | 5m 58s | $0.1514 | $0.1420 | 198 |
| **4 × 16 (Standard)** | 3m 08s | $0.1547 | $0.1107 | 193 |
| 8 × 8 | 3m 30s | $0.1768 | $0.1427 | 169 |
| **8 × 32 (Fast)** | 1m 21s | $0.2672 | $0.2127 | 112 |

"Simulating only" is the workers' SimC time at list price.

- **Idle time:** 28% of the 4 × 16 bill was not simulation. In Medium, one worker took 80 s and the others 45–50 s. Small batches and a shorter idle window than Modal's 60 s default should recover part of it.
- **High always hits its iteration limit.** Every candidate ran 10,000 iterations and ended near 0.105% error, so the 0.05% target was never reached.
- **Ranking noise:** all runs agreed on the winner and the top-10 set, but not the order. Second and third place swap between runs. Only 95–101 of the 117 Low survivors matched the 1 × 32 run.
- **The input did not match the local run.** The benchmark removed the whole Omnium line, while the local run kept four of its five choices. This is why local DPS was about 3% higher. With the same input, both agree.

The original target was 300 runs for $30, or $0.10 per run. Each configuration ran once, so treat small differences as noise. Of the 22 jobs in the benchmark PC's history, 3 had more than 200 candidates and most had under 12, so a typical mix should cost less per run.

### Small batches

Measured on 2027-01-01 with up to 8 batches per stage. Since then, a stage that does not fill two rounds gets one batch per worker, because a few extra batches left most workers idle. Modal alone was not measured again after that.

- **No gain on the 234-candidate job.** It took 3m 56s, against 3m 08s with one batch per worker. SimC ran for 839 worker-seconds instead of 523. The extra baselines explain only part of that. The rest may be slower machines, and one run cannot tell.
- **Cost:** about $0.23 as the app counts it, or roughly 130 such runs for $30.
- **Overhead:** Modal also bills workers while they start and idle. The first three runs kept SimC busy for 1,023 s, worth $0.22, and cost $0.28–0.34 depending on the Modal report. The app therefore adds 11 s to every batch. All six runs that day then count as $0.48, and Modal billed $0.45.
- **Modal's bill is late.** It showed up to $0.54 for those runs before settling at $0.34 a few minutes later.

### Next benchmark

Run one configuration at a time and stop at $0.80.

1. One batch per worker against two, on the same day, for the 234-candidate job.
2. Two SimC threads per core. Modal bills physical cores, and each has two hardware threads.

## Acceptance checks

- A default Local run works with Modal disabled and honors the saved preset and per-run override.
- The same saved input gives complete drop and gear details through Local and Modal. Compare the winner, top-10 set, survivor counts and DPS errors. Record any drift or near-tie reorder.
- Each stage shows a completed count that never goes back. Reloading the page keeps progress and finished-stage previews.
- Cancelling or retrying a batch neither duplicates a result nor lets an incomplete stage advance.
- Closing and reopening WhyLowDps during a remote run reconnects to it without paying twice.
- A run that does not fit the cap never starts, and one that reaches the cap is cancelled.
- Local + Modal ships only after it shows a measured benefit under the user's CPU cap.
