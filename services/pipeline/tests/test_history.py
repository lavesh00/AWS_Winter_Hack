import json

from thodasa import handlers, history

LADDER = [{"id": "r1", "value": 1, "unit": "tbsp"}, {"id": "r2", "value": 2, "unit": "tbsp"}, {"id": "r3", "value": 4, "unit": "tbsp"}]


def quest(cue, ingredient, rung_id):
    return {"andaaz": [{"cueId": cue, "ingredient": ingredient, "ladder": LADDER,
                        "keeperSealed": {"rungId": rung_id} if rung_id else None}]}


def test_only_amounts_dadi_checked_become_history_and_they_are_averaged():
    p = history.priors_from_quests([quest("thoda_sa", "ghee", "r2"), quest("thoda_sa", "ghee", "r3"), quest("thoda_sa", "ghee", None)])
    assert round(p["thoda_sa|ghee"], 4) == round((0.030 + 0.060) / 2, 4)   # 2 tbsp and 4 tbsp; the unchecked one is ignored
    assert p["thoda_sa|"] == p["thoda_sa|ghee"]


def fake_dynamo(katori=None, docs=()):
    meta = {"Item": {"katoriL": {"N": str(katori)}}} if katori else {}
    pages = [{"Items": [{"doc": {"S": json.dumps(d)}} for d in docs[:1]], "LastEvaluatedKey": {"x": 1}},
             {"Items": [{"doc": {"S": json.dumps(d)}} for d in docs[1:]]}]
    calls = []

    def get(**kw):
        calls.append(("get", kw["Key"]["PK"]["S"]))
        return meta

    def query(**kw):
        calls.append(("query", kw["ExpressionAttributeValues"][":p"]["S"]))
        return pages[1 if "ExclusiveStartKey" in kw else 0]
    return query, get, calls


def test_load_reads_the_family_pages_through_and_returns_its_katori():
    query, get, calls = fake_dynamo(0.2, [quest("thoda_sa", "ghee", "r2"), quest("thoda_sa", "ghee", "r3")])
    priors, katori = history.load("fam1", table="T", query=query, get=get)
    assert katori == 0.2 and "thoda_sa|ghee" in priors
    assert {c[1] for c in calls} == {"FAMILY#fam1"}      # only this family is ever read


def test_any_problem_reading_history_means_no_history_not_a_failed_quest():
    def boom(**kw):
        raise RuntimeError("AccessDenied")
    assert history.load("fam1", table="T", query=boom, get=boom) == ({}, 0.15)
    assert history.load("", table="T") == ({}, 0.15)
    assert history.load("fam1", table="") == ({}, 0.15)


def test_forge_passes_the_family_history_to_the_estimator(tmp_path, monkeypatch):
    seen = {}
    real = handlers.quest_builder.build_quest

    def spy(*a, **kw):
        seen["priors"], seen["katori"] = kw.get("priors"), kw.get("katori_l")
        return real(*a, **kw)
    monkeypatch.setattr(handlers.quest_builder, "build_quest", spy)
    doc = {"videoId": "v", "backend": "x", "durationMs": 10000, "text": "t", "words": [], "segments": [], "detectedCues": []}
    src, dst = tmp_path / "t.json", tmp_path / "q.json"
    src.write_text(json.dumps(doc), encoding="utf-8")
    handlers.forge_quest({"transcriptUri": src.as_uri(), "questUri": dst.as_uri(), "questId": "q-v", "familyId": "fam1", "durationS": 10},
                         load_history=lambda fam: ({"thoda_sa|ghee": 0.03}, 0.2))
    assert seen == {"priors": {"thoda_sa|ghee": 0.03}, "katori": 0.2}
