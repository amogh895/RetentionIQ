from __future__ import annotations

import uuid
from fastapi.testclient import TestClient

from backend.main import app


def _register_org(client: TestClient, suffix: str, industry: str = "Telecom"):
    email = f"owner-{suffix}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "full_name": f"Owner {suffix}",
            "organization_name": f"Org {suffix}",
            "industry": industry,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_unauthenticated_access_rejected():
    with TestClient(app) as client:
        for path in ["/api/v1/overview", "/api/v1/customers", "/api/v1/campaigns", "/api/v1/workflows"]:
            r = client.get(path)
            assert r.status_code == 401


def test_cross_tenant_isolation_and_rbac():
    with TestClient(app) as client:
        s1 = uuid.uuid4().hex[:8]
        s2 = uuid.uuid4().hex[:8]
        org_a = _register_org(client, s1, "Telecom")
        org_b = _register_org(client, s2, "SaaS")

        hdr_a = {"Authorization": f"Bearer {org_a['access_token']}"}
        hdr_b = {"Authorization": f"Bearer {org_b['access_token']}"}

        # Org A creates a campaign
        c_res = client.post(
            "/api/v1/campaigns",
            headers=hdr_a,
            json={
                "name": f"Secret OrgA Campaign {s1}",
                "target_segment": "All High Risk",
                "offer_type": "10% Credit",
                "budget": 1000,
            },
        )
        assert c_res.status_code == 200

        # Org B cannot see Org A's campaign
        list_b = client.get("/api/v1/campaigns", headers=hdr_b).json()
        assert all(c["name"] != f"Secret OrgA Campaign {s1}" for c in list_b)

        # Header spoofing org_id is rejected
        spoof = client.get(
            "/api/v1/overview",
            headers={**hdr_b, "X-Organization-ID": str(org_a["user"]["org_id"])},
        )
        assert spoof.status_code == 403

        # Org A adds a viewer user; viewer cannot create campaigns or workflows
        viewer_email = f"viewer-{s1}@example.com"
        add_m = client.post(
            "/api/v1/orgs/members",
            headers=hdr_a,
            json={
                "email": viewer_email,
                "full_name": "Viewer User",
                "password": "ViewerPassword!123",
                "role": "viewer",
            },
        )
        assert add_m.status_code == 201
        v_login = client.post(
            "/api/v1/auth/login",
            json={"email": viewer_email, "password": "ViewerPassword!123"},
        ).json()
        hdr_v = {"Authorization": f"Bearer {v_login['access_token']}"}

        assert client.get("/api/v1/overview", headers=hdr_v).status_code == 200
        assert (
            client.post(
                "/api/v1/campaigns",
                headers=hdr_v,
                json={"name": "Blocked", "target_segment": "All High Risk", "offer_type": "X", "budget": 500},
            ).status_code
            == 403
        )
