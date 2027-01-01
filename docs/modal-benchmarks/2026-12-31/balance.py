import json, os, re, sqlite3, subprocess, tempfile, time
from pathlib import Path
import modal

REV = "75d9aed5cea43212684dc3a05ee7f008ae2c40b7"
mode = os.getenv("WHYLOWDPS_BENCH_MODE", "1x32")
app = modal.App("whylowdps-droptimizer-bench-" + mode, tags={"whylowdps_bench": mode})
image = (modal.Image.from_registry("ubuntu:24.04", add_python="3.12")
    .apt_install("build-essential", "cmake", "git", "ca-certificates", "libcurl4-openssl-dev")
    .run_commands(
        "git init /opt/simc && cd /opt/simc && git remote add origin https://github.com/simulationcraft/simc.git && git fetch --depth 1 origin " + REV + " && git checkout -B midnight FETCH_HEAD",
        "cmake -S /opt/simc -B /opt/simc/build -DCMAKE_BUILD_TYPE=Release -DBUILD_GUI=OFF -DBUILD_TESTING=OFF && cmake --build /opt/simc/build --target simc -j 4"))
stages = (("Low", 1000, 1.0, .50), ("Medium", 5000, .2, .30), ("High", 10000, .05, 1))
profile = re.compile(r'^\s*profileset\."([^"]+)"')

def sim(inp, names, cores, iterations, error):
    started = time.perf_counter()
    allowed = set(names)
    lines = [line for line in inp.splitlines() if not (m := profile.match(line)) or m[1] in allowed]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "run.simc").write_text("\n".join(lines), encoding="utf-8")
        cmd = ["/opt/simc/build/simc", "run.simc", "json2=result.json",
               f"threads={cores}", f"iterations={iterations}", f"target_error={error}",
               "fight_style=DungeonSlice", "desired_targets=1", "max_time=300",
               "calculate_scale_factors=0", "report_details=1", "single_actor_batch=1",
               "optimize_expressions=1", "temporary_enchant=",
               "scale_only=strength,intellect,agility,crit,mastery,vers,haste,weapon_dps,weapon_offhand_dps"]
        p = subprocess.run(cmd, cwd=root, capture_output=True, text=True, timeout=960)
        if p.returncode: raise RuntimeError((p.stderr + p.stdout)[-1600:])
        raw = json.loads((root / "result.json").read_text())
    if not REV.startswith(raw["git_revision"]): raise RuntimeError("Unexpected SimC revision")
    rows = [{k: r[k] for k in ("name", "mean", "mean_error", "iterations") if k in r}
            for r in raw["sim"]["profilesets"]["results"]]
    if len(rows) != len(allowed) or {r["name"] for r in rows} != allowed:
        raise RuntimeError(f"Unexpected SimC profile coverage: {len(rows)} vs {len(allowed)}")
    return rows, time.perf_counter()-started

def ranked(rows):
    return sorted(rows, key=lambda row: (-row["mean"], row["name"]))

@app.function(image=image, cpu=(32,32), memory=1024, timeout=1100, max_containers=1)
def direct(inp, names):
    out = []
    for name, iterations, error, keep in stages:
        rows, seconds = sim(inp, names, 32, iterations, error)
        rows = ranked(rows)
        out.append(dict(name=name, seconds=seconds, workers=[seconds], rows=rows))
        names = [r["name"] for r in rows[:int(keep * len(rows))]]
    return out

@app.function(image=image, cpu=(8,8), memory=1024, timeout=1000, max_containers=8)
def worker8(inp, names, iterations, error):
    return sim(inp, names, 8, iterations, error)

@app.function(image=image, cpu=(16,16), memory=1024, timeout=1000, max_containers=4)
def worker16(inp, names, iterations, error):
    return sim(inp, names, 16, iterations, error)

@app.function(image=image, cpu=(32,32), memory=1024, timeout=1000, max_containers=8)
def worker32(inp, names, iterations, error):
    return sim(inp, names, 32, iterations, error)

@app.local_entrypoint()
def main():
    db = Path(os.environ["APPDATA"]) / "com.whylowdps" / "whylowdps-multi-user.db"
    with sqlite3.connect(db.as_uri()+"?mode=ro", uri=True) as conn:
        inp, = conn.execute("select simc_input from jobs where id like '15cda80f%'").fetchone()
    assert sum("omnium_talents" in line for line in inp.splitlines()) == 1
    inp = "\n".join(line for line in inp.splitlines() if not line.strip().startswith("omnium_talents="))
    names = list(dict.fromkeys(m[1] for line in inp.splitlines() if (m := profile.match(line))))
    assert len(names) == 234
    started = time.perf_counter()
    if mode == "1x32":
        out = direct.remote(inp, names)
    elif mode == "smoke":
        rows, sec = worker8.remote(inp, names[:2], 100, 1.0)
        print("Smoke profiles:", len(rows), "seconds:", round(sec,3))
        return
    else:
        count, worker = {"4x16": (4, worker16), "8x8": (8, worker8)}[mode]
        out = []
        for name, iterations, error, keep in stages:
            stage_start = time.perf_counter()
            chunks = [names[offset::count] for offset in range(count)]
            answers = list(worker.starmap((inp, chunk, iterations, error) for chunk in chunks if chunk))
            rows = ranked([row for chunk, _ in answers for row in chunk])
            out.append(dict(name=name, seconds=time.perf_counter()-stage_start,
                            workers=[sec for _, sec in answers], rows=rows))
            names = [r["name"] for r in rows[:int(keep*len(rows))]]
            print(mode, name, len(rows), round(out[-1]["seconds"], 3), flush=True)
    elapsed = time.perf_counter()-started
    Path(__file__).with_name(mode+".json").write_text(json.dumps(dict(elapsed=elapsed, stages=out)), encoding="utf-8")
    print(mode, round(elapsed,3), [(s["name"], round(s["seconds"],3)) for s in out])



