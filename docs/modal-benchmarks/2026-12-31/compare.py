import csv,json
from pathlib import Path
root = Path(__file__).parent
names = ("1x32","4x8","4x16","8x8","8x32")
runs={k:json.loads((root/(k+".json")).read_text()) for k in names}
ref=runs["1x32"]["stages"]
with (root/"final-rankings.csv").open("w", newline="", encoding="utf-8") as f:
    writer=csv.writer(f)
    writer.writerow(["configuration","rank","profileset","mean_dps","reported_dps_error","iterations"])
    for k,run in runs.items():
        stages=run["stages"]
        overlap=[len({r["name"] for r in s["rows"]}&{r["name"] for r in t["rows"]}) for s,t in zip(ref,stages)]
        top=[(r["name"], round(r["mean"],1), round(r["mean_error"],1)) for r in stages[-1]["rows"][:10]]
        common_top=len({r[0] for r in top}&{r["name"] for r in ref[-1]["rows"][:10]})
        print(k,round(run["elapsed"],3),[round(s["seconds"],3) for s in stages],overlap,"shared top",common_top,top[:5])
        print("worker seconds by stage",[round(sum(s["workers"]),3) for s in stages])
        for rank,row in enumerate(stages[-1]["rows"],1):
            writer.writerow([k,rank,row["name"],row["mean"],row.get("mean_error"),row.get("iterations")])
