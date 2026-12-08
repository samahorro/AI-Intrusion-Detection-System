from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    status,
)
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.user import User
from .login_security import (
    is_account_locked,
    record_login_attempt,
)
from .validation import (
    hash_password,
    validate_password,
    validate_username,
    verify_password,
)

# Hash of a random, never-used password. When a login names an unknown
# username, the password is still verified against this hash so the
# response takes about as long as it does for an existing user. This
# stops attackers from finding valid usernames through response timing.
_DUMMY_PASSWORD_HASH = hash_password(
    "dummy-password-for-timing-equalization"
)

router = APIRouter(
    prefix="/auth",
    tags=["authentication"],
)


class RegisterRequest(BaseModel):
    username: str
    password: str


class LoginRequest(BaseModel):
    username: str
    password: str


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
)
def register(
    data: RegisterRequest,
    db: Session = Depends(get_db),
):
    """Register a new user."""

    username = data.username.strip()

    username_valid, username_error = (
        validate_username(username)
    )

    if not username_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=username_error,
        )

    password_valid, password_error = (
        validate_password(
            data.password
        )
    )

    if not password_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=password_error,
        )

    # Compare case-insensitively so look-alike
    # usernames ("Admin" vs "admin") are rejected.
    existing_user = (
        db.query(User)
        .filter(
            func.lower(User.username)
            == username.lower()
        )
        .first()
    )

    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists.",
        )

    user = User(
        username=username,
        password_hash=hash_password(
            data.password
        ),
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists.",
        )

    return {
        "message": "User registered successfully.",
        "user": user.to_dict(),
    }


@router.post("/login")
def login(
    data: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Authenticate an existing user."""

    username = data.username.strip()

    user = (
        db.query(User)
        .filter(
            func.lower(User.username)
            == username.lower()
        )
        .first()
    )

    # Do not reveal whether an unknown
    # username exists in the database.
    if user is None:
        # Spend the same Argon2 work as a real
        # password check to equalize timing.
        verify_password(
            data.password,
            _DUMMY_PASSWORD_HASH,
        )

        record_login_attempt(
            db,
            username=username,
            success=False,
            reason="unknown_username",
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    # Use the stored spelling so lockout and
    # audit records are shared across letter cases.
    username = user.username

    # Check whether too many recent
    # password failures locked the account.
    if is_account_locked(
        db,
        username,
    ):
        record_login_attempt(
            db,
            username=username,
            success=False,
            reason="account_locked",
        )

        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=(
                "Account temporarily locked due to "
                "too many failed login attempts."
            ),
        )

    # Check the submitted password.
    if not verify_password(
        data.password,
        user.password_hash,
    ):
        record_login_attempt(
            db,
            username=username,
            success=False,
            reason="invalid_password",
        )

        # The fifth failed password attempt
        # immediately locks the account.
        if is_account_locked(
            db,
            username,
        ):
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=(
                    "Account temporarily locked due to "
                    "too many failed login attempts."
                ),
            )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    # Record the successful authentication.
    record_login_attempt(
        db,
        username=username,
        success=True,
        reason="login_success",
    )

    request.session.clear()

    request.session[
        "user_id"
    ] = user.id

    request.session[
        "username"
    ] = user.username

    return {
        "message": "Login successful.",
        "user": user.to_dict(),
    }


@router.get("/me")
def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
):
    """Return the currently authenticated user."""

    user_id = request.session.get(
        "user_id"
    )

    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    user = (
        db.query(User)
        .filter(
            User.id == user_id
        )
        .first()
    )

    if user is None:
        request.session.clear()

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    return {
        "user": user.to_dict(),
    }


@router.post("/logout")
def logout(request: Request):
    """Clear the authenticated session."""

    request.session.clear()

    return {
        "message": "Logout successful.",
    }