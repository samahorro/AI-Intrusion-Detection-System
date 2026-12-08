"""KAN-283: login must not reveal valid usernames through timing."""

from backend.app.auth import routes as auth_routes

LOGIN_URL = "/auth/login"


def _count_verify_calls(monkeypatch):
    """Wrap verify_password in the routes module and record each call."""

    calls = []
    real_verify = auth_routes.verify_password

    def counting_verify(plain_password, hashed_password):
        calls.append(hashed_password)
        return real_verify(plain_password, hashed_password)

    monkeypatch.setattr(
        auth_routes,
        "verify_password",
        counting_verify,
    )

    return calls


def test_unknown_username_runs_one_password_verification(
    client,
    monkeypatch,
):
    """An unknown username still costs one Argon2 verification."""

    calls = _count_verify_calls(monkeypatch)

    response = client.post(
        LOGIN_URL,
        json={
            "username": "nosuchuser",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 401
    assert calls == [auth_routes._DUMMY_PASSWORD_HASH]


def test_unknown_username_and_wrong_password_bodies_match(
    client,
    registered_user,
):
    """The 401 body does not reveal which part of the login was wrong."""

    unknown_response = client.post(
        LOGIN_URL,
        json={
            "username": "nosuchuser",
            "password": registered_user["password"],
        },
    )

    wrong_password_response = client.post(
        LOGIN_URL,
        json={
            "username": registered_user["username"],
            "password": "WrongPassword123!",
        },
    )

    assert unknown_response.status_code == 401
    assert wrong_password_response.status_code == 401
    assert (
        unknown_response.json()
        == wrong_password_response.json()
    )


def test_existing_user_still_logs_in(
    client,
    registered_user,
    monkeypatch,
):
    """A valid login checks the user's real hash and succeeds."""

    calls = _count_verify_calls(monkeypatch)

    response = client.post(
        LOGIN_URL,
        json=registered_user,
    )

    assert response.status_code == 200
    assert (
        response.json()["user"]["username"]
        == registered_user["username"]
    )
    assert len(calls) == 1
    assert calls[0] != auth_routes._DUMMY_PASSWORD_HASH
