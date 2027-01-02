use super::*;
use serde_json::json;
use std::collections::BTreeMap;
use std::sync::Mutex;

/// What a fake worker does with a batch.
type Worker = dyn Fn(&BatchRequest, &mut Value) -> Option<BatchStatus> + Send + Sync;

/// Stands in for Modal. Candidate N has N DPS over the baseline of 1000.
struct FakeModal {
    calls: Mutex<BTreeMap<String, BatchRequest>>,
    submitted: Mutex<Vec<BatchRequest>>,
    cancelled: Mutex<Vec<String>>,
    polls: Mutex<HashMap<String, u32>>,
    worker: Box<Worker>,
}

fn number(name: &str) -> f64 {
    name.trim_start_matches("Combo ").parse().unwrap()
}

fn report(names: &[String]) -> Value {
    let rows: Vec<Value> = names
        .iter()
        .map(|name| {
            json!({ "name": name, "mean": 1000.0 + number(name), "mean_error": 1.0,
                    "mean_stddev": 0.5, "iterations": 100 })
        })
        .collect();
    json!({
        "git_revision": "abc",
        "sim": {
            "players": [{ "name": "A", "collected_data": { "dps": { "mean": 1000.0, "mean_std_dev": 0.5 } } }],
            "profilesets": { "metric": "Damage per Second", "results": rows },
        },
    })
}

impl FakeModal {
    fn new(
        worker: impl Fn(&BatchRequest, &mut Value) -> Option<BatchStatus> + Send + Sync + 'static,
    ) -> Self {
        Self {
            calls: Mutex::default(),
            submitted: Mutex::default(),
            cancelled: Mutex::default(),
            polls: Mutex::default(),
            worker: Box::new(worker),
        }
    }

    fn good() -> Self {
        Self::new(|_, _| None)
    }
}

impl Transport for FakeModal {
    async fn submit(&self, batch: &BatchRequest) -> std::result::Result<String, TransportError> {
        // The call id is the key, which is how the real worker finds a batch again.
        let mut calls = self.calls.lock().unwrap();
        if calls.insert(batch.key.clone(), batch.clone()).is_none() {
            self.submitted.lock().unwrap().push(batch.clone());
        }
        Ok(batch.key.clone())
    }

    async fn poll(&self, call_id: &str) -> std::result::Result<BatchStatus, TransportError> {
        let batch = self.calls.lock().unwrap()[call_id].clone();
        let polls = {
            let mut polls = self.polls.lock().unwrap();
            let count = polls.entry(call_id.to_string()).or_insert(0);
            *count += 1;
            *count
        };
        // Batches finish at different times.
        if polls == 1 && call_id.contains("/1/") {
            return Ok(BatchStatus::Pending);
        }
        let mut report = report(&candidates(&batch.input));
        if let Some(status) = (self.worker)(&batch, &mut report) {
            return Ok(status);
        }
        Ok(BatchStatus::Done(Box::new(BatchOutput {
            elapsed_seconds: 10.0,
            report: Some(report),
            error: None,
            exit_code: Some(0),
            notes: vec![],
        })))
    }

    async fn cancel(&self, call_id: &str) -> std::result::Result<(), TransportError> {
        self.cancelled.lock().unwrap().push(call_id.to_string());
        Ok(())
    }
}

#[derive(Default)]
struct Log {
    progress: Mutex<Vec<(u8, String, String)>>,
    stages: Mutex<Vec<String>>,
    cancel_after: Option<usize>,
    limit: Option<f64>,
}

impl Observer for Log {
    fn progress(&self, percent: u8, stage: &str, detail: &str) {
        self.progress
            .lock()
            .unwrap()
            .push((percent, stage.into(), detail.into()));
    }
    fn stage_done(&self, summary: &str) {
        self.stages.lock().unwrap().push(summary.into());
    }
    fn note(&self, _: &str) {}
    fn is_cancelled(&self) -> bool {
        self.cancel_after
            .is_some_and(|count| self.progress.lock().unwrap().len() > count)
    }
    fn may_spend(&self, usd: f64) -> std::result::Result<(), String> {
        match self.limit {
            Some(limit) if usd > limit => Err("over the limit".into()),
            _ => Ok(()),
        }
    }
}

