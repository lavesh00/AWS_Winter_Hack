"""Build the curated sample quest(s) by running the REAL pipeline code on the scripted fixture.

Writes apps/web/src/data/*.json. The UI labels the result "Curated sample" and "scripted":
the transcript and visual events are team-written until real footage exists (feature M11).

    python scripts/seed_demo_quests.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "pipeline"))

from thodasa.forge import forge_from_script  # noqa: E402
from thodasa.quest_builder import LADDERS  # noqa: E402
from thodasa.vocab import build_tsv  # noqa: E402

OUT = ROOT / "apps" / "web" / "src" / "data"
OUT.mkdir(parents=True, exist_ok=True)


def main() -> None:
    script = json.loads((ROOT / "fixtures/synthetic/gajar-halwa.script.json").read_text(encoding="utf-8"))
    quest, transcript, log = forge_from_script(script, "q-sample-gajar-halwa")
    auto, _t, auto_log = forge_from_script(script, "q-sample-gajar-halwa", auto_amounts=True)  # what the upload pipeline would leave behind
    (OUT / "gajar-halwa.auto.quest.json").write_text(json.dumps(auto, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT / "gajar-halwa.quest.json").write_text(json.dumps(quest, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT / "gajar-halwa.transcript.json").write_text(
        json.dumps(transcript, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT / "gajar-halwa.forge.json").write_text(json.dumps(auto_log, ensure_ascii=False, indent=2), encoding="utf-8")
    ladders = {k: [{"label": l, "value": v, "unit": u} for l, v, u in rungs] for k, rungs in LADDERS.items()}
    (ROOT / "contracts" / "ladders.json").write_text(json.dumps(ladders, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "infra" / "vocab").mkdir(parents=True, exist_ok=True)
    (ROOT / "infra" / "vocab" / "thodasa-hi-v1.tsv").write_text(build_tsv(), encoding="utf-8", newline="\n")
    print(f"quest: {len(quest['levels'])} levels, {len(quest['andaaz'])} andaaz items, status={quest['status']}")
    print(f"auto quest: status={auto['status']}, autoPublished={auto.get('autoPublished')}, estimates=" + ", ".join(
        f"{a['spokenPhrase']}={a['aiGuess']['label']}({a['aiGuess']['source']},{a['aiGuess']['confidence']})" for a in auto["andaaz"]))
    for s in log:
        print(f"  {s['helper']:<12} {s['service']:<22} {s['status']:<10} {s['ms']}")


if __name__ == "__main__":
    main()
