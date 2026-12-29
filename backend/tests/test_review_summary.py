"""v0.19.0 — GET /review-summary (Home screen numbers): read-only, matches the
queue, and never counts another organization's items. Synthetic only."""
from tests.auth_helpers import signed_in
from tests.test_phase2c_review_workflow import _one, _post, _queue, app, q  # noqa: F401  (fixtures)


def _sum(c, **params):
    r = c.get("/review-summary", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_summary_matches_the_queue_and_moves_when_an_item_is_settled(q):
    total = _queue(q["owner"])["total"]
    s = _sum(q["owner"])
    assert len(s["days"]) == 14 and s["days"][-1]["raised"] == s["total"] == total
    assert s["settled"] == 0 and s["open"] == total == sum(s["open_by_kind"].values())
    assert s["days"][0]["raised"] == 0                      # nothing existed 13 days ago
    item = _one(q["rev1"], "unverified_fact")["item_id"]
    assert _post(q["rev1"], item, "start").status_code == 200
    assert _post(q["rev1"], item, "decide", decision="verify").status_code == 200
    s = _sum(q["owner"], days=7)
    assert s["settled"] >= 1 and len(s["days"]) == 7
    assert s["days"][-1]["raised"] - s["days"][-1]["settled"] == s["open"]
    assert s["by_client"][0]["client_id"] == q["cid"]


def test_summary_is_read_only_and_tenant_scoped(conn, two_test_orgs, app, q):
    other = signed_in(app, conn, str(two_test_orgs[0]))
    _queue(q["owner"])
    s = _sum(other)
    assert s["total"] == 0 and s["by_client"] == [] and s["open_by_kind"] == {}
    with conn.cursor() as cur:
        cur.execute("SELECT count(*) AS n FROM review_items WHERE organization_id = %s", (str(two_test_orgs[0]),))
        assert cur.fetchone()["n"] == 0
    assert _sum(other, days=9999, tz_offset=330)["days"][-1]["raised"] == 0