fn input(count: usize) -> String {
    let mut text = "monk=\"A\"\nhead=,id=1\n".to_string();
    for index in 1..=count {
        text += &format!("### Combo {index}\nprofileset.\"Combo {index}\"+=head=,id={index}\n");
    }
    text
}

async fn run(modal: &FakeModal, log: &Log, input: &str) -> (Result<Value>, Spent) {
    let options = json!({ "iterations": 10000, "fight_style": "Patchwerk" });
    run_with(modal, log, input, options).await
}

async fn run_with(
    modal: &FakeModal,
    log: &Log,
    input: &str,
    options: Value,
) -> (Result<Value>, Spent) {
    let spec = RunSpec {
        run_id: "job",
        continued: 0,
        input,
        options: &options,
        revision: "abc",
        speed: Speed::Standard,
        poll_every: Duration::from_millis(1),
        work: 1.0,
        pc: None,
    };
    run_stages(modal, &spec, log).await
}

fn dps(report: &Value) -> BTreeMap<String, f64> {
    get_profileset_results(report)
        .iter()
        .map(|row| {
            (
                row["name"].as_str().unwrap().to_string(),
                row["mean"].as_f64().unwrap(),
            )
        })
        .collect()
}

#[tokio::test]
async fn every_candidate_comes_back_once_and_the_best_survive() {
    let (modal, log) = (FakeModal::good(), Log::default());
    let (result, cost) = run(&modal, &log, &input(100)).await;
    let result = result.unwrap();

    assert_eq!(get_profileset_results(&result).len(), 100);
    let expected: BTreeMap<String, f64> = (1..=100)
        .map(|index| (format!("Combo {index}"), 1000.0 + index as f64))
        .collect();
    assert_eq!(dps(&result), expected);
    assert_eq!(
        *log.stages.lock().unwrap(),
        ["Low · kept 50", "Medium · kept 15", "High · done"]
    );

    let submitted = modal.submitted.lock().unwrap();
    let in_stage = |stage: &str| -> Vec<f64> {
        let mut found: Vec<f64> = submitted
            .iter()
            .filter(|batch| batch.key.contains(stage))
            .flat_map(|batch| candidates(&batch.input))
            .map(|name| number(&name))
            .collect();
        found.sort_by(f64::total_cmp);
        found
    };
    // The cutoff looks at the whole stage, not at each batch.
    assert_eq!(
        in_stage("/High/"),
        (86..=100).map(f64::from).collect::<Vec<_>>()
    );
    assert_eq!(
        submitted.iter().filter(|batch| batch.full_report).count(),
        1
    );
    assert!(submitted
        .iter()
        .all(|batch| batch.input.contains("head=,id=1\n")));
    assert!(
        (cost.usd - Speed::Standard.batches_cost(submitted.len(), 10.0 * submitted.len() as f64))
            .abs()
            < 1e-9
    );

    let progress = log.progress.lock().unwrap();
    assert!(progress.windows(2).all(|pair| pair[0].0 <= pair[1].0));
    assert!(progress
        .iter()
        .any(|entry| entry.2 == "100/100 profilesets · Low"));
}

/// Takes a while to answer, and counts how many requests wait at the same time.
struct SlowModal {
    modal: FakeModal,
    /// Waiting now, and the most so far.
    waiting: Mutex<BTreeMap<&'static str, (usize, usize)>>,
    /// The first batch is refused.
    refuses: bool,
}

impl SlowModal {
    fn new(refuses: bool) -> Self {
        let (modal, waiting) = (FakeModal::good(), Mutex::default());
        Self {
            modal,
            waiting,
            refuses,
        }
    }

