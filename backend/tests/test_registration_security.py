
"""Additional security regression tests for user registration."""

import pytest
from sqlalchemy.exc import IntegrityError

from backend.app.models.user import User

VALID_PASSWORD = "ValidPassword123!"


def test_registration_does_not_automatically_log_in(client):
    """Creating an account should not create an authenticated session."""

    response = client.post(
        "/auth/register",
        json={
            "username": "registration_only_user",
            "password": VALID_PASSWORD,
        },
    )

    assert response.status_code == 201

    protected_response = client.get("/auth/me")

    assert protected_response.status_code == 401
    assert (
        protected_response.json()["detail"]
        == "Authentication required."
    )


def test_registration_normalizes_username_before_duplicate_check(
    client,
):
    """Whitespace cannot be used to register a duplicate username."""

    first_response = client.post(
        "/auth/register",
        json={
            "username": "  normalized_user  ",
            "password": VALID_PASSWORD,
        },
    )

    assert first_response.status_code == 201
    assert (
        first_response.json()["user"]["username"]
        == "normalized_user"
    )

    duplicate_response = client.post(
        "/auth/register",
        json={
            "username": "normalized_user",
            "password": VALID_PASSWORD,
        },
    )

    assert duplicate_response.status_code == 409
    assert (
        duplicate_response.json()["detail"]
        == "Username already exists."
    )


def test_invalid_registration_does_not_create_database_user(
    client,
    db_session,
):
    """Rejecting a weak password must not create a user account."""

    response = client.post(
        "/auth/register",
        json={
            "username": "invalid_registration_user",
            "password": "short",
        },
    )

    assert response.status_code == 400

    saved_user = (
        db_session.query(User)
        .filter(
            User.username == "invalid_registration_user"
        )
        .first()
    )

    assert saved_user is None


def test_registration_rejects_case_variant_duplicate_username(
    client,
):
    """Usernames differing only in letter case are duplicates."""

    first_response = client.post(
        "/auth/register",
        json={
            "username": "Admin",
            "password": VALID_PASSWORD,
        },
    )

    assert first_response.status_code == 201

    for variant in ("admin", "ADMIN", "aDmIn"):
        duplicate_response = client.post(
            "/auth/register",
            json={
                "username": variant,
                "password": VALID_PASSWORD,
            },
        )

        assert duplicate_response.status_code == 409
        assert (
            duplicate_response.json()["detail"]
            == "Username already exists."
        )


def test_registration_preserves_username_case(client):
    """The stored username keeps the capitalization entered."""

    response = client.post(
        "/auth/register",
        json={
            "username": "MixedCase_User",
            "password": VALID_PASSWORD,
        },
    )

    assert response.status_code == 201
    assert (
        response.json()["user"]["username"]
        == "MixedCase_User"
    )


def test_database_rejects_case_variant_username(db_session):
    """The unique index blocks case variants even outside the API."""

    db_session.add(
        User(username="DbUser", password_hash="x")
    )
    db_session.commit()

    db_session.add(
        User(username="dbuser", password_hash="x")
    )

    with pytest.raises(IntegrityError):
        db_session.commit()

    db_session.rollback()
