"""The family's own history, for the amount estimator (D-059).

What Dadi has verified in earlier quests (a rung she sealed, confirmed or corrected) tells the estimator what her "thoda sa" of
ghee usually is. Only amounts Dadi herself checked count: an AI estimate she never looked at is not history.
The result is the same shape estimate() takes: {"<cueId>|<ingredient>": litres, "<cueId>|": litres} (the mean), and the katori size.
Reading the table can never fail a quest: any problem means "no history", and the estimator falls back as before.
"""
from __future__ import annotations

import json
import os
from typing import Callable

from .measures import DEFAULT_KATORI_L, to_liters, valid_katori


def priors_from_quests(quests: list[dict], katori_l: float = DEFAULT_KATORI_L) -> dict[str, float]:
    sums: dict[str, list[float]] = {}
    for q in quests:
        for a in q.get("andaaz", []):
            sealed = a.get("keeperSealed")
            if not sealed:
                continue
            rung = next((r for r in a.get("ladder", []) if r.get("id") == sealed.get("rungId")), None)
            litres = to_liters(rung["value"], rung["unit"], katori_l) if rung else None
            if not litres:
                continue
            for key in (f"{a.get('cueId')}|{a.get('ingredient') or ''}", f"{a.get('cueId')}|"):
                sums.setdefault(key, []).append(litres)
    return {k: sum(v) / len(v) for k, v in sums.items()}


def load(family_id: str, table: str | None = None, query: Callable[[dict], dict] | None = None,
         get: Callable[[dict], dict] | None = None) -> tuple[dict[str, float], float]:
    """(priors, katoriL) for a family. `query` and `get` are DynamoDB client calls; tests pass fakes."""
    table = table or os.environ.get("TABLE_NAME")
    if not family_id or not table:
        return {}, DEFAULT_KATORI_L
    try:
        if query is None or get is None:
            import boto3  # lazy: unit tests never import it
            client = boto3.client("dynamodb")
            query, get = client.query, client.get_item
        pk = {"S": f"FAMILY#{family_id}"}
        meta = get(TableName=table, Key={"PK": pk, "SK": {"S": "META"}}).get("Item") or {}
        katori = float(meta["katoriL"]["N"]) if "katoriL" in meta else DEFAULT_KATORI_L
        if not valid_katori(katori):
            katori = DEFAULT_KATORI_L
        quests: list[dict] = []
        args = {"TableName": table, "KeyConditionExpression": "PK = :p AND begins_with(SK, :s)",
                "ExpressionAttributeValues": {":p": pk, ":s": {"S": "QUEST#"}}, "ProjectionExpression": "#d",
                "ExpressionAttributeNames": {"#d": "doc"}}
        while True:
            page = query(**args)
            for item in page.get("Items", []):
                if "doc" in item:
                    quests.append(json.loads(item["doc"]["S"]))
            if not page.get("LastEvaluatedKey"):
                break
            args["ExclusiveStartKey"] = page["LastEvaluatedKey"]
        return priors_from_quests(quests, katori), katori
    except Exception:  # noqa: BLE001 - history is a bonus; never fail the quest over it
        return {}, DEFAULT_KATORI_L