    async fn answer(&self, request: &'static str) {
        {
            let mut waiting = self.waiting.lock().unwrap();
            let (now, most) = waiting.entry(request).or_default();
            *now += 1;
            *most = (*most).max(*now);
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
        self.waiting.lock().unwrap().get_mut(request).unwrap().0 -= 1;
    }
}

impl Transport for SlowModal {
    async fn submit(&self, batch: &BatchRequest) -> std::result::Result<String, TransportError> {
        self.answer("submit").await;
        if self.refuses && batch.key.ends_with("/0/0") {
            return Err(TransportError::Permanent("refused".into()));
        }
        self.modal.submit(batch).await
    }
    async fn poll(&self, call_id: &str) -> std::result::Result<BatchStatus, TransportError> {
        self.answer("poll").await;
        self.modal.poll(call_id).await
    }
    async fn cancel(&self, call_id: &str) -> std::result::Result<(), TransportError> {
        self.answer("cancel").await;
        self.modal.cancel(call_id).await
    }
}

async fn run_slow(modal: &SlowModal) -> Result<Value> {
    let (options, input) = (json!({ "iterations": 10000 }), input(100));
    let spec = RunSpec {
        run_id: "job",
        continued: 0,
        input: &input,
        options: &options,
        revision: "abc",
        speed: Speed::Fast,
        poll_every: Duration::from_millis(1),
        work: 1.0,
        pc: None,
    };
    run_stages(modal, &spec, &Log::default()).await.0
}

#[tokio::test]
async fn modal_gets_the_requests_of_a_stage_at_the_same_time() {
    let modal = SlowModal::new(false);
    run_slow(&modal).await.unwrap();
    let first_stage = (modal.modal.submitted.lock().unwrap().iter())
        .filter(|batch| batch.key.contains("/Low/"))
        .count();
    let waiting = modal.waiting.lock().unwrap();
    assert!(first_stage > 8);
    assert_eq!(waiting["submit"].1, first_stage);
    assert_eq!(waiting["poll"].1, first_stage);
}

#[tokio::test]
async fn a_refused_batch_cancels_those_sent_with_it() {
    let modal = SlowModal::new(true);
    let error = run_slow(&modal).await.unwrap_err();
    assert!(error.to_string().contains("refused"));
    let submitted = modal.modal.submitted.lock().unwrap().len();
    assert!(submitted > 8);
    assert_eq!(modal.modal.cancelled.lock().unwrap().len(), submitted);
    assert_eq!(modal.waiting.lock().unwrap()["cancel"].1, submitted);
}

#[tokio::test]
async fn a_few_candidates_run_in_one_stage() {
    let (modal, log) = (FakeModal::good(), Log::default());
    let report = run(&modal, &log, &input(3)).await.0.unwrap();
    assert_eq!(dps(&report).len(), 3);
    assert_eq!(modal.submitted.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn running_again_finds_the_same_batches() {
    let modal = FakeModal::good();
    let first = run(&modal, &Log::default(), &input(60)).await.0.unwrap();
    let paid = modal.submitted.lock().unwrap().len();
    let second = run(&modal, &Log::default(), &input(60)).await.0.unwrap();
    assert_eq!(dps(&first), dps(&second));
    assert_eq!(modal.submitted.lock().unwrap().len(), paid);

    // Other gear must never take these results.
    run(&modal, &Log::default(), &input(61)).await.0.unwrap();
    assert!(modal.submitted.lock().unwrap().len() > paid);
}

#[tokio::test]
async fn options_read_back_from_the_database_find_the_same_batches() {
    let modal = FakeModal::good();
    run(&modal, &Log::default(), &input(60)).await.0.unwrap();
    let paid = modal.submitted.lock().unwrap().len();

    let mut stored = json!({
        "sim_type": "droptimizer", "fight_style": "Patchwerk", "iterations": 10000, "threads": 5
    });
    run_with(&modal, &Log::default(), &input(60), stored.clone())
        .await
        .0
        .unwrap();
    assert_eq!(modal.submitted.lock().unwrap().len(), paid);

    stored["max_time"] = json!(200);
    run_with(&modal, &Log::default(), &input(60), stored)
        .await
        .0
        .unwrap();
    assert!(modal.submitted.lock().unwrap().len() > paid);
}

#[tokio::test]
async fn a_batch_with_wrong_results_runs_again() {
    type Damage = fn(&mut Vec<Value>);
    let damages: [Damage; 5] = [
        |rows| {
            rows.pop();
        },
        |rows| rows.push(rows[0].clone()),
        |rows| rows[0]["name"] = json!("Combo 999"),
        |rows| rows[0]["mean"] = json!(0.0),
        |rows| rows[0]["mean_error"] = Value::Null,
    ];
    for damage in damages {
        let modal = FakeModal::new(move |batch, report| {
            if batch.key.ends_with("/Medium/1/0") {
                damage(
                    report["sim"]["profilesets"]["results"]
                        .as_array_mut()
                        .unwrap(),
                );
            }
            None
        });
        let report = run(&modal, &Log::default(), &input(60)).await.0.unwrap();
        assert_eq!(dps(&report)["Combo 60"], 1060.0);
        assert_eq!(get_profileset_results(&report).len(), 60);
        let calls = modal.calls.lock().unwrap();
        assert!(calls.keys().any(|key| key.ends_with("/Medium/1/1")));
    }
}

#[tokio::test]
async fn a_worker_that_keeps_failing_ends_the_run() {
    let modal = FakeModal::new(|batch, _| {
        batch
            .key
            .contains("/Low/0/")
            .then(|| BatchStatus::Failed("worker died".into()))
    });
    let error = run(&modal, &Log::default(), &input(60))
        .await
        .0
        .unwrap_err();
    assert!(error.to_string().contains("worker died"));
    let calls = modal.calls.lock().unwrap();
    assert_eq!(
        calls.keys().filter(|key| key.contains("/Low/0/")).count(),
        3
    );
    assert!(!calls.keys().any(|key| key.contains("/Medium/")));
}

#[tokio::test]
async fn results_that_cannot_be_compared_are_refused() {
    type Change = fn(&mut Value);
    let changes: [(Change, &str); 3] = [
        (
            |report| report["git_revision"] = json!("other"),
            "different SimulationCraft builds",
        ),
        (
            |report| report["sim"]["players"][0]["collected_data"]["dps"]["mean"] = json!(1030.0),
            "different DPS",
        ),
        (
            |report| report["sim"]["profilesets"]["metric"] = json!("Healing"),
            "different numbers",
        ),
    ];
    for (change, message) in changes {
        let modal = FakeModal::new(move |batch, report| {
            if batch.key.contains("/Low/2/") {
                change(report);
            }
            None
        });
        let error = run(&modal, &Log::default(), &input(60))
            .await
            .0
            .unwrap_err();
        assert!(error.to_string().contains(message), "{error}");
    }
}

#[tokio::test]
async fn simc_errors_are_not_paid_for_twice() {
    let modal = FakeModal::new(|_, _| {
        Some(BatchStatus::Done(Box::new(BatchOutput {
            elapsed_seconds: 1.0,
            report: None,
            error: Some("Error: Unable to find expansion talent '5'.".into()),
            exit_code: Some(80),
            notes: vec![],
        })))
    });
    let error = run(&modal, &Log::default(), &input(60))
        .await
        .0
        .unwrap_err()
        .to_string();
    // The expansion trait retry has to recognize it.
    assert!(error.contains("simc failed (exit Some(80))"));
    assert!(crate::expansion_traits::guard::problem_of(Some(&error), false).is_some());
    assert!(modal
        .calls
        .lock()
        .unwrap()
        .keys()
        .all(|key| key.ends_with("/0")));
}

#[tokio::test]
async fn cancelling_and_the_limit_stop_all_batches() {
    let forever = || FakeModal::new(|_, _| Some(BatchStatus::Pending));
    let cancelled = Log {
        cancel_after: Some(0),
        ..Log::default()
    };
    let modal = forever();
    let error = run(&modal, &cancelled, &input(60)).await.0.unwrap_err();
    assert!(error.to_string().contains("cancelled"));
    assert!(modal.submitted.lock().unwrap().is_empty());

    let modal = forever();
    let limited = Log {
        limit: Some(0.0),
        ..Log::default()
    };
    let (result, cost) = run(&modal, &limited, &input(60)).await;
    assert!(result.unwrap_err().to_string().contains("over the limit"));
    assert!(cost.usd > 0.0 && cost.finished_usd == 0.0);
    let mut stopped = modal.cancelled.lock().unwrap().clone();
    stopped.sort();
    let started: Vec<String> = modal.calls.lock().unwrap().keys().cloned().collect();
    assert_eq!(stopped, started);
}

/// A PC that finishes a batch after a few looks at it.
struct FakePc {
    rate: f64,
    looks: u32,
    fail: Option<&'static str>,
    running: Mutex<Option<(String, u32)>>,
    done: Mutex<Vec<Vec<String>>>,
    stopped: Mutex<bool>,
}

impl FakePc {
    fn new(rate: f64, looks: u32) -> Self {
        Self {
            rate,
            looks,
            fail: None,
            running: Mutex::default(),
            done: Mutex::default(),
            stopped: Mutex::default(),
        }
    }
}

impl Pc for FakePc {
    fn seconds(&self, setups: usize, precision: Precision) -> f64 {
        pc_seconds(
            setups,
            precision,
            &json!({ "iterations": 10000, "fight_style": "DungeonSlice" }),
            16.0,
            self.rate,
        )
    }
    fn start(&self, input: String, _: Precision) {
        let before = self.running.lock().unwrap().replace((input, 0));
        assert!(before.is_none(), "the PC runs one batch at a time");
    }
    fn poll(&self) -> Option<BatchOutput> {
        let mut running = self.running.lock().unwrap();
        let (input, looks) = running.as_mut()?;
        *looks += 1;
        if *looks <= self.looks {
            return None;
        }
        let names = candidates(input);
        *running = None;
        self.done.lock().unwrap().push(names.clone());
        Some(BatchOutput {
            elapsed_seconds: 10.0,
            report: self.fail.is_none().then(|| report(&names)),
            error: self.fail.map(str::to_string),
            exit_code: None,
            notes: vec![],
        })
    }
    fn stop(&self) {
        *self.stopped.lock().unwrap() = true;
    }
}

async fn run_both(
    modal: &FakeModal,
    pc: &FakePc,
    log: &Log,
    count: usize,
) -> (Result<Value>, Spent) {
    let input = input(count);
    let options = json!({ "fight_style": "DungeonSlice", "iterations": 10000 });
    let spec = RunSpec {
        run_id: "job",
        continued: 0,
        input: &input,
        options: &options,
        revision: "abc",
        speed: Speed::Standard,
        poll_every: Duration::from_millis(1),
        work: 1.0,
        pc: Some(pc),
    };
    run_stages(modal, &spec, log).await
}

#[tokio::test]
async fn the_pc_and_modal_share_a_sim_and_only_modal_costs_money() {
    let (modal, pc) = (FakeModal::good(), FakePc::new(2.0, 1));
    let (result, cost) = run_both(&modal, &pc, &Log::default(), 100).await;
    let expected: BTreeMap<String, f64> = (1..=100)
        .map(|index| (format!("Combo {index}"), 1000.0 + index as f64))
        .collect();
    assert_eq!(dps(&result.unwrap()), expected);

    let paid = modal.submitted.lock().unwrap();
    let on_pc = pc.done.lock().unwrap();
    assert!(!paid.is_empty() && on_pc.len() >= 3);
    // 100, 50 and 15 candidates, each simmed in one place.
    let on_modal: usize = paid.iter().map(|b| candidates(&b.input).len()).sum();
    assert_eq!(on_modal + on_pc.iter().map(Vec::len).sum::<usize>(), 165);
    let expected = Speed::Standard.batches_cost(paid.len(), 10.0 * paid.len() as f64);
    assert!((cost.usd - expected).abs() < 1e-9);
    // Only the first stage is the same in a second try.
    assert!(cost.finished_usd > 0.0 && cost.finished_usd < cost.usd);
}

#[tokio::test]
async fn a_slow_pc_does_not_hold_up_modal() {
    let (modal, pc) = (FakeModal::good(), FakePc::new(100_000.0, 1));
    run_both(&modal, &pc, &Log::default(), 60).await.0.unwrap();
    assert!(pc.done.lock().unwrap().is_empty());
}

#[tokio::test]
async fn cancelling_stops_the_pc_and_modal() {
    let modal = FakeModal::new(|_, _| Some(BatchStatus::Pending));
    let pc = FakePc::new(3.0, 3);
    let log = Log {
        cancel_after: Some(1),
        ..Log::default()
    };
    let error = run_both(&modal, &pc, &log, 100).await.0.unwrap_err();
    assert!(error.to_string().contains("cancelled"));
    let started = modal.submitted.lock().unwrap().len();
    assert!(started > 0);
    assert_eq!(modal.cancelled.lock().unwrap().len(), started);
    assert!(*pc.stopped.lock().unwrap());
}

#[tokio::test]
async fn an_error_from_simc_on_the_pc_ends_the_run() {
    let modal = FakeModal::new(|_, _| Some(BatchStatus::Pending));
    let pc = FakePc {
        fail: Some("simc failed (exit Some(80)): Error: bad gear"),
        ..FakePc::new(1.0, 0)
    };
    let error = run_both(&modal, &pc, &Log::default(), 60).await.0;
    assert!(error.unwrap_err().to_string().contains("bad gear"));
    let started = modal.submitted.lock().unwrap().len();
    assert_eq!(modal.cancelled.lock().unwrap().len(), started);
}

fn rates(pc: f64) -> Rates {
    Rates { work: 1.0, pc }
}

#[test]
fn a_faster_pc_gets_a_larger_share() {
    let options = json!({ "iterations": 10000, "fight_style": "DungeonSlice" });
    let high = precision_of(&options, Some(2));
    let share = |cores, rate| {
        let pc = |setups| pc_seconds(setups, high, &options, cores, rate);
        share_of_pc(60, high, &options, Speed::Standard, 1.0, pc).on_pc
    };
    let shares =
        [(4.0, 1.0), (16.0, 1.0), (32.0, 1.0), (32.0, 0.5)].map(|(cores, rate)| share(cores, rate));
    assert!(
        shares[0] > 0 && shares.is_sorted_by(|a, b| a < b),
        "{shares:?}"
    );
    // Nearly as fast as four workers together, so nearly half.
    assert!((24..=36).contains(&shares[3]), "{shares:?}");
}

#[test]
fn the_pc_and_modal_get_every_name_once() {
    for count in 1..40 {
        let names = candidates(&input(count));
        for on_pc in 0..=count {
            let (pc, modal) = deal(&names, on_pc);
            assert_eq!(pc.len(), on_pc);
            let mut all = [pc, modal].concat();
            all.sort();
            let mut names = names.clone();
            names.sort();
            assert_eq!(all, names);
        }
    }
}

#[test]
fn both_is_never_slower_or_more_expensive_than_modal_alone() {
    let options = json!({ "iterations": 10000, "fight_style": "DungeonSlice" });
    for speed in [Speed::Standard, Speed::Fast] {
        for candidates in [1, 7, 10, 36, 48, 73, 100, 150, 234, 400] {
            let modal = forecast(candidates, &options, speed, 1.0);
            for (cores, rate) in [
                (4.0, 5.0),
                (14.0, 1.0),
                (16.0, 2.0),
                (28.0, 1.0),
                (32.0, 0.5),
            ] {
                let both = forecast_both(candidates, &options, speed, cores, rates(rate));
                let context = format!("{speed:?} {candidates} {cores} x{rate}: {both:?} {modal:?}");
                assert!(both.usd <= modal.usd + 1e-9, "{context}");
                assert!(both.seconds <= modal.seconds + 1e-9, "{context}");
            }
        }
    }
}

#[test]
fn both_is_faster_and_cheaper_than_modal_alone() {
    let options = json!({ "iterations": 10000, "fight_style": "DungeonSlice" });
    let modal = forecast(234, &options, Speed::Standard, 1.0);
    let both = forecast_both(234, &options, Speed::Standard, 16.0, rates(1.0));
    assert!(both.usd < modal.usd * 0.9, "{both:?} {modal:?}");
    assert!(both.seconds < modal.seconds, "{both:?} {modal:?}");
    // A PC that is far too slow changes little.
    let slow = forecast_both(234, &options, Speed::Standard, 1.0, rates(20.0));
    assert!((slow.usd / modal.usd - 1.0).abs() < 0.15, "{slow:?}");
}

#[test]
fn the_estimate_is_near_a_real_run() {
    let options = json!({ "iterations": 10000, "fight_style": "DungeonSlice" });
    // On 2027-01-01, 234 items cost about $0.23 and took 236 seconds, or 773 on a PC with 14
    // threads on 8 cores.
    let big = forecast(234, &options, Speed::Standard, 1.0);
    assert!((0.20..0.26).contains(&big.usd), "{big:?}");
    assert!((200.0..275.0).contains(&big.seconds), "{big:?}");
    let pc = local_seconds(234, &options, 9.5, 0.8);
    assert!((650.0..900.0).contains(&pc), "{pc}");
}

#[tokio::test]
async fn a_stopped_run_continues_with_what_it_paid_for() {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    // Stopped batches stay stopped, under the keys they had.
    let stopped = Arc::new(AtomicBool::new(true));
    let in_worker = stopped.clone();
    let modal = FakeModal::new(move |batch, _| {
        let first_try = batch.key.contains("/Medium/") && batch.key.ends_with("/0");
        match (first_try, in_worker.load(Ordering::Relaxed)) {
            (true, true) => Some(BatchStatus::Pending),
            (true, false) => Some(BatchStatus::Failed("cancelled".into())),
            _ => None,
        }
    });
    let low = split(&candidates(&input(60)), 4).len() as f64;
    let log = Log {
        limit: Some(low * Speed::Standard.batches_cost(1, 10.0) + 1e-6),
        ..Log::default()
    };
    let (result, first) = run(&modal, &log, &input(60)).await;
    result.unwrap_err();
    assert!(first.finished_usd > 0.0 && first.finished_usd < first.usd);

    stopped.store(false, Ordering::Relaxed);
    let (result, _) = run(&modal, &Log::default(), &input(60)).await;
    assert_eq!(dps(&result.unwrap()).len(), 60);
    let submitted = modal.submitted.lock().unwrap();
    let low_batches = submitted.iter().filter(|b| b.key.contains("/Low/"));
    assert_eq!(low_batches.count() as f64, low);
}

#[test]
fn batches_cover_all_names_once() {
    for count in 1..120 {
        let names = candidates(&input(count));
        let batches = split(&names, 4);
        assert!(batches.len() <= 8 && batches.iter().all(|batch| !batch.is_empty()));
        let mut all: Vec<String> = batches.concat();
        all.sort();
        let mut names = names;
        names.sort();
        assert_eq!(all, names);
    }
}
